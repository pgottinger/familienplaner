import { describe, expect, it } from 'vitest';
import {
	aggregateIngredients,
	formatAmount,
	formatIngredientLine,
	formatQuantity,
	parseIngredientLine,
	parseIngredients,
	type PlannedIngredient
} from './ingredients.ts';
import { splitSteps } from './steps.ts';

describe('parseIngredientLine', () => {
	it.each([
		['500 g Hackfleisch', { name: 'Hackfleisch', amount: 500, unit: 'g', note: null }],
		['500g Hackfleisch', { name: 'Hackfleisch', amount: 500, unit: 'g', note: null }],
		['2 Zwiebeln, gewürfelt', { name: 'Zwiebeln', amount: 2, unit: null, note: 'gewürfelt' }],
		['1 ½ TL Salz', { name: 'Salz', amount: 1.5, unit: 'TL', note: null }],
		['1 1/2 l Milch', { name: 'Milch', amount: 1.5, unit: 'l', note: null }],
		['1/2 l Milch', { name: 'Milch', amount: 0.5, unit: 'l', note: null }],
		['1,5 kg Kartoffeln', { name: 'Kartoffeln', amount: 1.5, unit: 'kg', note: null }],
		['2-3 Möhren', { name: 'Möhren', amount: 3, unit: null, note: null }],
		['ca. 200 g Feta (gewürfelt)', { name: 'Feta', amount: 200, unit: 'g', note: 'gewürfelt' }],
		['2 Dosen Tomaten', { name: 'Tomaten', amount: 2, unit: 'Dose', note: null }],
		['1 EL. Olivenöl', { name: 'Olivenöl', amount: 1, unit: 'EL', note: null }],
		['Prise Salz', { name: 'Salz', amount: 1, unit: 'Prise', note: null }],
		['3 Stück Paprika', { name: 'Paprika', amount: 3, unit: null, note: null }],
		['- Pfeffer', { name: 'Pfeffer', amount: null, unit: null, note: null }],
		['Olivenöl zum Braten', { name: 'Olivenöl zum Braten', amount: null, unit: null, note: null }],
		['1 Bund', { name: 'Bund', amount: 1, unit: null, note: null }]
	])('%s', (line, expected) => {
		expect(parseIngredientLine(line)).toEqual(expected);
	});

	it('ignoriert leere Zeilen und Zwischenüberschriften', () => {
		expect(parseIngredientLine('   ')).toBeNull();
		expect(parseIngredientLine('Für die Soße:')).toBeNull();
		expect(parseIngredients('1 Ei\n\nFür den Teig:\n200 g Mehl')).toHaveLength(2);
	});
});

describe('Formatierung', () => {
	it('formatAmount', () => {
		expect(formatAmount(0.5)).toBe('½');
		expect(formatAmount(1.5)).toBe('1½');
		expect(formatAmount(2)).toBe('2');
		expect(formatAmount(0.4)).toBe('0,4');
		expect(formatAmount(1 / 3)).toBe('⅓');
	});

	it('formatQuantity mit Plural', () => {
		expect(formatQuantity(2, 'Dose')).toBe('2 Dosen');
		expect(formatQuantity(1, 'Dose')).toBe('1 Dose');
		expect(formatQuantity(3, null)).toBe('3');
		expect(formatQuantity(null, null)).toBe('');
	});

	it('Zeile hin und zurück', () => {
		for (const line of ['500 g Hackfleisch', '2 Dosen Tomaten', '1½ TL Salz', 'Pfeffer']) {
			expect(formatIngredientLine(parseIngredientLine(line)!)).toBe(line);
		}
		expect(formatIngredientLine(parseIngredientLine('2 Zwiebeln (rot), gewürfelt')!)).toBe(
			'2 Zwiebeln, gewürfelt, rot'
		);
	});
});

describe('aggregateIngredients', () => {
	const use = (
		line: string,
		recipeTitle: string,
		date: string,
		articleId: string | null = null
	): PlannedIngredient => ({ ...parseIngredientLine(line)!, articleId, recipeTitle, date });

	it('addiert gleiche Artikel und passende Einheiten', () => {
		const result = aggregateIngredients([
			use('500 g Hackfleisch', 'Lasagne', '2026-12-14', 'hack'),
			use('2 Zwiebeln', 'Lasagne', '2026-12-14', 'zwiebel'),
			use('400 g Hackfleisch', 'Chili', '2026-12-16', 'hack'),
			use('1 Zwiebel', 'Chili', '2026-12-16', 'zwiebel'),
			use('1 kg Hackfleisch', 'Frikadellen', '2026-12-18', 'hack')
		]);
		expect(result.map((r) => [r.name, r.quantity])).toEqual([
			['Hackfleisch', '1,9 kg'],
			['Zwiebeln', '3']
		]);
		expect(result[0].uses.map((u) => u.title)).toEqual(['Lasagne', 'Chili', 'Frikadellen']);
	});

	it('hängt unpassende Einheiten an, Mengenlose zählen nicht', () => {
		const result = aggregateIngredients([
			use('1 Dose Tomaten', 'A', '2026-12-14', 't'),
			use('400 g Tomaten', 'B', '2026-12-15', 't'),
			use('Salz', 'A', '2026-12-14', 's'),
			use('1 Prise Salz', 'B', '2026-12-15', 's'),
			use('Pfeffer', 'A', '2026-12-14', 'p')
		]);
		expect(result.map((r) => r.quantity)).toEqual(['1 Dose + 400 g', '1 Prise', null]);
		expect(result.map((r) => r.pantry)).toEqual([false, true, true]);
	});

	it('ohne Artikel nach Namen zusammenfassen', () => {
		const result = aggregateIngredients([
			use('1 l Milch', 'A', '2026-12-14'),
			use('250 ml milch', 'B', '2026-12-15')
		]);
		expect(result).toHaveLength(1);
		expect(result[0].quantity).toBe('1¼ l');
	});
});

describe('splitSteps', () => {
	it('Absätze oder Zeilen, Nummern werden entfernt', () => {
		expect(splitSteps('1. Zwiebeln schneiden\n2) Anbraten\nSchritt 3: Servieren')).toEqual([
			'Zwiebeln schneiden',
			'Anbraten',
			'Servieren'
		]);
		expect(splitSteps('Zwiebeln schneiden\nund anbraten.\n\nServieren.')).toEqual([
			'Zwiebeln schneiden\nund anbraten.',
			'Servieren.'
		]);
		expect(splitSteps(null)).toEqual([]);
		expect(splitSteps('Bei 200 °C backen.')).toEqual(['Bei 200 °C backen.']);
		expect(splitSteps('1.5 kg Mehl sieben')).toEqual(['1.5 kg Mehl sieben']);
	});
});
