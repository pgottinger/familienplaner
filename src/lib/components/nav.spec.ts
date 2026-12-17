import { describe, expect, it } from 'vitest';
import { MAX_TABS, splitTabs, titleFor, visibleNavItems } from './nav.ts';

const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe('Hauptmenü', () => {
	it('zeigt Einstellungen nur Admins', () => {
		expect(labels(visibleNavItems(false))).not.toContain('Einstellungen');
		expect(labels(visibleNavItems(true)).at(-1)).toBe('Einstellungen');
	});

	it('zeigt am Handy sechs Punkte und den Rest unter „Mehr“', () => {
		expect(MAX_TABS).toBe(6);
		const family = splitTabs(visibleNavItems(false));
		expect(labels(family.tabs)).toEqual([
			'Start',
			'Kalender',
			'Todos',
			'Einkauf',
			'Essen',
			'Aufgaben'
		]);
		expect(labels(family.more)).toEqual(['Statistik']);

		const admin = splitTabs(visibleNavItems(true));
		expect(admin.tabs).toHaveLength(6);
		expect(labels(admin.more)).toEqual(['Statistik', 'Einstellungen']);
	});

	it('braucht bei höchstens sechs Punkten kein „Mehr“', () => {
		const six = visibleNavItems(false).slice(0, 6);
		expect(splitTabs(six)).toEqual({ tabs: six, more: [] });
	});
});

describe('Seitentitel', () => {
	it('benennt Einstellungen, Unterseiten und das eigene Konto', () => {
		expect(titleFor('/einstellungen')).toBe('Einstellungen');
		expect(titleFor('/einstellungen/kalender')).toBe('Einstellungen');
		expect(titleFor('/konto')).toBe('Mein Konto');
		expect(titleFor('/kontoauszug')).toBe('Familienplaner');
		expect(titleFor('/')).toBe('Familienplaner');
	});
});
