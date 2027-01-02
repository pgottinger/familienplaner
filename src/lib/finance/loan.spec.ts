import { describe, expect, it } from 'vitest';
import {
	amortize,
	compareSpecials,
	comparePlan,
	planDueCents,
	formatBp,
	formatRate,
	initialRepaymentMilliPct,
	monthlyInterest,
	monthsBetween,
	NOT_COVERED,
	paymentFromInitialRepayment,
	periodAt,
	regularSpecialPerMonth,
	residualAfter,
	residualOnDate,
	specialDue,
	specialLabel,
	specialLimitCents,
	summarize,
	TOO_LONG,
	yearsOf,
	type LoanPeriod,
	type LoanRow,
	type LoanSpecial,
	type LoanTerms
} from './loan.ts';
import { ALL_MONTHS, MONTH_NAMES, maskOf, monthShort } from './months.ts';

/**
 * Tilgungsplan (Issue #114, Stufe 3, Kommentar 4: T-130 bis T-140, T-142, T-250). Referenz:
 * erfundenes Darlehen 320.000 €, 3,800 %, Rate 1.546,67 €, erste Rate 11/2023 (Kommentar 3).
 * Die Referenzwerte stammen aus einem unabhängigen Python-Skript nach derselben Konvention
 * (Kommentar 3, „Referenzwerte“) und stehen dort auch in den Mockups (Bilder 10 und 15).
 */
const LOAN: LoanTerms = {
	principalCents: 32_000_000,
	firstPaymentMonth: '2023-11',
	rateMilliPct: 3800,
	paymentCents: 154_667,
	fixedUntilMonth: '2038-10',
	specialLimitBp: 500,
	convention: 'monthly_30_360'
};
const MONTHLY_200: LoanSpecial = {
	kind: 'monthly',
	month: null,
	fromMonth: '2024-01',
	toMonth: null,
	amountCents: 20_000
};

function rows(terms = LOAN, specials: LoanSpecial[] = [], periods: LoanPeriod[] = []): LoanRow[] {
	const r = amortize(terms, periods, specials);
	if (!r.ok) throw new Error(r.error);
	return r.rows;
}

const at = (list: LoanRow[], month: string) => list.find((r) => r.month === month)!;

