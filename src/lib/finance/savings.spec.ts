import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, maskOf } from './months.ts';
import {
	deviation,
	deviationText,
	capitalGainsTax,
	CHART_FORECAST_YEARS,
	forecastEnd,
	formatMilliPct,
	formatReturns,
	formatTenthsPct,
	history,
	historicReturn,
	maskLabel,
	SOLL_LIMIT_CENTS,
	historyRange,
	plannedRates,
	projectCurve,
	rhythmMask,
	rhythmOf,
	sectionAt,
	targetAt,
	targetCurve,
	targetOn,
	targetStatus,
	yearlyTax,
	type SavingsSection,
	type TaxSettings
} from './savings.ts';

/**
 * Referenzwerte mit einem unabhängigen Python-Skript nach derselben Konvention gerechnet
 * (Decimal, ROUND_HALF_UP; Rate am Monatsanfang, Monatszins = Rendite ÷ 12, je Monat auf
 * Cent gerundet): Issue #114, Kommentar 4, T-127 bis T-129.
 */
const section = (extra: Partial<SavingsSection> = {}): SavingsSection => ({
	fromMonth: '2025-01',
	startCents: 1200000,
	rateCents: 40000,
	rateMonths: ALL_MONTHS,
	returnMilliPct: 0,
	targetCents: null,
	targetMonth: null,
	...extra
});

describe('Soll-Kurve des Sparplans', () => {
	it('ohne Rendite: 12.000 € und 400 € im Monat ab 01/2025 ergeben 11/2026 21.200,00 € (T-127)', () => {
		const curve = targetCurve([section()], '2026-11');
		expect(curve).toHaveLength(23);
		expect(curve[0]).toEqual({
			month: '2025-01',
			cents: 1240000,
			rate: 40000,
			interest: 0,
			extra: 0,
			tax: 0
		});
		expect(targetAt(curve, '2026-11')).toBe(2120000);
	});

	it('mit 5 % p. a. ergibt 11/2026 genau 22.878,65 € (T-128, Referenzrechnung)', () => {
		const curve = targetCurve([section({ returnMilliPct: 5000 })], '2026-11');
		expect(targetAt(curve, '2025-01')).toBe(1245167);
		expect(targetAt(curve, '2025-12')).toBe(1754596);
		expect(targetAt(curve, '2026-10')).toBe(2238372);
		expect(targetAt(curve, '2026-11')).toBe(2287865);
	});

	it('ein neuer Abschnitt setzt am Soll des Vormonats an, ohne Sprung (T-129)', () => {
		const flat = targetCurve(
			[section(), section({ fromMonth: '2026-07', startCents: null, rateCents: 50000 })],
			'2026-11'
		);
		expect(targetAt(flat, '2026-06')).toBe(1920000);
		expect(targetAt(flat, '2026-07')).toBe(1970000);
		expect(targetAt(flat, '2026-11')).toBe(2170000);
		const withReturn = targetCurve(
			[
				section({ returnMilliPct: 5000 }),
				section({ fromMonth: '2026-07', startCents: null, rateCents: 50000, returnMilliPct: 5000 })
			],
			'2026-11'
		);
		expect(targetAt(withReturn, '2026-06')).toBe(2042444);
		expect(targetAt(withReturn, '2026-07')).toBe(2101163);
		expect(targetAt(withReturn, '2026-11')).toBe(2338494);
	});

	it('ein Abschnitt mit eigenem Startstand setzt das Soll neu', () => {
		const curve = targetCurve(
			[section(), section({ fromMonth: '2026-01', startCents: 500000, rateCents: 0 })],
			'2026-02'
		);
		expect(targetAt(curve, '2025-12')).toBe(1680000);
		expect(targetAt(curve, '2026-01')).toBe(500000);
	});

	it('Reihenfolge der Abschnitte ist egal; vor dem Beginn gibt es kein Soll', () => {
		const a = section({ fromMonth: '2026-07', startCents: null, rateCents: 50000 });
		expect(targetCurve([a, section()], '2026-08')).toEqual(targetCurve([section(), a], '2026-08'));
		expect(targetCurve([section()], '2024-12')).toEqual([]);
		expect(targetCurve([], '2026-12')).toEqual([]);
		expect(targetAt(targetCurve([section()], '2025-03'), '2024-12')).toBeNull();
	});

	it('Randfälle: Rendite 0, negative Rendite, nur vierteljährliche Rate (T-271)', () => {
		const negative = targetCurve(
			[section({ startCents: 1000000, rateCents: 0, returnMilliPct: -2000 })],
			'2025-12'
		);
		expect(targetAt(negative, '2025-12')).toBe(980182);
		expect(negative[0].interest).toBe(-1667);
		const quarterly = targetCurve(
			[
				section({
					fromMonth: '2026-02',
					startCents: null,
					rateCents: 100000,
					rateMonths: rhythmMask('quarterly', '2026-02')
				})
			],
			'2026-12'
		);
		expect(quarterly.map((p) => p.cents)).toEqual([
			100000, 100000, 100000, 200000, 200000, 200000, 300000, 300000, 300000, 400000, 400000
		]);
	});
});

