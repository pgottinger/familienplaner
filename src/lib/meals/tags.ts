/** Tags und Eingabegrenzen für Rezepte. Läuft auch im Browser. */
import { cleanText, nameKey } from '../shopping/text.ts';

export const MEAL_LIMITS = {
	title: 100,
	url: 500,
	ingredients: 60,
	ingredientName: 100,
	ingredientNote: 100,
	instructions: 20_000,
	tags: 15,
	tag: 30,
	planText: 60
} as const;

/** „vegetarisch, schnell, Vegetarisch“ → ['vegetarisch', 'schnell'] (ohne Doppelte). */
export function splitTags(text: string): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const part of text.split(',')) {
		const t = cleanText(part);
		if (!t || seen.has(nameKey(t))) continue;
		seen.add(nameKey(t));
		result.push(t);
	}
	return result;
}

/** Vorhandene Tags, die mit `prefix` beginnen (ohne bereits gewählte). */
export function suggestTags(all: string[], prefix: string, chosen: string[] = []): string[] {
	const p = nameKey(prefix);
	const taken = new Set(chosen.map(nameKey));
	return all.filter((t) => !taken.has(nameKey(t)) && (!p || nameKey(t).startsWith(p)));
}