describe('Tilgungsplan nach monthly_30_360 (E-12)', () => {
	it('T-130: erste und zweite Rate stimmen auf den Cent', () => {
		const [first, second] = rows();
		expect(first).toMatchObject({
			month: '2023-11',
			payment: 154_667,
			interest: 101_333,
			principal: 53_334,
			special: 0,
			residual: 31_946_666
		});
		expect(second).toMatchObject({ interest: 101_164, principal: 53_503, residual: 31_893_163 });
	});

	it('T-131: ohne Sondertilgung Restschuld 2026-12 und 2038-10, letzte Rate 2051-11, Zinsen gesamt', () => {
		const r = rows();
		expect(residualAfter(LOAN.principalCents, r, '2026-12')).toBe(29_849_955);
		expect(residualAfter(LOAN.principalCents, r, '2038-10')).toBe(19_087_495);
		expect(r.at(-1)!.month).toBe('2051-11');
		expect(summarize(LOAN, r, '2026-12').totalInterest).toBe(20_084_962);
	});

	it('T-132: mit 200 € Sondertilgung jeden Monat ab 2024-01 (AN-7)', () => {
		const r = rows(LOAN, [MONTHLY_200]);
		expect(residualAfter(LOAN.principalCents, r, '2026-11')).toBe(29_170_875);
		expect(residualAfter(LOAN.principalCents, r, '2026-12')).toBe(29_088_582);
		expect(residualAfter(LOAN.principalCents, r, '2038-10')).toBe(14_315_659);
		expect(r.at(-1)).toMatchObject({ month: '2046-10', interest: 22, principal: 6869, special: 0 });
		const c = compareSpecials(LOAN, r, amortize(LOAN), '2026-12');
		expect(c.with.totalInterest).toBe(16_000_316);
		expect(c.interestSaved).toBe(4_084_646);
		expect(c.monthsEarlier).toBe(61);
	});

	it('T-133: Monatszeilen 2026 und eine jährliche Sondertilgung von 5.000 im Dezember', () => {
		const r = rows(LOAN, [MONTHLY_200]);
		expect(at(r, '2026-01')).toMatchObject({
			interest: 95_187,
			principal: 59_480,
			special: 20_000,
			residual: 29_979_647
		});
		expect(at(r, '2026-12')).toMatchObject({
			interest: 92_374,
			principal: 62_293,
			special: 20_000,
			residual: 29_088_582
		});
		// Jahressummen wie im Mockup (Bild 10/15).
		const y2026 = yearsOf(r, null).find((y) => y.year === 2026)!;
		expect([y2026.interest, y2026.principal, y2026.special]).toEqual([1_125_459, 730_545, 240_000]);
		const yearly = rows(LOAN, [
			{ kind: 'yearly', month: 12, fromMonth: '2024-01', toMonth: null, amountCents: 500_000 }
		]);
		expect(residualAfter(LOAN.principalCents, yearly, '2026-12')).toBe(28_291_201);
	});

	it('T-134: Tilgung und Sondertilgung ergeben genau den Darlehensbetrag, Rest nie negativ, letzte Rate ≤ Rate', () => {
		for (const specials of [[], [MONTHLY_200]]) {
			const r = rows(LOAN, specials);
			const repaid = r.reduce((s, x) => s + x.principal + x.special, 0);
			expect(repaid).toBe(LOAN.principalCents);
			expect(r.every((x) => x.residual >= 0)).toBe(true);
			expect(r.at(-1)!.residual).toBe(0);
			expect(r.at(-1)!.payment).toBeLessThanOrEqual(LOAN.paymentCents);
			expect(r.at(-1)!.payment).toBe(r.at(-1)!.interest + r.at(-1)!.principal);
		}
	});

	it('T-135: eine Sondertilgung über der Restschuld wird gekürzt, der Plan endet', () => {
		const r = rows(LOAN, [
			{ kind: 'once', month: null, fromMonth: '2024-06', toMonth: null, amountCents: 99_000_000 }
		]);
		expect(r.at(-1)!.month).toBe('2024-06');
		expect(r.at(-1)!.residual).toBe(0);
		const before = at(r, '2024-05').residual;
		const last = r.at(-1)!;
		expect(last.special).toBe(before - last.principal);
	});

	it('T-136: ein Jahr über dem Sondertilgungsrecht (5 % = 16.000 €) ist markiert, 12 × 200 nicht', () => {
		const limit = specialLimitCents(LOAN);
		expect(limit).toBe(1_600_000);
		const r = rows(LOAN, [
			MONTHLY_200,
			{ kind: 'once', month: null, fromMonth: '2027-03', toMonth: null, amountCents: 1_400_000 }
		]);
		const years = yearsOf(r, limit);
		expect(years.find((y) => y.year === 2026)!.specialOverLimit).toBe(false);
		expect(years.find((y) => y.year === 2027)!.special).toBe(1_640_000);
		expect(years.find((y) => y.year === 2027)!.specialOverLimit).toBe(true);
		expect(yearsOf(r, null).some((y) => y.specialOverLimit)).toBe(false);
		expect(specialLimitCents({ ...LOAN, specialLimitBp: null })).toBeNull();
	});

	it('T-137: deckt die Rate die Zinsen nicht, bricht die Rechnung mit Fehler ab', () => {
		const r = amortize({ ...LOAN, paymentCents: 101_333 });
		expect(r).toMatchObject({ ok: false, error: NOT_COVERED, month: '2023-11' });
		expect(r.rows).toEqual([]);
		// Später nicht mehr gedeckt (Anschluss mit hohem Zins): Zeilen bis dahin bleiben.
		const later = amortize(LOAN, [
			{ fromMonth: '2025-01', rateMilliPct: 20_000, paymentCents: 1000 }
		]);
		expect(later.ok).toBe(false);
		expect(later.rows.at(-1)!.month).toBe('2024-12');
	});

	it('T-137: nach 600 Monaten ist Schluss (keine Endlosschleife)', () => {
		const r = amortize({ ...LOAN, paymentCents: 101_334 });
		expect(r).toMatchObject({ ok: false, error: TOO_LONG });
		expect(r.rows).toHaveLength(600);
	});

	it('T-138: Anschlussfinanzierung ab 2038-11 mit 4,500 % und neuer Rate, vorher unverändert', () => {
		const base = rows(LOAN, [MONTHLY_200]);
		const period = { fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 };
		const r = rows(LOAN, [MONTHLY_200], [period]);
		expect(
			r.slice(
				0,
				base.findIndex((x) => x.month === '2038-11')
			)
		).toEqual(
			base.slice(
				0,
				base.findIndex((x) => x.month === '2038-11')
			)
		);
		const nov = at(r, '2038-11');
		expect(nov.rateMilliPct).toBe(4500);
		expect(nov.interest).toBe(monthlyInterest(14_315_659, 4500));
		expect(nov.payment).toBe(120_000);
		expect(periodAt(LOAN, [period], '2038-10').rateMilliPct).toBe(3800);
		expect(periodAt(LOAN, [period], '2040-01').paymentCents).toBe(120_000);
	});

	it('T-139: anfängliche Tilgung 2 % ergibt die Rate 1.546,67 €', () => {
		expect(paymentFromInitialRepayment(32_000_000, 3800, 2000)).toBe(154_667);
		expect(initialRepaymentMilliPct(LOAN)).toBe(2000);
		expect(initialRepaymentMilliPct({ ...LOAN, principalCents: 0 })).toBe(0);
	});

	it('T-140: bei 0 % ist es reine Tilgung, Laufzeit = Betrag ÷ Rate aufgerundet', () => {
		const r = rows({ ...LOAN, rateMilliPct: 0, principalCents: 125_000, paymentCents: 10_000 });
		expect(r).toHaveLength(13);
		expect(r.every((x) => x.interest === 0)).toBe(true);
		expect(r.at(-1)!.payment).toBe(5000);
	});

	it('T-250: 600 Monate mit 30 Sondertilgungen rechnen schnell', () => {
		const specials: LoanSpecial[] = Array.from({ length: 30 }, (_, i) => ({
			kind: 'once',
			month: null,
			fromMonth: `${2030 + i}-06`,
			toMonth: null,
			amountCents: 100
		}));
		const terms = { ...LOAN, paymentCents: 101_500 };
		const start = performance.now();
		const r = amortize(terms, [], specials);
		expect(performance.now() - start).toBeLessThan(50);
		expect(r.rows.length).toBeGreaterThan(500);
	});
});

