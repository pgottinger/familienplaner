import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, maskOf } from './months.ts';
import {
	deviation,
	deviationText,
	formatMilliPct,
	formatTenthsPct,
	history,
	maskLabel,
	SOLL_LIMIT_CENTS,
	historyRange,
	rhythmMask,
	rhythmOf,
	sectionAt,
	targetAt,
	targetCurve,
	targetStatus,
	type SavingsSection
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
		expect(curve[0]).toEqual({ month: '2025-01', cents: 1240000, rate: 40000, interest: 0 });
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
