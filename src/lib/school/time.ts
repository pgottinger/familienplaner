/**
 * Uhrzeiten und Tage für den Stundenplan (Issue #66). Uhrzeiten sind Wandzeit in
 * Europe/Berlin ("HH:MM"), Tage Kalendertage ("YYYY-MM-DD", Hilfen in `src/lib/dates.ts`).
 * Läuft auch im Browser.
 */

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Gültige Uhrzeit "HH:MM" (00:00 bis 23:59). */
export function isTime(value: string): boolean {
	return TIME_RE.test(value);
}

/** "H:MM" oder "HH:MM" (auch mit Punkt, z. B. „7.45“) → "HH:MM"; sonst null. */
export function normalizeTime(value: string): string | null {
	const m = /^(\d{1,2})[:.](\d{2})$/.exec(value.trim());
	if (!m) return null;
	const time = `${m[1].padStart(2, '0')}:${m[2]}`;
	return isTime(time) ? time : null;
}

/** Minuten seit Mitternacht. */
export function toMinutes(time: string): number {
	return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** Minuten seit Mitternacht → "HH:MM" (innerhalb eines Tages). */
export function fromMinutes(minutes: number): string {
	const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
