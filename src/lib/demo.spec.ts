import { describe, expect, it } from 'vitest';
import { demoRoute } from './demo.ts';

describe('Seiten in der Demo', () => {
	it('sperrt Status, Google-Zugang und Familiengeräte samt Unterseiten', () => {
		expect(demoRoute('/(app)/einstellungen/status')).toBe('blocked');
		expect(demoRoute('/(app)/einstellungen/kalender')).toBe('blocked');
		expect(demoRoute('/(app)/einstellungen/geraete/[id]')).toBe('blocked');
		expect(demoRoute('/api/push')).toBe('blocked');
	});

	it('kennt kein An- und Abmelden', () => {
		for (const id of ['/login', '/logout', '/einrichtung', '/geraet/abmelden'])
			expect(demoRoute(id)).toBe('real-only');
	});

	it('lässt alles andere zu', () => {
		for (const id of [null, '/(app)', '/(app)/einstellungen', '/(app)/kalender', '/demo'])
			expect(demoRoute(id)).toBe('ok');
	});
});
