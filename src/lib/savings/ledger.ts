/**
 * Kindersparplan (Issue #157): Kontoauszug, Zinsen und Prognose eines Sparkontos – reine
 * Rechnung ohne Datenbank. Gespeichert sind nur der Sparplan (Versionen ab Monat) und die
 * Buchungen der Eltern (Einzahlung, Entnahme, Sparrate aussetzen); Sparraten und Zinsen
 * werden hier daraus berechnet, damit rückwirkende Änderungen immer einen stimmigen
 * Kontoauszug ergeben.
 *
 * Regeln (Entscheidung im Issue):
 * - Die Sparrate wird am 1. jedes Monats gebucht, außer der Monat ist ausgesetzt.
 * - Zinsen je Monat = Kontostand am Monatsende × Zinssatz ÷ 12, kaufmännisch auf Cent
 *   gerundet (nur bei positivem Stand). Sie sammeln sich und werden am letzten Tag des
 *   Zinszeitraums (Monat, Quartal, Jahr) gutgeschrieben; danach werden sie mitverzinst.
 * - Es gilt immer die neueste Version mit `fromMonth` ≤ Monat.
 */
import { roundDiv } from '../finance/money.ts';
import { addMonths, dayInMonth } from '../finance/months.ts';

export const INTERVALS = ['monthly', 'quarterly', 'yearly'] as const;
export type InterestInterval = (typeof INTERVALS)[number];

export const ENTRY_KINDS = ['deposit', 'withdrawal', 'skip'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** Eine Version des Sparplans. Zinssatz in Basispunkten (3 % = 300). */
export interface SavingsRule {
	fromMonth: string;
	rateCents: number;
	interestBp: number;
	interval: InterestInterval;
}

/** Buchung der Eltern. Betrag immer positiv (bei „skip“ 0); Datum `YYYY-MM-DD`. */
export interface SavingsEntry {
	id: string;
	date: string;
	kind: EntryKind;
	cents: number;
	note: string;
}

/** „skip“: ausgesetzte Sparrate (Betrag 0), steht zur Information im Kontoauszug. */
export type BookingKind = 'rate' | 'interest' | 'deposit' | 'withdrawal' | 'skip';

/** Zinsen eines Monats, aus denen sich eine Gutschrift zusammensetzt. */
export interface InterestMonth {
	month: string;
	/** Kontostand am Monatsende. */
	balance: number;
	cents: number;
}

export interface Booking {
	date: string;
	kind: BookingKind;
	/** Mit Vorzeichen: Entnahmen negativ. */
	cents: number;
	note: string;
	/** Kontostand nach der Buchung. */
	balance: number;
	/** Gespeicherte Buchung (löschbar); bei Sparrate und Zinsen null. */
	entryId: string | null;
	/** Bei Zinsen: die Monate, aus denen sie bestehen. */
	months: InterestMonth[];
}

/** Stand am Ende eines Monats, aufgeteilt in Eingezahltes und Zinsen. */
export interface MonthEnd {
	month: string;
	paid: number;
	interest: number;
}

export interface SimulateInput {
	rules: SavingsRule[];
	entries: SavingsEntry[];
	/** Letzter gerechneter Monat (einschließlich). */
	until: string;
	/** „Was wäre, wenn …?“: andere Sparrate ab diesem Monat. */
	rateOverride?: { fromMonth: string; cents: number } | null;
}

export interface Simulation {
	bookings: Booking[];
	monthEnds: MonthEnd[];
}

const PERIOD_END: Record<InterestInterval, (m: number) => boolean> = {
	monthly: () => true,
	quarterly: (m) => m % 3 === 0,
	yearly: (m) => m === 12
};

/** Gilt in diesem Monat eine Version? Die neueste mit `fromMonth` ≤ Monat. */
export function ruleFor(rules: SavingsRule[], month: string): SavingsRule | null {
	let found: SavingsRule | null = null;
	for (const r of rules)
		if (r.fromMonth <= month && (!found || r.fromMonth > found.fromMonth)) found = r;
	return found;
}

/** Erster gerechneter Monat: erste Version oder erste Buchung, was früher ist. */
export function firstMonth(rules: SavingsRule[], entries: SavingsEntry[]): string | null {
	const months = [...rules.map((r) => r.fromMonth), ...entries.map((e) => e.date.slice(0, 7))];
	return months.length ? months.reduce((a, b) => (b < a ? b : a)) : null;
}

/** Zinsen eines Monats auf den Kontostand am Monatsende. */
export function monthlyInterest(balance: number, interestBp: number): number {
	if (balance <= 0 || interestBp <= 0) return 0;
	return roundDiv(balance * interestBp, 12 * 10_000);
}

/** Rechnet den Kontoauszug vom ersten Monat bis `until`. */
export function simulate({
	rules,
	entries,
	until,
	rateOverride = null
}: SimulateInput): Simulation {
	const bookings: Booking[] = [];
	const monthEnds: MonthEnd[] = [];
	const start = firstMonth(rules, entries);
	if (!start) return { bookings, monthEnds };

	const byMonth = new Map<string, SavingsEntry[]>();
	for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
		const key = e.date.slice(0, 7);
		byMonth.set(key, [...(byMonth.get(key) ?? []), e]);
	}

	let balance = 0;
	let interest = 0;
	let pending: InterestMonth[] = [];
	for (let month = start; month <= until; month = addMonths(month, 1)) {
		const rule = ruleFor(rules, month);
		const monthEntries = byMonth.get(month) ?? [];
		const skipped = monthEntries.some((e) => e.kind === 'skip');
		const rate =
			rateOverride && month >= rateOverride.fromMonth ? rateOverride.cents : (rule?.rateCents ?? 0);
		if (rule && rate > 0 && !skipped) {
			balance += rate;
			bookings.push(booking(`${month}-01`, 'rate', rate, '', balance));
		}
		for (const e of monthEntries) {
			if (e.kind === 'skip') {
				bookings.push({ ...booking(e.date, 'skip', 0, e.note, balance), entryId: e.id });
				continue;
			}
			const cents = e.kind === 'withdrawal' ? -e.cents : e.cents;
			balance += cents;
			bookings.push({ ...booking(e.date, e.kind, cents, e.note, balance), entryId: e.id });
		}
		if (rule) {
			pending.push({ month, balance, cents: monthlyInterest(balance, rule.interestBp) });
			if (PERIOD_END[rule.interval](Number(month.slice(5, 7)))) {
				const sum = pending.reduce((s, p) => s + p.cents, 0);
				if (sum > 0) {
					balance += sum;
					interest += sum;
					bookings.push({
						...booking(dayInMonth(month, 31), 'interest', sum, '', balance),
						months: pending
					});
				}
				pending = [];
			}
		}
		monthEnds.push({ month, paid: balance - interest, interest });
	}
	return { bookings, monthEnds };
}

