import { describe, expect, it } from 'vitest';
import {
	liquidityChart,
	liquidityFrame,
	savingsChart,
	savingsFrame,
	withdrawalChart,
	type ChartFrame,
	type LiquidityChartInput,
	niceStep,
	wealthChart
} from './charts.ts';

// Einfache Zahlen: Innenfläche 100 × 100 ab (10, 10).
const FRAME: ChartFrame = {
	width: 120,
	height: 120,
	pad: { top: 10, right: 10, bottom: 10, left: 10 }
};

const input = (extra: Partial<LiquidityChartInput> = {}): LiquidityChartInput => ({
	start: '2027-01-01',
	startCents: 100_00,
	bufferCents: 0,
	days: [
		{ date: '2027-01-05', balance: 50_00 },
		{ date: '2027-01-15', balance: 0 }
	],
	min: 0,
	minDate: '2027-01-15',
	undated: null,
	...extra
});

describe('liquidityChart', () => {
	it('beginnt mit dem Startstand und hängt den Stand ohne Buchungstag als letzten Punkt an', () => {
		const chart = liquidityChart(input({ undated: -20_00 }), FRAME);
		expect(chart.series.map((p) => p.date)).toEqual(['2027-01-01', '2027-01-05', '2027-01-15', '']);
		expect(chart.series.at(-1)?.balance).toBe(-20_00);
	});

	it('bildet den höchsten Stand oben und den tiefsten unten ab', () => {
		const chart = liquidityChart(input(), FRAME);
		expect(chart.y(100_00)).toBe(10);
		expect(chart.y(0)).toBe(110);
		expect(chart.y(50_00)).toBe(60);
	});

	it('nimmt Puffer und Nulllinie in den Bereich auf, auch wenn kein Stand sie erreicht', () => {
		const chart = liquidityChart(
			input({ startCents: 80_00, days: [{ date: '2027-01-05', balance: 60_00 }], min: 60_00 }),
			{ ...FRAME }
		);
		expect(chart.bottom).toBe(0);
		const high = liquidityChart(input({ bufferCents: 500_00 }), FRAME);
		expect(high.top).toBe(500_00);
	});

	it('teilt bei überall gleichem Stand nicht durch null', () => {
		const chart = liquidityChart(
			input({ startCents: 0, days: [], min: 0, minDate: '2027-01-01' }),
			FRAME
		);
		expect(chart.y(0)).toBe(10);
		expect(chart.x(0)).toBe(10);
	});

	it('zeichnet eine Treppe bis zum rechten Rand', () => {
		const chart = liquidityChart(input(), FRAME);
		expect(chart.path).toBe('M10,10H60V60H110V110H110');
	});

	it('beschriftet den letzten Punkt immer und lässt zu dicht liegende weg', () => {
		const days = Array.from({ length: 10 }, (_, i) => ({
			date: `2027-01-${String(i + 2).padStart(2, '0')}`,
			balance: 100_00 - i * 10_00
		}));
		const chart = liquidityChart(input({ days, min: 10_00, minDate: '2027-01-11' }), FRAME);
		// Abstand je Punkt 10 Einheiten: zum letzten mindestens 52, danach mindestens 34.
		expect(chart.labelled).toEqual([10, 4]);
		// Größere Schrift braucht mehr Abstand: 62,4 zum letzten, dann 40,8.
		expect(liquidityChart(input({ days }), FRAME, 12).labelled).toEqual([10, 3]);
	});

	it('beschriftet runde Beträge innerhalb des Bereichs, auch unter null', () => {
		const chart = liquidityChart(
			input({
				startCents: 1560_00,
				days: [{ date: '2027-01-05', balance: 4980_00 }],
				min: -1200_00,
				undated: -1200_00
			}),
			FRAME
		);
		expect(chart.yTicks).toEqual([0, 2000_00, 4000_00]);
		expect(liquidityChart(input({ startCents: 0, days: [] }), FRAME).yTicks).toEqual([0]);
		expect(liquidityChart(input({ undated: -100_00 }), FRAME).yTicks).toEqual([
			-100_00, -50_00, 0, 50_00, 100_00
		]);
	});

	it('zeichnet in echten Pixeln: am Handy 320 × 150, am Desktop bis 320 hoch mit Schrift 12', () => {
		const phone = liquidityFrame(0);
		expect([phone.frame.width, phone.frame.height, phone.fs]).toEqual([320, 150, 10]);
		const desktop = liquidityFrame(1400);
		expect([desktop.frame.width, desktop.frame.height, desktop.fs]).toEqual([1400, 320, 12]);
	});

	it('beschriftet den Startpunkt nicht', () => {
		const chart = liquidityChart(input({ days: [], min: 100_00, minDate: '2027-01-01' }), FRAME);
		expect(chart.labelled).toEqual([]);
	});

	it('markiert den tiefsten Stand an seinem Tag, bei Gleichstand den späteren', () => {
		const chart = liquidityChart(
			input({
				days: [
					{ date: '2027-01-05', balance: 0 },
					{ date: '2027-01-15', balance: 0 }
				],
				minDate: '2027-01-15'
			}),
			FRAME
		);
		expect(chart.minIndex).toBe(2);
	});

	it('markiert den tiefsten Stand am Zyklusende, wenn ihn erst die Posten ohne Tag erreichen', () => {
		const chart = liquidityChart(
			input({ undated: -30_00, min: -30_00, minDate: '2027-01-31' }),
			FRAME
		);
		expect(chart.minIndex).toBe(3);
	});

	it('markiert nichts, wenn der tiefste Stand nicht in der Reihe liegt', () => {
		expect(liquidityChart(input({ min: -1 }), FRAME).minIndex).toBe(-1);
	});
});

