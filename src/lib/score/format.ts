/** Texte der Statistikseite „Familienwertung“ (Issue #72): reine Funktionen. */
import { addDays } from '../chores/periods.ts';

export type ScoreKind = 'chore' | 'todo' | 'shopping' | 'rating';

/** Reihenfolge der Bereiche in Aufzählungen. */
const KIND_ORDER: ScoreKind[] = ['chore', 'todo', 'shopping', 'rating'];

const NOUNS: Record<ScoreKind, [string, string]> = {
	chore: ['Aufgabe', 'Aufgaben'],
	todo: ['Todo', 'Todos'],
	shopping: ['Einkauf', 'Einkäufe'],
	rating: ['Bewertung', 'Bewertungen']
};

/** „1 Aufgabe“, „3 Einkäufe“. */
export function kindCount(n: number, kind: ScoreKind): string {
	return `${n} ${NOUNS[kind][n === 1 ? 0 : 1]}`;
}

/** „2 Aufgaben (1 übernommen) · 1 Einkauf“ – nur Bereiche mit Erledigungen. */
export function standingBreakdown(s: {
	counts: Record<ScoreKind, number>;
	takenOver: number;
}): string {
	return KIND_ORDER.filter((k) => s.counts[k] > 0)
		.map((k) =>
			k === 'chore' && s.takenOver > 0
				? `${kindCount(s.counts[k], k)} (${s.takenOver} übernommen)`
				: kindCount(s.counts[k], k)
		)
		.join(' · ');
}

/** Art einer Erledigung im Verlauf: „Aufgabe, übernommen“, „Einkauf, 12 Artikel“. */
export function feedDetail(f: {
	kind: ScoreKind;
	takenOver: boolean;
	count: number | null;
}): string {
	switch (f.kind) {
		case 'chore':
			return f.takenOver ? 'Aufgabe, übernommen' : 'Aufgabe';
		case 'todo':
			return 'Todo';
		case 'shopping':
			return `Einkauf, ${f.count ?? 0} Artikel`;
		case 'rating':
			return 'Gericht bewertet';
	}
}

/** Vergangene Wochen (neueste zuerst) bis zur ältesten mit Sieger; davor gab es keine Daten. */
export function weeksWithPoints<W extends { winners: readonly unknown[] }>(
	history: readonly W[]
): W[] {
	const last = history.findLastIndex((w) => w.winners.length > 0);
	return history.slice(0, last + 1);
}

/** Sonntag der Woche, die am Montag `monday` beginnt. */
export function sundayOf(monday: string): string {
	return addDays(monday, 6);
}

const dayMonth = new Intl.DateTimeFormat('de-DE', {
	day: 'numeric',
	month: 'numeric',
	timeZone: 'UTC'
});
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

/** Kurzer Wochenzeitraum: „28.12.–3.1.“. */
export function weekRangeShort(monday: string): string {
	return `${dayMonth.format(utc(monday))}–${dayMonth.format(utc(sundayOf(monday)))}`;
}