function booking(
	date: string,
	kind: BookingKind,
	cents: number,
	note: string,
	balance: number
): Booking {
	return { date, kind, cents, note, balance, entryId: null, months: [] };
}

/** Kleinster Kontostand bis einschließlich `today` (für „Entnahme zu hoch“). */
export function lowestBalance(bookings: Booking[], today: string): number {
	let low = 0;
	for (const b of bookings) if (b.date <= today && b.balance < low) low = b.balance;
	return low;
}

/** Monate vor und nach dem aktuellen Monat im Diagramm. */
export const CHART_PAST_MONTHS = 23;
export const FORECAST_MONTHS = 24;

export interface ChartPoint extends MonthEnd {
	future: boolean;
}

export interface AccountView {
	/** Buchungen bis heute, die neueste zuerst. */
	statement: Booking[];
	balance: number;
	/** Davon eingezahlt (Sparraten, Einzahlungen minus Entnahmen) bzw. Zinsen. */
	paid: number;
	interest: number;
	/** Nächste Zinsgutschrift mit ihren Monaten (der letzte ggf. noch nicht vorbei). */
	nextInterest: Booking | null;
	nextRate: Booking | null;
	/** Künftig ausgesetzte Sparraten. */
	skips: Booking[];
}

/** Kontostand, Kontoauszug und das, was als Nächstes kommt, am Tag `today`. */
export function accountView(
	rules: SavingsRule[],
	entries: SavingsEntry[],
	today: string
): AccountView {
	// Bis zum nächsten Jahresende reicht für jede Zinsgutschrift und Sparrate.
	const until = `${Number(today.slice(0, 4)) + 1}-12`;
	const sim = simulate({ rules, entries, until });
	const past = sim.bookings.filter((b) => b.date <= today);
	const future = sim.bookings.filter((b) => b.date > today);
	const balance = past.at(-1)?.balance ?? 0;
	const interest = past.reduce((s, b) => s + (b.kind === 'interest' ? b.cents : 0), 0);
	return {
		statement: past.reverse(),
		balance,
		paid: balance - interest,
		interest,
		nextInterest: future.find((b) => b.kind === 'interest') ?? null,
		nextRate: future.find((b) => b.kind === 'rate') ?? null,
		skips: future.filter((b) => b.kind === 'skip')
	};
}

export interface Forecast {
	/** Diagramm: bis 23 Monate zurück, 24 Monate voraus. */
	chart: ChartPoint[];
	/** Stand am Ende der Prognose. */
	end: ChartPoint | null;
}

/**
 * Verlauf und Prognose für das Diagramm. Die Prognose rechnet mit dem Sparplan (auch schon
 * eingetragenen künftigen Versionen), ohne weitere Ein- und Auszahlungen; mit `trialRate`
 * („Was wäre, wenn …?“) ab dem nächsten Monat mit einer anderen Sparrate.
 */
export function forecast(
	rules: SavingsRule[],
	entries: SavingsEntry[],
	today: string,
	trialRate: number | null = null
): Forecast {
	const current = today.slice(0, 7);
	const sim = simulate({
		rules,
		entries,
		until: addMonths(current, FORECAST_MONTHS),
		rateOverride: trialRate === null ? null : { fromMonth: addMonths(current, 1), cents: trialRate }
	});
	const from = addMonths(current, -CHART_PAST_MONTHS);
	const chart = sim.monthEnds
		.filter((m) => m.month >= from)
		.map((m) => ({ ...m, future: m.month > current }));
	return { chart, end: chart.at(-1) ?? null };
}
