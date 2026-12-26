import { describe, expect, it } from 'vitest';
import {
	addDeductions,
	deductions,
	deductionSum,
	describeDeduction,
	incomeTax,
	selfPaidHealth,
	NO_DEDUCTION,
	taxableFromSalary,
	yearlyIncomeTax,
	type DeductIncome,
	type DeductPerson
} from './deductions.ts';
import { BUILT_IN_RULES } from './retirement-rules.ts';

/** Issue #153, Stufe 3. Referenzwerte aus einer Python-Nachrechnung mit den Formeln des Gesetzes. */
const R = BUILT_IN_RULES.find((b) => b.fromYear === 2027)!.rules;

const person = (id: string, extra: Partial<DeductPerson> = {}): DeductPerson => ({
	id,
	insurance: 'statutory',
	retired: true,
	premiumCents: 0,
	salaryCents: null,
	...extra
});
const income = (id: string, extra: Partial<DeductIncome> = {}): DeductIncome => ({
	id,
	personId: 'a',
	kind: 'statutory',
	tax: 'full',
	grossCents: 100_000,
	freeCents: 0,
	yieldMilliPct: 0,
	gainShare: 0,
	exemptionBp: 0,
	...extra
});

describe('Einkommensteuertarif', () => {
	it.each([
		[12_348, 0],
		[15_000, 435.6],
		[30_000, 4_217.1],
		[60_000, 14_233.23],
		[100_000, 30_864.37],
		[300_000, 115_529.62]
	])('%i € im Jahr ergeben wie nach § 32a EStG %f € Steuer', (euro, tax) => {
		expect(incomeTax(euro * 100, R) / 100).toBeCloseTo(tax, 0);
	});

	it('gemeinsam veranlagt gilt der doppelte Tarif auf das halbe Einkommen', () => {
		expect(yearlyIncomeTax(6_000_000, R, true)).toBeCloseTo(2 * incomeTax(3_000_000, R));
		expect(yearlyIncomeTax(-5, R, false)).toBe(0);
	});

	it('Solidaritätszuschlag erst über der Freigrenze, mit weichem Anstieg', () => {
		const tax = incomeTax(8_000_000, R);
		expect(yearlyIncomeTax(8_000_000, R, false) - tax).toBeCloseTo((tax - 2_035_000) * 0.119);
		const high = incomeTax(30_000_000, R);
		expect(yearlyIncomeTax(30_000_000, R, false)).toBeCloseTo(high * 1.055);
	});

	it('aus dem Nettogehalt geschätztes Einkommen ergibt wieder dieses Netto', () => {
		const taxable = taxableFromSalary(250_000, R);
		const gross = (taxable + 123_000 + 3_600) / (1 - 0.2115);
		const net = gross * (1 - 0.2115) - yearlyIncomeTax(taxable, R, false);
		expect(net / 12).toBeCloseTo(250_000, 0);
		expect(taxableFromSalary(0, R)).toBe(0);
	});
});

