/** Farben für Termine: Personenfarben als Tönung bzw. Verlauf (gemeinsame Termine). */

/** Person, wie der Kalender sie für Spalten und Farben braucht. */
export interface CalendarPerson {
	id: string;
	name: string;
	kuerzel: string;
	farbe: string;
}

/** Farbe der Spalte „Familie“ (teal-600). */
export const FAMILY_COLOR = '#0d9488';

/** Halbtransparente Tönung, funktioniert auf hellem und dunklem Grund. */
export function tint(color: string, percent: number): string {
	return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

/** Hintergrund eines Termins: Tönung, bei mehreren Personen ein Verlauf durch alle Farben. */
export function eventBackground(
	colors: readonly string[],
	percent = 20,
	direction = 'to right'
): string {
	if (colors.length === 0) return tint(FAMILY_COLOR, percent);
	if (colors.length === 1) return tint(colors[0], percent);
	return `linear-gradient(${direction}, ${colors.map((c) => tint(c, percent)).join(', ')})`;
}

/** Farbstreifen mit harten Übergängen (gleiche Anteile je Person), z. B. für den linken Rand. */
export function stripe(colors: readonly string[], direction = 'to bottom'): string {
	if (colors.length === 0) return FAMILY_COLOR;
	if (colors.length === 1) return colors[0];
	const step = 100 / colors.length;
	const stops = colors.map(
		(c, i) => `${c} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`
	);
	return `linear-gradient(${direction}, ${stops.join(', ')})`;
}

/** Farben der zugeordneten Personen in Spaltenreihenfolge. */
export function colorsFor(
	personIds: readonly string[],
	persons: readonly CalendarPerson[]
): string[] {
	const set = new Set(personIds);
	return persons.filter((p) => set.has(p.id)).map((p) => p.farbe);
}

/** Farben eines Termins: die der zugeordneten Personen, ohne Zuordnung die der Familie. */
export function eventColors(
	personIds: readonly string[],
	persons: readonly CalendarPerson[]
): string[] {
	const colors = colorsFor(personIds, persons);
	return colors.length ? colors : [FAMILY_COLOR];
}