describe('Rhythmus der Rate', () => {
	it('vierteljährlich, halbjährlich und jährlich ab dem Monat des Abschnitts', () => {
		expect(rhythmMask('monthly', '2026-05')).toBe(ALL_MONTHS);
		expect(rhythmMask('quarterly', '2026-02')).toBe(maskOf([2, 5, 8, 11]));
		expect(rhythmMask('halfyearly', '2026-11')).toBe(maskOf([5, 11]));
		expect(rhythmMask('yearly', '2026-12')).toBe(maskOf([12]));
	});

	it('erkennt den Rhythmus einer Maske, sonst „custom“', () => {
		expect(rhythmOf(ALL_MONTHS, '2026-01')).toBe('monthly');
		expect(rhythmOf(maskOf([2, 5, 8, 11]), '2026-05')).toBe('quarterly');
		expect(rhythmOf(maskOf([1, 2]), '2026-01')).toBe('custom');
	});

	it('der geltende Abschnitt ist der letzte mit Beginn bis zum Monat', () => {
		const a = section();
		const b = section({ fromMonth: '2026-07' });
		expect(sectionAt([b, a], '2026-06')).toBe(a);
		expect(sectionAt([b, a], '2026-07')).toBe(b);
		expect(sectionAt([a], '2024-12')).toBeNull();
	});
});

describe('Abweichung Soll/Ist', () => {
	it('Ist 22.140,00 gegen Soll 22.878,65 ergibt −738,65 € bzw. −3,2 % (T-270)', () => {
		const d = deviation(2214000, 2287865);
		expect(d).toEqual({ cents: -73865, tenthsPct: -32 });
		expect(deviationText(d!)).toBe('738,65 € unter Soll (−3,2 %)');
	});

	it('fehlender Ist-Monat ergibt keine Abweichung (nicht −Soll), Soll 0 keinen Prozentwert', () => {
		expect(deviation(null, 2287865)).toBeNull();
		expect(deviation(1000, null)).toBeNull();
		expect(deviation(1000, 0)).toEqual({ cents: 1000, tenthsPct: null });
		expect(deviationText({ cents: 1000, tenthsPct: null })).toBe('10,00 € über Soll');
		expect(deviationText({ cents: 0, tenthsPct: 0 })).toBe('genau im Soll');
	});

	it('Prozent und Rendite als Text', () => {
		expect(formatTenthsPct(15)).toBe('+1,5 %');
		expect(formatTenthsPct(0)).toBe('0,0 %');
		expect(formatMilliPct(5000)).toBe('5 %');
		expect(formatMilliPct(2750)).toBe('2,75 %');
		expect(formatMilliPct(-1500)).toBe('−1,5 %');
	});
});

