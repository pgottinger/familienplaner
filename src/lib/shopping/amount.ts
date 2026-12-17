/**
 * Einkaufsbetrag (Issue #30) lesen – gemeinsam für Server (Form Action, Offline-
 * Abgleich) und Browser („Einkauf abschließen“ offline, Issue #62).
 */

/** Höchster Betrag, der angenommen wird (Tippfehler wie „4250“ statt „42,50“ fallen trotzdem durch). */
export const MAX_AMOUNT_CENTS = 100_000_00;

/**
 * Liest einen Betrag wie „42,50“, „42.5“, „42 €“ oder „1.234,56“ in Cent.
 * Leer → `null`; ungültig → `undefined`.
 */
export function parseAmount(raw: string | null | undefined): number | null | undefined {
	let s = (raw ?? '').replace(/€|eur/gi, '').replace(/\s/g, '');
	if (s === '') return null;
	// Tausenderpunkt „1.234,56“ bzw. Dezimalpunkt „42.50“
	if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
	if (!/^\d+(\.\d{1,2})?$/.test(s)) return undefined;
	const cents = Math.round(Number(s) * 100);
	if (cents <= 0 || cents > MAX_AMOUNT_CENTS) return undefined;
	return cents;
}

/** Gültiger Betrag in Cent (z. B. aus einer Offline-Operation)? */
export function isAmountCents(v: unknown): v is number {
	return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= MAX_AMOUNT_CENTS;
}