describe('Kennzahlen und Stichtage', () => {
	it('die aktuelle Restschuld steht nach der Rate des Vormonats (Rate am Monatsende)', () => {
		const r = rows(LOAN, [MONTHLY_200]);
		const s = summarize(LOAN, r, '2026-12');
		expect(s).toMatchObject({
			paidThrough: '2026-11',
			currentResidual: 29_170_875,
			fixedEndResidual: 14_315_659,
			debtFreeMonth: '2046-10'
		});
		expect(summarize(LOAN, r, '2023-11')).toMatchObject({
			paidThrough: null,
			currentResidual: 32_000_000
		});
		expect(summarize({ ...LOAN, fixedUntilMonth: null }, r, '2026-12').fixedEndResidual).toBeNull();
		expect(summarize(LOAN, r, '2060-01').currentResidual).toBe(0);
	});

	it('die Restschuld an einem Tag zählt die Rate erst am Monatsletzten (US-15)', () => {
		const r = rows(LOAN, [MONTHLY_200]);
		expect(residualOnDate(LOAN.principalCents, r, '2025-12-31')).toBe(30_059_127);
		expect(residualOnDate(LOAN.principalCents, r, '2026-12-15')).toBe(29_170_875);
		expect(residualOnDate(LOAN.principalCents, r, '2026-02-28')).toBe(at(r, '2026-02').residual);
		expect(residualOnDate(LOAN.principalCents, r, '2023-10-01')).toBe(32_000_000);
	});

	it('ohne gültigen Plan ohne Sondertilgung gibt es keine Ersparnis', () => {
		const c = compareSpecials(
			LOAN,
			rows(),
			{ ok: false, error: 'x', month: '2024-01', rows: [] },
			'2026-12'
		);
		expect(c).toMatchObject({ without: null, interestSaved: null, monthsEarlier: null });
	});

	it('Monate zwischen zwei Monaten', () => {
		expect(monthsBetween('2046-10', '2051-11')).toBe(61);
		expect(monthsBetween('2026-12', '2026-01')).toBe(-11);
	});
});

