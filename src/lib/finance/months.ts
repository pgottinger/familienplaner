/**
 * Monate (`YYYY-MM`) und Kalendertage (`YYYY-MM-DD`) der Familienfinanzen – reine
 * Zeichenkettenrechnung ohne Zeitzonen (Issue #114).
 */
import { berlinDay } from '../dates.ts';

const MONTH_RE = /^(\d{4})-(\d{2})$/;

export const MIN_YEAR = 1990;
export const MAX_YEAR = 2100;

/** Gültiger Monat zwischen 1990 und 2100? */
export function isMonth(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const m = MONTH_RE.exec(value);
	if (!m) return false;
	const year = Number(m[1]);
	const month = Number(m[2]);
	return year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12;
}

function split(month: string): [number, number] {
	return [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
}

function join(year: number, month: number): string {
	return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** `addMonths('2026-12', 1)` = `'2027-01'`. */
export function addMonths(month: string, delta: number): string {
	const [y, m] = split(month);
	const index = y * 12 + (m - 1) + delta;
	return join(Math.floor(index / 12), (((index % 12) + 12) % 12) + 1);
}

/** Alle Monate von `from` bis `to` (beide einschließlich). */
export function monthRange(from: string, to: string): string[] {
	const out: string[] = [];
	for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
	return out;
}

/** Tage im Monat (Schaltjahre eingeschlossen). */
export function daysInMonth(month: string): number {
	const [y, m] = split(month);
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Tag im Monat, Tag 29–31 in kürzeren Monaten = Monatsletzter (US-22). */
export function dayInMonth(month: string, day: number): string {
	const d = Math.min(day, daysInMonth(month));
	return `${month}-${String(d).padStart(2, '0')}`;
}

/** Monatsletzter. */
export function monthEnd(month: string): string {
	return dayInMonth(month, 31);
}

/** Ist der Tag ein Monatsletzter? */
export function isMonthEnd(date: string): boolean {
	return date === monthEnd(date.slice(0, 7));
}

/** Vergangener Teil des Monats am Ende des Tages: `[10, 31]` am 10. Dezember. */
export function monthShare(date: string): [day: number, days: number] {
	return [Number(date.slice(8, 10)), daysInMonth(date.slice(0, 7))];
}

/** Vortag eines Kalendertags. */
export function previousDay(date: string): string {
	const d = Number(date.slice(8, 10));
	if (d > 1) return `${date.slice(0, 8)}${String(d - 1).padStart(2, '0')}`;
	const prev = addMonths(date.slice(0, 7), -1);
	return dayInMonth(prev, 31);
}

/** Monat eines Zeitpunkts in Europe/Berlin. */
export function monthOfDate(date: Date): string {
	return berlinDay(date).slice(0, 7);
}

/** Erster Tag eines Monats als Zeitpunkt (Mitternacht UTC, genügt für Vergleiche). */
export function monthStart(month: string): Date {
	const [y, m] = split(month);
	return new Date(Date.UTC(y, m - 1, 1));
}

export const MONTH_NAMES = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
] as const;

/** `'2026-12'` → „Dezember 2026“. */
export function monthLabel(month: string): string {
	const [y, m] = split(month);
	return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** `'2026-12'` → „12/2026“. */
export function monthShort(month: string): string {
	const [y, m] = split(month);
	return `${String(m).padStart(2, '0')}/${y}`;
}

/** `'2026-12-05'` → „5.12.“ */
export function dayLabel(date: string): string {
	return `${Number(date.slice(8, 10))}.${Number(date.slice(5, 7))}.`;
}

/** `'2026-12-05'` → „5.12.2026“ */
export function dateLabel(date: string): string {
	return `${dayLabel(date)}${date.slice(0, 4)}`;
}

/** Stichtag eines Stands: am Monatsletzten „12/2026“, sonst „10.12.2026“. */
export function asOfLabel(date: string): string {
	return isMonthEnd(date) ? monthShort(date.slice(0, 7)) : dateLabel(date);
}

/** Stichtag ausgeschrieben: „Ende Dezember 2026“ bzw. „Stand 10.12.2026“. */
export function asOfText(date: string): string {
	return isMonthEnd(date) ? `Ende ${monthLabel(date.slice(0, 7))}` : `Stand ${dateLabel(date)}`;
}

/** Fälligkeitsmonate als Bitmaske: Bit 0 = Januar; jeden Monat = 4095. */
export const ALL_MONTHS = 0xfff;

export function maskHas(mask: number, monthIndex: number): boolean {
	return (mask & (1 << monthIndex)) !== 0;
}

/** Maske aus Monatsnummern 1–12. */
export function maskOf(months: number[]): number {
	return months.reduce((mask, m) => mask | (1 << (m - 1)), 0);
}

/** Monatsnummern 1–12 einer Maske. */
export function monthsOfMask(mask: number): number[] {
	return Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => maskHas(mask, m - 1));
}
