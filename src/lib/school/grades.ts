/**
 * Noten (Issue #66, Nachtrag; je Fach seit #230) ohne Gewichtung und Schnitt. Erlaubt sind die
 * Noten 1 bis 6, wahlweise mit Tendenz („2+“, „2-“) oder als Zwischennote mit Komma („2,5“).
 * Läuft auch im Browser.
 */

const GRADE_RE = /^([1-6])(?:([+-])|,(\d{1,2}))?$/;

/**
 * Eingabe → normierte Note oder null. Leerzeichen fallen weg, Punkt wird Komma,
 * „–“ (Gedankenstrich) wird „-“. Über 6 (z. B. „6+“ ist erlaubt, „6,5“ nicht) gibt es nicht.
 */
export function normalizeGrade(value: string): string | null {
	const v = value.replace(/\s+/g, '').replace('.', ',').replace(/[–−]/g, '-');
	const m = GRADE_RE.exec(v);
	if (!m) return null;
	const [, base, sign, decimals] = m;
	if (sign) return sign === '-' && base === '6' ? null : `${base}${sign}`;
	if (decimals !== undefined) {
		if (base === '6' && Number(decimals) > 0) return null;
		const d = decimals.replace(/0+$/, '');
		return d ? `${base},${d}` : base;
	}
	return base;
}

/** Vergleichsschlüssel eines Fachnamens (ohne Groß-/Kleinschreibung). */
export const subjectKey = (name: string) => name.toLocaleLowerCase('de');

export interface SubjectGroup<T> {
	/** Schreibweise der ersten Note des Fachs. */
	name: string;
	grades: T[];
}

/**
 * Noten je Fach (Issue #230): Fächer alphabetisch, innerhalb eines Fachs bleibt die
 * Reihenfolge der Eingabe. Groß- und Kleinschreibung trennt keine Fächer.
 */
export function groupBySubject<T extends { subject: string }>(
	grades: readonly T[]
): SubjectGroup<T>[] {
	const groups = new Map<string, SubjectGroup<T>>();
	for (const g of grades) {
		const key = subjectKey(g.subject);
		const group = groups.get(key);
		if (group) group.grades.push(g);
		else groups.set(key, { name: g.subject, grades: [g] });
	}
	const collator = new Intl.Collator('de');
	return [...groups.values()].sort((a, b) => collator.compare(a.name, b.name));
}
