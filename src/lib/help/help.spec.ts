import { describe, expect, it } from 'vitest';
import { HELP_TOPICS, helpFor } from './topics.ts';

// Alle Seiten der App – neue Seiten brauchen ein Hilfethema (Issue #18).
// (Klammern im Glob wären Muster-Syntax, daher alle Seiten holen und filtern.)
const pages = Object.keys(import.meta.glob('/src/routes/**/+page.svelte')).filter((path) =>
	path.startsWith('/src/routes/(app)/')
);
const routeIds = pages.map((path) =>
	path.replace(/^\/src\/routes/, '').replace(/\/\+page\.svelte$/, '')
);

describe('Hilfe', () => {
	it('findet die Seiten', () => {
		expect(routeIds).toContain('/(app)');
		expect(routeIds).toContain('/(app)/einkauf/[id]');
	});

	it.each(routeIds)('hat ein Hilfethema für %s', (id) => {
		expect(helpFor(id)).not.toBeNull();
	});

	it('kennt keine Themen für Seiten, die es nicht gibt', () => {
		for (const id of Object.keys(HELP_TOPICS)) expect(routeIds).toContain(id);
	});

	it('zeigt am Familiengerät eine eigene Startseiten-Hilfe', () => {
		expect(helpFor('/(app)', true)?.key).toBe('kiosk');
		expect(helpFor('/(app)', false)?.key).toBe('start');
		expect(helpFor('/(app)/kalender', true)?.key).toBe('kalender');
	});

	it('liefert null ohne Route', () => {
		expect(helpFor(null)).toBeNull();
		expect(helpFor('/login')).toBeNull();
	});
});
