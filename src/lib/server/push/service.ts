/**
 * Versand der Push-Nachrichten (Issue #234): an wen, wann und was bei Fehlern geschieht.
 * Datenbank, Uhr und Netz werden übergeben, damit Tests ohne beides auskommen; die Instanz der
 * App steht in `index.ts`. Keine Funktion hier wirft wegen eines Push-Dienstes.
 */
import type { Db } from '../auth/db-type.ts';
import { myTodos } from '../todos/items.ts';
import { berlinDateTime, berlinDay } from '../../dates.ts';
import { encodeMessage, type PushMessage } from '../../push/message.ts';
import { encryptMessage, vapidAuthorization, vapidPublicKey } from './crypto.ts';
import type { StatusItem } from '../status/index.ts';
import { isDaytime, planWarnings, warningMessage } from './warnings.ts';
import { assignedMessage, dueMessage } from './messages.ts';
import {
	lastReminderDate,
	markReminded,
	personsWithDevices,
	pushSettings,
	readReported,
	recordResult,
	subscriptionOfSession,
	subscriptionsOf,
	vapidKey,
	warningRecipients,
	writeReported,
	type StoredSubscription
} from './store.ts';

/** So lange sammelt „dir zugewiesen“, damit mehrere Todos hintereinander eine Nachricht ergeben. */
export const ASSIGN_DELAY_MS = 60_000;
/** War der Pi zur Uhrzeit aus, kommt die Erinnerung bis zu drei Stunden später noch. */
export const CATCH_UP_MINUTES = 3 * 60;
/** Nach einem Fehlschlag (z. B. kein Internet) erst wieder nach zehn Minuten. */
const RETRY_MS = 10 * 60_000;
const TIMEOUT_MS = 10_000;
const HOUR_MS = 60 * 60_000;
/** Gültigkeit der Anmeldung beim Push-Dienst; erneuert wird nach der Hälfte (Apple: nicht stündlich). */
const TOKEN_MS = 12 * HOUR_MS;

/** So lange hebt der Push-Dienst die Nachricht auf, wenn das Handy aus ist (Sekunden). */
const TTL_ASSIGNED = 24 * 60 * 60;
const TTL_DUE = 12 * 60 * 60;
const TTL_WARNING = 24 * 60 * 60;
const TTL_TEST = 5 * 60;

export type SendResult = 'ok' | 'gone' | 'failed';

