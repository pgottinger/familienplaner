import { describe, expect, it } from 'vitest';
import { SECOND_LAST_DAY } from './booking-day.ts';
import { planFixture, toPlanItem, type FixtureItem } from './fixture.ts';
import {
	bookingDate,
	cycle,
	liquidity,
	isStaleStart,
	pickStartBalance,
	startFromBalance,
	type LiquidityInput
} from './liquidity.ts';
import { cascade } from './plan.ts';

const fx = planFixture();
const base: LiquidityInput = {
	items: fx.items,
	accountId: 'main',
	month: '2026-12',
	startDay: 28,
	startCents: 120000,
	bufferCents: 100000
};

const item = (o: Partial<FixtureItem> & Pick<FixtureItem, 'legs'>, i = 0) =>
	toPlanItem({ kind: 'expense', name: `P${i}`, category: 'misc', ...o }, i);

describe('Liquiditätsverlauf (US-22)', () => {
	const result = liquidity(base);

	it('T-260: Zyklus 28.11.–27.12.2026 mit den Ständen der Tabelle', () => {
		expect([result.start, result.end]).toEqual(['2026-11-28', '2026-12-27']);
		expect(result.days.map((d) => [d.date, d.balance])).toEqual([
			['2026-11-28', 462000],
			['2026-12-01', 89000],
			['2026-12-05', 140800],
			['2026-12-10', 65800],
			['2026-12-15', 228300],
			['2026-12-20', 221300],
			['2026-12-25', 217500]
		]);
		expect(result.undated).toBeNull();
	});

	it('T-261: Endstand − Startstand = Netto des Hauptkontos aus der Kaskade', () => {
		const free = cascade(fx.items, fx.categories, 'main', '2026-12')!.free;
		expect(result.endCents - result.startCents).toBe(free);
	});

	it('T-262: tiefster Stand 658,00 am 10.12.; unter dem Puffer der 1. und 10.; nie unter 0', () => {
		expect([result.min, result.minDate]).toEqual([65800, '2026-12-10']);
		expect(result.days.filter((d) => d.belowBuffer).map((d) => d.date)).toEqual([
			'2026-12-01',
			'2026-12-10'
		]);
		expect(result.days.some((d) => d.belowZero)).toBe(false);
	});

	it('T-263: am selben Tag erst Eingänge, dann Abgänge', () => {
		const day15 = result.days.find((d) => d.date === '2026-12-15')!;
		expect(day15.bookings.map((b) => b.cents)).toEqual([215000, -40000, -7500, -5000]);
	});

	it('jeder Buchungstag hat die Summe seiner Buchungen, Eingänge und Abgänge verrechnet', () => {
		expect(result.days.map((d) => [d.date, d.total])).toEqual([
			['2026-11-28', 342000],
			['2026-12-01', -373000],
			['2026-12-05', 51800],
			['2026-12-10', -75000],
			['2026-12-15', 162500],
			['2026-12-20', -7000],
			['2026-12-25', -3800]
		]);
	});

	it('T-264: Tag 31 im November → 30.11.; Tag 30 im Februar → 28.02. bzw. 29.02. im Schaltjahr', () => {
		expect(bookingDate(cycle('2026-12', 28), 31)).toBe('2026-11-30');
		expect(bookingDate(cycle('2027-02', 1), 30)).toBe('2027-02-28');
		expect(bookingDate(cycle('2028-02', 1), 30)).toBe('2028-02-29');
	});

	it('vorletzter Tag: im Zyklus des Gehaltstags, sonst am Zyklusende', () => {
		expect(bookingDate(cycle('2026-12', 28), SECOND_LAST_DAY)).toBe('2026-11-29');
		expect(bookingDate(cycle('2027-02', 1), SECOND_LAST_DAY)).toBe('2027-02-27');
		// Zyklus 28.02.–27.03.2027: der 27.02. liegt davor, der 30.03. danach.
		expect(bookingDate(cycle('2027-03', 28), SECOND_LAST_DAY)).toBe('2027-03-27');
	});

	it('T-265: die Buchung am 28. gehört zum Zyklus, die am 27. ans Ende; Zyklus über den Jahreswechsel', () => {
		const range = cycle('2027-01', 28);
		expect(range).toEqual({ start: '2026-12-28', end: '2027-01-27' });
		expect(bookingDate(range, 28)).toBe('2026-12-28');
		expect(bookingDate(range, 27)).toBe('2027-01-27');
		const jan = liquidity({ ...base, month: '2027-01' });
		expect(jan.days[0].date).toBe('2026-12-28');
		expect(jan.days.at(-1)!.date).toBe('2027-01-25');
	});

	it('K-1: Grenze der Zyklusregel: Gehaltstag 15 beginnt im Monat, 16 im Vormonat', () => {
		expect(cycle('2026-12', 15)).toEqual({ start: '2026-12-15', end: '2027-01-14' });
		expect(cycle('2026-12', 16)).toEqual({ start: '2026-11-16', end: '2026-12-15' });
	});

	it('Zyklusbeginn am 1. oder in der ersten Monatshälfte bleibt im Monat', () => {
		expect(cycle('2026-12', 1)).toEqual({ start: '2026-12-01', end: '2026-12-31' });
		expect(cycle('2026-12', 5)).toEqual({ start: '2026-12-05', end: '2027-01-04' });
	});

	it('fällt ein gekürzter Buchungstag aus dem Zyklus, gilt das Zyklusende', () => {
		// Zyklus 30.01.–27.02.2027: Tag 28 läge am 28.01. (vor Beginn) bzw. 28.02. (danach).
		const range = cycle('2027-02', 30);
		expect(range).toEqual({ start: '2027-01-30', end: '2027-02-27' });
		expect(bookingDate(range, 28)).toBe('2027-02-27');
	});

	it('T-266: Posten ohne Buchungstag stehen als „ohne Tag“ am Ende, Endstand unverändert', () => {
		const undated = fx.items.map((i) =>
			i.name.startsWith('Streaming') ? { ...i, bookingDay: null } : i
		);
		const r = liquidity({ ...base, items: undated });
		expect(r.days.map((d) => d.date)).not.toContain('2026-12-25');
		expect(r.undated).toEqual({
			bookings: [
				{ itemId: 'Streaming Video', name: 'Streaming Video', cents: -2200 },
				{ itemId: 'Streaming Musik', name: 'Streaming Musik', cents: -1600 }
			],
			total: -3800,
			balance: 217500
		});
		expect(r.endCents).toBe(result.endCents);
	});

	it('T-267: ein Posten zählt nach dem Monat seines Buchungstags', () => {
		const until = item({ legs: [['main', -1000]], day: 30, validTo: '2026-11' });
		const r = liquidity({
			...base,
			items: [until, item({ legs: [['main', -500]], day: 2, validTo: '2026-11' }, 1)]
		});
		expect(r.days.map((d) => [d.date, d.balance])).toEqual([['2026-11-30', 119000]]);
	});

	it('T-268: Warnung unter 0 auch bei Puffer 0; Start unter 0 ist der tiefste Stand', () => {
		const r = liquidity({ ...base, startCents: -400000, bufferCents: 0 });
		expect(r.days[0]).toMatchObject({ balance: -58000, belowZero: true, belowBuffer: true });
		expect([r.min, r.minDate]).toEqual([-454200, '2026-12-10']);
		const rising = liquidity({
			...base,
			startCents: -400000,
			items: [item({ kind: 'income', category: 'income', legs: [['main', 500]], day: 1 })]
		});
		expect([rising.min, rising.minDate]).toEqual([-400000, '2026-11-28']);
		const fine = liquidity({ ...base, startCents: 500000, bufferCents: 0 });
		expect(fine.days.some((d) => d.belowBuffer || d.belowZero)).toBe(false);
	});

	it('ein tiefster Stand erst durch Posten ohne Tag liegt am Zyklusende', () => {
		const r = liquidity({ ...base, items: [item({ legs: [['main', -200000]], day: null })] });
		expect([r.min, r.minDate]).toEqual([-80000, '2026-12-27']);
	});

	it('Posten ohne Buchung auf dem Konto und abgelaufene Posten ohne Tag fehlen', () => {
		const r = liquidity({
			...base,
			items: [
				item({ legs: [['joint', -5]], day: 3 }),
				item({ legs: [['main', -5]], day: null, validTo: '2026-01' }, 1)
			]
		});
		expect(r.days).toEqual([]);
		expect(r.undated).toBeNull();
		expect(r.endCents).toBe(120000);
	});

	it('T-269: Jahresposten zählen mit dem Monatsanteil am Buchungstag', () => {
		const yearly = item({ basis: 'year', legs: [['main', -120000]], day: 15 });
		const r = liquidity({ ...base, items: [yearly] });
		expect(r.days).toEqual([
			{
				date: '2026-12-15',
				bookings: [{ itemId: 'P0', name: 'P0', cents: -10000 }],
				total: -10000,
				balance: 110000,
				belowBuffer: false,
				belowZero: false
			}
		]);
	});
});

