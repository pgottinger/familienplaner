import { formText } from '../shopping/text.ts';
import { isValidDate } from '../todos/dates.ts';
import { parseIngredients } from '../../meals/ingredients.ts';
import { MEAL_LIMITS, splitTags } from '../../meals/tags.ts';
import type { RecipeFields } from './recipes.ts';

export type RecipeFieldErrors = Partial<
	Record<'title' | 'sourceUrl' | 'ingredients' | 'instructions' | 'tags', string>
>;

/** Mehrzeiliger Text: Zeilenenden vereinheitlichen, außen trimmen. */
function formMultiline(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
}

const len = (s: string) => [...s].length;

/** Ist `value` eine http(s)-Adresse? */
export function isWebUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}

/**
 * Rezeptformular: Titel, Link, Zutaten (eine pro Zeile), Zubereitung, Tags
 * (kommagetrennt). `raw` enthält die Eingaben zum erneuten Anzeigen.
 */
export function parseRecipeForm(form: FormData) {
	const title = formText(form, 'title');
	let sourceUrl = formText(form, 'sourceUrl');
	const ingredientsText = formMultiline(form, 'ingredients');
	const instructions = formMultiline(form, 'instructions');
	const tagsText = formText(form, 'tags');
	const errors: RecipeFieldErrors = {};

	if (!title) errors.title = 'Bitte einen Titel eingeben.';
	else if (len(title) > MEAL_LIMITS.title)
		errors.title = `Der Titel darf höchstens ${MEAL_LIMITS.title} Zeichen haben.`;

	// „www.chefkoch.de/…“ ohne Schema akzeptieren.
	if (sourceUrl && !/^[a-z][a-z0-9+.-]*:/i.test(sourceUrl)) sourceUrl = `https://${sourceUrl}`;
	if (sourceUrl && (!isWebUrl(sourceUrl) || len(sourceUrl) > MEAL_LIMITS.url)) {
		errors.sourceUrl = 'Bitte eine gültige Web-Adresse (https://…) eingeben.';
	}

	const ingredients = parseIngredients(ingredientsText);
	if (ingredients.length > MEAL_LIMITS.ingredients) {
		errors.ingredients = `Höchstens ${MEAL_LIMITS.ingredients} Zutaten.`;
	} else if (ingredients.some((i) => len(i.name) > MEAL_LIMITS.ingredientName)) {
		errors.ingredients = `Ein Zutatenname darf höchstens ${MEAL_LIMITS.ingredientName} Zeichen haben.`;
	} else if (ingredients.some((i) => i.note && len(i.note) > MEAL_LIMITS.ingredientNote)) {
		errors.ingredients = `Ein Zusatz darf höchstens ${MEAL_LIMITS.ingredientNote} Zeichen haben.`;
	}

	if (len(instructions) > MEAL_LIMITS.instructions) {
		errors.instructions = `Die Zubereitung darf höchstens ${MEAL_LIMITS.instructions} Zeichen haben.`;
	}

	const tags = splitTags(tagsText);
	if (tags.length > MEAL_LIMITS.tags) errors.tags = `Höchstens ${MEAL_LIMITS.tags} Tags.`;
	else if (tags.some((t) => len(t) > MEAL_LIMITS.tag))
		errors.tags = `Ein Tag darf höchstens ${MEAL_LIMITS.tag} Zeichen haben.`;

	const values: RecipeFields = {
		title,
		sourceUrl: sourceUrl || null,
		instructions: instructions || null,
		ingredients,
		tags
	};
	return {
		values,
		raw: { title, sourceUrl, ingredients: ingredientsText, instructions, tags: tagsText },
		errors
	};
}

/** Freitext für einen Plan-Tag (1–60 Zeichen). */
export function parsePlanText(form: FormData): { text: string; error?: string } {
	const text = formText(form, 'text');
	if (!text) return { text, error: 'Bitte etwas eingeben.' };
	if (len(text) > MEAL_LIMITS.planText)
		return { text, error: `Höchstens ${MEAL_LIMITS.planText} Zeichen.` };
	return { text };
}

/** Datum aus dem Formular, wenn gültig ("YYYY-MM-DD"). */
export function formDate(form: FormData, key: string): string | null {
	const v = formText(form, key);
	return isValidDate(v) ? v : null;
}
