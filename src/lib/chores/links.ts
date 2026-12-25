/** Query der Wochenaufgaben: Woche und Filter „Meine“ bleiben erhalten (Issue #72). */

/** Query der Seite; die aktuelle Woche und „Alle“ fehlen in der URL. */
export function weekQuery(monday: string, currentMonday: string, onlyMine: boolean): string {
	const parts = [monday !== currentMonday ? `woche=${monday}` : '', onlyMine ? 'meine' : ''].filter(
		Boolean
	);
	return parts.length ? `?${parts.join('&')}` : '';
}

/** Action-URL, die die Query behält (auch ohne JavaScript). */
export function actionUrl(query: string, name: string): string {
	return query ? `${query}&/${name}` : `?/${name}`;
}
