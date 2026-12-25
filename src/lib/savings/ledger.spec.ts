import { describe, expect, it } from 'vitest';
import {
	accountView,
	firstMonth,
	forecast,
	lowestBalance,
	monthlyInterest,
	ruleFor,
	simulate,
	type SavingsEntry,
	type SavingsRule
} from './ledger.ts';

const plan: SavingsRule[] = [
	{ fromMonth: '2026-03', rateCents: 500, interestBp: 300, interval: 'quarterly' }
];
const entries: SavingsEntry[] = [
	{ id: 'a', date: '2026-07-12', kind: 'deposit', cents: 2000, note: 'Geburtstagsgeld von Oma' },
	{ id: 'b', date: '2026-08-15', kind: 'withdrawal', cents: 800, note: 'Kino' },
	{ id: 'c', date: '2026-12-24', kind: 'deposit', cents: 1000, note: 'Weihnachtsgeld von Opa' }
];

describe('ruleFor und firstMonth', () => {
	const rules: SavingsRule[] = [
		{ fromMonth: '2027-01', rateCents: 750, interestBp: 300, interval: 'monthly' },
		{ fromMonth: '2026-03', rateCents: 500, interestBp: 300, interval: 'quarterly' }
	];

	it('gilt die neueste Version, die schon begonnen hat', () => {
		expect(ruleFor(rules, '2026-02')).toBeNull();
		expect(ruleFor(rules, '2026-12')?.rateCents).toBe(500);
		expect(ruleFor(rules, '2027-01')?.rateCents).toBe(750);
		expect(ruleFor(rules, '2030-05')?.rateCents).toBe(750);
	});

	it('beginnt beim ersten Plan oder bei einer früheren Buchung', () => {
		expect(firstMonth(rules, [])).toBe('2026-03');
		expect(firstMonth(rules, [{ ...entries[0], date: '2025-11-30' }])).toBe('2025-11');
		expect(firstMonth([], [])).toBeNull();
	});
});

describe('monthlyInterest', () => {
	it.each([
		[5247, 300, 13],
		[5747, 300, 14],
		[7247, 300, 18],
		[100_00, 300, 25],
		[200, 300, 1],
		[199, 300, 0],
		[0, 300, 0],
		[-500, 300, 0],
		[100_00, 0, 0]
	])('Stand %i Cent bei %i Basispunkten → %i Cent', (balance, bp, cents) => {
		expect(monthlyInterest(balance, bp)).toBe(cents);
	});
});

