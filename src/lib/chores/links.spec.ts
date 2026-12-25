import { describe, expect, it } from 'vitest';
import { actionUrl, weekQuery } from './links.ts';

// Aktuelle Woche: Montag, 21.12.2026.
const CURRENT = '2026-12-21';

describe('weekQuery', () => {
	it('lässt die aktuelle Woche und „Alle“ weg', () => {
		expect(weekQuery(CURRENT, CURRENT, false)).toBe('');
	});

	it('behält eine andere Woche und den Filter „Meine“', () => {
		expect(weekQuery('2026-12-28', CURRENT, true)).toBe('?woche=2026-12-28&meine');
		expect(weekQuery(CURRENT, CURRENT, true)).toBe('?meine');
		expect(weekQuery('2026-12-14', CURRENT, false)).toBe('?woche=2026-12-14');
	});
});

describe('actionUrl', () => {
	it('hängt die Action an die Query an', () => {
		expect(actionUrl('?woche=2026-12-28&meine', 'done')).toBe('?woche=2026-12-28&meine&/done');
	});

	it('kommt ohne Query mit der Action allein aus', () => {
		expect(actionUrl('', 'take')).toBe('?/take');
	});
});
