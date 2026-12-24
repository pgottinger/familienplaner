/**
 * Feste Palette der Fachfarben (Issue #66, U-4): zwölf Pastelltöne mit dunkler Abstufung.
 * Gespeichert wird nur der Schlüssel; die Farbe landet in `style`, deshalb nie freier Text.
 * Text auf `bg` bzw. `bgDark` ist `text` bzw. `textDark` (Kontrast ≥ 4.5:1, siehe Test).
 */

export interface SubjectColor {
	key: string;
	label: string;
	/** Hintergrund im hellen Modus (Tailwind-Stufe 200). */
	bg: string;
	/** Schrift im hellen Modus (Stufe 900). */
	text: string;
	/** Hintergrund im dunklen Modus (Stufe 800). */
	bgDark: string;
	/** Schrift im dunklen Modus (Stufe 100). */
	textDark: string;
}

export const SUBJECT_COLORS: readonly SubjectColor[] = [
	{
		key: 'red',
		label: 'Rot',
		bg: '#fecaca',
		text: '#7f1d1d',
		bgDark: '#991b1b',
		textDark: '#fee2e2'
	},
	{
		key: 'orange',
		label: 'Orange',
		bg: '#fed7aa',
		text: '#7c2d12',
		bgDark: '#9a3412',
		textDark: '#ffedd5'
	},
	{
		key: 'amber',
		label: 'Bernstein',
		bg: '#fde68a',
		text: '#78350f',
		bgDark: '#92400e',
		textDark: '#fef3c7'
	},
	{
		key: 'lime',
		label: 'Hellgrün',
		bg: '#d9f99d',
		text: '#365314',
		bgDark: '#3f6212',
		textDark: '#ecfccb'
	},
	{
		key: 'green',
		label: 'Grün',
		bg: '#bbf7d0',
		text: '#14532d',
		bgDark: '#166534',
		textDark: '#dcfce7'
	},
	{
		key: 'teal',
		label: 'Türkis',
		bg: '#99f6e4',
		text: '#134e4a',
		bgDark: '#115e59',
		textDark: '#ccfbf1'
	},
	{
		key: 'sky',
		label: 'Himmelblau',
		bg: '#bae6fd',
		text: '#0c4a6e',
		bgDark: '#075985',
		textDark: '#e0f2fe'
	},
	{
		key: 'blue',
		label: 'Blau',
		bg: '#bfdbfe',
		text: '#1e3a8a',
		bgDark: '#1e40af',
		textDark: '#dbeafe'
	},
	{
		key: 'violet',
		label: 'Violett',
		bg: '#ddd6fe',
		text: '#4c1d95',
		bgDark: '#5b21b6',
		textDark: '#ede9fe'
	},
	{
		key: 'pink',
		label: 'Pink',
		bg: '#fbcfe8',
		text: '#831843',
		bgDark: '#9d174d',
		textDark: '#fce7f3'
	},
	{
		key: 'stone',
		label: 'Braun',
		bg: '#e7e5e4',
		text: '#292524',
		bgDark: '#44403c',
		textDark: '#f5f5f4'
	},
	{
		key: 'slate',
		label: 'Grau',
		bg: '#e2e8f0',
		text: '#0f172a',
		bgDark: '#334155',
		textDark: '#f1f5f9'
	}
];

const BY_KEY = new Map(SUBJECT_COLORS.map((c) => [c.key, c]));

export function isSubjectColor(key: string): boolean {
	return BY_KEY.has(key);
}

/** Farbe zum Schlüssel; Unbekanntes (alte Daten) wird grau. */
export function subjectColor(key: string): SubjectColor {
	return BY_KEY.get(key) ?? SUBJECT_COLORS[SUBJECT_COLORS.length - 1];
}

/** Vorschlag für ein neues Fach: die erste noch nicht benutzte Farbe, sonst reihum. */
export function suggestColor(used: readonly string[]): string {
	const set = new Set(used);
	const free = SUBJECT_COLORS.find((c) => !set.has(c.key));
	return (free ?? SUBJECT_COLORS[used.length % SUBJECT_COLORS.length]).key;
}
