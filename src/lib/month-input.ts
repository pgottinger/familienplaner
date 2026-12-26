/**
 * Monatsauswahl (`MonthInput.svelte`): Monat als Auswahlliste und Jahr als Zahlenfeld statt
 * `<input type="month">`, dessen Auswahl im Browser langsam ist (Jahre einzeln durchblättern)
 * und in manchen Browsern ganz fehlt. Beide Felder gehen einzeln ins Formular, der Server
 * setzt sie wieder zu `YYYY-MM` zusammen – so geht es auch ohne JavaScript.
 */

/** Kurze Monatsnamen, damit zwei Auswahlen auf dem Handy nebeneinander passen. */
export const MONTH_OPTIONS = [
	'Jan',
	'Feb',
	'Mär',
	'Apr',
	'Mai',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Okt',
	'Nov',
	'Dez'
].map((label, i) => ({ value: String(i + 1).padStart(2, '0'), label }));

/** Namen der beiden Formularfelder zu einem Monatsfeld. */
export const monthPartNames = (name: string) => ({ month: `${name}-monat`, year: `${name}-jahr` });

/** `'2027-03'` → Jahr und Monat; auch halb ausgefüllt (`'-03'`, `'2027-'`). */
export function splitMonthValue(value: string): { year: string; month: string } {
	const i = value.indexOf('-');
	return i < 0
		? { year: value, month: '' }
		: { year: value.slice(0, i), month: value.slice(i + 1) };
}

/**
 * Jahr und Monat → `YYYY-MM`; beide leer = leer. Halb Ausgefülltes bleibt erkennbar
 * unvollständig (`'-03'`, `'2027-'`), damit die Prüfung es ablehnt statt es zu verschlucken.
 */
export function joinMonthValue(year: string, month: string): string {
	return year || month ? `${year}-${month}` : '';
}

/**
 * Neuer Wert, wenn der Monat gewählt wird: „–“ leert auch das Jahr, ein Monat ohne Jahr
 * bekommt das laufende.
 */
export function pickMonth(value: string, month: string, currentYear: number): string {
	if (!month) return '';
	return joinMonthValue(splitMonthValue(value).year || String(currentYear), month);
}

/** Monatsfeld eines Formulars: aus Monat und Jahr, sonst der Wert unter dem Namen selbst. */
export function monthField(form: FormData, name: string): string {
	const read = (key: string) => {
		const v = form.get(key);
		return typeof v === 'string' ? v.trim() : '';
	};
	const parts = monthPartNames(name);
	if (!form.has(parts.month) && !form.has(parts.year)) return read(name);
	return joinMonthValue(read(parts.year), read(parts.month));
}
