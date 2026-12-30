/**
 * Geometrie der Finanz-Diagramme (Liquiditätsverlauf und Ist/Soll der Sparkonten).
 * Reine Funktionen: Die Komponenten zeichnen nur noch, was hier berechnet wird (Issue #72).
 */

import { monthShare } from './months.ts';

/** Zeichenfläche in SVG-Einheiten mit Innenabstand für Achsenbeschriftungen. */
export interface ChartFrame {
	width: number;
	height: number;
	pad: { top: number; right: number; bottom: number; left: number };
}

/** Senkrechte Abbildung Cent → y innerhalb des Rahmens (oben = `top`, unten = `bottom`). */
function scaleY(frame: ChartFrame, top: number, bottom: number): (cents: number) => number {
	const span = top - bottom || 1;
	const inner = frame.height - frame.pad.top - frame.pad.bottom;
	return (cents) => frame.pad.top + ((top - cents) / span) * inner;
}

// --- Liquiditätsverlauf -------------------------------------------------------

export interface LiquidityChartInput {
	/** Erster Tag des Zyklus ("YYYY-MM-DD"). */
	start: string;
	startCents: number;
	bufferCents: number;
	/** Stand am Ende jedes Buchungstags. */
	days: { date: string; balance: number }[];
	/** Tiefster Stand und sein Tag. */
	min: number;
	minDate: string;
	/** Stand nach den Posten ohne Buchungstag (letzter Punkt „ohne Tag“), sonst null. */
	undated: number | null;
}

export interface LiquidityChart {
	/** Startstand, dann die Buchungstage, zuletzt ggf. „ohne Tag“ (`date` leer). */
	series: { date: string; balance: number }[];
	top: number;
	bottom: number;
	x: (index: number) => number;
	y: (cents: number) => number;
	/** Treppenlinie: Der Stand gilt bis zum nächsten Buchungstag, dann bis zum rechten Rand. */
	path: string;
	/** Runde Werte der Achse, die im Bereich liegen (0 immer dabei). */
	yTicks: number[];
	/** Indizes der beschrifteten Punkte (ohne Überlappung, der letzte immer). */
	labelled: number[];
	/** Index des tiefsten Stands (-1, wenn er nicht in der Reihe liegt). */
	minIndex: number;
}

/** Mindestabstand zweier Beschriftungen (Schrift 10); zum rechtsbündigen letzten mehr Platz. */
const LABEL_GAP = 34;
const LABEL_GAP_LAST = 52;

/**
 * Zeichenfläche des Verlaufs in echten Pixeln wie `savingsFrame`: Schrift und Linien wachsen
 * nicht mit. Links Platz für die Beträge, Höhe 35 % der Breite (150 bis 320).
 */
export function liquidityFrame(measured: number): { frame: ChartFrame; fs: number } {
	const { frame, fs } = savingsFrame(measured);
	const height = Math.round(Math.min(320, Math.max(150, frame.width * 0.35)));
	return { frame: { ...frame, height }, fs };
}

export function liquidityChart(
	input: LiquidityChartInput,
	frame: ChartFrame,
	fs = 10
): LiquidityChart {
	const series = [
		{ date: input.start, balance: input.startCents },
		...input.days,
		...(input.undated === null ? [] : [{ date: '', balance: input.undated }])
	];
	// Puffer, Nulllinie und Startstand liegen immer im sichtbaren Bereich.
	const values = [...series.map((p) => p.balance), input.bufferCents, 0, input.startCents];
	const top = Math.max(...values);
	const bottom = Math.min(...values);
	const y = scaleY(frame, top, bottom);
	const { pad, width } = frame;
	const x = (i: number) =>
		pad.left +
		(series.length <= 1 ? 0 : (i / (series.length - 1)) * (width - pad.left - pad.right));

	const path =
		series
			.map((p, i) => (i === 0 ? `M${x(0)},${y(p.balance)}` : `H${x(i)}V${y(p.balance)}`))
			.join('') + `H${width - pad.right}`;

	// Von rechts nach links: der letzte Punkt immer, davor nur, was genug Abstand hat.
	const labelled: number[] = [];
	let last = -Infinity;
	for (let i = series.length - 1; i >= 1; i--) {
		const gap = ((labelled.length === 1 ? LABEL_GAP_LAST : LABEL_GAP) * fs) / 10;
		if (i === series.length - 1 || last - x(i) >= gap) {
			labelled.push(i);
			last = x(i);
		}
	}

	let minIndex = series.findLastIndex((p) => p.date === input.minDate && p.balance === input.min);
	// Tiefster Stand erst durch Posten ohne Tag: liegt am Zyklusende, also am letzten Punkt.
	if (minIndex < 0) minIndex = series.findLastIndex((p) => p.balance === input.min);

	const step = top > bottom ? niceStep(top - bottom, 4) : 0;
	const yTicks = [0];
	for (let v = step; step && v <= top; v += step) yTicks.push(v);
	for (let v = -step; step && v >= bottom; v -= step) yTicks.unshift(v);

	return { series, top, bottom, x, y, path, yTicks, labelled, minIndex };
}

