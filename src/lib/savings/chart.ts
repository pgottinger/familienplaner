/**
 * Geometrie des Diagramms „So wächst das Geld“ (Issue #157): zwei gestapelte Flächen,
 * unten das Eingezahlte (teal), darüber die Zinsen (gelb), eine Linie bei „heute“.
 * Die Zahlen stehen zusätzlich im Satz über dem Diagramm und im Kontoauszug.
 */
import { monthAbbr } from './format.ts';
import type { ChartPoint } from './ledger.ts';

export interface ChartFrame {
	width: number;
	height: number;
	pad: { top: number; right: number; bottom: number; left: number };
}

export const CHART_FRAME: ChartFrame = {
	width: 340,
	height: 190,
	pad: { top: 14, right: 8, bottom: 24, left: 38 }
};

/**
 * Zeichenfläche für eine gemessene Breite: am Handy die feste Fläche (skaliert mit), darüber echte
 * Pixel, damit Schrift und Linien am großen Bildschirm nicht mitwachsen. Gleiches Seitenverhältnis
 * bis 320 px Höhe, damit beim Laden nichts springt.
 */
export function growthFrame(measured: number): { frame: ChartFrame; fs: number } {
	if (measured <= 400) return { frame: CHART_FRAME, fs: 9 };
	const width = Math.round(measured);
	const height = Math.round(Math.min(320, (width * CHART_FRAME.height) / CHART_FRAME.width));
	return { frame: { width, height, pad: { top: 20, right: 8, bottom: 28, left: 50 } }, fs: 12 };
}

/** Runde Obergrenze für die y-Achse (1 bis 8 × 10ⁿ), knapp über dem Höchstwert. */
export function niceMax(cents: number): number {
	if (cents <= 0) return 1000;
	const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
	const magnitude = 10 ** Math.floor(Math.log10(cents));
	const step = steps.find((s) => s * magnitude >= cents)! * magnitude;
	return Math.max(step, 1000);
}

export interface SavingsChart {
	paidPath: string;
	interestPath: string;
	/** x der Linie „heute“ (letzter Monat, der nicht in der Zukunft liegt), sonst null. */
	todayX: number | null;
	ticks: { cents: number; y: number }[];
	labels: { x: number; text: string; anchor: 'start' | 'middle' | 'end' }[];
	end: { x: number; y: number } | null;
}

const r = (n: number) => Math.round(n * 10) / 10;

export function savingsChart(
	points: ChartPoint[],
	frame: ChartFrame = CHART_FRAME,
	fs = 9
): SavingsChart {
	const { width, height, pad } = frame;
	const max = niceMax(Math.max(0, ...points.map((p) => p.paid + p.interest)));
	const n = points.length;
	const x = (i: number) =>
		r(pad.left + (n > 1 ? i / (n - 1) : 0.5) * (width - pad.left - pad.right));
	const y = (c: number) =>
		r(height - pad.bottom - (Math.max(0, c) / max) * (height - pad.top - pad.bottom));
	const area = (top: (p: ChartPoint) => number, bottom: (p: ChartPoint) => number) => {
		if (!n) return '';
		const up = points.map((p, i) => `${x(i)},${y(top(p))}`);
		const down = points.map((p, i) => `${x(i)},${y(bottom(p))}`).reverse();
		return `M${[...up, ...down].join(' L')} Z`;
	};
	const todayIndex = points.findLastIndex((p) => !p.future);
	// Beschriftung: jeder sechste Monat ab dem ersten, dazu der letzte (rechtsbündig). Reicht der
	// Platz nicht (etwa 5,5 Schriftgrößen je Monat), nur jeder zwölfte, 24. …
	const perMonth = n > 1 ? (width - pad.left - pad.right) / (n - 1) : 0;
	const minGap = 5.5 * fs;
	let step = 6;
	while (step < n && step * perMonth < minGap) step *= 2;
	const labels: SavingsChart['labels'] = [];
	points.forEach((p, i) => {
		const last = i === n - 1;
		if (i % step === 0 && !last && (n - 1 - i) * perMonth >= minGap)
			labels.push({
				x: x(i),
				text: monthAbbr(p.month, true),
				anchor: i === 0 ? 'start' : 'middle'
			});
		else if (last) labels.push({ x: x(i), text: monthAbbr(p.month, true), anchor: 'end' });
	});
	const last = points.at(-1);
	return {
		paidPath: area(
			(p) => p.paid,
			() => 0
		),
		interestPath: area(
			(p) => p.paid + p.interest,
			(p) => p.paid
		),
		todayX: todayIndex >= 0 && todayIndex < n - 1 ? x(todayIndex) : null,
		ticks: [0, max / 2, max].map((cents) => ({ cents, y: y(cents) })),
		labels,
		end: last ? { x: x(n - 1), y: y(last.paid + last.interest) } : null
	};
}
