/**
 * Zubereitung in Schritte teilen: Sind Absätze durch Leerzeilen getrennt, ist
 * jeder Absatz ein Schritt, sonst jede Zeile. Vorhandene Nummern („1.“, „2)“,
 * „Schritt 3:“) werden entfernt, weil die Anzeige selbst nummeriert.
 */
export function splitSteps(text: string | null): string[] {
	if (!text?.trim()) return [];
	const normalized = text.replace(/\r\n?/g, '\n').trim();
	const parts = /\n\s*\n/.test(normalized) ? normalized.split(/\n\s*\n/) : normalized.split('\n');
	return parts
		.map((p) =>
			p
				.trim()
				.replace(/^(?:schritt\s*)?\d+\s*[.):](?=\s|$)\s*/i, '')
				.trim()
		)
		.filter(Boolean);
}
