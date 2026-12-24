/**
 * Uhrzeiten und Tage für den Stundenplan (Issue #66). Uhrzeiten sind Wandzeit in
 * Europe/Berlin ("HH:MM"), Tage Kalendertage ("YYYY-MM-DD"). Läuft auch im Browser.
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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Gültiger Kalendertag "YYYY-MM-DD" (auch 29.02. nur im Schaltjahr). */
export function isDate(value: string): boolean {
	if (!DATE_RE.test(value)) return false;
	const d = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const berlin = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Europe/Berlin',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** Zeitpunkt als Berliner Tag und Uhrzeit, z. B. { date: "2026-12-17", time: "15:00" }. */
export function berlinParts(now: Date): { date: string; time: string } {
	const p = Object.fromEntries(berlin.formatToParts(now).map((x) => [x.type, x.value]));
	return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
