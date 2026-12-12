/** Bewertung eines Gerichts (je Person). Läuft auch im Browser. */
export const RATINGS = ['gern', 'geht', 'nicht'] as const;
export type Rating = (typeof RATINGS)[number];

export const RATING_LABELS: Record<Rating, string> = {
	gern: 'Gern wieder',
	geht: 'Geht so',
	nicht: 'Nicht wieder'
};

export function parseRating(value: unknown): Rating | null {
	return typeof value === 'string' && (RATINGS as readonly string[]).includes(value)
		? (value as Rating)
		: null;
}