// --- Ist und Soll eines Sparkontos -------------------------------------------

export interface SavingsPoint {
	month: string;
	/** Tag der Werte im Monat (Stichtag des Stands, Issue #224); ohne Angabe der Monatsletzte. */
	date?: string | null;
	ist: number | null;
	soll: number | null;
	/** Monat nach dem Verlauf (Prognose, nur Soll aus dem Sparplan). */
	forecast?: boolean;
	/** Fortschreibung vom Stand mit der angenommenen bzw. der bisherigen Rendite. */
	proj?: number | null;
	hist?: number | null;
}

export type SavingsKey = 'ist' | 'soll' | 'proj' | 'hist';

/** Ziel des Sparplans: Monat (Punkt auf dem Soll) und/oder Betrag (waagrechte Linie). */
export interface SavingsTarget {
	month: string | null;
	cents: number | null;
}

/**
 * Zeichenfläche für die gemessene Breite in Pixeln: am Handy (und vor dem Messen) 320
 * Einheiten, sonst die echte Breite, damit die Schrift nicht mitwächst. Höhe 35 % der Breite
 * (180 bis 360), Schrift am Desktop 12 statt 10, Ränder mit der Schrift skaliert.
 */
export function savingsFrame(measured: number): { frame: ChartFrame; fs: number } {
	const width = measured > 320 ? Math.round(measured) : 320;
	const height = Math.round(Math.min(360, Math.max(180, width * 0.35)));
	const fs = width > 500 ? 12 : 10;
	return {
		frame: { width, height, pad: { top: 2.2 * fs, right: 8, bottom: 2.2 * fs, left: 5.6 * fs } },
		fs
	};
}

export interface SavingsChart {
	top: number;
	bottom: number;
	/** Kleinster Wert (für Beschriftungen unten in der Fläche). */
	lo: number;
	x: (index: number) => number;
	y: (cents: number) => number;
	/** Beschriftung der y-Achse: größter und kleinster Wert (einer, wenn gleich). */
	yTicks: number[];
	/** Indizes der beschrifteten Monate: etwa alle 110 Einheiten, mindestens erster, mittlerer, letzter. */
	ticks: number[];
	/**
	 * Linie aus Teilstücken: Jede Lücke (`null`) beginnt ein neues Stück (`M`). `part` wählt den
	 * Verlauf, die Prognose (setzt am letzten Verlaufsmonat an, kein Spalt) oder alles.
	 */
	path: (key: SavingsKey, part?: 'history' | 'forecast' | 'all') => string;
	/** Erster Monat der Prognose (Index), sonst -1. */
	forecastFrom: number;
	/** Linker Rand der Prognosefläche (Mitte zwischen Verlauf und Prognose), sonst null. */
	forecastX: number | null;
	/** Monat des Ziels in der Reihe, sonst -1. */
	targetIndex: number;
	/** Zielbetrag an der y-Achse beschriften (nur mit genug Abstand zu den anderen Beträgen). */
	targetTick: boolean;
	/** Monat zur x-Position (Antippen), auf die Reihe begrenzt; null ohne Punkte. */
	indexAt: (svgX: number) => number | null;
}

/** Abstand der Monatsbeschriftungen in Einheiten. */
const TICK_GAP = 110;