describe('Kranken- und Pflegeversicherung', () => {
	const one = (i: Partial<DeductIncome>, p: Partial<DeductPerson> = {}) =>
		deductions([person('a', p)], [income('x', i)], R, false).get('x')!;

	it('gesetzliche Rente: halber Beitrag zur Krankenversicherung, ganze Pflegeversicherung', () => {
		expect(one({ grossCents: 148_000 })).toMatchObject({ healthCents: 12_950, careCents: 5_328 });
		expect(one({ grossCents: 148_000 }, { insurance: 'voluntary' })).toMatchObject({
			healthCents: 12_950,
			careCents: 5_328
		});
	});

	it('Betriebsrente: der Freibetrag gilt nur in der Krankenversicherung', () => {
		expect(one({ kind: 'company', grossCents: 27_000 })).toMatchObject({
			healthCents: 1_111,
			careCents: 972
		});
		expect(one({ kind: 'company', grossCents: 20_650 })).toMatchObject({
			healthCents: 0,
			careCents: 0
		});
	});

	it('zwei Betriebsrenten teilen sich einen Freibetrag', () => {
		const list = [
			income('x', { kind: 'company', grossCents: 15_000 }),
			income('y', { kind: 'company', grossCents: 15_000 })
		];
		const r = deductions([person('a')], list, R, false);
		const each = Math.round((15_000 - 10_325) * 0.175);
		expect([r.get('x')!.healthCents, r.get('y')!.healthCents]).toEqual([each, each]);
	});

	it('freiwillig Versicherte zahlen auf alles, ohne Freibetrag, bis zur Grenze', () => {
		const p = person('a', { insurance: 'voluntary' });
		const list = [
			income('g', { grossCents: 200_000 }),
			income('b', { kind: 'company', grossCents: 20_000 }),
			income('d', { kind: 'other', tax: 'capital', grossCents: 100_000, gainShare: 0.5 }),
			income('m', { kind: 'other', grossCents: 900_000 })
		];
		const r = deductions([p], list, R, false);
		expect(r.get('b')).toMatchObject({ healthCents: 3_500, careCents: 720 });
		expect(r.get('d')).toMatchObject({ healthCents: 8_450, careCents: 1_800 });
		// Bis zur Beitragsbemessungsgrenze bleiben 6.375 − 2.700 €.
		expect(r.get('m')!.careCents).toBe(Math.round(367_500 * 0.036));
	});

	it('ohne Einkommen selbst versichert: 20,5 % der Mindesteinnahmen', () => {
		expect(selfPaidHealth(R)).toBe(Math.round(137_667 * 0.205));
	});

	it('Pflichtversicherte zahlen auf private Renten, Miete und Depots nichts', () => {
		expect(one({ kind: 'other' })).toMatchObject({ healthCents: 0, careCents: 0 });
	});

	it('freiwillig Versicherte mit kleiner Rente zahlen auf die Mindesteinnahmen', () => {
		const r = one({ grossCents: 50_000 }, { insurance: 'voluntary' });
		expect(r.careCents).toBe(Math.round(137_667 * 0.036));
		expect(r.healthCents).toBe(Math.round(50_000 * 0.0875 + 87_667 * 0.169));
	});

	it('privat Versicherte zahlen keine Kassenbeiträge, ihr Beitrag mindert die Steuer', () => {
		const without = one({ grossCents: 300_000 }, { insurance: 'private' });
		expect(without).toMatchObject({ healthCents: 0, careCents: 0 });
		const premium = one({ grossCents: 300_000 }, { insurance: 'private', premiumCents: 50_000 });
		expect(premium.taxCents).toBeLessThan(without.taxCents);
	});
});

