/** Grenzen für Eingaben im Bereich Einkauf. */
export const LIMITS = {
	name: 100,
	listName: 50,
	quantity: 30,
	intervalMin: 1,
	intervalMax: 365
} as const;

/** Trimmt und fasst mehrfache Leerzeichen zusammen. */
export function cleanText(value: string): string {
	return value.trim().replace(/\s+/g, ' ');
}

/** Normalisierter Schlüssel eines Artikelnamens (für Eindeutigkeit und Suche). */
export function nameKey(name: string): string {
	return cleanText(name).toLocaleLowerCase('de-DE');
}

// Übliche Einheiten; längere Formen zuerst, damit „Liter“ nicht als „l“ + „iter“ endet.
const UNITS = [
	'packungen',
	'packung',
	'päckchen',
	'flaschen',
	'flasche',
	'scheiben',
	'scheibe',
	'gläser',
	'kisten',
	'kiste',
	'tafeln',
	'tafel',
	'rollen',
	'rolle',
	'becher',
	'beutel',
	'dosen',
	'dose',
	'stück',
	'liter',
	'tüten',
	'tüte',
	'bund',
	'glas',
	'netz',
	'pck',
	'pkg',
	'stk',
	'kg',
	'mg',
	'ml',
	'cl',
	'dl',
	'gr',
	'fl',
	'g',
	'l',
	'x'
];

const QUANTITY_PREFIX = new RegExp(
	`^(\\d+(?:[.,]\\d+)?|½|¼|¾)\\s*((?:${UNITS.join('|')})\\.?)?\\s+(\\S.*)$`,
	'iu'
);

/**
 * Zerlegt eine Schnelleingabe wie „2 l Milch“, „500g Hack“ oder „3 Äpfel“ in
 * Menge und Name. Erkannt wird nur eine führende Zahl (optional mit üblicher
 * Einheit) gefolgt von Leerzeichen und Name; alles andere bleibt unverändert.
 */
export function splitQuantity(input: string): { name: string; quantity: string | null } {
	const text = cleanText(input);
	const match = QUANTITY_PREFIX.exec(text);
	if (!match) return { name: text, quantity: null };
	const [, amount, unit, name] = match;
	// „2 l“ ohne Namen: nichts abtrennen.
	if (UNITS.includes(name.toLocaleLowerCase('de-DE').replace(/\.$/, ''))) {
		return { name: text, quantity: null };
	}
	const quantity = unit ? `${amount} ${unit}` : amount;
	if (quantity.length > LIMITS.quantity) return { name: text, quantity: null };
	return { name, quantity };
}

/** Getrimmter Text-Wert eines Formularfelds ('' wenn fehlt), Leerzeichen zusammengefasst. */
export function formText(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? cleanText(v) : '';
}
