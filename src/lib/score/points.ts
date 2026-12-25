/**
 * Punkte der Familienwertung je Erledigung. Liegt außerhalb von `server/`, weil auch
 * die Hilfe (Statistik → Wertung) die Regeln anzeigt.
 */
/** Arten erledigter Dinge im Protokoll (`activity.kind`). */
export const ACTIVITY_KINDS = ['chore', 'todo', 'shopping', 'rating'] as const;

export const POINTS = {
	/** Wochenaufgabe: Standard für neue Aufgaben; je Aufgabe einstellbar (Issue #81). */
	chore: 10,
	/** Zusätzlich, wenn man eine Aufgabe übernommen und dann erledigt hat. */
	takenOver: 5,
	todo: 3,
	/** Pro abgeschlossenem Einkauf (nicht pro Artikel). */
	shopping: 10,
	rating: 1
} as const;

/** Erlaubte Punkte je Wochenaufgabe (ganze Zahlen). */
export const CHORE_POINTS_MIN = 1;
export const CHORE_POINTS_MAX = 50;
