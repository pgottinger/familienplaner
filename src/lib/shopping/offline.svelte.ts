/**
 * Offline-Zustand im Browser: Warteschlange, Netzstatus und Abgleich-Auslöser
 * für die Einkaufsliste.
 *
 * Abgleich startet: nach jeder neuen Operation, beim `online`-Ereignis, bei
 * Rückkehr in die App (visibilitychange), beim Laden der Seite, alle 30 s solange
 * etwas wartet, und – wo verfügbar – per Background Sync im Service Worker.
 */
import { invalidate } from '$app/navigation';
import { clearOfflineData, outboxAdd, outboxAll } from './offline-db.ts';
import { failureMessage, type SyncOp } from './ops.ts';
import { flushOutbox, SYNC_TAG } from './sync-core.ts';

export const offline = $state({
	/** Server erreichbar (Browser meldet online und letzter Versuch klappte). */
	online: true,
	/** Noch nicht übertragene Operationen (Reihenfolge der Outbox). */
	ops: [] as SyncOp[],
	syncing: false,
	/** Kurzmeldung nach erfolgreichem Abgleich. */
	flash: null as string | null,
	/** Meldung zu verworfenen Operationen. */
	problem: null as string | null,
	/** Abgleich scheitert an fehlender Anmeldung. */
	authRequired: false,
	/** IndexedDB nicht nutzbar (z. B. privater Modus mancher Browser). */
	storageUnavailable: false
});

let flashTimer: ReturnType<typeof setTimeout> | undefined;

/** Lädt die Warteschlange aus IndexedDB in den Zustand. */
export async function refreshOutbox(): Promise<void> {
	try {
		offline.ops = await outboxAll();
	} catch {
		offline.storageUnavailable = true;
	}
}

interface SyncRegistration {
	sync?: { register(tag: string): Promise<void> };
}

/** Bittet den Service Worker, die Warteschlange abzugleichen, sobald wieder Netz da ist. */
function requestBackgroundSync() {
	if (!('serviceWorker' in navigator)) return;
	void navigator.serviceWorker.ready
		.then((reg) => (reg as ServiceWorkerRegistration & SyncRegistration).sync?.register(SYNC_TAG))
		.catch(() => {
			// Background Sync nicht unterstützt (z. B. Safari): Auslöser im Browser reichen.
		});
}

/**
 * Hängt eine Operation an die Warteschlange und versucht sofort zu übertragen.
 * Wirft, wenn nicht gespeichert werden konnte (dann online direkt senden lassen).
 */
export async function enqueue(op: SyncOp): Promise<void> {
	await outboxAdd(op);
	offline.ops = [...offline.ops, op];
	requestBackgroundSync();
	void syncNow();
}

/**
 * Gleicht ab und lädt danach die Daten neu. Erst nach dem Neuladen wird die
 * lokale Warteschlange geleert – so flackert die Liste nicht.
 * Gibt true zurück, wenn danach nichts mehr wartet.
 */
export async function syncNow(): Promise<boolean> {
	if (typeof navigator !== 'undefined' && navigator.onLine === false) {
		offline.online = false;
		await refreshOutbox();
		return offline.ops.length === 0;
	}
	offline.syncing = true;
	try {
		const outcome = await flushOutbox();
		offline.authRequired = outcome.status === 'auth';
		if (outcome.status === 'offline') offline.online = false;
		// Auch bei `retry` hat der Server geantwortet – die Warteschlange zeigt, was noch wartet.
		if (outcome.status === 'done' || outcome.status === 'retry') offline.online = true;
		const message = failureMessage(outcome.results);
		if (message) offline.problem = message;
		if (outcome.sent > 0) {
			await invalidate('live:shopping').catch(() => {});
		}
		await refreshOutbox();
		if (outcome.sent > 0 && offline.ops.length === 0) {
			offline.flash = 'Alles übertragen';
			clearTimeout(flashTimer);
			flashTimer = setTimeout(() => (offline.flash = null), 2500);
		}
		return offline.ops.length === 0;
	} catch {
		await refreshOutbox();
		return false;
	} finally {
		offline.syncing = false;
	}
}

/**
 * Ist der Server erreichbar? Setzt `offline.online` – auch wenn der Browser „online“
 * meldet, aber z. B. der Pi nicht antwortet (dann kommen Seiten aus dem Cache).
 */