export function savingsChart(
	points: SavingsPoint[],
	frame: ChartFrame,
	target: SavingsTarget | null = null
): SavingsChart {
	const values = [
		...points
			.flatMap((p) => [p.ist, p.soll, p.proj ?? null, p.hist ?? null])
			.filter((v): v is number => v !== null),
		...(target?.cents != null ? [target.cents] : [])
	];
	// Bereich von kleinstem bis größtem Wert mit etwas Rand, nicht ab 0 (Review F-K4): Sonst
	// liegen Ist und Soll bei großen Ständen als eine Linie oben am Rand.
	const lo = values.length ? Math.min(...values) : 0;
	const hi = values.length ? Math.max(...values) : 0;
	const margin = (hi - lo) * 0.08 || Math.max(Math.abs(hi) * 0.05, 100);
	const top = hi + margin;
	const bottom = lo - margin;
	const y = scaleY(frame, top, bottom);
	const { pad, width } = frame;
	const inner = width - pad.left - pad.right;
	/** Lage in Monaten: am Monatsletzten der Index, an einem Tag davor entsprechend weniger. */
	const place = (i: number) => {
		const date = points[i].date;
		if (!date) return i;
		const [day, days] = monthShare(date);
		return i - 1 + day / days;
	};
	const first = points.length ? place(0) : 0;
	const span = points.length ? place(points.length - 1) - first : 0;
	const x = (i: number) =>
		pad.left + (points.length <= 1 ? inner / 2 : ((place(i) - first) / span) * inner);

	const forecastFrom = points.findIndex((p) => p.forecast);
	const forecastX =
		forecastFrom < 0
			? null
			: forecastFrom === 0
				? pad.left
				: (x(forecastFrom - 1) + x(forecastFrom)) / 2;

	function path(key: SavingsKey, part: 'history' | 'forecast' | 'all' = 'all'): string {
		let d = '';
		let open = false;
		points.forEach((p, i) => {
			const inPart =
				part === 'all' ||
				(part === 'history'
					? !p.forecast
					: !!p.forecast || (forecastFrom > 0 && i === forecastFrom - 1));
			const v = inPart ? (p[key] ?? null) : null;
			if (v === null) {
				open = false;
				return;
			}
			d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
			open = true;
		});
		return d;
	}

	let ticks: number[];
	if (points.length <= 1) ticks = points.map((_, i) => i);
	else {
		const count = Math.max(3, Math.min(10, Math.floor(inner / TICK_GAP) + 1));
		ticks = Array.from({ length: count }, (_, j) =>
			Math.floor((j * (points.length - 1)) / (count - 1))
		).filter((v, i, a) => a.indexOf(v) === i);
	}

	const yTicks = hi === lo ? [hi] : [hi, lo];
	const targetIndex = target?.month ? points.findIndex((p) => p.month === target.month) : -1;
	const targetTick =
		target?.cents != null && yTicks.every((v) => Math.abs(y(v) - y(target.cents!)) > 12);

	const indexAt = (svgX: number) => {
		if (points.length === 0) return null;
		let best = 0;
		points.forEach((_, i) => {
			if (Math.abs(x(i) - svgX) <= Math.abs(x(best) - svgX)) best = i;
		});
		return best;
	};

	return {
		top,
		bottom,
		lo,
		x,
		y,
		yTicks,
		ticks,
		path,
		forecastFrom,
		forecastX,
		targetIndex,
		targetTick,
		indexAt
	};
}

// --- Entnahmeplan eines Depots (Issue #156) ----------------------------------

export interface WithdrawalChart {
	x: (index: number) => number;
	y: (cents: number) => number;
	/** Beschriftung der y-Achse: Höchstwert und 0. */
	yTicks: number[];
	/** Indizes der beschrifteten Monate: Beginn und alle zehn Jahre, zuletzt das Ende. */
	ticks: number[];
	/** Linie je Reihe (leer ohne Werte). */
	paths: string[];
	/** Monat zur x-Position (Antippen), auf die Reihe begrenzt; null ohne Monate. */
	indexAt: (svgX: number) => number | null;
}

/**
 * Kapital je Variante über die Monate der Entnahme. Die y-Achse beginnt bei 0 (das Kapital
 * fällt dorthin), oben mit etwas Rand über dem höchsten Wert; `startCents` (Kapital zu Beginn)
 * zählt mit, damit es an der Achse steht.
 */
