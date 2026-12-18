/**
 * Geldbeträge der Familienfinanzen (Issue #114): immer ganze Cent als `number` (bis 2^53
 * exakt). Eine Rundungsfunktion für alles (kaufmännisch, halbe Cent von der Null weg),
 * gerechnet mit BigInt, damit auch große Zwischenwerte exakt bleiben.
 */

/** Obergrenze für einen einzelnen Betrag: ±10 Mio. € (Kommentar 3, Validierung). */
export const MAX_CENTS = 1_000_000_000;

/** `numerator / denominator`, kaufmännisch gerundet (0,5 → 1, −0,5 → −1). */
export function roundDiv(numerator: number | bigint, denominator: number | bigint): number {
	const n = BigInt(numerator);
	const d = BigInt(denominator);
	if (d === 0n) throw new RangeError('Division durch 0');
	const negative = n < 0n !== d < 0n;
	const an = n < 0n ? -n : n;
	const ad = d < 0n ? -d : d;
	const q = (an * 2n + ad) / (ad * 2n);
	const result = Number(q);
	return negative && result !== 0 ? -result : result;
}

export type ParsedEuro = { ok: true; cents: number } | { ok: false; error: string };

const GERMAN = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;
const DOT_DECIMAL = /^(\d+)\.(\d{1,2})$/;

/**
 * Liest einen Betrag wie „1.234,56“, „1234,5“, „-12,30“ oder „12 €“. Der Punkt ist
 * Tausendertrenner; ohne Komma gilt ein Punkt mit ein oder zwei Ziffern danach als
 * Dezimaltrenner („12.5“ → 12,50 €, manche Zifferntastaturen liefern ihn).
 */
export function parseEuro(input: string, { max = MAX_CENTS } = {}): ParsedEuro {
	let text = input.replace(/[\s\u00a0\u202f]/g, '').replace(/€$/, '');
	let sign = 1;
	if (/^[-−]/.test(text)) {
		sign = -1;
		text = text.slice(1);
	} else if (text.startsWith('+')) {
		text = text.slice(1);
	}
	if (!text) return { ok: false, error: 'Bitte einen Betrag eingeben.' };
	let euros: string;
	let cents: string;
	const dot = DOT_DECIMAL.exec(text);
	const german = GERMAN.exec(text);
	if (dot && !text.includes(',')) {
		euros = dot[1];
		cents = dot[2];
	} else if (german) {
		euros = german[1].replaceAll('.', '');
		cents = german[2] ?? '';
	} else {
		return { ok: false, error: 'Betrag bitte wie 1.234,56 eingeben.' };
	}
	const value = Number(euros) * 100 + Number(cents.padEnd(2, '0'));
	if (!Number.isSafeInteger(value) || value > max) {
		return { ok: false, error: `Höchstens ${formatEuro(max)}.` };
	}
	return { ok: true, cents: sign * value || 0 };
}

const MINUS = '−';

function groupThousands(digits: string): string {
	return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export interface FormatOptions {
	/** Mit „ €“ (Standard ja). */
	symbol?: boolean;
	/** Plus-Zeichen vor positiven Beträgen. */
	plus?: boolean;
	/** Ohne Cent, auf ganze Euro gerundet (Kennzahlen, U-2). */
	whole?: boolean;
}

/** 123456 → „1.234,56 €“, −5 → „−0,05 €“; negative Beträge mit echtem Minuszeichen. */
export function formatEuro(cents: number, options: FormatOptions = {}): string {
	const { symbol = true, plus = false, whole = false } = options;
	const value = whole ? roundDiv(cents, 100) * 100 : cents;
	const abs = Math.abs(value);
	const euros = groupThousands(String(Math.floor(abs / 100)));
	const rest = whole ? '' : `,${String(abs % 100).padStart(2, '0')}`;
	const sign = value < 0 ? MINUS : plus && value > 0 ? '+' : '';
	return `${sign}${euros}${rest}${symbol ? ' €' : ''}`;
}

/** Betrag für ein Eingabefeld: 123456 → „1.234,56“, −1230 → „-12,30“. */
export function euroInput(cents: number): string {
	return formatEuro(cents, { symbol: false }).replace(MINUS, '-');
}