describe('savingsChart', () => {
	const points = [
		{ month: '2026-11', ist: 1000_00, soll: 1000_00 },
		{ month: '2026-12', ist: null, soll: 1100_00 },
		{ month: '2027-01', ist: 1150_00, soll: 1200_00 },
		{ month: '2027-02', ist: 1300_00, soll: null }
	];

	it('beginnt die y-Achse nicht bei 0, sondern knapp unter dem kleinsten Wert (Review F-K4)', () => {
		const chart = savingsChart(points, FRAME);
		// Spanne 300 €, Rand 8 % = 24 €.
		expect(chart.bottom).toBe(976_00);
		expect(chart.top).toBe(1324_00);
		expect(chart.yTicks).toEqual([1300_00, 1000_00]);
	});

	it('gibt bei nur einem Wert einen Rand von 5 % und eine Beschriftung', () => {
		const chart = savingsChart([{ month: '2027-01', ist: 1000_00, soll: null }], FRAME);
		expect(chart.top - 1000_00).toBe(50_00);
		expect(chart.yTicks).toEqual([1000_00]);
		// Ein einzelner Monat steht in der Mitte.
		expect(chart.x(0)).toBe(60);
		expect(chart.ticks).toEqual([0]);
	});

	it('gibt bei Stand 0 mindestens einen Euro Rand', () => {
		const chart = savingsChart([{ month: '2027-01', ist: 0, soll: 0 }], FRAME);
		expect(chart.top).toBe(100);
		expect(chart.bottom).toBe(-100);
	});

	it('kommt ohne Werte aus', () => {
		const chart = savingsChart([], FRAME);
		expect(chart.path('ist')).toBe('');
		expect(chart.ticks).toEqual([]);
	});

	it('beginnt nach jeder Lücke ein neues Teilstück', () => {
		const chart = savingsChart(points, FRAME);
		expect(chart.path('ist').match(/[ML]/g)).toEqual(['M', 'M', 'L']);
		expect(chart.path('soll').match(/[ML]/g)).toEqual(['M', 'L', 'L']);
		expect(chart.path('ist').startsWith('M10.0,')).toBe(true);
	});

	it('beschriftet ersten, mittleren und letzten Monat ohne Doppelte', () => {
		expect(savingsChart(points, FRAME).ticks).toEqual([0, 1, 3]);
		expect(savingsChart(points.slice(0, 2), FRAME).ticks).toEqual([0, 1]);
	});
});