describe('Monatsliste mit Lücken (US-10)', () => {
	const entry = (month: string, balanceCents: number, contributionCents: number | null = null) => ({
		month,
		balanceCents,
		contributionCents,
		comment: ''
	});

	it('ein fehlender Monat ist eine Lücke, keine 0; die Veränderung danach bleibt leer', () => {
		const rows = history(
			[entry('2026-06', 100000), entry('2026-08', 130000, 20000), entry('2026-09', 125000, 20000)],
			[],
			'2026-06',
			'2026-09'
		);
		expect(rows.map((r) => r.month)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09']);
		expect(rows[1]).toMatchObject({ entry: null, change: null, deviation: null });
		expect(rows[2].change).toBeNull();
		expect(rows[3]).toMatchObject({ change: -5000, valueChange: -25000 });
	});

	it('Soll und Abweichung je Monat aus der Kurve', () => {
		const curve = targetCurve([section()], '2025-02');
		const rows = history([entry('2025-02', 1300000)], curve, '2025-01', '2025-02');
		expect(rows[0]).toMatchObject({ soll: 1240000, deviation: null });
		expect(rows[1]).toMatchObject({ soll: 1280000, deviation: { cents: 20000, tenthsPct: 16 } });
		expect(history([], curve, '2025-03', '2025-02')).toEqual([]);
	});

	it('Zeitraum vom ersten Stand bzw. Sparplanbeginn bis zum letzten Stand bzw. Vormonat', () => {
		expect(historyRange([], [], '2026-11')).toBeNull();
		expect(historyRange([{ month: '2026-03' }, { month: '2026-05' }], [], '2026-11')).toEqual({
			from: '2026-03',
			to: '2026-05'
		});
		expect(historyRange([{ month: '2026-03' }], [{ fromMonth: '2025-01' }], '2026-11')).toEqual({
			from: '2025-01',
			to: '2026-11'
		});
		expect(historyRange([], [{ fromMonth: '2027-01' }], '2026-11')).toEqual({
			from: '2027-01',
			to: '2027-01'
		});
	});
});

describe('Ziel des Sparplans', () => {
	it('Ziel erreicht vor dem Zieldatum (T-271)', () => {
		const s = targetStatus([section({ targetCents: 2000000, targetMonth: '2027-12' })], '2026-11')!;
		expect(s.reachedIn).toBe('2026-08');
		expect(s.sollAtTarget).toBe(2640000);
	});

	it('Ziel nicht erreicht: Soll im Zielmonat; ohne Zielmonat bis zum Horizont gesucht', () => {
		const s = targetStatus([section({ targetCents: 5000000, targetMonth: '2026-12' })], '2026-11')!;
		expect(s).toMatchObject({ reachedIn: null, sollAtTarget: 2160000 });
		const open = targetStatus([section({ targetCents: 1300000 })], '2026-11')!;
		expect(open).toMatchObject({ reachedIn: '2025-03', sollAtTarget: null, targetMonth: null });
		expect(targetStatus([section()], '2026-11')).toBeNull();
	});
});

describe('Prognose, Grenzen und Ratenmonate (Review)', () => {
	it('Ziel ohne Zielmonat: Prognose bis 50 Jahre voraus (F-K6)', () => {
		const forecast = targetStatus([section({ targetCents: 10_000_000 })], '2026-11')!;
		// 12.000 + 220 × 400 = 100.000 € im 220. Monat ab 01/2025.
		expect(forecast.reachedIn).toBe('2043-04');
		const never = targetStatus([section({ rateCents: 0, targetCents: 10_000_000 })], '2026-11')!;
		expect(never.reachedIn).toBeNull();
	});

	it('extreme Eingaben bleiben sichere Ganzzahlen (S-K5)', () => {
		const curve = targetCurve(
			[section({ startCents: 1_000_000_000, rateCents: 1_000_000_000, returnMilliPct: 20_000 })],
			'2076-12'
		);
		for (const p of curve) {
			expect(Number.isSafeInteger(p.cents)).toBe(true);
			expect(Math.abs(p.cents)).toBeLessThanOrEqual(SOLL_LIMIT_CENTS);
		}
		expect(curve.at(-1)!.cents).toBe(SOLL_LIMIT_CENTS);
		expect(Number.isSafeInteger(deviation(0, curve.at(-1)!.cents)!.cents * 1000)).toBe(true);
	});

	it('Ratenmonate als Text für „wie bisher“ (F-K7)', () => {
		expect(maskLabel(rhythmMask('quarterly', '2026-02'))).toBe('Februar, Mai, August, November');
		expect(maskLabel(ALL_MONTHS)).toBe('jeden Monat');
	});
});

describe('Prognose im Diagramm und Ziel nur mit Monat', () => {
	it('Ziel nur mit Zielmonat: Soll im Zielmonat, kein Zielbetrag und kein „erreicht“', () => {
		const s = targetStatus([section({ targetMonth: '2027-12' })], '2026-11')!;
		// 12.000 + 36 × 400 = 26.400 € im 36. Monat ab 01/2025.
		expect(s).toEqual({
			targetCents: null,
			targetMonth: '2027-12',
			reachedIn: null,
			sollAtTarget: 2640000
		});
	});

	it('die Prognose reicht bis zum Zielmonat', () => {
		const sections = [section({ targetMonth: '2035-06' })];
		expect(forecastEnd(sections, '2026-11', targetStatus(sections, '2026-11'))).toBe('2035-06');
	});

	it('mit Zielbetrag ohne Monat bis zu dem Monat, in dem das Soll ihn erreicht', () => {
		const sections = [section({ targetCents: 10_000_000 })];
		expect(forecastEnd(sections, '2026-11', targetStatus(sections, '2026-11'))).toBe('2043-04');
	});

	it('ein nahes Ziel zeigt trotzdem ein Jahr Prognose', () => {
		const sections = [section({ targetMonth: '2027-02' })];
		expect(forecastEnd(sections, '2026-11', targetStatus(sections, '2026-11'))).toBe('2027-11');
	});

	it('ohne Ziel oder mit vergangenem Ziel reicht die Prognose zehn Jahre voraus', () => {
		expect(CHART_FORECAST_YEARS).toBe(10);
		expect(forecastEnd([section()], '2026-11', null)).toBe('2036-11');
		const past = [section({ targetMonth: '2025-06' })];
		expect(forecastEnd(past, '2026-11', targetStatus(past, '2026-11'))).toBe('2036-11');
	});

	it('ohne Sparplan gibt es keine Prognose', () => {
		expect(forecastEnd([], '2026-11', null)).toBeNull();
	});
});

describe('Weitere Einzahlungen (Zulagen) im Soll', () => {
	it('eine Zulage geht am Monatsanfang ein und wird ab dann mitverzinst', () => {
		const extras = new Map([['2025-03', 50000]]);
		const plain = targetCurve([section({ returnMilliPct: 5000 })], '2025-12');
		const withExtra = targetCurve([section({ returnMilliPct: 5000 })], '2025-12', extras);
		expect(withExtra[1]).toEqual(plain[1]);
		expect(withExtra[2].extra).toBe(50000);
		// 500 € mehr, im März mit 5 % ÷ 12 verzinst: 500 + 2,08 €.
		expect(withExtra[2].cents - plain[2].cents).toBe(50208);
		expect(withExtra.at(-1)!.cents - plain.at(-1)!.cents).toBeGreaterThan(50208);
	});

	it('Ziel und Prognose zählen die Zulagen mit', () => {
		const extras = new Map([['2026-04', 100000]]);
		const s = targetStatus([section({ targetMonth: '2026-12' })], '2026-11', extras)!;
		expect(s.sollAtTarget).toBe(2160000 + 100000);
	});

	it('Raten laut Sparplan je Monat: vor dem Beginn 0, Rhythmus beachtet', () => {
		const sections = [
			section({ fromMonth: '2026-11', rateCents: 15000 }),
			section({
				fromMonth: '2027-07',
				rateCents: 45000,
				rateMonths: rhythmMask('quarterly', '2027-07')
			})
		];
		const year2026 = plannedRates(sections, ['2026-10', '2026-11', '2026-12']);
		expect(year2026).toEqual({ totalCents: 30000, perMonth: [0, 15000, 15000] });
		const months2027 = Array.from(
			{ length: 12 },
			(_, i) => `2027-${String(i + 1).padStart(2, '0')}`
		);
		// Januar bis Juni je 150 €, dann Juli und Oktober je 450 €.
		expect(plannedRates(sections, months2027).totalCents).toBe(6 * 15000 + 2 * 45000);
	});
});

describe('Steuern im Depot (Ansicht „mit Steuern“)', () => {
	const etf = (extra: Partial<TaxSettings> = {}): TaxSettings => ({
		allowanceCents: 100_000,
		partialExemptionBp: 3000,
		churchTaxBp: 0,
		...extra
	});

	it('Abgeltungsteuer mit Soli: 26,375 %; mit Kirchensteuer 8 % bzw. 9 % ermäßigt', () => {
		expect(capitalGainsTax(100_000, 0)).toBe(26_375);
		// 1.000 € ÷ 4,08 = 245,10 KapESt, Soli 13,48, KiSt 19,61.
		expect(capitalGainsTax(100_000, 800)).toBe(24_510 + 1_348 + 1_961);
		// 1.000 € ÷ 4,09 = 244,50 KapESt, Soli 13,45, KiSt 22,01.
		expect(capitalGainsTax(100_000, 900)).toBe(24_450 + 1_345 + 2_201);
		expect(capitalGainsTax(0, 0)).toBe(0);
		expect(capitalGainsTax(-5_000, 0)).toBe(0);
	});

	it('Teilfreistellung und Freistellungsauftrag mindern den steuerpflichtigen Ertrag', () => {
		// 3.000 € Ertrag, 30 % frei → 2.100 €, minus 1.000 € → 1.100 € × 26,375 % = 290,13 €.
		expect(yearlyTax(300_000, etf())).toBe(29_013);
		// Ertrag unter dem Freistellungsauftrag: keine Steuer.
		expect(yearlyTax(140_000, etf())).toBe(0);
		// Verlustjahr: keine Steuer (kein Verlustvortrag).
		expect(yearlyTax(-50_000, etf())).toBe(0);
	});

	it('die Steuer des Jahres geht im Dezember vom Soll ab und mindert den Zinseszins', () => {
		const sections = [section({ startCents: 10_000_000, rateCents: 0, returnMilliPct: 6000 })];
		const plain = targetCurve(sections, '2026-12');
		const taxed = targetCurve(sections, '2026-12', undefined, etf({ allowanceCents: 0 }));
		// Bis November gleich, im Dezember die Steuer auf den Jahresertrag 2025.
		expect(taxed[10]).toEqual(plain[10]);
		const gain2025 = plain.slice(0, 12).reduce((sum, p) => sum + p.interest, 0);
		expect(taxed[11].tax).toBe(yearlyTax(gain2025, etf({ allowanceCents: 0 })));
		expect(taxed[11].cents).toBe(plain[11].cents - taxed[11].tax);
		expect(taxed.at(-1)!.tax).toBeGreaterThan(0);
		expect(plain.every((p) => p.tax === 0)).toBe(true);
	});
});

describe('Fortschreibung vom Stand und bisherige Rendite', () => {
	it('vom Soll aus fortgeschrieben ergibt sich genau das Soll (gleiche Rechnung)', () => {
		const sections = [section({ returnMilliPct: 5000 })];
		const soll = targetCurve(sections, '2030-12');
		const from = { month: '2026-11', cents: targetAt(soll, '2026-11')! };
		const projected = projectCurve(sections, from, '2030-12');
		expect(projected[0].month).toBe('2026-12');
		expect(projected.at(-1)!.cents).toBe(soll.at(-1)!.cents);
	});

	it('vom niedrigeren Stand aus bleibt die Fortschreibung unter dem Soll; feste Rendite möglich', () => {
		const sections = [section({ returnMilliPct: 5000 })];
		const from = { month: '2026-11', cents: 2_214_000 };
		const plan = projectCurve(sections, from, '2027-11');
		const soll = targetCurve(sections, '2027-11');
		expect(plan.at(-1)!.cents).toBeLessThan(soll.at(-1)!.cents);
		const zero = projectCurve(sections, from, '2027-11', undefined, null, 0);
		// Ohne Rendite: Stand + 12 Raten.
		expect(zero.at(-1)!.cents).toBe(2_214_000 + 12 * 40_000);
		expect(projectCurve(sections, from, '2026-11')).toEqual([]);
		expect(projectCurve([], from, '2027-11')).toEqual([]);
	});

	it('bisherige Rendite: 10.000 € wachsen in 12 Monaten auf 10.616,78 € → 6 % p. a.', () => {
		const balances = [
			{ month: '2025-01', balanceCents: 1_000_000, contributionCents: null },
			{ month: '2026-01', balanceCents: 1_061_678, contributionCents: null }
		];
		expect(historicReturn(balances, [])).toBe(6000);
	});

	it('bisherige Rendite zählt die Raten des Sparplans bzw. „davon eingezahlt“ als Einzahlung', () => {
		const sections = [section({ rateCents: 40_000, returnMilliPct: 5000 })];
		const soll = targetCurve(sections, '2026-11');
		const balances = [
			{ month: '2025-01', balanceCents: targetAt(soll, '2025-01')!, contributionCents: null },
			{ month: '2026-11', balanceCents: targetAt(soll, '2026-11')!, contributionCents: null }
		];
		// Genau nach Soll gespart: bisherige Rendite = angenommene (bis auf Rundung).
		expect(Math.abs(historicReturn(balances, sections)! - 5000)).toBeLessThanOrEqual(5);
		// Mit eingetragenem „davon eingezahlt“ 0 € im letzten Monat zählt die Rate dort nicht.
		const withEntry = [balances[0], { ...balances[1], contributionCents: 0 }];
		expect(historicReturn(withEntry, sections)!).toBeGreaterThan(5000);
	});

	it('ohne genug Verlauf oder ohne Lösung keine bisherige Rendite', () => {
		const one = [{ month: '2026-01', balanceCents: 1_000_000, contributionCents: null }];
		expect(historicReturn(one, [])).toBeNull();
		const short = [...one, { month: '2026-03', balanceCents: 1_100_000, contributionCents: null }];
		expect(historicReturn(short, [])).toBeNull();
		// Verdreifacht in vier Monaten: weit über ± 50 % p. a.
		const wild = [...one, { month: '2026-05', balanceCents: 3_000_000, contributionCents: null }];
		expect(historicReturn(wild, [])).toBeNull();
	});
});

describe('Stichtag mitten im Monat (Issue #224)', () => {
	const flat = section({ fromMonth: '2026-11', startCents: 1_200_000, rateCents: 60_000 });
	const plan = [{ ...flat, returnMilliPct: 5000 }];

	it('Soll am Stichtag: Rate ab Monatsanfang, Zins nach Tagen, am Monatsletzten das Monatssoll', () => {
		const curve = targetCurve(plan, '2026-11');
		// 12.600 € × 5 % ÷ 12 = 52,50 € im November.
		expect(targetOn(curve, '2026-11-10')).toBe(1_261_750);
		expect(targetOn(curve, '2026-11-30')).toBe(targetAt(curve, '2026-11'));
		expect(targetOn(curve, '2026-10-31')).toBeNull();
	});

	it('Steuer im Dezember zählt erst am Monatsletzten', () => {
		const tax: TaxSettings = { allowanceCents: 0, partialExemptionBp: 0, churchTaxBp: 0 };
		const curve = targetCurve(plan, '2026-12', undefined, tax);
		const { cents, tax: paid } = curve.at(-1)!;
		expect(paid).toBeGreaterThan(0);
		expect(targetOn(curve, '2026-12-30')!).toBeGreaterThan(cents);
		expect(targetOn(curve, '2026-12-31')).toBe(cents);
	});

	it('Fortschreibung verzinst erst die restlichen Tage des Monats', () => {
		const curve = targetCurve(plan, '2027-03');
		const from = { month: '2026-11', date: '2026-11-10', cents: targetOn(curve, '2026-11-10')! };
		const end = projectCurve(plan, from, '2027-03').at(-1)!.cents;
		// Genau im Soll gestartet: am Ende wieder das Soll (bis auf Zins auf den Zins des Monats).
		expect(Math.abs(end - targetAt(curve, '2027-03')!)).toBeLessThanOrEqual(10);
	});

	it('bisherige Rendite rechnet mit den Tagen, nicht mit ganzen Monaten', () => {
		const balance = (date: string, balanceCents: number) => ({
			month: date.slice(0, 7),
			date,
			balanceCents,
			contributionCents: null
		});
		const curve = targetCurve(plan, '2027-11');
		const at = (date: string) => balance(date, targetOn(curve, date)!);
		expect(historicReturn([at('2026-11-10'), at('2027-11-20')], plan)).toBe(5000);
		expect(historicReturn([at('2026-11-10'), at('2027-02-09')], plan)).toBeNull();
		expect(historicReturn([at('2026-11-10'), at('2027-02-10')], plan)).not.toBeNull();
	});
});

describe('Rendite der Abschnitte als Text', () => {
	it('gleiche Renditen einmal, Wechsel mit Monat', () => {
		expect(formatReturns([section({ returnMilliPct: 5000 })])).toBe('5 %');
		expect(
			formatReturns([
				section({ fromMonth: '2027-07', returnMilliPct: 6000 }),
				section({ returnMilliPct: 5000 }),
				section({ fromMonth: '2026-01', returnMilliPct: 5000 })
			])
		).toBe('5 %, ab 07/2027 6 %');
	});
});
