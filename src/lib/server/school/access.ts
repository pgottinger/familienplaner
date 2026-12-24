/**
 * Was das Familiengerät im Bereich Schule nicht darf (Issue #66, E-5 und Noten): Pläne
 * anlegen und bearbeiten, Noten ansehen und eintragen. Ansehen des Stundenplans bleibt
 * erlaubt. `hooks.server.ts` weist Änderungen hier mit 403 ab, bevor Code der Route läuft;
 * Seitenaufrufe zeigen die Fehlerseite (`requireEditor` in den Routen). Geprüft wird die
 * Route-ID, nicht der Pfad (TM-05, Issue #97).
 */
export const DEVICE_BLOCKED_MESSAGE = 'Am Familiengerät nicht möglich';

const BLOCKED_EXACT = ['/(app)/schule/neu', '/(app)/schule/plaene', '/(app)/schule/noten'];
const BLOCKED_PREFIX = ['/(app)/schule/plan/', '/(app)/schule/noten/'];

/** Ist diese Route der Schule am Familiengerät gesperrt? */
export function isSchoolDeviceBlocked(routeId: string | null | undefined): boolean {
	if (!routeId) return false;
	return BLOCKED_EXACT.includes(routeId) || BLOCKED_PREFIX.some((p) => routeId.startsWith(p));
}
