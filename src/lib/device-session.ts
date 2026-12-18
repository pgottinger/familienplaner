/**
 * Persönliche Anmeldung am Familiengerät (Issue #94, Befund TM-02): Sie läuft nach
 * kurzer Inaktivität ab und hat eine feste Höchstdauer. Danach zeigt das Gerät wieder
 * den Kioskmodus. Gilt auf dem Server (Sitzung) und im Browser (Abmelde-Zeitgeber).
 */
const MINUTE_MS = 60 * 1000;

/** Ohne Aktivität endet die Sitzung nach 15 Minuten. */
export const DEVICE_SESSION_IDLE_MS = 15 * MINUTE_MS;

/** Unabhängig von der Aktivität endet sie spätestens 1 Stunde nach der Anmeldung. */
export const DEVICE_SESSION_MAX_MS = 60 * MINUTE_MS;

/**
 * Takt für die Verlängerung: Der Browser meldet Bedienung höchstens so oft (Touch), der
 * Server schreibt das gleitende Ende höchstens so oft in die Datenbank.
 */
export const DEVICE_SESSION_TOUCH_MS = MINUTE_MS;

/**
 * Zeitpunkt, an dem die Sitzung endet: 15 Minuten nach der letzten Aktivität, aber nie
 * nach der Höchstdauer.
 */
export function deviceSessionEnd(lastActivity: number, maxEnd: number): number {
	return Math.min(lastActivity + DEVICE_SESSION_IDLE_MS, maxEnd);
}
