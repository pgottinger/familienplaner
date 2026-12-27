import { describe, expect, it } from 'vitest';
import { addToQuery, CHORE_FILTER, keepQuery, RECIPE_FILTER } from './keep-query.ts';

describe('keepQuery', () => {
	it('behält Suche und alle Tags der Rezepte', () => {
		const params = new URLSearchParams('q=Käse %26 Ei&tag=Ofen&tag=süß');
		const query = keepQuery(params, RECIPE_FILTER);
		expect(query).toBe('?q=K%C3%A4se%20%26%20Ei&tag=Ofen&tag=s%C3%BC%C3%9F');
		expect(new URLSearchParams(query).get('q')).toBe('Käse & Ei');
	});

	it('behält Woche und „Meine“ der Wochenaufgaben', () => {
		expect(keepQuery(new URLSearchParams('woche=2026-12-14&meine'), CHORE_FILTER)).toBe(
			'?woche=2026-12-14&meine'
		);
	});

	it('lässt alles andere draußen', () => {
		expect(keepQuery(new URLSearchParams('gespeichert&/save='), RECIPE_FILTER)).toBe('');
	});
});

describe('addToQuery', () => {
	it('hängt an eine vorhandene Query an oder beginnt eine neue', () => {
		expect(addToQuery('?tag=Ofen', 'gespeichert')).toBe('?tag=Ofen&gespeichert');
		expect(addToQuery('', 'gespeichert')).toBe('?gespeichert');
	});
});