export interface PushDeps {
	db: Db;
	/** Adresse der App; leer = Benachrichtigungen nicht verfügbar. */
	origin: string;
	/** Aktuelle Warnungen der Statusseite (Issue #61). */
	warnings?: () => StatusItem[];
	fetch?: typeof fetch;
	now?: () => Date;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function createPushService({
	db,
	origin,
	warnings = () => [],
	fetch: send = fetch,
	now = () => new Date()
}: PushDeps) {
	const tokens = new Map<string, { value: string; renewAt: number }>();
	const pending = new Map<string, Set<string>>();
	const retryAt = new Map<string, number>();
	let checking = false;
	/** Warnungen der vorigen Prüfung (nach dem Start leer). */
	let lastWarnings = new Set<string>();
	let warning = false;

	function authorization(endpoint: string): string {
		const audience = new URL(endpoint).origin;
		const at = now().getTime();
		const key = vapidKey(db);
		const cacheKey = `${audience} ${vapidPublicKey(key)}`;
		const cached = tokens.get(cacheKey);
		if (cached && cached.renewAt > at) return cached.value;
		const value = vapidAuthorization(key, audience, new Date(at + TOKEN_MS));
		tokens.set(cacheKey, { value, renewAt: at + TOKEN_MS / 2 });
		return value;
	}

	async function deliver(
		subscription: StoredSubscription,
		message: PushMessage,
		ttl: number
	): Promise<SendResult> {
		let error: string;
		try {
			const res = await send(subscription.endpoint, {
				method: 'POST',
				headers: {
					authorization: authorization(subscription.endpoint),
					'content-encoding': 'aes128gcm',
					'content-type': 'application/octet-stream',
					ttl: String(ttl),
					urgency: 'high',
					...(message.tag ? { topic: message.tag } : {})
				},
				body: new Uint8Array(encryptMessage(encodeMessage(message, origin), subscription)),
				// Nie einer Weiterleitung folgen: Geprüft ist nur diese Adresse.
				redirect: 'manual',
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
			await res.body?.cancel();
			if (res.ok) {
				recordResult(db, subscription, { kind: 'ok' }, now());
				return 'ok';
			}
			if (res.status === 404 || res.status === 410) {
				recordResult(db, subscription, { kind: 'gone' }, now());
				return 'gone';
			}
			error = `Status ${res.status}`;
		} catch (err) {
			// Nur die Art des Fehlers: Die Meldung kann die Adresse des Geräts enthalten.
			error =
				err instanceof Error && err.name === 'TimeoutError'
					? 'Zeitüberschreitung'
					: 'Push-Dienst nicht erreichbar';
		}
		console.error(`[push] Versand fehlgeschlagen: ${error}`);
		recordResult(db, subscription, { kind: 'failed', error }, now());
		return 'failed';
	}

	function sendToPerson(personId: string, message: PushMessage, ttl: number) {
		return Promise.all(
			subscriptionsOf(db, personId, origin, now()).map((s) => deliver(s, message, ttl))
		);
	}

	/** Gesammelte Zuweisungen verschicken – nur, was noch offen und noch zugewiesen ist. */
	async function flushAssigned(): Promise<void> {
		const batch = [...pending];
		pending.clear();
		const today = berlinDay(now());
		await Promise.all(
			batch.map(async ([personId, ids]) => {
				if (!pushSettings(db, personId).todoAssigned) return;
				const todos = myTodos(db, personId, today).filter((t) => ids.has(t.id));
				const message = assignedMessage(todos, today);
				if (message) await sendToPerson(personId, message, TTL_ASSIGNED);
			})
		);
	}

	/**
	 * Todo neu zugewiesen: merken und bald verschicken. Wer es selbst zugewiesen hat (`actorId`),
	 * bekommt nichts; null = am Familiengerät ohne Auswahl.
	 */
	function queueAssigned(itemId: string, personIds: readonly string[], actorId: string | null) {
		const others = personIds.filter((id) => id !== actorId);
		if (!origin || others.length === 0) return;
		if (pending.size === 0) {
			setTimeout(() => {
				flushAssigned().catch((err) => console.error('[push] Zuweisungen fehlgeschlagen', err));
			}, ASSIGN_DELAY_MS).unref();
		}
		for (const id of others) {
			const ids = pending.get(id) ?? new Set();
			pending.set(id, ids.add(itemId));
		}
	}

	async function remind(personId: string, date: string, time: string): Promise<void> {
		const settings = pushSettings(db, personId);
		const late = minutes(time) - minutes(settings.remindAt);
		if (!settings.todoDue || late < 0 || late > CATCH_UP_MINUTES) return;
		if (lastReminderDate(db, personId) === date) return;
		if ((retryAt.get(personId) ?? 0) > now().getTime()) return;
		retryAt.delete(personId);

		// Vor dem Senden merken: lieber eine Nachricht zu wenig als zwei.
		markReminded(db, personId, date);
		const message = dueMessage(myTodos(db, personId, date), date);
		if (!message) return;
		const results = await sendToPerson(personId, message, TTL_DUE);
		if (results.includes('failed') && !results.includes('ok')) {
			// Kein Gerät erreicht (z. B. Internet weg): später noch einmal.
			markReminded(db, personId, null);
			retryAt.set(personId, now().getTime() + RETRY_MS);
		}
	}

	/** Läuft jede Minute; ein noch laufender Durchgang wird nicht überholt. Wirft nie. */
	async function sendReminders(): Promise<void> {
		if (!origin || checking) return;
		checking = true;
		try {
			const { date, time } = berlinDateTime(now());
			for (const personId of personsWithDevices(db, origin, now())) {
				await remind(personId, date, time);
			}
		} catch (err) {
			console.error('[push] Erinnerungen fehlgeschlagen', err);
		} finally {
			checking = false;
		}
	}

	/**
	 * Betriebswarnungen an Admins, alle halbe Stunde (`index.ts`). Als gemeldet gilt eine Warnung
	 * erst, wenn sie mindestens ein Gerät erreicht hat; sonst folgt bei der nächsten Prüfung ein
	 * neuer Versuch. Wirft nie.
	 */
	async function sendWarnings(): Promise<void> {
		if (!origin || warning) return;
		warning = true;
		try {
			const current = warnings();
			const previous = lastWarnings;
			lastWarnings = new Set(current.map((w) => w.label));
			const plan = planWarnings(current, previous, readReported(db), now().getTime());
			writeReported(db, plan.reported, now());
			const message = warningMessage(plan.send);
			if (!message || !isDaytime(berlinDateTime(now()).time)) return;
			const results = await Promise.all(
				warningRecipients(db, origin, now()).map((id) => sendToPerson(id, message, TTL_WARNING))
			);
			if (!results.flat().includes('ok')) return;
			const at = now().getTime();
			const sent = Object.fromEntries(plan.send.map((w) => [w.label, at]));
			writeReported(db, { ...plan.reported, ...sent }, now());
		} catch (err) {
			console.error('[push] Betriebswarnungen fehlgeschlagen', err);
		} finally {
			warning = false;
		}
	}

	/** Testnachricht an das Gerät dieser Sitzung; `none` = nicht angemeldet. */
	async function sendTest(sessionId: string): Promise<SendResult | 'none'> {
		const subscription = subscriptionOfSession(db, sessionId, origin);
		if (!subscription) return 'none';
		return deliver(
			subscription,
			{ title: 'Familienplaner', body: 'Benachrichtigungen kommen hier an.', path: '/konto' },
			TTL_TEST
		);
	}

	return { queueAssigned, flushAssigned, sendReminders, sendWarnings, sendTest };
}

export type PushService = ReturnType<typeof createPushService>;
