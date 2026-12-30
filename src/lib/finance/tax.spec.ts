import { describe, expect, it } from 'vitest';
import type { Category, PlanItem } from './plan.ts';
import {
	amountLabel,
	defaultTaxYear,
	periodInYear,
	periodLabel,
	taxAmount,
	taxGroups,
	taxYears
} from './tax.ts';

const YEAR = { from: '2026-01', to: '2026-12' };
const CATEGORIES: Category[] = [
	{ id: 'kids', name: 'Kinder', stage: 'other', position: 2 },
	{ id: 'house', name: 'Haus', stage: 'other', position: 1 }
];

let position = 0;
function item(name: string, cents: number, extra: Partial<PlanItem> = {}) {
	const kind = extra.kind ?? 'expense';
	return {
		id: name,
		kind,
		name,
		categoryId: 'kids',
		basis: 'month' as const,
		bookingDay: null,
		validFrom: null,
		validTo: null,
		endUncertain: false,
		position: position++,
		legs: [{ accountId: 'a', amountCents: kind === 'income' ? cents : -cents }],
		taxRelevant: true,
		...extra
	};
}

describe('periodInYear', () => {
	it('schneidet die Gültigkeit einer Version auf das Kalenderjahr zu', () => {
		expect(periodInYear({ validFrom: '2025-07', validTo: null }, 2026)).toEqual(YEAR);
		expect(periodInYear({ validFrom: '2026-07', validTo: '2027-06' }, 2026)).toEqual({
			from: '2026-07',
			to: '2026-12'
		});
		expect(periodInYear({ validFrom: '2026-07', validTo: '2027-06' }, 2027)).toEqual({
			from: '2027-01',
			to: '2027-06'
		});
	});

	it('gibt null, wenn die Version im Jahr nicht gilt', () => {
		expect(periodInYear({ validFrom: '2027-01', validTo: null }, 2026)).toBeNull();
		expect(periodInYear({ validFrom: '2025-01', validTo: '2025-12' }, 2026)).toBeNull();
	});
});

describe('Jahre einer Version', () => {
	it('reichen bis zum Ende der Version, ohne Nachfolger bis zum laufenden Jahr', () => {
		expect(taxYears({ validFrom: '2026-01', validTo: '2026-12' }, '2028-03')).toEqual([2026]);
		expect(taxYears({ validFrom: '2026-07', validTo: '2027-06' }, '2026-08')).toEqual([2026, 2027]);
		expect(taxYears({ validFrom: '2026-01', validTo: null }, '2028-03')).toEqual([
			2026, 2027, 2028
		]);
	});

	it('eine künftige Version ohne Nachfolger hat genau ihr erstes Jahr', () => {
		expect(taxYears({ validFrom: '2028-01', validTo: null }, '2026-12')).toEqual([2028]);
	});

	it('vorgewählt ist das letzte abgeschlossene Jahr, sonst das erste', () => {
		expect(defaultTaxYear([2026, 2027, 2028], '2028-03')).toBe(2027);
		expect(defaultTaxYear([2026, 2027], '2026-12')).toBe(2026);
	});
});

describe('taxAmount', () => {
	it('zählt Monatsbeträge nur in den gültigen Monaten', () => {
		const a = taxAmount(item('Hort', 120_00, { validFrom: '2026-05' }), YEAR)!;
		expect(a).toMatchObject({ months: 8, cents: 960_00 });
		expect(amountLabel(a)).toBe('8 × 120,00');
		expect(periodLabel(a.period)).toBe('05–12/2026');
	});

	it('zählt Jahresbeträge anteilig und rundet erst das Ergebnis', () => {
		const a = taxAmount(item('Ferien', 600_00, { basis: 'year', validTo: '2026-07' }), YEAR)!;
		expect(a).toMatchObject({ months: 7, cents: 350_00 });
		expect(amountLabel(a)).toBe('7/12 von 600,00');
		// 100,00 ÷ 12 = 8,33…; 12 gerundete Monatsanteile wären nur 99,96.
		const full = taxAmount(item('Wartung', 100_00, { basis: 'year' }), YEAR)!;
		expect(full.cents).toBe(100_00);
		expect(amountLabel(full)).toBe('100,00 im Jahr');
		expect(periodLabel(full.period)).toBe('ganzes Jahr');
	});

	it('nimmt bei einer Umbuchung den ganzen Abgang', () => {
		const transfer = item('Vorsorge', 0, {
			kind: 'transfer',
			legs: [
				{ accountId: 'a', amountCents: -50_00 },
				{ accountId: 'b', amountCents: 30_00 },
				{ accountId: 'c', amountCents: 20_00 }
			]
		});
		expect(taxAmount(transfer, YEAR)!.cents).toBe(600_00);
	});

	it('gibt null, wenn der Posten im Zeitraum nie gilt', () => {
		expect(taxAmount(item('Alt', 1, { validTo: '2025-12' }), YEAR)).toBeNull();
		expect(taxAmount(item('Neu', 1, { validFrom: '2027-01' }), YEAR)).toBeNull();
	});

	it('nennt einen einzelnen Monat ohne Spanne', () => {
		expect(periodLabel({ from: '2026-05', to: '2026-05' })).toBe('05/2026');
	});
});

describe('taxGroups', () => {
	it('gliedert nach Kategorien in der Reihenfolge des Plans und lässt Unmarkiertes weg', () => {
		const { groups, outside } = taxGroups(
			[
				item('Hort', 100_00),
				item('Verein', 10_00),
				{ ...item('Musik', 20_00), taxRelevant: false },
				item('Wartung', 310_00, { categoryId: 'house', basis: 'year' })
			],
			CATEGORIES,
			YEAR
		);
		expect(groups.map((g) => [g.name, g.rows.map((r) => r.item.name), g.sum])).toEqual([
			['Haus', ['Wartung'], 310_00],
			['Kinder', ['Hort', 'Verein'], 1320_00]
		]);
		expect(outside).toEqual([]);
	});

	it('trennt Einnahmen und Ausgaben derselben Kategorie', () => {
		const { groups } = taxGroups(
			[item('Hort', 100_00), item('Kindergeld', 250_00, { kind: 'income' })],
			CATEGORIES,
			YEAR
		);
		expect(groups.map((g) => [g.name, g.sum])).toEqual([
			['Kinder · Einnahmen', 3000_00],
			['Kinder · Ausgaben', 1200_00]
		]);
	});

	it('nennt markierte Posten, die im Zeitraum nicht gelten, getrennt', () => {
		const { groups, outside } = taxGroups(
			[item('Kita', 100_00, { validTo: '2025-07' })],
			CATEGORIES,
			YEAR
		);
		expect(groups).toEqual([]);
		expect(outside.map((i) => i.name)).toEqual(['Kita']);
	});
});
