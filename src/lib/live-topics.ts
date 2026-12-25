/** Bereiche, für die Änderungen live an alle offenen Geräte gemeldet werden. */
export const LIVE_TOPICS = [
	'todos',
	'shopping',
	'calendar',
	'meals',
	'chores',
	'finance',
	'school',
	/** Personen angelegt, geändert oder gelöscht; `live()` hört immer mit und lädt dann alles neu. */
	'persons'
] as const;

/** Bereiche, deren Meldungen nur Eltern bekommen (Issue #114); der SSE-Endpunkt filtert sie. */
export const PARENT_ONLY_TOPICS: readonly string[] = ['finance'];

export type LiveTopic = (typeof LIVE_TOPICS)[number];
