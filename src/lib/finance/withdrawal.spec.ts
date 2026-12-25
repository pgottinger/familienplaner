import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, monthRange } from './months.ts';
import { projectCurve, targetStatus, type SavingsSection, type TaxSettings } from './savings.ts';
import {
	plannedContributions,
	solvePayout,
	startCapital,
	withdrawalCurve,
	withdrawalPlan,
	withdrawalStart,
	withdrawalTaxes,
	toWithdrawalBasis
} from './withdrawal.ts';

/**
 * Referenzwerte mit einem unabhängigen Python-Skript nach derselben Konvention gerechnet
 * (Decimal, ROUND_HALF_UP; Entnahme am Monatsanfang, Monatszins = Rendite ÷ 12 auf Cent;
 * Steuer je Entnahme auf den Gewinnanteil nach Durchschnittsmethode, Teilfreistellung,
 * Freistellungsauftrag je Kalenderjahr). Ohne Rundung ergibt die Annuität für 100.000 € über
 * 15 Jahre mit 6 % (vorschüssig) 839,66 €.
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

	it('Soll: ohne Steuern sind nur die Einzahlungen Einstand, mit Steuern das ganze (versteuerte) Kapital', () => {
		const plain = startCapital(saving, start, extras, null, 'soll')!;
		expect(plain.basisCents).toBe(100000 + 12 * 50000 + 17500);
		expect(plain.capitalCents).toBeGreaterThan(plain.basisCents);
		expect(plain.returnMilliPct).toBe(6000);
		const taxed = startCapital(saving, start, extras, TAX, 'soll')!;
		expect(taxed.basisCents).toBe(taxed.capitalCents);
		expect(taxed.capitalCents).toBeLessThanOrEqual(plain.capitalCents);
	});

	it('ab Stand: vom Stand fortgeschrieben, Einstand bis zum Stand höchstens der Stand, danach der Zuwachs', () => {
		const latest = { month: '2025-06', cents: 400000 };
		const r = startCapital(saving, start, extras, TAX, 'stand', latest)!;
		// Bis zum Stand eingezahlt 417.500 Cent, mehr als der Stand: Einstand = Stand.
		const tail = projectCurve(saving, latest, '2025-12', extras, TAX);
		expect(r.capitalCents).toBe(tail.at(-1)!.cents);
		expect(r.basisCents).toBe(400000 + (r.capitalCents - 400000));
		expect(r.returnMilliPct).toBe(6000);
		// Ohne Steuern zählen nach dem Stand nur die Einzahlungen.
		const plain = startCapital(saving, start, extras, null, 'stand', latest)!;
		expect(plain.basisCents).toBe(400000 + 6 * 50000);
	});

	it('bisherige Rendite: gilt in Sparphase und Entnahme; ohne sie oder ohne Stand kein Kapital', () => {
		const latest = { month: '2025-06', cents: 400000 };
		const r = startCapital(saving, start, extras, TAX, 'bisher', latest, 2000)!;
		expect(r.returnMilliPct).toBe(2000);
		expect(r.capitalCents).toBe(
			projectCurve(saving, latest, '2025-12', extras, TAX, 2000).at(-1)!.cents
		);
		expect(startCapital(saving, start, extras, TAX, 'bisher', latest, null)).toBeNull();
		expect(startCapital(saving, start, extras, TAX, 'stand', null)).toBeNull();
	});

	it('ab Stand: liegt der Stand schon am Ende der Sparphase, ist er das Kapital', () => {
		const latest = { month: '2025-12', cents: 2_000_000 };
		expect(startCapital(saving, start, extras, TAX, 'stand', latest)).toEqual({
			capitalCents: 2_000_000,
			basisCents: 100000 + 12 * 50000 + 17500,
			returnMilliPct: 6000
		});
	});

	it('nimmt unbekannte Grundlagen als „ab Stand“', () => {
		expect(toWithdrawalBasis('soll')).toBe('soll');
		expect(toWithdrawalBasis('bisher')).toBe('bisher');
		expect(toWithdrawalBasis('x')).toBe('stand');
		expect(toWithdrawalBasis(null)).toBe('stand');
	});
});

describe('Entnahme vor Steuern', () => {
	it('ohne Verzehr: 100.000 € mit 6 % erlauben 497,51 € im Monat, das Kapital bleibt erhalten', () => {
		const payout = solvePayout(C, 360, 6000, C);
		expect(payout).toBe(49751);
		expect(withdrawalCurve(C, payout!, 360, 6000).at(-1)).toBe(C);
		// Ein Cent mehr, und das Kapital schrumpft.
		expect(withdrawalCurve(C, payout! + 1, 360, 6000).at(-1)).toBeLessThan(C);
	});

	it('mit Verzehr über 15, 20, 30 Jahre: 839,65 €, 712,86 € bzw. 596,56 € und am Ende fast 0', () => {
		expect(solvePayout(C, 180, 6000, 0)).toBe(83965);
		expect(withdrawalCurve(C, 83965, 180, 6000).at(-1)).toBe(241);
		expect(withdrawalCurve(C, 83966, 180, 6000).at(-1)).toBeLessThan(0);
		expect(solvePayout(C, 240, 6000, 0)).toBe(71286);
		expect(solvePayout(C, 360, 6000, 0)).toBe(59656);
	});

	it('ohne Rendite verteilt sich das Kapital gleichmäßig, ohne Verzehr bleibt nichts zu entnehmen', () => {
		expect(solvePayout(C, 180, 0, 0)).toBe(55555);
		expect(solvePayout(C, 360, 0, C)).toBe(0);
	});

	it('ohne Verzehr ist bei negativer Rendite oder ohne Kapital keine Entnahme möglich', () => {
		expect(solvePayout(C, 360, -1000, C)).toBeNull();
		expect(solvePayout(0, 180, 6000, 0)).toBeNull();
	});
});

describe('Steuern auf jede Entnahme', () => {
	const months = monthRange('2040-01', '2069-12');

	it('versteuert nur den Gewinnanteil und erst, wenn der Freistellungsauftrag des Jahres verbraucht ist', () => {
		const curve = withdrawalCurve(C, 49751, 360, 6000);
		const taxes = withdrawalTaxes(C, 6_000_000, 49751, months, curve, TAX);
		// Gewinnanteil 40 % von 497,51 € = 199,00 €, steuerpflichtig 70 % = 139,30 €: Der
		// Freistellungsauftrag von 1.000 € reicht für gut sieben Monate.
		expect(taxes.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);
		expect(taxes[11]).toBe(3969);
		// Im Januar ist der Freistellungsauftrag wieder voll.
		expect(taxes[12]).toBe(0);
		expect(taxes.reduce((s, t) => s + t, 0)).toBe(1591662);
	});

	it('zahlt ohne Gewinn (Einstand mindestens so hoch wie das Kapital) keine Steuer', () => {
		const curve = withdrawalCurve(C, 83965, 180, 0);
		expect(
			withdrawalTaxes(C, C, 83965, months.slice(0, 180), curve, TAX).every((t) => t === 0)
		).toBe(true);
	});

	it('rechnet ohne Freistellungsauftrag mit Kirchensteuer schon ab der ersten Entnahme Steuer', () => {
		const tax = { allowanceCents: 0, partialExemptionBp: 0, churchTaxBp: 800 };
		const curve = withdrawalCurve(C, 49751, 12, 6000);
		const [first] = withdrawalTaxes(C, 6_000_000, 49751, months.slice(0, 12), curve, tax);
		// Gewinn 199,00 €: KapESt 199,00 / 4,08 = 48,77 €, Soli 2,68 €, KiSt 3,90 €.
		expect(first).toBe(4877 + 268 + 390);
	});
});

describe('Entnahmeplan eines Depots', () => {
	it('rechnet alle Varianten vom Soll am Ende der Sparphase aus, netto mit Durchschnitt und erstem Jahr', () => {
		const sections = [
			section({ startCents: C, rateCents: 0, returnMilliPct: 6000 }),
			section({ fromMonth: '2025-06', rateCents: 0, returnMilliPct: 6000 })
		];
		// Erster Abschnitt ohne Rate: keine Sparphase, also ohne Ende; mit Zielmonat dagegen schon.
		expect(withdrawalPlan(sections, null, new Map(), TAX)).toBeNull();

		const saving = [
			section({ fromMonth: '2039-12', startCents: C - 50000, rateCents: 50000 }),
			section({ fromMonth: '2040-01', rateCents: 0, returnMilliPct: 6000 })
		];
		const plan = withdrawalPlan(saving, null, new Map(), TAX)!;
		expect(plan.start.month).toBe('2040-01');
		expect(plan.capitalCents).toBe(C);
		expect(plan.basisCents).toBe(C);
		expect(plan.months).toHaveLength(360);
		expect(plan.variants.map((v) => [v.years, v.grossCents, v.untilMonth])).toEqual([
			[null, 49751, '2069-12'],
			[15, 83965, '2054-12'],
			[20, 71286, '2059-12'],
			[25, expect.any(Number), '2064-12'],
			[30, 59656, '2069-12']
		]);
		for (const v of plan.variants) {
			expect(v.curve).toHaveLength(360);
			expect(v.netAverageCents!).toBeLessThan(v.grossCents!);
			expect(v.netFirstYearCents!).toBeGreaterThanOrEqual(v.netAverageCents!);
		}
		// Nach dem Ende der Laufzeit steht das Kapital auf 0.
		expect(plan.variants[1].curve.slice(180).every((c) => c === 0)).toBe(true);
	});

	it('nimmt für netto die Referenzwerte (ab Stand) und lässt sie ohne Steuereinstellungen weg', () => {
		const saving = [
			section({ fromMonth: '2039-01', startCents: 5_400_000, rateCents: 50000 }),
			section({ fromMonth: '2040-01', rateCents: 0, returnMilliPct: 6000 })
		];
		const latest = { month: '2039-12', cents: C };
		const plan = withdrawalPlan(saving, null, new Map(), TAX, 'stand', latest)!;
		expect(plan).toMatchObject({ basis: 'stand', capitalCents: C, basisCents: 6_000_000 });
		const [keep, y15, , , y30] = plan.variants;
		expect([keep.netAverageCents, keep.netFirstYearCents, keep.taxTotalCents]).toEqual([
			45330, 48126, 1591662
		]);
		expect([y15.netAverageCents, y15.netFirstYearCents, y15.taxTotalCents]).toEqual([
			76815, 79712, 1287030
		]);
		expect([y30.netAverageCents, y30.netFirstYearCents, y30.taxTotalCents]).toEqual([
			53917, 57270, 2066091
		]);

		const gross = withdrawalPlan(saving, null, new Map(), null, 'stand', latest)!;
		expect(gross.variants[0]).toMatchObject({ grossCents: 49751, netAverageCents: null });
		// Ohne Stand gibt es diese Grundlage nicht.
		expect(withdrawalPlan(saving, null, new Map(), TAX, 'stand', null)).toBeNull();
	});

	it('zeigt ohne Verzehr bei negativer Rendite keine Entnahme, mit Verzehr schon', () => {
		const saving = [
			section({ fromMonth: '2039-12', startCents: C - 50000 }),
			section({ fromMonth: '2040-01', rateCents: 0, returnMilliPct: -1000 })
		];
		const plan = withdrawalPlan(saving, null, new Map(), TAX)!;
		expect(plan.variants[0]).toMatchObject({ grossCents: null, curve: [] });
		expect(plan.variants[1].grossCents).toBeGreaterThan(0);
	});

	it('gibt es ohne Kapital am Ende der Sparphase nicht', () => {
		const saving = [
			section({ startCents: -100000, rateCents: 10 }),
			section({ fromMonth: '2025-02', rateCents: 0 })
		];
		expect(withdrawalPlan(saving, null, new Map(), TAX)).toBeNull();
	});
});