describe('Sondertilgungen (US-14)', () => {
	it('monatlich, jährlich und einmalig sind nur in ihren Monaten fällig', () => {
		const yearly: LoanSpecial = {
			kind: 'yearly',
			month: 12,
			fromMonth: '2024-01',
			toMonth: '2026-12',
			amountCents: 1
		};
		expect(specialDue(yearly, '2025-12')).toBe(true);
		expect(specialDue(yearly, '2025-11')).toBe(false);
		expect(specialDue(yearly, '2027-12')).toBe(false);
		expect(specialDue({ ...MONTHLY_200, toMonth: '2024-03' }, '2024-04')).toBe(false);
		expect(specialDue(MONTHLY_200, '2023-12')).toBe(false);
		expect(specialDue({ ...MONTHLY_200, kind: 'once' }, '2024-01')).toBe(true);
		expect(specialDue({ ...MONTHLY_200, kind: 'once' }, '2024-02')).toBe(false);
	});

	it('Texte für die Anzeige', () => {
		const name = (n: number) => MONTH_NAMES[n - 1];
		expect(specialLabel(MONTHLY_200, monthShort, name)).toBe('jeden Monat ab 01/2024');
		expect(
			specialLabel(
				{ kind: 'yearly', month: 12, fromMonth: '2024-01', toMonth: '2030-12', amountCents: 1 },
				monthShort,
				name
			)
		).toBe('jährlich im Dezember ab 01/2024 bis 12/2030');
		expect(specialLabel({ ...MONTHLY_200, kind: 'once' }, monthShort, name)).toBe(
			'einmalig 01/2024'
		);
		expect(formatRate(3800)).toBe('3,800 %');
		expect(formatRate(-125)).toBe('−0,125 %');
		expect(formatBp(500)).toBe('5 %');
		expect(formatBp(250)).toBe('2,5 %');
		expect(formatBp(1025)).toBe('10,25 %');
	});
});