describe('savingsChart mit Stichtagen (Issue #224)', () => {
	const point = (date: string) => ({ month: date.slice(0, 7), date, ist: 1000_00, soll: null });

	it('setzt einen Stand an seinen Tag im Monat', () => {
		const points = [point('2026-09-30'), point('2026-10-31'), point('2026-11-15')];
		const chart = savingsChart(points, FRAME);
		const month = chart.x(1) - chart.x(0);
		expect(chart.x(2) - chart.x(1)).toBeCloseTo(month / 2);
		expect(chart.x(0)).toBe(10);
		expect(chart.indexAt(chart.x(1) + month * 0.2)).toBe(1);
		expect(chart.indexAt(chart.x(1) + month * 0.3)).toBe(2);
	});

	it('füllt die Breite auch, wenn der erste Stand mitten im Monat liegt', () => {
		const chart = savingsChart([point('2026-11-15'), point('2026-12-31')], FRAME);
		expect([chart.x(0), chart.x(1)]).toEqual([10, FRAME.width - FRAME.pad.right]);
	});
});

describe('savingsChart mit Prognose, Fortschreibung und Ziel', () => {
	const points = [
		{ month: '2026-10', ist: 1000_00, soll: 1000_00, forecast: false, proj: null, hist: null },
		{
			month: '2026-11',
			ist: 1100_00,
			soll: 1150_00,
			forecast: false,
			proj: 1100_00,
			hist: 1100_00
		},
		{ month: '2026-12', ist: null, soll: 1300_00, forecast: true, proj: 1250_00, hist: 1200_00 },
		{ month: '2027-01', ist: null, soll: 1450_00, forecast: true, proj: 1400_00, hist: 1300_00 }
	];

	it('die Prognose setzt am letzten Verlaufsmonat an, die Fläche beginnt dazwischen', () => {
		const chart = savingsChart(points, FRAME);
		expect(chart.forecastFrom).toBe(2);
		// x: 10, 43,3, 76,7, 110 → Mitte zwischen Index 1 und 2.
		expect(chart.forecastX).toBeCloseTo(60);
		expect(chart.path('soll', 'history').match(/[ML]/g)).toEqual(['M', 'L']);
		expect(chart.path('soll', 'forecast').match(/[ML]/g)).toEqual(['M', 'L', 'L']);
		expect(chart.path('proj').match(/[ML]/g)).toEqual(['M', 'L', 'L']);
	});

	it('Fortschreibungen und Zielbetrag gehören zum Wertebereich', () => {
		const chart = savingsChart(points, FRAME, { month: '2027-01', cents: 2000_00 });
		expect(chart.yTicks).toEqual([2000_00, 1000_00]);
		expect(chart.targetIndex).toBe(3);
		// Der Zielbetrag ist zugleich der größte Wert: keine zweite Beschriftung.
		expect(chart.targetTick).toBe(false);
		const mid = savingsChart(points, FRAME, { month: null, cents: 1200_00 });
		expect(mid.targetTick).toBe(true);
		expect(mid.targetIndex).toBe(-1);
	});

	it('Antippen wählt den nächsten Monat, begrenzt auf die Reihe', () => {
		const chart = savingsChart(points, FRAME);
		expect(chart.indexAt(10)).toBe(0);
		expect(chart.indexAt(70)).toBe(2);
		expect(chart.indexAt(500)).toBe(3);
		expect(chart.indexAt(-50)).toBe(0);
		expect(savingsChart([], FRAME).indexAt(50)).toBeNull();
	});

	it('breite Diagramme beschriften mehr Monate', () => {
		const many = Array.from({ length: 121 }, (_, i) => ({
			month: `m${i}`,
			ist: null,
			soll: i * 100
		}));
		const wide = savingsFrame(1000).frame;
		expect(savingsChart(many, wide).ticks.length).toBeGreaterThan(3);
		expect(savingsChart(many, savingsFrame(300).frame).ticks).toEqual([0, 60, 120]);
	});
});

describe('savingsFrame', () => {
	it('am Handy und vor dem Messen 320 × 180 mit Schrift 10', () => {
		expect(savingsFrame(0)).toEqual({
			frame: { width: 320, height: 180, pad: { top: 22, right: 8, bottom: 22, left: 56 } },
			fs: 10
		});
		expect(savingsFrame(311).frame.width).toBe(320);
	});

	it('am Desktop echte Breite, Höhe bis 360 und Schrift 12', () => {
		const { frame, fs } = savingsFrame(800);
		expect([frame.width, frame.height, fs]).toEqual([800, 280, 12]);
		expect(savingsFrame(2000).frame.height).toBe(360);
	});
});

