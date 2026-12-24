/** Zufallsauswahl im Essensplan (Browser). */

/**
 * Rückfrage vor „Freie Tage zufällig füllen“ – der Knopf wird leicht aus Versehen
 * getroffen (Issue #113).
 */
export function fillConfirmText(freeCount: number, tags: readonly string[]): string {
	const days = freeCount === 1 ? '1 freien Tag' : `${freeCount} freie Tage`;
	const filter = tags.length > 0 ? ` (nur ${tags.join(' + ')})` : '';
	return `${days} zufällig mit Gerichten füllen${filter}?`;
}
