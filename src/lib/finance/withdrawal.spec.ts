import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, monthRange } from './months.ts';
import { withdrawal } from './retirement.ts';
import { projectCurve, targetStatus, type SavingsSection, type TaxSettings } from './savings.ts';
import {
	plannedContributions,
	startCapital,
	withdrawalPlan,
	withdrawalStart,
	withdrawalTaxes,
	toWithdrawalBasis,
	type WithdrawalAssumptions
} from './withdrawal.ts';

/**
 * Referenzwerte mit einem unabhängigen Python-Skript gerechnet (Decimal, Monat für Monat in
 * Euro des Jahres, Entnahme per Bisektion statt Formel; Steuer je Entnahme auf den Gewinnanteil
 * nach Durchschnittsmethode, Teilfreistellung, Freistellungsauftrag je Kalenderjahr).
 */
const section = (extra: Partial<SavingsSection> = {}): SavingsSection => ({
	fromMonth: '2025-01',
	startCents: null,
	rateCents: 50000,
	rateMonths: ALL_MONTHS,
	returnMilliPct: 0,
	targetCents: null,
	targetMonth: null,
	...extra
});

const TAX: TaxSettings = { allowanceCents: 100000, partialExemptionBp: 3000, churchTaxBp: 0 };
const C = 10_000_000;
const NOW = '2030-01';
const RETIREMENT: WithdrawalAssumptions = {
	inflationMilliPct: 2000,
	returnAfterMilliPct: 3000
};

describe('Beginn der Entnahme', () => {
	it('beginnt mit einem letzten Abschnitt ohne Rate nach der Sparphase', () => {
		const sections = [section(), section({ fromMonth: '2040-01', rateCents: 0 })];
		expect(withdrawalStart(sections, null)).toEqual({ month: '2040-01', reason: 'planEnd' });
	});

	it('beginnt sonst im Monat nach dem Zielmonat', () => {
		const sections = [section({ targetMonth: '2039-12' })];
		const target = targetStatus(sections, '2026-11');
		expect(withdrawalStart(sections, target)).toEqual({
			month: '2040-01',
			reason: 'targetMonth'
		});
	});

	it('beginnt ohne Zielmonat nach dem Monat, in dem das Soll den Zielbetrag erreicht', () => {
		const sections = [section({ targetCents: 600000 })];
		const target = targetStatus(sections, '2025-06');
		expect(target?.reachedIn).toBe('2025-12');
		expect(withdrawalStart(sections, target)).toEqual({
			month: '2026-01',
			reason: 'targetReached'
		});
	});

	it('hat ohne Ende der Sparphase keinen Beginn, auch nicht mit nur einem Abschnitt ohne Rate', () => {
		expect(withdrawalStart([section()], null)).toBeNull();
		expect(withdrawalStart([section({ rateCents: 0, startCents: 100000 })], null)).toBeNull();
		expect(withdrawalStart([], null)).toBeNull();
	});
});