describe('Startstand aus dem Monatsstand (Stufe 2, US-22)', () => {
	const input = {
		items: fx.items,
		accountId: 'main',
		month: '2026-12',
		startDay: 28,
		bufferCents: 100000
	};

	it('nimmt den letzten Stand, dessen Monatsletzter nicht nach dem Zyklusende liegt', () => {
		const balances = [
			{ month: '2026-10', balanceCents: 1 },
			{ month: '2026-12', balanceCents: 3 },
			{ month: '2026-11', balanceCents: 2 }
		];
		expect(pickStartBalance(balances, '2026-12-27')?.month).toBe('2026-11');
		expect(pickStartBalance(balances, '2026-12-31')?.month).toBe('2026-12');
		expect(pickStartBalance(balances, '2026-10-30')).toBeNull();
	});

	it('ein Stand mit eigenem Stichtag zählt ab diesem Tag (Issue #224)', () => {
		const balances = [
			{ month: '2026-11', date: '2026-11-20', balanceCents: 1 },
			{ month: '2026-12', date: '2026-12-10', balanceCents: 2 }
		];
		expect(pickStartBalance(balances, '2026-12-27')?.month).toBe('2026-12');
		expect(pickStartBalance(balances, '2026-12-09')?.month).toBe('2026-11');
		expect(pickStartBalance(balances, '2026-11-19')).toBeNull();
	});

	it('Stichtag im Zyklus: Der Verlauf trifft am 30.11. genau den eingetragenen Stand', () => {
		// Am 28.11. +3.420,00 (T-260: 1.200,00 → 4.620,00), bis zum 30.11. sonst nichts.
		const start = startFromBalance(input, '2026-11-30', 498000);
		expect(start).toBe(156000);
		const result = liquidity({ ...input, startCents: start });
		expect(result.days.filter((d) => d.date <= '2026-11-30').at(-1)?.balance).toBe(498000);
	});

	it('Stichtag vor dem Zyklus: Der Stand selbst ist der Startstand', () => {
		expect(startFromBalance({ ...input, startDay: 1 }, '2026-11-30', 250000)).toBe(250000);
		expect(startFromBalance(input, '2026-10-31', 315000)).toBe(315000);
	});

	it('Stichtag am Zyklusende: auch Posten ohne Buchungstag zählen, Endstand = Stand (F-K1)', () => {
		const items = [
			item({ kind: 'income', name: 'Gehalt', day: 1, legs: [['main', 300000]] }, 0),
			item({ name: 'Streaming', day: null, legs: [['main', -1500]] }, 1)
		];
		const dec = { ...input, items, startDay: 1 };
		const start = startFromBalance(dec, '2026-12-31', 500000);
		expect(liquidity({ ...dec, startCents: start }).endCents).toBe(500000);
	});

	it('ein Stand älter als der Zyklus ist „veraltet“, der Vortag des Beginns nicht (F-K2)', () => {
		expect(isStaleStart('2026-11-30', '2026-12-01')).toBe(false);
		expect(isStaleStart('2026-10-31', '2026-12-01')).toBe(true);
		expect(isStaleStart('2026-11-30', '2026-11-28')).toBe(false);
		expect(isStaleStart('2026-10-31', '2026-11-28')).toBe(true);
	});
});