describe('withdrawalChart', () => {
	it('beginnt die y-Achse bei 0 und legt den Höchstwert mit Rand darunter', () => {
		const chart = withdrawalChart([[100, 50, 0]], 3, FRAME);
		expect(chart.yTicks).toEqual([100, 0]);
		expect(chart.y(0)).toBe(110);
		expect(chart.y(108)).toBe(10);
		expect(chart.paths[0]).toBe('M10.0,17.4L60.0,63.7L110.0,110.0');
	});

	it('beschriftet oben das Kapital zu Beginn, auch wenn die Kurven darunter beginnen', () => {
		expect(withdrawalChart([[90, 80]], 2, FRAME, 100).yTicks).toEqual([100, 0]);
	});

	it('beschriftet Beginn, alle zehn Jahre und das Ende', () => {
		expect(withdrawalChart([new Array<number>(360).fill(1)], 360, FRAME).ticks).toEqual([
			0, 120, 240, 359
		]);
		expect(withdrawalChart([], 1, FRAME).ticks).toEqual([0]);
	});

	it('findet den Monat zur x-Position, auf die Reihe begrenzt', () => {
		const chart = withdrawalChart([[1, 2, 3]], 3, FRAME);
		expect(chart.indexAt(0)).toBe(0);
		expect(chart.indexAt(58)).toBe(1);
		expect(chart.indexAt(500)).toBe(2);
		expect(withdrawalChart([], 0, FRAME).indexAt(50)).toBeNull();
	});

	it('zeichnet ohne Werte eine leere Linie und eine Achse bei 0', () => {
		const chart = withdrawalChart([[]], 0, FRAME);
		expect(chart.paths).toEqual(['']);
		expect(chart.yTicks).toEqual([0]);
	});
});

describe('wealthChart', () => {
	const row = (month: string, cautious: number, middle: number, optimistic: number) => ({
		month,
		cautious,
		middle,
		optimistic
	});

	it('teilt die y-Achse in runde Schritte ab 0', () => {
		expect([niceStep(363, 4), niceStep(90, 4), niceStep(1000, 4)]).toEqual([100, 25, 250]);
		const chart = wealthChart([row('2027-01', 0, 0, 0), row('2028-01', 200, 300, 363)], FRAME);
		expect(chart.yTicks).toEqual([0, 100, 200, 300, 400]);
		expect(chart.y(0)).toBe(110);
		expect(chart.y(400)).toBe(10);
	});

	it('legt Monate nach ihrem Abstand auf die x-Achse und beschriftet runde Jahre', () => {
		const chart = wealthChart(
			[row('2027-01', 1, 1, 1), row('2037-01', 1, 1, 1), row('2067-01', 1, 1, 1)],
			FRAME
		);
		expect(chart.x('2037-01')).toBeCloseTo(35);
		expect(chart.years).toEqual([2030, 2040, 2050, 2060]);
		expect([chart.indexAt(0), chart.indexAt(40), chart.indexAt(500)]).toEqual([0, 1, 2]);
	});

	it('die Fläche reicht vom kleinsten zum größten Szenario, auch wenn sie sich kreuzen', () => {
		const chart = wealthChart([row('2027-01', 0, 50, 100), row('2028-01', 100, 50, 0)], FRAME);
		expect(chart.band).toBe('M10.0,10.0L110.0,10.0L110.0,110.0L10.0,110.0Z');
	});

	it('ohne Reihen oder ohne Vermögen bleibt das Diagramm leer', () => {
		const empty = wealthChart([], FRAME);
		expect(empty).toMatchObject({ yTicks: [0], years: [], band: '' });
		expect(empty.paths.middle).toBe('');
		expect(empty.indexAt(50)).toBeNull();
		expect(wealthChart([row('2027-01', 0, 0, 0)], FRAME).yTicks).toEqual([0]);
	});
});
