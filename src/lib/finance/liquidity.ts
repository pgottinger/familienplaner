/**
 * Liquiditätsverlauf eines Kontos (Issue #114, US-22, F-10): Startstand am Tag des
 * Gehaltseingangs, dann je Buchungstag die Buchungen und der laufende Stand bis zum
 * Vortag des nächsten Gehaltseingangs (E-19). Rein und deterministisch.
 */
import { bookingDayInMonth } from './booking-day.ts';
import { addMonths, dayInMonth, monthEnd, previousDay } from './months.ts';
import { isActive, monthlyLegs, type PlanItem } from './plan.ts';

export interface Booking {
	itemId: string;
	name: string;
	cents: number;
}

export interface LiquidityDay {
	date: string;
	bookings: Booking[];
	/** Summe der Buchungen dieses Tages. */
	total: number;
	/** Stand am Ende des Tages. */
	balance: number;
	belowBuffer: boolean;
	belowZero: boolean;
}

export interface Liquidity {
	/** Erster und letzter Tag des Zyklus. */
	start: string;
	end: string;
	startCents: number;
	bufferCents: number;
	days: LiquidityDay[];
	/** Posten ohne Buchungstag, gerechnet am Zyklusende. */
	undated: { bookings: Booking[]; total: number; balance: number } | null;
	endCents: number;
	/** Tiefster Stand und sein Tag (Startstand zählt mit). */
	min: number;
	minDate: string;
}

/**
 * Zyklus zum Monat `month` bei Gehaltseingang am Tag `startDay`: Liegt der Tag in der
 * zweiten Monatshälfte (wie der 28. in der Tabelle), beginnt der Zyklus im Vormonat
 * (28.11.–27.12. für Dezember); sonst im Monat selbst (1.12.–31.12., 5.12.–4.1.).
 */
export function cycle(month: string, startDay: number): { start: string; end: string } {
	const first = startDay > 15 ? addMonths(month, -1) : month;
	const start = dayInMonth(first, startDay);
	const end = previousDay(dayInMonth(addMonths(first, 1), startDay));
	return { start, end };
}

/**
 * Datum eines Buchungstags im Zyklus: im Startmonat, wenn er dort nicht vor dem Beginn
 * liegt, sonst im Folgemonat; Tag 29 und 30 in kürzeren Monaten = Monatsletzter
 * (letzter und vorletzter Tag: `booking-day.ts`). Liegt er in keinem der beiden im Zyklus, gilt das Zyklusende.
 */
export function bookingDate(range: { start: string; end: string }, day: number): string {
	const first = range.start.slice(0, 7);
	for (const m of [first, addMonths(first, 1)]) {
		const date = bookingDayInMonth(m, day);
		if (date >= range.start && date <= range.end) return date;
	}
	return range.end;
}

export interface LiquidityInput {
	items: PlanItem[];
	accountId: string;
	month: string;
	startDay: number;
	startCents: number;
	bufferCents: number;
}

const sum = (bookings: Booking[]) => bookings.reduce((s, b) => s + b.cents, 0);

/**
 * Verlauf für ein Konto. Monatsanteile wie in der Kaskade (T-269); ein Posten zählt nach
 * dem Monat, in dem sein Buchungstag liegt (T-267). Am selben Tag erst Eingänge, dann
 * Abgänge – es zählt nur der Stand am Tagesende (T-263).
 */
export function liquidity(input: LiquidityInput): Liquidity {
	const range = cycle(input.month, input.startDay);
	const byDate = new Map<string, Booking[]>();
	const undated: Booking[] = [];
	for (const item of [...input.items].sort((a, b) => a.position - b.position)) {
		const leg = monthlyLegs(item).find((l) => l.accountId === input.accountId);
		if (!leg) continue;
		const booking = { itemId: item.id, name: item.name, cents: leg.amountCents };
		if (item.bookingDay == null) {
			if (isActive(item, input.month)) undated.push(booking);
			continue;
		}
		const date = bookingDate(range, item.bookingDay);
		if (!isActive(item, date.slice(0, 7))) continue;
		byDate.set(date, [...(byDate.get(date) ?? []), booking]);
	}

	let balance = input.startCents;
	let min = balance;
	let minDate = range.start;
	const flag = (cents: number) => ({
		belowBuffer: cents < input.bufferCents,
		belowZero: cents < 0
	});
	const days: LiquidityDay[] = [...byDate.keys()].sort().map((date) => {
		const bookings = byDate.get(date)!.sort((a, b) => Number(b.cents > 0) - Number(a.cents > 0));
		const total = sum(bookings);
		balance += total;
		if (balance < min) {
			min = balance;
			minDate = date;
		}
		return { date, bookings, total, balance, ...flag(balance) };
	});
	let undatedResult: Liquidity['undated'] = null;
	if (undated.length) {
		const total = sum(undated);
		balance += total;
		if (balance < min) {
			min = balance;
			minDate = range.end;
		}
		undatedResult = { bookings: undated, total, balance };
	}
	return {
		start: range.start,
		end: range.end,
		startCents: input.startCents,
		bufferCents: input.bufferCents,
		days,
		undated: undatedResult,
		endCents: balance,
		min,
		minDate
	};
}

/** Startstand von Hand oder aus einem Monatsstand (Stufe 2, US-22). */
export type LiquidityStart =
	| { kind: 'manual' }
	| {
			kind: 'balance';
			month: string;
			/** Stichtag des Stands. */
			date: string;
			balanceCents: number;
			/**
			 * Stichtag liegt vor dem Vortag des Zyklusbeginns: Der Stand ist älter als der
			 * Zyklus und wird unverändert als Startstand genommen (Hinweis auf der Seite, F-K2).
			 */
			stale: boolean;
	  };

/**
 * Monatsstand für den Startstand: der letzte, dessen Stichtag (`date`, ohne Angabe der
 * Monatsletzte) nicht nach dem Zyklusende liegt; sonst null (dann gilt der Startstand von Hand).
 */
export function pickStartBalance<T extends { month: string; date?: string; balanceCents: number }>(
	balances: T[],
	cycleEnd: string
): T | null {
	let found: T | null = null;
	for (const b of balances) {
		if ((b.date ?? monthEnd(b.month)) > cycleEnd) continue;
		if (!found || b.month > found.month) found = b;
	}
	return found;
}

/**
 * Startstand aus einem Monatsstand: Liegt der Stichtag im Zyklus, wird der Verlauf so
 * verschoben, dass er am Ende dieses Tages genau den eingetragenen Stand hat (Startstand =
 * Stand − Buchungen vom Zyklusbeginn bis zum Stichtag). Ist der Stichtag das Zyklusende,
 * zählen auch die Posten ohne Buchungstag mit (Endstand = Stand, Review F-K1). Liegt er
 * davor (z. B. 30.11. bei Gehaltstag 1.), ist der Stand selbst der Startstand.
 */
export function startFromBalance(
	input: Omit<LiquidityInput, 'startCents'>,
	date: string,
	balanceCents: number
): number {
	const base = liquidity({ ...input, startCents: 0 });
	if (date < base.start) return balanceCents;
	if (date >= base.end) return balanceCents - base.endCents;
	let running = 0;
	for (const day of base.days) if (day.date <= date) running = day.balance;
	return balanceCents - running;
}

/** Ist ein Stand zum Stichtag `date` älter als der Zyklus (vor dem Vortag des Beginns)? */
export function isStaleStart(date: string, cycleStart: string): boolean {
	return date < previousDay(cycleStart);
}
