import { describe, expect, it } from 'vitest';
import { MAX_TABS, splitTabs, titleFor, visibleNavItems } from './nav.ts';

const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe('Hauptmenü', () => {
	const child = { isAdmin: false, role: 'child' } as const;
	const parent = { isAdmin: false, role: 'parent' } as const;
	const admin = { isAdmin: true, role: 'parent' } as const;

	it('zeigt Einstellungen nur Admins', () => {
		expect(labels(visibleNavItems(child))).not.toContain('Einstellungen');
		expect(labels(visibleNavItems(parent))).not.toContain('Einstellungen');
		expect(labels(visibleNavItems(admin)).at(-1)).toBe('Einstellungen');
	});

	it('zeigt Finanzen nur Eltern, nie Kindern und nie am Familiengerät (#114)', () => {
		expect(labels(visibleNavItems(child))).not.toContain('Finanzen');
		expect(labels(visibleNavItems(null))).not.toContain('Finanzen');
		expect(labels(visibleNavItems(null))).not.toContain('Einstellungen');
		expect(labels(visibleNavItems(parent))).toContain('Finanzen');
		// Persönlich am Familiengerät angemeldet (#94): keine Finanzen, Einstellungen bleiben.
		expect(labels(visibleNavItems(admin, true))).not.toContain('Finanzen');
		expect(labels(visibleNavItems(admin, true))).toContain('Einstellungen');
		expect(labels(visibleNavItems(admin)).slice(-5)).toEqual([
			'Schule',
			'Sparen',
			'Finanzen',
			'Statistik',
			'Einstellungen'
		]);
	});

	it('zeigt am Handy sechs Punkte und den Rest unter „Mehr“', () => {
		expect(MAX_TABS).toBe(6);
		const family = splitTabs(visibleNavItems(child));
		expect(labels(family.tabs)).toEqual([
			'Start',
			'Kalender',
			'Todos',
			'Einkauf',
			'Essen',
			'Aufgaben'
		]);
		expect(labels(family.more)).toEqual(['Schule', 'Sparen', 'Statistik']);

		expect(labels(splitTabs(visibleNavItems(parent)).more)).toEqual([
			'Schule',
			'Sparen',
			'Finanzen',
			'Statistik'
		]);

		const adminTabs = splitTabs(visibleNavItems(admin));
		expect(adminTabs.tabs).toHaveLength(6);
		expect(labels(adminTabs.more)).toEqual([
			'Schule',
			'Sparen',
			'Finanzen',
			'Statistik',
			'Einstellungen'
		]);
	});

	it('stellt Statistik und Einstellungen immer an den Schluss', () => {
		expect(labels(visibleNavItems(admin)).slice(-2)).toEqual(['Statistik', 'Einstellungen']);
		expect(labels(visibleNavItems(parent)).at(-1)).toBe('Statistik');
		expect(labels(visibleNavItems(child)).at(-1)).toBe('Statistik');
		expect(labels(visibleNavItems(null)).at(-1)).toBe('Statistik');
	});

	it('zeigt „Schule“ allen, auch am Familiengerät (#66)', () => {
		expect(labels(visibleNavItems(child))).toContain('Schule');
		expect(labels(visibleNavItems(null))).toContain('Schule');
	});

	it('zeigt „Sparen“ allen, auch am Familiengerät (#157)', () => {
		expect(labels(visibleNavItems(child))).toContain('Sparen');
		expect(labels(visibleNavItems(null))).toContain('Sparen');
	});

	it('braucht bei höchstens sechs Punkten kein „Mehr“', () => {
		const six = visibleNavItems(child).slice(0, 6);
		expect(splitTabs(six)).toEqual({ tabs: six, more: [] });
	});
});

describe('Seitentitel', () => {
	it('benennt Einstellungen, Unterseiten und das eigene Konto', () => {
		expect(titleFor('/einstellungen')).toBe('Einstellungen');
		expect(titleFor('/einstellungen/kalender')).toBe('Einstellungen');
		expect(titleFor('/finanzen')).toBe('Finanzen');
		expect(titleFor('/konto')).toBe('Mein Konto');
		expect(titleFor('/schule/noten')).toBe('Schule');
		expect(titleFor('/sparen/buchung')).toBe('Sparen');
		expect(titleFor('/kontoauszug')).toBe('Familienplaner');
		expect(titleFor('/')).toBe('Familienplaner');
	});
});
