/** Fächer des Stundenplans (Issue #66): Vorschläge für Kürzel. Läuft auch im Browser. */

export const KUERZEL_MAX = 4;

function cap(s: string): string {
	return s.charAt(0).toLocaleUpperCase('de') + s.slice(1).toLocaleLowerCase('de');
}

/**
 * Kürzel-Vorschlag aus dem Namen, der noch nicht vergeben ist (ohne Groß-/Kleinschreibung):
 * „Mathe“ → „M“, bei Konflikt „Ma“, „Mat“ …; aus mehreren Wörtern die Anfangsbuchstaben
 * („Bildende Kunst“ → „BK“). Ohne Buchstaben bzw. wenn alles vergeben ist: leer.
 */
export function suggestKuerzel(name: string, taken: readonly string[]): string {
	const used = new Set(taken.map((t) => t.toLocaleLowerCase('de')));
	const words = name
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean)
		.map((w) => w.toLocaleLowerCase('de'));
	if (words.length === 0) return '';
	const candidates: string[] = [];
	if (words.length > 1) {
		candidates.push(
			words
				.slice(0, KUERZEL_MAX)
				.map((w) => w.charAt(0).toLocaleUpperCase('de'))
				.join('')
		);
	}
	const first = words[0];
	for (let n = 1; n <= Math.min(KUERZEL_MAX, first.length); n++)
		candidates.push(cap(first.slice(0, n)));
	return candidates.find((c) => !used.has(c.toLocaleLowerCase('de'))) ?? '';
}