export async function checkConnection(): Promise<boolean> {
	try {
		const res = await fetch('/healthz', { cache: 'no-store' });
		offline.online = res.ok;
	} catch {
		offline.online = false;
	}
	return offline.online;
}

/**
 * Bittet den Service Worker, Offline-Seiten (Startseite, Einkaufsübersicht, Listen)
 * mit ihrem aktuellen Stand zu speichern (Issue #32).
 */
export function cacheOfflinePages(paths: string[]): void {
	void navigator.serviceWorker?.ready
		.then((reg) => reg.active?.postMessage({ type: 'cache-pages', paths }))
		.catch(() => {});
}

/**
 * Startet die Abgleich-Auslöser. In einer Komponente im `$effect` aufrufen;
 * gibt die Aufräumfunktion zurück.
 */
export function startOfflineSync(): () => void {
	offline.online = navigator.onLine;
	void refreshOutbox().then(() => syncNow());

	const onOnline = () => {
		offline.online = true;
		void syncNow();
	};
	const onOffline = () => (offline.online = false);
	const onVisible = () => {
		if (document.visibilityState === 'visible') void syncNow();
	};
	const onMessage = (event: MessageEvent) => {
		if ((event.data as { type?: string } | null)?.type === 'einkauf-synced') {
			offline.online = true;
			void invalidate('live:shopping')
				.catch(() => {})
				.then(refreshOutbox);
		}
	};
	// Solange etwas wartet: regelmäßig erneut versuchen (z. B. bei schlechtem Empfang,
	// wenn der Browser trotzdem „online“ meldet).
	const timer = setInterval(() => {
		if (offline.ops.length > 0 && !offline.syncing) void syncNow();
	}, 30_000);

	window.addEventListener('online', onOnline);
	window.addEventListener('offline', onOffline);
	document.addEventListener('visibilitychange', onVisible);
	navigator.serviceWorker?.addEventListener('message', onMessage);
	return () => {
		clearInterval(timer);
		window.removeEventListener('online', onOnline);
		window.removeEventListener('offline', onOffline);
		document.removeEventListener('visibilitychange', onVisible);
		navigator.serviceWorker?.removeEventListener('message', onMessage);
	};
}

/**
 * Vor dem Abmelden: versucht zu übertragen und fragt nach, falls noch etwas
 * wartet. Löscht danach alle Offline-Daten. Gibt false zurück, wenn die Person
 * das Abmelden abbricht.
 */
export async function prepareLogout(): Promise<boolean> {
	if (!(await flushBeforeLogout())) return false;
	await clearOfflineData();
	return true;
}

/**
 * Erster Teil von `prepareLogout` ohne Löschen: überträgt Wartendes und fragt nach,
 * falls trotzdem etwas verloren ginge. Für „Gerät abmelden“ (TM-11), wo erst die
 * Admin-PIN stimmen muss, bevor gelöscht wird. false = abgebrochen.
 */
export async function flushBeforeLogout(): Promise<boolean> {
	let pending: SyncOp[];
	try {
		pending = await outboxAll();
		if (pending.length > 0 && navigator.onLine) {
			await flushOutbox();
			pending = await outboxAll();
		}
	} catch {
		pending = [];
	}
	if (pending.length === 0) return true;
	const n = pending.length;
	return confirm(
		`${n === 1 ? '1 Änderung an der Einkaufsliste ist' : `${n} Änderungen an der Einkaufsliste sind`} noch nicht übertragen und ${n === 1 ? 'geht' : 'gehen'} beim Abmelden verloren. Trotzdem abmelden?`
	);
}

/**
 * Vor dem Start der Demo (Issue #222): überträgt Wartendes und löscht dann die gespeicherten
 * echten Seiten und Listen. false = es wartet noch etwas; dann bleibt alles, wie es ist.
 */
export async function prepareDemoSwitch(): Promise<boolean> {
	try {
		if ((await outboxAll()).length > 0) {
			await flushOutbox();
			if ((await outboxAll()).length > 0) return false;
		}
	} catch {
		// IndexedDB nicht verfügbar: Dann wartet dort auch nichts.
	}
	await clearOfflineData();
	return true;
}

/** Offline-Daten auf diesem Gerät löschen (nach dem Abmelden). */
export { clearOfflineData };
