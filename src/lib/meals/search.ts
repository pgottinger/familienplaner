/** Rezeptsuche – läuft auf dem Server (ohne JavaScript) und im Browser (beim Tippen). */
import { nameKey } from '../shopping/text.ts';

export interface SearchableRecipe {
	title: string;
	tags: string[];
	ingredientNames: string[];
}

/**
 * Suche: jedes Wort der Anfrage muss in Titel, einer Zutat oder einem Tag
 * vorkommen (Groß-/Kleinschreibung egal). Tag-Filter: Rezept hat alle Tags.
 */
export function filterRecipes<T extends SearchableRecipe>(
	recipes: T[],
	query: string,
	tags: string[] = []
): T[] {
	const words = nameKey(query).split(' ').filter(Boolean);
	const wanted = tags.map(nameKey);
	return recipes.filter((r) => {
		const recipeTags = r.tags.map(nameKey);
		if (!wanted.every((t) => recipeTags.includes(t))) return false;
		if (!words.length) return true;
		const haystack = [r.title, ...r.tags, ...r.ingredientNames].map(nameKey).join('\n');
		return words.every((w) => haystack.includes(w));
	});
}
