/**
 * Filter und Ansicht einer Liste in der Adresse mitnehmen: Der Weg Liste → Eintrag → zurück
 * behält sie (docs/ux-richtlinien.md, Bearbeiten).
 */
type ReadParams = Pick<URLSearchParams, 'getAll'>;

/** Wochenaufgaben: Woche und „Meine“. */
export const CHORE_FILTER = ['woche', 'meine'] as const;
/** Rezepte: Suche und Tags. */
export const RECIPE_FILTER = ['q', 'tag'] as const;

/** Nur die genannten Parameter als Query (`?…`); ohne Filter ein leerer Text. */
export function keepQuery(params: ReadParams, keys: readonly string[]): string {
	const parts = keys.flatMap((key) =>
		params.getAll(key).map((v) => (v ? `${key}=${encodeURIComponent(v)}` : key))
	);
	return parts.length ? `?${parts.join('&')}` : '';
}

/** Weiteren Parameter an eine Query hängen, z. B. `gespeichert`. */
export function addToQuery(query: string, part: string): string {
	return query ? `${query}&${part}` : `?${part}`;
}
