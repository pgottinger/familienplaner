/**
 * Auswahl auf der Seite „Zutaten einkaufen“: Haken und Ziel-Liste je Zutat, Gruppen nach
 * Geschäft und die Zusammenfassung im Knopf. Reine Funktionen (Issue #72); eigene Haken und
 * umgestellte Listen bleiben bei Live-Updates erhalten.
 */

/** Was die Auswahl von einer Zutat braucht. */
export interface PickableNeed {
	key: string;
	/** Steht schon offen auf einer Liste (Name der Liste), sonst null. */
	onList: string | null;
	/** Meist im Vorrat (Salz, 1 EL Öl). */
	pantry: boolean;
	/** Offener Eintrag auf einer Liste (lässt sich nur noch verschieben), sonst null. */
	openItem: unknown;
	/** Vorgeschlagene Ziel-Liste (gemerktes Geschäft oder die Standardliste). */
	listId: string;
	/** Geschäft bekannt (nicht nur die Standardliste). */
	known: boolean;
}

/** Vorauswahl: nicht, was schon auf einer Liste steht oder meist im Vorrat ist. */
export function preselected(need: PickableNeed): boolean {
	return !need.onList && !need.pantry;
}

/** Je Zutat zuletzt gesehen: auf welcher Liste sie stand (für das Zurücksetzen der Haken). */
export type SeenLists = Record<string, string | null>;

/**
 * Haken nach neuen Daten: bekannte Zutaten behalten ihren Haken; neue Zutaten und solche,
 * die inzwischen auf einer Liste stehen (oder nicht mehr), bekommen die Vorauswahl.
 */
export function nextPicks(
	needs: readonly PickableNeed[],
	previous: Record<string, boolean>,
	seen: SeenLists
): { picked: Record<string, boolean>; seen: SeenLists } {
	const picked: Record<string, boolean> = {};
	for (const n of needs) {
		const known = n.key in seen && seen[n.key] === n.onList;
		picked[n.key] = known ? (previous[n.key] ?? preselected(n)) : preselected(n);
	}
	return { picked, seen: Object.fromEntries(needs.map((n) => [n.key, n.onList])) };
}

/** Ziel-Liste je Zutat nach neuen Daten: eigene Wahl bleibt, sonst der Vorschlag. */
export function nextTargets(
	needs: readonly PickableNeed[],
	previous: Record<string, string>
): Record<string, string> {
	return Object.fromEntries(needs.map((n) => [n.key, previous[n.key] ?? n.listId]));
}

/** Gewählte Ziel-Liste einer Zutat. */
export function targetOf(need: PickableNeed, chosen: Record<string, string>): string {
	return chosen[need.key] ?? need.listId;
}

export interface NeedGroup<N> {
	/** Listen-ID bzw. 'neu' für unbekannte Geschäfte. */
	key: string;
	title: string;
	hint: string;
	needs: N[];
}

/**
 * Zutaten, die noch auf keiner Liste stehen, nach Ziel-Liste gruppiert (Reihenfolge der
 * Listen); Zutaten mit unbekanntem Geschäft, deren Liste niemand umgestellt hat, zuletzt.
 * Leere Gruppen fallen weg.
 */
export function groupNeeds<N extends PickableNeed>(
	needs: readonly N[],
	lists: readonly { id: string; name: string }[],
	chosen: Record<string, string>,
	defaultListName: string
): NeedGroup<N>[] {
	const open = needs.filter((n) => !n.openItem);
	const isUnknown = (n: N) => !n.known && targetOf(n, chosen) === n.listId;
	return [
		...lists.map((list) => ({
			key: list.id,
			title: list.name,
			hint: '',
			needs: open.filter((n) => !isUnknown(n) && targetOf(n, chosen) === list.id)
		})),
		{
			key: 'neu',
			title: 'Geschäft noch unbekannt',
			hint: `Kommen auf „${defaultListName}“, wenn du nichts anderes wählst.`,
			needs: open.filter(isUnknown)
		}
	].filter((g) => g.needs.length > 0);
}

/** „Aldi 9 · Rewe 2“ – was der Knopf einträgt (nur angehakte Zutaten ohne offenen Eintrag). */
export function pickSummary(
	needs: readonly PickableNeed[],
	lists: readonly { id: string; name: string }[],
	picked: Record<string, boolean>,
	chosen: Record<string, string>
): string {
	const open = needs.filter((n) => !n.openItem);
	return lists
		.map((list) => ({
			name: list.name,
			count: open.filter((n) => picked[n.key] && targetOf(n, chosen) === list.id).length
		}))
		.filter((x) => x.count > 0)
		.map((x) => `${x.name} ${x.count}`)
		.join(' · ');
}

/** Anzahl der angehakten Zutaten ohne offenen Eintrag (Zahl im Knopf). */
export function countPicked(
	needs: readonly PickableNeed[],
	picked: Record<string, boolean>
): number {
	return needs.filter((n) => !n.openItem && picked[n.key]).length;
}
