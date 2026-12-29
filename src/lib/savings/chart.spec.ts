import { describe, expect, it } from 'vitest';
import { CHART_FRAME, growthFrame, niceMax, savingsChart } from './chart.ts';
import type { ChartPoint } from './ledger.ts';

describe('niceMax', () => {
	it.each([
		[0, 1000],
		[500, 1000],
		[20124, 25000],
		[25000, 25000],
		[25001, 30000],
		[31400, 40000],
		[150_00, 150_00],
		[1_234_567, 1_500_000]
	])('%i Cent → %i', (cents, max) => {
		expect(niceMax(cents)).toBe(max);
	});
});

describe('growthFrame', () => {
	it('behält am Handy und vor dem Messen die feste Fläche', () => {
		expect(growthFrame(0)).toEqual({ frame: CHART_FRAME, fs: 9 });
		expect(growthFrame(324).frame).toBe(CHART_FRAME);
	});

	it('zeichnet darüber in echten Pixeln und wird höchstens 320 px hoch', () => {
		expect(growthFrame(510.4)).toMatchObject({ frame: { width: 510, height: 285 }, fs: 12 });
		expect(growthFrame(900).frame).toMatchObject({ width: 900, height: 320 });
	});
});

const point = (month: string, paid: number, interest: number, future: boolean): ChartPoint => ({
	month,
	paid,
	interest,
	future
});

describe('savingsChart', () => {
	const months = Array.from({ length: 13 }, (_, i) => {
		const m = 3 + i;
		const month = `${2026 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}`;
		return point(month, (i + 1) * 1000, i * 100, i > 9);
	});

	it('stapelt die Zinsen über dem Eingezahlten', () => {
		const c = savingsChart(months);
		const { left, bottom } = CHART_FRAME.pad;
		const base = CHART_FRAME.height - bottom;
		expect(c.paidPath.startsWith(`M${left},`)).toBe(true);
		expect(c.paidPath).toContain(`${left},${base}`);
		expect(c.paidPath.endsWith(' Z')).toBe(true);
		// Oberkante der Zinsfläche liegt über (kleineres y) der Unterkante
		const top = Number(c.interestPath.split(' L')[12].split(',')[1]);
		const bottomEdge = Number(c.interestPath.split(' L')[13].split(',')[1]);
		expect(top).toBeLessThan(bottomEdge);
	});

	it('setzt „heute“ an den letzten Monat, der nicht in der Zukunft liegt, und markiert das Ende', () => {
		const c = savingsChart(months);
		expect(c.todayX).toBeCloseTo(38 + (9 / 12) * (340 - 38 - 8), 0);
		expect(c.end?.x).toBe(332);
		expect(c.ticks.map((t) => t.cents)).toEqual([0, 7500, 15000]);
	});

	it('beschriftet jeden sechsten Monat und den letzten rechtsbündig', () => {
		expect(savingsChart(months).labels.map((l) => [l.text, l.anchor])).toEqual([
			['Mär 26', 'start'],
			['Sep 26', 'middle'],
			['Mär 27', 'end']
		]);
	});

	it('beschriftet bei vielen Monaten seltener, damit sich nichts überlappt', () => {
		const many = Array.from({ length: 48 }, (_, i) =>
			point(
				`${2025 + Math.floor((i + 3) / 12)}-${String(((i + 3) % 12) + 1).padStart(2, '0')}`,
				i * 1000,
				0,
				i > 23
			)
		);
		for (const measured of [309, 476, 540]) {
			const { frame, fs } = growthFrame(measured);
			const labels = savingsChart(many, frame, fs).labels;
			expect(labels.map((l) => l.text)).toEqual(['Apr 25', 'Apr 26', 'Apr 27', 'Apr 28', 'Mär 29']);
		}
	});

	it('ohne Zukunft keine Linie „heute“, ohne Punkte leere Flächen', () => {
		expect(
			savingsChart(months.slice(0, 5).map((p) => ({ ...p, future: false }))).todayX
		).toBeNull();
		const empty = savingsChart([]);
		expect(empty).toMatchObject({ paidPath: '', interestPath: '', todayX: null, end: null });
	});

	it('zeichnet einen einzelnen Monat in der Mitte', () => {
		const c = savingsChart([point('2026-12', 500, 0, false)]);
		expect(c.end?.x).toBe(185);
	});
});
