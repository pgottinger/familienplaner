import { describe, expect, it } from 'vitest';
import { isSubjectColor, SUBJECT_COLORS, subjectColor, suggestColor } from './colors.ts';

/** Relative Leuchtdichte nach WCAG 2.1. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

describe('Fachfarben', () => {
	it('es sind zwölf Farben mit eindeutigen Schlüsseln', () => {
		expect(SUBJECT_COLORS).toHaveLength(12);
		expect(new Set(SUBJECT_COLORS.map((c) => c.key)).size).toBe(12);
	});

	it.each(SUBJECT_COLORS.map((c) => [c.key, c]))(
		'%s: Kürzel sind hell und dunkel mit mindestens 4.5:1 lesbar (T-81)',
		(_, c) => {
			expect(contrast(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
			expect(contrast(c.textDark, c.bgDark)).toBeGreaterThanOrEqual(4.5);
		}
	);

	it('nur Schlüssel der Palette sind gültig, nie CSS-Text', () => {
		expect(isSubjectColor('teal')).toBe(true);
		expect(isSubjectColor('red;background:url(x)')).toBe(false);
		expect(subjectColor('unbekannt').key).toBe('slate');
	});

	it('schlägt die erste freie Farbe vor, danach reihum', () => {
		expect(suggestColor([])).toBe('red');
		expect(suggestColor(['red', 'orange'])).toBe('amber');
		const all = SUBJECT_COLORS.map((c) => c.key);
		expect(suggestColor(all)).toBe('red');
		expect(suggestColor([...all, 'red'])).toBe('orange');
	});
});
