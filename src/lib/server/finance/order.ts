/**
 * Neue Position beim Ziehen (wie überall: einfügen, nicht tauschen): `id` vor `beforeId`
 * bzw. hinter `afterId` (beides leer = ans Ende). Liefert die zu schreibenden Positionen
 * oder null, wenn Eintrag oder Ziel nicht passen. Gleiche Positionen werden neu
 * durchnummeriert.
 */
export function reorderPositions(
	rows: { id: string; position: number }[],
	id: string,
	beforeId: string | null,
	afterId: string | null
): { id: string; position: number }[] | null {
	const all = [...rows].sort((a, b) => a.position - b.position);
	const item = all.find((r) => r.id === id);
	if (!item || beforeId === id || afterId === id) return null;
	const rest = all.filter((r) => r.id !== id);
	let index = rest.length;
	if (beforeId) index = rest.findIndex((r) => r.id === beforeId);
	else if (afterId) {
		const i = rest.findIndex((r) => r.id === afterId);
		index = i < 0 ? -1 : i + 1;
	}
	if (index < 0) return null;
	if (index === all.indexOf(item)) return [];
	const prev = rest[index - 1];
	const next = rest[index];
	const position =
		prev && next
			? (prev.position + next.position) / 2
			: prev
				? prev.position + 1
				: next.position - 1;
	if ((!prev || position > prev.position) && (!next || position < next.position)) {
		return [{ id, position }];
	}
	rest.splice(index, 0, item);
	return rest.map((r, i) => ({ id: r.id, position: i + 1 }));
}
