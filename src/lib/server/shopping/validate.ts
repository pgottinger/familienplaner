import { formText, LIMITS } from './text.ts';

export type ShoppingFieldErrors = Partial<
	Record<'name' | 'quantity' | 'intervalDays' | 'defaultQuantity' | 'listId', string>
>;

function checkName(name: string, max: number, errors: ShoppingFieldErrors) {
	if (!name) errors.name = 'Bitte einen Namen eingeben.';
	else if ([...name].length > max) errors.name = `Der Name darf höchstens ${max} Zeichen haben.`;
}

function checkQuantity(
	quantity: string,
	key: 'quantity' | 'defaultQuantity',
	errors: ShoppingFieldErrors
) {
	if ([...quantity].length > LIMITS.quantity) {
		errors[key] = `Die Menge darf höchstens ${LIMITS.quantity} Zeichen haben.`;
	}
}

/** Eintrag: Name (1–100) und optionale Menge (≤ 30). */
export function parseItemFields(form: FormData) {
	const name = formText(form, 'name');
	const quantity = formText(form, 'quantity');
	const errors: ShoppingFieldErrors = {};
	checkName(name, LIMITS.name, errors);
	checkQuantity(quantity, 'quantity', errors);
	return { values: { name, quantity: quantity || null }, errors };
}

/** Listenname (1–50). */
export function parseListName(form: FormData) {
	const name = formText(form, 'name');
	const errors: ShoppingFieldErrors = {};
	checkName(name, LIMITS.listName, errors);
	return { values: { name }, errors };
}

/** Kaufintervall in ganzen Tagen (1–365); `null` bei ungültiger Eingabe. */
export function parseIntervalDays(raw: string): number | null {
	if (!/^\d{1,3}$/.test(raw)) return null;
	const n = Number(raw);
	return n >= LIMITS.intervalMin && n <= LIMITS.intervalMax ? n : null;
}

const INTERVAL_ERROR = `Bitte ein Intervall von ${LIMITS.intervalMin}–${LIMITS.intervalMax} Tagen angeben.`;

/**
 * Artikel: Name, übliche Menge, Stammartikel ja/nein (Checkbox `recurring`) und
 * Intervall sowie Stammgeschäft (`listId`, leer = alle Listen; ob die Liste
 * existiert, prüft der Aufrufer). Beim Anlegen eines Stammartikels (`create`) ist `recurring` immer wahr.
 */
export function parseArticleFields(form: FormData, mode: 'create' | 'edit') {
	const name = formText(form, 'name');
	const defaultQuantity = formText(form, 'defaultQuantity');
	const recurring = mode === 'create' || form.get('recurring') === 'on';
	const intervalRaw = formText(form, 'intervalDays');
	const errors: ShoppingFieldErrors = {};
	checkName(name, LIMITS.name, errors);
	checkQuantity(defaultQuantity, 'defaultQuantity', errors);
	let intervalDays = parseIntervalDays(intervalRaw);
	if (recurring && intervalDays === null) errors.intervalDays = INTERVAL_ERROR;
	if (!recurring && intervalRaw && intervalDays === null) errors.intervalDays = INTERVAL_ERROR;
	if (!recurring && !intervalRaw) intervalDays = null;
	return {
		values: {
			name,
			defaultQuantity: defaultQuantity || null,
			recurring,
			intervalDays,
			listId: formText(form, 'listId') || null
		},
		raw: { intervalDays: intervalRaw },
		errors
	};
}

/** Liest „1“/„0“ aus einem Formularfeld. */
export function formFlag(form: FormData, key: string): boolean {
	return form.get(key) === '1';
}
