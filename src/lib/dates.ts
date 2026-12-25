/**
 * Gemeinsame Datums- und Zeitzonen-Hilfen für Client und Server (reine Funktionen).
 *
 * Kalendertage sind Zeichenketten "YYYY-MM-DD" ohne Uhrzeit; gerechnet wird in UTC,
 * damit Sommerzeit keine Rolle spielt. „Heute“ und Uhrzeiten richten sich nach der
 * Zeitzone der Familie (Europe/Berlin), auch wenn der Container in UTC läuft.
 * „Jetzt“ wird überall übergeben, damit Tests den Tageswechsel prüfen können.
 */

/** Zeitzone der Familie. */
export const TIME_ZONE = 'Europe/Berlin';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Millisekunden (UTC-Mitternacht) eines "YYYY-MM-DD" (ohne Prüfung). */
function toMs(date: string): number {
	return Date.UTC(
		Number(date.slice(0, 4)),
		Number(date.slice(5, 7)) - 1,
		Number(date.slice(8, 10))
	);
}

function fromMs(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

/** Millisekunden (UTC-Mitternacht) eines gültigen "YYYY-MM-DD", sonst null. */
function toValidMs(value: string): number | null {
	const m = DATE_RE.exec(value);
	if (!m) return null;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const ms = Date.UTC(y, mo - 1, d);
	const date = new Date(ms);
	if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
		return null;
	}
	return ms;
}

/** Ist `value` ein existierender Kalendertag im Format "YYYY-MM-DD"? */
export function isValidDate(value: string | null | undefined): value is string {
	return !!value && toValidMs(value) !== null;
}

/** "YYYY-MM-DD" ± `days` Tage. */
export function addDays(date: string, days: number): string {
	return fromMs(toMs(date) + days * DAY_MS);
}

/** Tage von `from` bis `to` (beide "YYYY-MM-DD"); negativ, wenn `to` früher liegt. */
export function daysBetween(from: string, to: string): number {
	const a = toValidMs(from);
	const b = toValidMs(to);
	if (a === null || b === null) throw new Error(`Ungültiges Datum: ${from} / ${to}`);
	return Math.round((b - a) / DAY_MS);
}

/** Wochentag 0 = Montag … 6 = Sonntag. */
export function weekdayMon(date: string): number {
	return (new Date(toMs(date)).getUTCDay() + 6) % 7;
}

/** Montag der Woche von `date` (ISO-Woche). */
export function mondayOf(date: string): string {
	return addDays(date, -weekdayMon(date));
}

const berlin = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** Datum ("YYYY-MM-DD") und Uhrzeit ("HH:MM") eines Zeitpunkts in Berlin. */
export function berlinDateTime(instant: Date): { date: string; time: string } {
	const p = Object.fromEntries(berlin.formatToParts(instant).map((x) => [x.type, x.value]));
	return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Kalendertag (Berlin) eines Zeitpunkts als "YYYY-MM-DD". */
export function berlinDay(instant: Date): string {
	return berlinDateTime(instant).date;
}

/** Heutiges Datum in Berlin als "YYYY-MM-DD". */
export function todayInBerlin(now: Date = new Date()): string {
	return berlinDay(now);
}