export function withdrawalChart(
	series: number[][],
	months: number,
	frame: ChartFrame,
	startCents = 0
): WithdrawalChart {
	const hi = Math.max(0, startCents, ...series.flat());
	const top = hi * 1.08 || 100;
	const y = scaleY(frame, top, 0);
	const { pad, width } = frame;
	const inner = width - pad.left - pad.right;
	const x = (i: number) => pad.left + (months <= 1 ? inner / 2 : (i / (months - 1)) * inner);
	const paths = series.map((values) =>
		values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
	);
	const ticks: number[] = [];
	for (let i = 0; i < months - 1; i += 120) ticks.push(i);
	if (months > 0) ticks.push(months - 1);
	const indexAt = (svgX: number) => {
		if (months === 0) return null;
		const t = months <= 1 ? 0 : (svgX - pad.left) / inner;
		return Math.max(0, Math.min(months - 1, Math.round(t * (months - 1))));
	};
	return { x, y, yTicks: hi > 0 ? [hi, 0] : [0], ticks, paths, indexAt };
}

// --- Vermögensverlauf der Rente (Issue #153, Stufe 2) -------------------------

/** Vermögen am Anfang eines Monats je Szenario. */
export interface WealthRow {
	month: string;
	cautious: number;
	middle: number;
	optimistic: number;
}

export interface WealthChart {
	x: (month: string) => number;
	y: (cents: number) => number;
	/** Runde Beträge ab 0. */
	yTicks: number[];
	/** Beschriftete Jahre (alle 5 oder 10). */
	years: number[];
	paths: Record<'cautious' | 'middle' | 'optimistic', string>;
	/** Fläche zwischen kleinstem und größtem Szenario. */
	band: string;
	/** Reihe zur x-Position (Antippen); null ohne Reihen. */
	indexAt: (svgX: number) => number | null;
}

const monthNumber = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;

/** Runde Schrittweite (1, 2, 2,5 oder 5 mal Zehnerpotenz) für höchstens `count` Schritte. */
export function niceStep(max: number, count: number): number {
	const raw = max / count;
	const base = 10 ** Math.floor(Math.log10(raw));
	return base * ([1, 2, 2.5, 5].find((f) => f * base >= raw) ?? 10);
}

/** Drei Linien mit Spanne; die x-Achse ist nach Monaten geteilt, auch bei ungleichen Abständen. */
export function wealthChart(rows: WealthRow[], frame: ChartFrame): WealthChart {
	const { pad, width } = frame;
	const inner = width - pad.left - pad.right;
	const hi = Math.max(0, ...rows.flatMap((r) => [r.cautious, r.middle, r.optimistic]));
	const step = hi > 0 ? niceStep(hi, 4) : 0;
	const yTicks = step
		? Array.from({ length: Math.ceil(hi / step - 1e-9) + 1 }, (_, i) => i * step)
		: [0];
	const y = scaleY(frame, yTicks[yTicks.length - 1] || 100, 0);
	const from = rows.length ? monthNumber(rows[0].month) : 0;
	const span = rows.length ? monthNumber(rows[rows.length - 1].month) - from : 0;
	const x = (month: string) =>
		pad.left + (span ? ((monthNumber(month) - from) / span) * inner : inner / 2);
	const points = (value: (r: WealthRow) => number) =>
		rows.map((r) => `${x(r.month).toFixed(1)},${y(value(r)).toFixed(1)}`);
	const line = (value: (r: WealthRow) => number) =>
		rows.length ? `M${points(value).join('L')}` : '';
	const top = points((r) => Math.max(r.cautious, r.middle, r.optimistic));
	const bottom = points((r) => Math.min(r.cautious, r.middle, r.optimistic)).reverse();

	// Jahre, die mit ihrer Beschriftung nicht über den Rand ragen.
	const every = span > 25 * 12 ? 10 : 5;
	const years: number[] = [];
	const firstYear = Math.ceil(from / 12 / every) * every;
	for (let year = firstYear; rows.length && year * 12 <= from + span; year += every) {
		const at = x(`${year}-01`);
		if (at <= width - pad.right - 6) years.push(year);
	}
	return {
		x,
		y,
		yTicks,
		years,
		paths: {
			cautious: line((r) => r.cautious),
			middle: line((r) => r.middle),
			optimistic: line((r) => r.optimistic)
		},
		band: rows.length ? `M${[...top, ...bottom].join('L')}Z` : '',
		indexAt: (svgX) => {
			if (!rows.length) return null;
			let best = 0;
			rows.forEach((r, i) => {
				if (Math.abs(x(r.month) - svgX) < Math.abs(x(rows[best].month) - svgX)) best = i;
			});
			return best;
		}
	};
}
