/** Push-Benachrichtigungen der App (Issue #234): Instanz mit der echten Datenbank und Zeitgeber. */
import { DATABASE_URL, ORIGIN } from '$app/env/private';
import { currentContext } from '../db/context.ts';
import { collectStatus, warningItems } from '../status/index.ts';
import { createPushService, type PushService } from './service.ts';

export * from './store.ts';
export { vapidPublicKey } from './crypto.ts';

/** Adresse der App ohne Schrägstrich am Ende; leer, wenn `ORIGIN` fehlt oder ungültig ist. */
export const PUSH_ORIGIN = URL.canParse(ORIGIN) ? new URL(ORIGIN).origin : '';

const CHECK_MS = 60_000;
/** Betriebswarnungen: Eine Warnung zählt erst bei der zweiten Prüfung, also nach 30 bis 60 Minuten. */
const WARNING_CHECK_MS = 30 * 60_000;
const SCHEDULER_KEY = Symbol.for('familienplaner.push');

let service: Promise<PushService> | undefined;
/** Die echte DB wird erst beim ersten Zugriff geladen (öffnet die Datei, wendet Migrationen an). */
const real = () =>
	(service ??= import('../db/index.ts').then(({ realDb }) =>
		createPushService({
			db: realDb,
			origin: PUSH_ORIGIN,
			warnings: () => warningItems(collectStatus({ db: realDb, databasePath: DATABASE_URL }))
		})
	));

/**
 * Nach dem Speichern eines Todos: neu zuständige Personen benachrichtigen. Kehrt sofort zurück.
 * In der Demo (Issue #222) geschieht nichts – der Dienst kennt nur die echte Datenbank.
 */
export function notifyAssigned(
	itemId: string,
	personIds: readonly string[],
	actorId: string | null
): void {
	if (currentContext()?.bus) return;
	real()
		.then((push) => push.queueAssigned(itemId, personIds, actorId))
		.catch((err) => console.error('[push] Zuweisung nicht gemeldet', err));
}

export const sendTestMessage = async (sessionId: string) => (await real()).sendTest(sessionId);

/**
 * Prüft jede Minute, ob eine Erinnerung ansteht, und alle halbe Stunde den Betriebsstatus (aus
 * `init` in hooks.server.ts). Mehrfache Aufrufe (HMR im Dev-Server) starten keine zweiten Timer.
 */
export function startPushSchedule(): void {
	const g = globalThis as Record<symbol, unknown>;
	if (!PUSH_ORIGIN || g[SCHEDULER_KEY]) return;
	const every = (ms: number, run: (push: PushService) => Promise<void>) =>
		setInterval(() => {
			real()
				.then(run)
				.catch((err) => console.error('[push] Prüfung fehlgeschlagen', err));
		}, ms).unref();
	g[SCHEDULER_KEY] = [
		every(CHECK_MS, (push) => push.sendReminders()),
		every(WARNING_CHECK_MS, (push) => push.sendWarnings())
	];
}
