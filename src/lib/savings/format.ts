/**
 * Texte des Kindersparplans (Issue #157): Prozente, Zinszeiträume, Tage und Buchungen –
 * kindgerecht und ohne Fachbegriffe, die nicht erklärt werden.
 */
import { daysBetween } from '../dates.ts';
import { MONTH_NAMES } from '../finance/months.ts';
import type { Booking, EntryKind, InterestInterval, InterestMonth } from './ledger.ts';

/** Höchste Länge des Textes einer Buchung. */
export const MAX_NOTE_LENGTH = 80;

/** Höchster Zinssatz: 20 % im Jahr. */
export const MAX_INTEREST_BP = 2000;

/** Basispunkte als Prozent: 300 → „3 %“, 250 → „2,5 %“, 25 → „0,25 %“. */
export function formatPercent(bp: number): string {
	const whole = Math.floor(bp / 100);
	const rest = String(bp % 100)
		.padStart(2, '0')
		.replace(/0+$/, '');
	return `${whole}${rest ? `,${rest}` : ''} %`;
}

export type ParsedPercent = { ok: true; bp: number } | { ok: false; error: string };

/** Liest „3“, „2,5“, „0.25“ oder „3 %“ als Basispunkte (höchstens zwei Nachkommastellen). */
export function parsePercent(input: string): ParsedPercent {
	const text = input.replace(/[\s\u00a0%]/g, '');
	if (!text) return { ok: false, error: 'Bitte einen Zinssatz eingeben.' };
	const m = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(text);
	if (!m) return { ok: false, error: 'Zinssatz bitte wie 2,5 eingeben.' };
	const bp = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
	if (bp > MAX_INTEREST_BP)
		return { ok: false, error: `Höchstens ${formatPercent(MAX_INTEREST_BP)}.` };
	return { ok: true, bp };
}

/** Anteil des Jahreszinses je Zeitraum, z. B. 300 ÷ 12 → „0,25 %“, 250 ÷ 12 → „≈ 0,21 %“. */
export function percentShare(bp: number, parts: number): string {
	const share = Math.round(bp / parts);
	return `${bp % parts === 0 ? '' : '≈ '}${formatPercent(share)}`;
}

export const INTERVAL_LABELS: Record<InterestInterval, string> = {
	monthly: 'monatlich',
	quarterly: 'vierteljährlich',
	yearly: 'jährlich'
};

/** Unterzeile zum Zinsrhythmus: was er bei diesem Zinssatz konkret heißt. */
export function intervalDescription(interval: InterestInterval, bp: number): string {
	const p = formatPercent(bp);
	if (interval === 'monthly') return `jeden Monat ${percentShare(bp, 12)} (${p} ÷ 12)`;
	if (interval === 'quarterly') return `alle drei Monate ${percentShare(bp, 4)} (${p} ÷ 4)`;
	return `einmal im Jahr ${p}, am 31. Dezember`;
}

/** Wann die Zinsen kommen, für den Satz in „Wie entstehen Zinsen?“. */
export const INTERVAL_PHRASES: Record<InterestInterval, string> = {
	monthly: 'am Ende jedes Monats',
	quarterly: 'alle drei Monate',
	yearly: 'einmal im Jahr, am 31. Dezember'
};

export const ENTRY_KIND_LABELS: Record<EntryKind, string> = {
	deposit: 'Einzahlung',
	withdrawal: 'Entnahme',
	skip: 'Sparrate aussetzen'
};

export const ENTRY_KIND_DESCRIPTIONS: Record<EntryKind, string> = {
	deposit: 'Geschenk, Extra-Taschengeld, Geld aus der Spardose',
	withdrawal: 'Geld abheben, z. B. für einen Einkauf',
	skip: 'Im Monat des Datums wird nichts vom Taschengeld gespart'
};

const SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** `'2026-10'` → „Okt“; mit Jahr „Okt 26“. */
export function monthAbbr(month: string, withYear = false): string {
	const name = SHORT[Number(month.slice(5, 7)) - 1];
	return withYear ? `${name} ${month.slice(2, 4)}` : name;
}

/** `'2026-10'` → „Oktober“. */
export function monthName(month: string): string {
	return MONTH_NAMES[Number(month.slice(5, 7)) - 1];
}

/** „Zinsen für Dezember“, „Zinsen für Okt – Dez“, über den Jahreswechsel mit Jahr. */
export function interestLabel(months: InterestMonth[]): string {
	const first = months[0]?.month;
	const last = months.at(-1)?.month;
	if (!first || !last) return 'Zinsen';
	if (first === last) return `Zinsen für ${monthName(first)}`;
	const years = first.slice(0, 4) !== last.slice(0, 4);
	return `Zinsen für ${monthAbbr(first, years)} – ${monthAbbr(last, years)}`;
}

/** Text einer Buchung im Kontoauszug. */
export function bookingLabel(b: Booking): string {
	if (b.kind === 'rate') return 'Sparrate';
	if (b.kind === 'interest') return interestLabel(b.months);
	if (b.kind === 'skip') return `Sparrate ausgesetzt (${monthName(b.date.slice(0, 7))})`;
	return b.note || ENTRY_KIND_LABELS[b.kind];
}

/** `'2026-12-31'` → „31. Dezember“. */
export function dayMonthLong(date: string): string {
	return `${Number(date.slice(8, 10))}. ${monthName(date.slice(0, 7))}`;
}

/** `'2026-12-24'` → „24.12.2026“. */
export function dateLong(date: string): string {
	return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/** „heute“, „morgen“, „in 6 Tagen“. */
export function inDays(today: string, date: string): string {
	const n = daysBetween(today, date);
	if (n <= 0) return 'heute';
	if (n === 1) return 'morgen';
	return `in ${n} Tagen`;
}

/** Sparraten zum Ausprobieren („Was wäre, wenn …?“). */
export const TRIAL_RATES = [200, 500, 1000, 2000];

/** Höchste Sparrate im Monat: 1.000 €. */
export const MAX_RATE_CENTS = 100_000;

/** `?rate=` aus der URL: ganze Cent von 0 bis zur höchsten Sparrate, sonst null. */
export function parseTrialRate(value: string | null): number | null {
	if (value === null || !/^\d{1,6}$/.test(value)) return null;
	const cents = Number(value);
	return cents <= MAX_RATE_CENTS ? cents : null;
}
