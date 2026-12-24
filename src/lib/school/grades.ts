/**
 * Noten (Issue #66, Nachtrag): einfache Liste ohne Gewichtung und Schnitt. Erlaubt sind die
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