describe('simulate', () => {
	it('bucht die Sparrate am Ersten und die Zinsen am Quartalsende', () => {
		const { bookings } = simulate({ rules: plan, entries: [], until: '2026-06' });
		expect(bookings.map((b) => [b.date, b.kind, b.cents, b.balance])).toEqual([
			['2026-03-01', 'rate', 500, 500],
			['2026-03-31', 'interest', 1, 501],
			['2026-04-01', 'rate', 500, 1001],
			['2026-05-01', 'rate', 500, 1501],
			['2026-06-01', 'rate', 500, 2001],
			// April 2,5 → 3, Mai 3,75 → 4, Juni 5,0 → 5
			['2026-06-30', 'interest', 12, 2013]
		]);
	});

	it('nennt die Monate, aus denen sich die Zinsen zusammensetzen', () => {
		const { bookings } = simulate({ rules: plan, entries, until: '2026-12' });
		const q4 = bookings.at(-1)!;
		expect(q4).toMatchObject({ date: '2026-12-31', kind: 'interest', cents: 45, balance: 7292 });
		expect(q4.months).toEqual([
			{ month: '2026-10', balance: 5247, cents: 13 },
			{ month: '2026-11', balance: 5747, cents: 14 },
			{ month: '2026-12', balance: 7247, cents: 18 }
		]);
	});

	it('verbucht Ein- und Auszahlungen am Tag, Entnahmen negativ und mit Verweis auf die Buchung', () => {
		const { bookings } = simulate({ rules: plan, entries, until: '2026-08' });
		const own = bookings.filter((b) => b.entryId);
		expect(own.map((b) => [b.date, b.kind, b.cents, b.note, b.entryId])).toEqual([
			['2026-07-12', 'deposit', 2000, 'Geburtstagsgeld von Oma', 'a'],
			['2026-08-15', 'withdrawal', -800, 'Kino', 'b']
		]);
	});

	it('lässt die Sparrate eines ausgesetzten Monats weg, die Zinsen laufen weiter', () => {
		const skip: SavingsEntry = { id: 's', date: '2026-05-20', kind: 'skip', cents: 0, note: '' };
		const { bookings } = simulate({ rules: plan, entries: [skip], until: '2026-06' });
		expect(bookings.filter((b) => b.kind === 'rate').map((b) => b.date)).toEqual([
			'2026-03-01',
			'2026-04-01',
			'2026-06-01'
		]);
		expect(bookings.find((b) => b.kind === 'skip')).toMatchObject({
			date: '2026-05-20',
			cents: 0,
			balance: 1001,
			entryId: 's'
		});
		expect(bookings.at(-1)).toMatchObject({ kind: 'interest', cents: 10 });
	});

	it('schreibt Zinsen monatlich, vierteljährlich oder jährlich gut', () => {
		const at = (interval: SavingsRule['interval']) =>
			simulate({ rules: [{ ...plan[0], interval }], entries: [], until: '2027-01' })
				.bookings.filter((b) => b.kind === 'interest')
				.map((b) => b.date);
		expect(at('monthly')).toHaveLength(11);
		expect(at('quarterly')).toEqual(['2026-03-31', '2026-06-30', '2026-09-30', '2026-12-31']);
		expect(at('yearly')).toEqual(['2026-12-31']);
	});

	it('rechnet Zinseszins: gutgeschriebene Zinsen werden mitverzinst', () => {
		const rules: SavingsRule[] = [
			{ fromMonth: '2026-01', rateCents: 0, interestBp: 1200, interval: 'monthly' }
		];
		const start: SavingsEntry = {
			id: 'x',
			date: '2026-01-01',
			kind: 'deposit',
			cents: 100_00,
			note: ''
		};
		const { bookings } = simulate({ rules, entries: [start], until: '2026-03' });
		expect(bookings.filter((b) => b.kind === 'interest').map((b) => b.cents)).toEqual([
			100, 101, 102
		]);
	});

	it('wechselt mit einer neuen Version Sparrate, Zinssatz und Rhythmus ab ihrem Monat', () => {
		const rules: SavingsRule[] = [
			...plan,
			{ fromMonth: '2027-01', rateCents: 750, interestBp: 600, interval: 'monthly' }
		];
		const { bookings } = simulate({ rules, entries: [], until: '2027-01' });
		expect(bookings.slice(-2).map((b) => [b.date, b.kind, b.cents])).toEqual([
			['2027-01-01', 'rate', 750],
			// 58,20 € × 6 % ÷ 12 = 0,291 € → 29 Cent
			['2027-01-31', 'interest', 29]
		]);
	});

	it('nimmt beim Wechsel des Rhythmus offene Zinsmonate in die nächste Gutschrift mit', () => {
		const rules: SavingsRule[] = [
			{ fromMonth: '2026-01', rateCents: 1000, interestBp: 1200, interval: 'quarterly' },
			{ fromMonth: '2026-02', rateCents: 1000, interestBp: 1200, interval: 'monthly' }
		];
		const { bookings } = simulate({ rules, entries: [], until: '2026-02' });
		expect(bookings.at(-1)).toMatchObject({ date: '2026-02-28', kind: 'interest' });
		expect(bookings.at(-1)!.months.map((m) => m.month)).toEqual(['2026-01', '2026-02']);
	});

	it('bucht keine Zinsen von 0 Cent und nichts vor dem ersten Plan außer Buchungen', () => {
		const early: SavingsEntry = {
			id: 'e',
			date: '2026-01-10',
			kind: 'deposit',
			cents: 300,
			note: ''
		};
		const rules: SavingsRule[] = [{ ...plan[0], interestBp: 0 }];
		const { bookings, monthEnds } = simulate({ rules, entries: [early], until: '2026-03' });
		expect(bookings.map((b) => b.kind)).toEqual(['deposit', 'rate']);
		expect(monthEnds.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
	});

	it('rechnet „Was wäre, wenn …?“ ab dem gewählten Monat mit der anderen Rate', () => {
		const { bookings } = simulate({
			rules: plan,
			entries: [],
			until: '2026-05',
			rateOverride: { fromMonth: '2026-05', cents: 2000 }
		});
		expect(bookings.filter((b) => b.kind === 'rate').map((b) => b.cents)).toEqual([500, 500, 2000]);
	});

	it('ohne Plan und Buchungen gibt es nichts', () => {
		expect(simulate({ rules: [], entries: [], until: '2026-12' })).toEqual({
			bookings: [],
			monthEnds: []
		});
	});

	it('teilt den Stand am Monatsende in Eingezahltes und Zinsen', () => {
		const { monthEnds } = simulate({ rules: plan, entries, until: '2026-12' });
		expect(monthEnds.at(-1)).toEqual({ month: '2026-12', paid: 7200, interest: 92 });
	});
});

describe('lowestBalance', () => {
	it('findet einen negativen Stand bis heute, spätere zählen nicht', () => {
		const big: SavingsEntry = {
			id: 'w',
			date: '2026-04-02',
			kind: 'withdrawal',
			cents: 2000,
			note: ''
		};
		const { bookings } = simulate({ rules: plan, entries: [big], until: '2026-12' });
		expect(lowestBalance(bookings, '2026-04-02')).toBe(-999);
		expect(lowestBalance(bookings, '2026-04-01')).toBe(0);
	});
});

describe('accountView', () => {
	it('zeigt Stand, Kontoauszug und was als Nächstes kommt (Beispiel aus dem Issue)', () => {
		const view = accountView(plan, entries, '2026-12-25');
		expect(view).toMatchObject({ balance: 7247, paid: 7200, interest: 47 });
		expect(view.statement[0]).toMatchObject({ date: '2026-12-24', note: 'Weihnachtsgeld von Opa' });
		expect(view.statement).toHaveLength(16);
		expect(view.nextInterest).toMatchObject({ date: '2026-12-31', cents: 45 });
		expect(view.nextRate).toMatchObject({ date: '2027-01-01', cents: 500 });
	});

	it('zählt Buchungen von heute schon mit', () => {
		const view = accountView(plan, entries, '2026-12-31');
		expect(view.balance).toBe(7292);
		expect(view.nextInterest?.date).toBe('2027-03-31');
	});

	it('findet die nächste Sparrate nach ausgesetzten Monaten und ohne Plan nichts', () => {
		const skip: SavingsEntry = { id: 's', date: '2027-01-05', kind: 'skip', cents: 0, note: '' };
		const view = accountView(plan, [skip], '2026-12-25');
		expect(view.nextRate?.date).toBe('2027-02-01');
		expect(view.skips.map((b) => b.entryId)).toEqual(['s']);
		expect(accountView(plan, [skip], '2027-01-05').statement[0].kind).toBe('skip');
		expect(accountView([], [], '2026-12-25')).toMatchObject({
			balance: 0,
			statement: [],
			nextInterest: null,
			nextRate: null,
			skips: []
		});
	});
});

describe('forecast', () => {
	it('rechnet zwei Jahre voraus und zeigt bis zu 23 Monate Verlauf', () => {
		const f = forecast(plan, entries, '2026-12-25');
		expect(f.chart[0].month).toBe('2026-03');
		expect(f.chart.filter((p) => !p.future).at(-1)?.month).toBe('2026-12');
		expect(f.end).toMatchObject({ month: '2028-12', future: true });
		expect(f.end!.paid + f.end!.interest).toBe(20124);
		expect(f.end!.interest).toBe(924);
	});

	it('schneidet lange Verläufe vorne ab', () => {
		const old: SavingsRule[] = [{ ...plan[0], fromMonth: '2020-01' }];
		const f = forecast(old, [], '2026-12-25');
		expect(f.chart[0].month).toBe('2025-01');
		expect(f.chart).toHaveLength(48);
	});

	it('probiert eine andere Sparrate ab dem nächsten Monat aus', () => {
		const f = forecast(plan, entries, '2026-12-25', 1000);
		expect(f.end!.paid).toBe(7200 + 24 * 1000);
		const base = forecast(plan, entries, '2026-12-25');
		expect(f.chart.find((p) => p.month === '2026-12')).toEqual(
			base.chart.find((p) => p.month === '2026-12')
		);
	});

	it('ohne Plan bleibt das Diagramm leer', () => {
		expect(forecast([], [], '2026-12-25')).toEqual({ chart: [], end: null });
	});
});
