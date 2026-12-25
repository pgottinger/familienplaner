/**
 * Reihenfolge ändern ohne Ziehen: Pfeil-Knöpfe hoch/runter ohne JavaScript und die Nachbarn,
 * zwischen die ein verschobener Eintrag gespeichert wird (`beforeId`/`afterId`, Issue #72).
 */

/** `ids` mit dem Eintrag von Stelle `from` an Stelle `to`; außerhalb der Liste unverändert. */
export function moveId(ids: readonly string[], from: number, to: number): string[] {
	const order = [...ids];
	if (to < 0 || to >= order.length) return order;
	order.splice(to, 0, ...order.splice(from, 1));
	return order;
}

/**
 * Nachbarn der Stelle `at` in der neuen Reihenfolge: `beforeId` folgt (der Eintrag kommt
 * davor), `afterId` geht voraus; '' am Ende bzw. Anfang.
 */
export function neighboursAt(
	order: readonly string[],
	at: number
): { beforeId: string; afterId: string } {
	return { beforeId: order[at + 1] ?? '', afterId: order[at - 1] ?? '' };
}
