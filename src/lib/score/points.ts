/**
 * Punkte der Familienwertung je Erledigung. Liegt außerhalb von `server/`, weil auch
 * die Hilfe (Statistik → Wertung) die Regeln anzeigt.
 */
export const POINTS = {
	chore: 10,
	/** Zusätzlich, wenn man eine Aufgabe übernommen und dann erledigt hat. */
	takenOver: 5,
	todo: 3,
	/** Pro abgeschlossenem Einkauf (nicht pro Artikel). */
	shopping: 10,
	rating: 1
} as const;