describe('Steuern auf Einnahmen', () => {
	it('Beispiel Anna und Ben: gemeinsame Steuer, verteilt nach dem steuerpflichtigen Teil', () => {
		const list = [
			income('ga', { tax: 'cohort', grossCents: 148_000, freeCents: 148_000 * 0.035 }),
			income('gb', {
				personId: 'b',
				tax: 'cohort',
				grossCents: 104_000,
				freeCents: 104_000 * 0.045
			}),
			income('bb', { personId: 'b', kind: 'company', grossCents: 27_000 })
		];
		const r = deductions([person('a'), person('b')], list, R, true);
		const sum = addDeductions([...r.values()]);
		expect(sum.taxCents).toBeGreaterThanOrEqual(4_322 - 2);
		expect(sum.taxCents).toBeLessThanOrEqual(4_322 + 2);
		expect(r.get('ga')!.taxCents / r.get('bb')!.taxCents).toBeCloseTo(
			(148_000 * 0.965) / 27_000,
			1
		);
	});

	it('kleine Renten bleiben steuerfrei', () => {
		expect(deductions([person('a')], [income('x')], R, false).get('x')!.taxCents).toBe(0);
	});

	it('Ertragsanteil und steuerfreie Einnahmen', () => {
		const of = (extra: Partial<DeductIncome>) =>
			deductions(
				[person('a')],
				[income('x', { kind: 'other', grossCents: 500_000, ...extra })],
				R,
				false
			).get('x')!.taxCents;
		expect(of({ tax: 'yield', yieldMilliPct: 17_000 })).toBe(0);
		expect(of({ tax: 'free' })).toBe(0);
		expect(of({ tax: 'full' })).toBeGreaterThan(100_000);
	});

	it('Abgeltungsteuer nur auf Gewinne nach Teilfreistellung und Sparer-Pauschbetrag', () => {
		const draw = income('d', {
			personId: null,
			kind: 'other',
			tax: 'capital',
			grossCents: 100_000,
			gainShare: 0.5,
			exemptionBp: 3000
		});
		const of = (n: number) =>
			deductions(
				['a', 'b'].slice(0, n).map((id) => person(id)),
				[draw],
				R,
				false
			).get('d')!.capitalTaxCents;
		expect(of(1)).toBe(Math.round((35_000 - 100_000 / 12) * 0.26375));
		expect(of(2)).toBe(Math.round((35_000 - 200_000 / 12) * 0.26375));
	});

	it('arbeitet die andere Person noch, bestimmt ihr Gehalt den Steuersatz mit', () => {
		const list = [income('x', { grossCents: 150_000 })];
		const tax = (salaryCents: number, joint: boolean) =>
			deductions([person('a'), person('b', { retired: false, salaryCents })], list, R, joint).get(
				'x'
			)!.taxCents;
		expect(tax(0, true)).toBe(0);
		expect(tax(350_000, true)).toBeGreaterThan(20_000);
		expect(tax(350_000, false)).toBe(tax(0, false));
	});

	it('ohne Einnahmen gibt es keine Abzüge', () => {
		expect(deductions([person('a')], [], R, true).size).toBe(0);
		expect(deductionSum(NO_DEDUCTION)).toBe(0);
	});
});

describe('Abzüge in Worten', () => {
	const d = { healthCents: 1, careCents: 1, taxCents: 1, capitalTaxCents: 0 };
	const base = { from: '2051-09', taxShareMilliPct: 96_500, deduction: d };

	it('gesetzliche Rente nennt halben Beitrag und Besteuerungsanteil', () => {
		const r = describeDeduction({ ...base, group: 'statutory', tax: 'cohort' }, ['statutory'], R);
		expect(r.hint).toBe('pflichtversichert (KVdR)');
		expect(r.lines.map((l) => l.note)).toEqual([
			'halber Beitrag, 8,75 %',
			'ganzer Beitrag, 3,6 %',
			'96,5 % der Rente steuerpflichtig (Beginn 2051)'
		]);
	});

	it('Betriebsrente mit und ohne Freibetrag', () => {
		const text = (deduction: typeof d, i: 'statutory' | 'voluntary') =>
			describeDeduction({ ...base, group: 'company', tax: 'full', deduction }, [i], R);
		expect(text(d, 'statutory').hint).toBe('über dem Freibetrag von 206,50 €');
		expect(text(d, 'statutory').lines[0].note).toBe('17,5 % auf den Teil über dem Freibetrag');
		expect(text(NO_DEDUCTION, 'statutory')).toEqual({
			hint: 'bis 206,50 € beitragsfrei',
			lines: []
		});
		expect(text(d, 'voluntary').lines[0].note).toBe('ganzer Beitrag, 17,5 %');
	});

	it('Vermögen und private Versicherung', () => {
		const text = (list: Parameters<typeof describeDeduction>[1]) =>
			describeDeduction({ ...base, group: 'assets', tax: 'capital' }, list, R);
		expect(text(['statutory', 'private']).hint).toBe('keine Kassenbeiträge');
		expect(text(['voluntary', 'statutory']).lines[0].note).toBe('16,9 % auf Gewinne');
		expect(text(['private']).hint).toMatch(/privat versichert/);
		expect(
			describeDeduction({ ...base, group: 'statutory', tax: 'cohort' }, ['voluntary'], R).hint
		).toBe('freiwillig gesetzlich versichert');
	});
});
