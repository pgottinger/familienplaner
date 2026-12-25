/**
 * Geometrie der Finanz-Diagramme (Liquiditätsverlauf und Ist/Soll der Sparkonten).
 * Reine Funktionen: Die Komponenten zeichnen nur noch, was hier berechnet wird (Issue #72).
 */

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
	/** Indizes der beschrifteten Punkte (ohne Überlappung, der letzte immer). */
	labelled: number[];
	/** Index des tiefsten Stands (-1, wenn er nicht in der Reihe liegt). */
	minIndex: number;
}

/** Mindestabstand zweier Beschriftungen; zum rechtsbündigen letzten mehr Platz. */
const LABEL_GAP = 34;
const LABEL_GAP_LAST = 52;

export function liquidityChart(input: LiquidityChartInput, frame: ChartFrame): LiquidityChart {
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
		const gap = labelled.length === 1 ? LABEL_GAP_LAST : LABEL_GAP;
		if (i === series.length - 1 || last - x(i) >= gap) {
			labelled.push(i);
			last = x(i);
		}
	}

	let minIndex = series.findLastIndex((p) => p.date === input.minDate && p.balance === input.min);
	// Tiefster Stand erst durch Posten ohne Tag: liegt am Zyklusende, also am letzten Punkt.
	if (minIndex < 0) minIndex = series.findLastIndex((p) => p.balance === input.min);

	return { series, top, bottom, x, y, path, labelled, minIndex };
}

// --- Ist und Soll eines Sparkontos -------------------------------------------

export interface SavingsPoint {
	month: string;
	ist: number | null;
	soll: number | null;
}

export interface SavingsChart {
	top: number;
	bottom: number;
	x: (index: number) => number;
	y: (cents: number) => number;
	/** Beschriftung der y-Achse: größter und kleinster Wert (einer, wenn gleich). */
	yTicks: number[];
	/** Indizes der beschrifteten Monate: erster, mittlerer, letzter (ohne Doppelte). */
	ticks: number[];
	/** Linie aus Teilstücken: Jede Lücke (`null`) beginnt ein neues Stück (`M`). */
	path: (key: 'ist' | 'soll') => string;
}

export function savingsChart(points: SavingsPoint[], frame: ChartFrame): SavingsChart {
	const values = points.flatMap((p) => [p.ist, p.soll]).filter((v): v is number => v !== null);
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
	const x = (i: number) =>
		pad.left + (points.length <= 1 ? inner / 2 : (i / (points.length - 1)) * inner);

	function path(key: 'ist' | 'soll'): string {
		let d = '';
		let open = false;
		points.forEach((p, i) => {
			const v = p[key];
			if (v === null) {
				open = false;
				return;
			}
			d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
			open = true;
		});
		return d;
	}

	const ticks =
		points.length <= 1
			? points.map((_, i) => i)
			: [0, Math.floor((points.length - 1) / 2), points.length - 1].filter(
					(v, i, a) => a.indexOf(v) === i
				);

	return { top, bottom, x, y, yTicks: hi === lo ? [hi] : [hi, lo], ticks, path };
}
