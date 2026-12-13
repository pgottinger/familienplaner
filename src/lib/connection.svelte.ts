/**
 * Ist der Server erreichbar? Gemeinsamer Zustand für Navigation und Startseite
 * (Issue #32): Offline werden Bereiche ausgegraut, die nur mit Verbindung gehen.
 *
 * Bewusst getrennt von `offline.online` des Einkaufs-Abgleichs – der meldet bei leerer
 * Warteschlange „fertig“, ohne den Server gefragt zu haben. Hier wird `/healthz`
 * gefragt, damit auch ein nicht erreichbarer Pi bei vorhandenem Netz erkannt wird.
 */
import { checkConnection } from './shopping/offline.svelte.ts';

export const connection = $state({ reachable: true });

/** Bereiche offline gesperrt: sichtbar zum Nachsehen, aber ausgegraut. */
export const OFFLINE_OFF = 'opacity-50 grayscale select-none';

/** Fragt den Server und aktualisiert `connection.reachable`. */
export async function checkReachable(): Promise<boolean> {
	connection.reachable = await checkConnection();
	return connection.reachable;
}

/** Solange offline: so oft nachsehen, ob der Server wieder da ist. */
const RETRY_MS = 15_000;

/**
 * Beobachtet die Verbindung (einmal im Layout starten, im `$effect`):
 * beim Start, bei online/offline des Browsers, beim Zurückkehren in die App und
 * offline regelmäßig. Gibt die Aufräumfunktion zurück.
 */
export function watchConnection(): () => void {
	void checkReachable();
	const onVisible = () => {
		if (document.visibilityState === 'visible') void checkReachable();
	};
	const onOnline = () => void checkReachable();
	const onOffline = () => (connection.reachable = false);
	const timer = setInterval(() => {
		if (!connection.reachable) void checkReachable();
	}, RETRY_MS);
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('online', onOnline);
	window.addEventListener('offline', onOffline);
	return () => {
		clearInterval(timer);
		document.removeEventListener('visibilitychange', onVisible);
		window.removeEventListener('online', onOnline);
		window.removeEventListener('offline', onOffline);
	};
}