describe('Kapital und Einstand am Ende der Sparphase', () => {
	const saving = [
		section({ startCents: 100000, returnMilliPct: 6000 }),
		section({ fromMonth: '2026-01', rateCents: 0, returnMilliPct: 6000 })
	];
	const start = withdrawalStart(saving, null)!;
	const extras = new Map([['2025-04', 17500]]);

	it('zählt Startstand, Raten und Zulagen als Einzahlungen; ein eigener Startstand setzt sie neu an', () => {
		expect(plannedContributions(saving, '2025-12', extras)).toBe(100000 + 12 * 50000 + 17500);
		const reset = [
			section({ startCents: 100000 }),
			section({ fromMonth: '2025-07', startCents: 900000 })
		];
		expect(plannedContributions(reset, '2025-12', new Map())).toBe(900000 + 6 * 50000);
	});

	it('Soll: Kapital ohne Steuern in der Sparphase, nur die Einzahlungen sind Einstand', () => {
		const r = startCapital(saving, start.month, extras, 'soll')!;
		expect(r.basisCents).toBe(100000 + 12 * 50000 + 17500);
		expect(r.nominalCents).toBeGreaterThan(r.basisCents);
	});

	it('ab Stand: vom Stand fortgeschrieben, Einstand bis zum Stand höchstens der Stand, danach die Einzahlungen', () => {
		const latest = { month: '2025-06', cents: 400000 };
		const r = startCapital(saving, start.month, extras, 'stand', latest)!;
		expect(r.nominalCents).toBe(projectCurve(saving, latest, '2025-12', extras).at(-1)!.cents);
		// Bis zum Stand eingezahlt 417.500 Cent, mehr als der Stand: Einstand = Stand.
		expect(r.basisCents).toBe(400000 + 6 * 50000);
	});

	it('ab Stand vor dem Beginn des Sparplans: Der ganze Stand ist Einstand (wie in der Rente)', () => {
		const latest = { month: '2024-12', cents: 400000 };
		const r = startCapital([section(), saving[1]], start.month, new Map(), 'stand', latest)!;
		expect(r.basisCents).toBe(400000 + 12 * 50000);
	});

	it('bisherige Rendite gilt in der Sparphase; ohne sie oder ohne Stand kein Kapital', () => {
		const latest = { month: '2025-06', cents: 400000 };
		const r = startCapital(saving, start.month, extras, 'bisher', latest, 2000)!;
		expect(r.nominalCents).toBe(
			projectCurve(saving, latest, '2025-12', extras, null, 2000).at(-1)!.cents
		);
		expect(startCapital(saving, start.month, extras, 'bisher', latest, null)).toBeNull();
		expect(startCapital(saving, start.month, extras, 'stand', null)).toBeNull();
	});

	it('ab Stand: liegt der Stand schon am Ende der Sparphase, ist er das Kapital', () => {
		const latest = { month: '2025-12', cents: 2_000_000 };
		expect(startCapital(saving, start.month, extras, 'stand', latest)).toEqual({
			nominalCents: 2_000_000,
			basisCents: 100000 + 12 * 50000 + 17500
		});
	});

	it('nimmt unbekannte Grundlagen als „ab Stand“', () => {
		expect(toWithdrawalBasis('soll')).toBe('soll');
		expect(toWithdrawalBasis('bisher')).toBe('bisher');
		expect(toWithdrawalBasis('x')).toBe('stand');
		expect(toWithdrawalBasis(null)).toBe('stand');
	});
});

describe('Steuern auf jede Entnahme', () => {
	const months = monthRange('2040-01', '2069-12');
	const payouts = new Array<number>(360).fill(49751);
	/** 100.000 € mit 0,5 % im Monat: 497,51 € am Monatsanfang lassen das Kapital gleich. */
	const values = new Array<number>(360).fill(C);

	it('versteuert nur den Gewinnanteil und erst, wenn der Freistellungsauftrag des Jahres verbraucht ist', () => {
		const taxes = withdrawalTaxes(values, 6_000_000, payouts, months, TAX);
		// Gewinnanteil 40 % von 497,51 € = 199,00 €, steuerpflichtig 70 % = 139,30 €: Der
		// Freistellungsauftrag von 1.000 € reicht für gut sieben Monate.
		expect(taxes.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);
		expect(taxes[11]).toBe(3969);
		// Im Januar ist der Freistellungsauftrag wieder voll.
		expect(taxes[12]).toBe(0);
	});

	it('zahlt ohne Gewinn (Einstand mindestens so hoch wie das Kapital) keine Steuer', () => {
		const taxes = withdrawalTaxes([C, C / 2, 0], C, [C / 2, C / 2, 0], months.slice(0, 3), TAX);
		expect(taxes).toEqual([0, 0, 0]);
	});

	it('rechnet ohne Freistellungsauftrag mit Kirchensteuer schon ab der ersten Entnahme Steuer', () => {
		const tax = { allowanceCents: 0, partialExemptionBp: 0, churchTaxBp: 800 };
		const [first] = withdrawalTaxes(values, 6_000_000, payouts, months.slice(0, 12), tax);
		// Gewinn 199,00 €: KapESt 199,00 / 4,08 = 48,77 €, Soli 2,68 €, KiSt 3,90 €.
		expect(first).toBe(4877 + 268 + 390);
	});
});