describe('Plan und Kredit (E-20)', () => {
	const items = (special: number) => [
		{
			name: 'Kreditrate Baudarlehen',
			part: 'payment' as const,
			monthlyCents: 154_667,
			dueCents: 154_667
		},
		{
			name: 'Sondertilgung monatlich',
			part: 'special' as const,
			monthlyCents: special,
			dueCents: special
		}
	];
	const special250 = { ...MONTHLY_200, amountCents: 25_000 };

	it('T-142: Plan-Posten 200 € und Kredit-Sondertilgung 250 € weichen ab, die Rate nicht', () => {
		const r = rows(LOAN, [special250]);
		const lines = comparePlan(items(20_000), LOAN, [], [special250], r, '2026-12');
		expect(lines).toEqual([
			{
				part: 'payment',
				planCents: 154_667,
				loanCents: 154_667,
				items: ['Kreditrate Baudarlehen'],
				averaged: false,
				differs: false
			},
			{
				part: 'special',
				planCents: 20_000,
				loanCents: 25_000,
				items: ['Sondertilgung monatlich'],
				averaged: false,
				differs: true
			}
		]);
	});

	it('passen Plan und Kredit, gibt es keinen Hinweis; im Monatsschnitt zählen jährliche mit einem Zwölftel', () => {
		const yearly: LoanSpecial = {
			kind: 'yearly',
			month: 12,
			fromMonth: '2024-01',
			toMonth: null,
			amountCents: 120_000
		};
		const once: LoanSpecial = { ...yearly, kind: 'once', fromMonth: '2026-12' };
		expect(regularSpecialPerMonth([MONTHLY_200, yearly, once], '2026-12')).toBe(30_000);
		const r = rows(LOAN, [MONTHLY_200]);
		expect(
			comparePlan(items(20_000), LOAN, [], [MONTHLY_200], r, '2026-12').some((l) => l.differs)
		).toBe(false);
		// Ohne verweisende Posten: keine Zeilen.
		expect(comparePlan([], LOAN, [], [MONTHLY_200], r, '2026-12')).toEqual([]);
	});

	describe('jährliche Sondertilgung neben der monatlichen', () => {
		const monthly: LoanSpecial = { ...MONTHLY_200, amountCents: 23_700 };
		const yearly: LoanSpecial = {
			kind: 'yearly',
			month: 4,
			fromMonth: '2024-01',
			toMonth: null,
			amountCents: 200_000
		};
		const specials = [monthly, yearly];
		const yearlyItem = (dueMonths: number, month: string) => ({
			name: 'Sondertilgung jährlich',
			part: 'special' as const,
			monthlyCents: 16_667,
			dueCents: planDueCents(200_000, 'year', dueMonths, month)
		});
		const line = (month: string, dueMonths: number | null) =>
			comparePlan(
				[...items(23_700), ...(dueMonths === null ? [] : [yearlyItem(dueMonths, month)])],
				LOAN,
				[],
				specials,
				rows(LOAN, specials),
				month
			)[1];

		it('zählt nur im fälligen Monat, nicht als Zwölftel in jedem Monat', () => {
			expect(line('2027-01', null)).toMatchObject({
				planCents: 23_700,
				loanCents: 23_700,
				differs: false
			});
			// Im April fehlt sie im Plan.
			expect(line('2027-04', null)).toMatchObject({
				planCents: 23_700,
				loanCents: 223_700,
				differs: true
			});
		});

		it('passt zum Jahresposten mit demselben Fälligkeitsmonat', () => {
			expect(line('2027-01', maskOf([4]))).toMatchObject({ planCents: 23_700, differs: false });
			expect(line('2027-04', maskOf([4]))).toMatchObject({ planCents: 223_700, differs: false });
			expect(line('2027-04', maskOf([5]))).toMatchObject({ planCents: 23_700, differs: true });
		});

		it('wird im Monatsschnitt verglichen, wenn der Jahresposten keinen Fälligkeitsmonat hat', () => {
			for (const month of ['2027-01', '2027-04']) {
				expect(line(month, ALL_MONTHS)).toMatchObject({
					planCents: 40_367,
					loanCents: 40_367,
					averaged: true,
					differs: false
				});
			}
		});

		it('ein Jahresposten mit mehreren Fälligkeitsmonaten verteilt sich auf diese', () => {
			expect(planDueCents(200_000, 'year', maskOf([4, 10]), '2027-10')).toBe(100_000);
			expect(planDueCents(200_000, 'year', maskOf([4, 10]), '2027-05')).toBe(0);
		});
	});

	it('F7: mehrere jährliche Sondertilgungen werden je Sondertilgung ÷ 12 gerundet', () => {
		const y = (amountCents: number): LoanSpecial => ({
			kind: 'yearly',
			month: 6,
			fromMonth: '2024-01',
			toMonth: null,
			amountCents
		});
		// 100 ÷ 12 = 8,33 → 8 je Sondertilgung, zusammen 16 (nicht 200 ÷ 12 = 17).
		expect(regularSpecialPerMonth([y(100), y(100)], '2026-12')).toBe(16);
	});

	it('nach der letzten Rate oder vor der ersten zählt die Rate laut Kredit als 0', () => {
		const r = rows(LOAN, [MONTHLY_200]);
		const after = comparePlan(items(20_000), LOAN, [], [MONTHLY_200], r, '2047-01');
		expect(after.every((l) => l.loanCents === 0 && l.differs)).toBe(true);
		const before = comparePlan(items(20_000), LOAN, [], [MONTHLY_200], r, '2023-10');
		expect(before[0].loanCents).toBe(0);
	});

	it('eine Anschlussfinanzierung ändert die erwartete Rate ab ihrem Monat', () => {
		const period = { fromMonth: '2038-11', rateMilliPct: 4500, paymentCents: 120_000 };
		const r = rows(LOAN, [MONTHLY_200], [period]);
		const line = comparePlan(items(20_000), LOAN, [period], [MONTHLY_200], r, '2039-01')[0];
		expect(line).toMatchObject({ loanCents: 120_000, differs: true });
	});
});
