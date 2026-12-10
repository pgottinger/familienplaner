/**
 * Datumslogik für Fälligkeiten. Fälligkeiten sind reine Kalendertage ("YYYY-MM-DD")
 * ohne Uhrzeit; „heute“ bestimmt sich nach der Zeitzone der Familie (Europe/Berlin).
 * „Jetzt“ wird überall injiziert, damit Tests den Tageswechsel prüfen können.
 */

export const TIME_ZONE = 'Europe/Berlin';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;

const berlinParts = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** Heutiges Datum in Berlin als "YYYY-MM-DD". */
export function todayInBerlin(now: Date = new Date()): string {
	const parts = Object.fromEntries(berlinParts.formatToParts(now).map((p) => [p.type, p.value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Millisekunden (UTC-Mitternacht) eines gültigen "YYYY-MM-DD", sonst null. */
function toUtcMs(value: string): number | null {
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
export function isValidDate(value: string): boolean {
	return toUtcMs(value) !== null;
}

/** Tage von `from` bis `to` (beide "YYYY-MM-DD"); negativ, wenn `to` früher liegt. */
export function daysBetween(from: string, to: string): number {
	const a = toUtcMs(from);
	const b = toUtcMs(to);
	if (a === null || b === null) throw new Error(`Ungültiges Datum: ${from} / ${to}`);
	return Math.round((b - a) / DAY_MS);
}

/** Kurzform „Fr, 12.12.“ (mit Jahr, wenn es nicht das Jahr von `today` ist). */
export function formatShortDate(value: string, today?: string): string {
	const ms = toUtcMs(value);
	if (ms === null) return value;
	const d = new Date(ms);
	const dd = String(d.getUTCDate()).padStart(2, '0');
	const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
	const year = d.getUTCFullYear();
	const withYear = today && !today.startsWith(`${year}-`) ? String(year) : '';
	return `${WEEKDAYS[d.getUTCDay()]}, ${dd}.${mm}.${withYear}`;
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later';

export interface DueInfo {
	/** Anzeigetext, z. B. „heute“, „morgen“, „überfällig seit 2 Tagen“, „Fr, 12.12.“. */
	label: string;
	tone: DueTone;
}

/** Relativer Fälligkeitstext bezogen auf `today` ("YYYY-MM-DD", Berlin). */
export function dueInfo(dueDate: string, today: string): DueInfo {
	const diff = daysBetween(today, dueDate);
	if (diff < -1) return { label: `überfällig seit ${-diff} Tagen`, tone: 'overdue' };
	if (diff === -1) return { label: 'überfällig seit gestern', tone: 'overdue' };
	if (diff === 0) return { label: 'heute', tone: 'today' };
	if (diff === 1) return { label: 'morgen', tone: 'soon' };
	return { label: formatShortDate(dueDate, today), tone: 'later' };
}