describe('Entnahmeplan eines Depots', () => {
	const saving = [
		section({ fromMonth: '2039-01', startCents: 5_400_000 }),
		section({ fromMonth: '2040-01', rateCents: 0, returnMilliPct: 6000 })
	];
	const latest = { month: '2039-12', cents: C };
	const planOf = (
		tax: TaxSettings | null = TAX,
		now = NOW,
		assumptions: WithdrawalAssumptions = RETIREMENT
	) => withdrawalPlan(saving, null, new Map(), tax, now, assumptions, 'stand', latest)!;

	it('rechnet in heutiger Kaufkraft mit steigender Entnahme (Referenzwerte, auch nach Steuern)', () => {
		const plan = planOf();
		expect(plan).toMatchObject({
			basis: 'stand',
			start: { month: '2040-01', reason: 'planEnd' },
			nominalCents: C,
			basisCents: 6_000_000,
			capitalCents: 8_203_483
		});
		expect(
			plan.variants.map((v) => [
				v.years,
				v.untilMonth,
				v.drawCents,
				v.flatCents,
				v.netAverageCents,
				v.netFirstYearCents
			])
		).toEqual([
			[null, '2069-12', 6667, 20182, 6667, 6667],
			[15, '2054-12', 48971, 56353, 45888, 47077],
			[20, '2059-12', 37609, 45219, 35313, 36569],
			[25, '2064-12', 30803, 38634, 28962, 30273],
			[30, '2069-12', 26274, 34323, 24722, 26083]
		]);
	});

	it('nimmt dieselbe Formel wie die Rente, die Rendite des Sparplans zählt nur bis zum Beginn', () => {
		const plan = planOf();
		for (const v of plan.variants) {
			const months = v.years && v.years * 12;
			expect(v.drawCents).toBe(withdrawal(plan.capitalCents, 3000, 2000, months));
			expect(v.flatCents).toBe(withdrawal(plan.capitalCents, 3000, 0, months));
		}
	});

	it('kein Verzehr erhält die Kaufkraft, Verzehr braucht das Kapital am Ende der Laufzeit auf', () => {
		const plan = planOf();
		expect(plan.months).toHaveLength(361);
		const [keep, y15] = plan.variants;
		expect(keep.curve[0]).toBe(plan.capitalCents);
		expect(Math.abs(keep.curve[360] - plan.capitalCents)).toBeLessThan(500);
		expect(y15.curve[179]).toBeGreaterThan(0);
		expect(y15.curve.slice(180).every((c) => c === 0)).toBe(true);
	});

	it('ohne Ertrag über der Inflation gibt es ohne Verzehr keine Entnahme, mit Verzehr schon', () => {
		const plan = planOf(TAX, NOW, { inflationMilliPct: 3000, returnAfterMilliPct: 2000 });
		expect(plan.variants[0]).toMatchObject({ drawCents: 0, netAverageCents: 0 });
		expect(plan.variants[1].drawCents).toBeGreaterThan(0);
	});

	it('beginnt heute, wenn die Sparphase schon vorbei ist, mit dem bis dahin gewachsenen Kapital', () => {
		const plan = planOf(TAX, '2041-01');
		expect(plan.start).toEqual({ month: '2041-01', reason: 'planEnd' });
		expect(plan.capitalCents).toBe(plan.nominalCents);
		expect(plan.nominalCents).toBe(
			projectCurve(saving, latest, '2040-12', new Map()).at(-1)!.cents
		);
	});

	it('lässt ohne Steuereinstellungen die Nettowerte weg', () => {
		expect(planOf(null).variants[1]).toMatchObject({
			drawCents: 48971,
			netAverageCents: null,
			netFirstYearCents: null
		});
	});

	it('gibt es ohne Stand, ohne Ende der Sparphase und ohne Kapital nicht', () => {
		const plan = (sections: SavingsSection[], basis: 'stand' | 'soll') =>
			withdrawalPlan(sections, null, new Map(), TAX, NOW, RETIREMENT, basis);
		expect(plan(saving, 'soll')).not.toBeNull();
		expect(plan(saving, 'stand')).toBeNull();
		expect(plan([section()], 'soll')).toBeNull();
		expect(
			plan(
				[
					section({ startCents: -100000, rateCents: 10 }),
					section({ fromMonth: '2025-02', rateCents: 0 })
				],
				'soll'
			)
		).toBeNull();
	});
});
