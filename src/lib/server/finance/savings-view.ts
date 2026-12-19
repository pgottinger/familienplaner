/**
 * Fertig gerechnete Sicht auf die Sparkonten (Issue #114, Stufe 2, Bilder 1, 6, 7): Stände,
 * Sparplan, Soll-Kurve, Monatsliste mit Lücken und Abweichung. Für Seiten und Export
 * gemeinsam; Daten einmal je Tabelle laden (T-252).
 */
import type { Db } from '../auth/db-type.ts';
import { addMonths, monthOfDate } from '../../finance/months.ts';
import {
	deviation,
	history,
	historyRange,
	targetAt,
	targetCurve,
	targetStatus,
	type Deviation,
	type HistoryRow,
	type TargetPoint,
	type TargetStatus
} from '../../finance/savings.ts';
import { listAccounts, type Account } from './accounts.ts';
import { balancesByAccount, type Balance } from './balances.ts';
import { sectionsByAccount, type Section } from './savings-plans.ts';

export interface AccountSavings {
	account: Account;
	balances: Balance[];
	sections: Section[];
	/** Soll vom Beginn des Sparplans bis zum Ende der Monatsliste. */
	curve: TargetPoint[];
	/** Neuester Stand. */
	latest: Balance | null;
	/** Soll im Monat des neuesten Stands und Abweichung (aktuell, US-11). */
	sollAtLatest: number | null;
	deviation: Deviation | null;
	/** Monatsliste vom ersten Stand bzw. Sparplanbeginn bis zum letzten Stand bzw. Vormonat. */
	history: HistoryRow<Balance>[];
	target: TargetStatus | null;
}

/** Letzter abgeschlossener Monat (Standard für „Stände eintragen“). */
export function lastClosedMonth(now: Date): string {
	return addMonths(monthOfDate(now), -1);
}

export function buildAccountSavings(
	account: Account,
	balances: Balance[],
	sections: Section[],
	now: Date
): AccountSavings {
	const until = lastClosedMonth(now);
	const range = historyRange(balances, sections, until);
	const curve = range ? targetCurve(sections, range.to) : [];
	const latest = balances.at(-1) ?? null;
	const sollAtLatest = latest ? targetAt(curve, latest.month) : null;
	return {
		account,
		balances,
		sections,
		curve,
		latest,
		sollAtLatest,
		deviation: deviation(latest?.balanceCents ?? null, sollAtLatest),
		history: range ? history(balances, curve, range.from, range.to) : [],
		target: targetStatus(sections, until)
	};
}

/** Alle Konten (archivierte eingeschlossen) in Spaltenreihenfolge. */
export function loadSavings(db: Db, now = new Date()): AccountSavings[] {
	const balances = balancesByAccount(db);
	const sections = sectionsByAccount(db);
	return listAccounts(db).map((a) =>
		buildAccountSavings(a, balances.get(a.id) ?? [], sections.get(a.id) ?? [], now)
	);
}

export interface SavingsOverview {
	/** Monat, für den Stände erwartet werden (Vormonat). */
	month: string;
	/** Summe der neuesten Stände der aktiven Konten mit Stand. */
	totalCents: number;
	/** Neuester Monat, der in die Summe eingeht, und ob alle Stände aus ihm stammen. */
	latestMonth: string | null;
	mixedMonths: boolean;
	/** Aktive Konten ohne Stand im Vormonat, die einen früheren Stand oder einen laufenden Sparplan haben. */
	missing: string[];
	/** Konten mit Sparplan, deren letzter Stand unter dem Soll liegt. */
	belowTarget: string[];
	withPlan: number;
}

/** Kennzahlen für die Übersicht (Bild 1): Vermögen, fehlende Stände, Soll/Ist. */
export function savingsOverview(list: AccountSavings[], now: Date): SavingsOverview {
	const month = lastClosedMonth(now);
	const active = list.filter((s) => !s.account.archivedAt);
	const withBalance = active.filter((s) => s.latest);
	const months = new Set(withBalance.map((s) => s.latest!.month));
	return {
		month,
		totalCents: withBalance.reduce((sum, s) => sum + s.latest!.balanceCents, 0),
		latestMonth: [...months].sort().at(-1) ?? null,
		mixedMonths: months.size > 1,
		// Erwartet wird ein Stand, wo es schon einen früheren gibt oder der Sparplan schon läuft
		// (Review F-M3); ein später erst eingetragener Monat zählt nicht als „früher“.
		missing: active
			.filter(
				(s) =>
					!s.balances.some((b) => b.month === month) &&
					(s.balances.some((b) => b.month < month) || s.sections.some((x) => x.fromMonth <= month))
			)
			.map((s) => s.account.name),
		belowTarget: active
			.filter((s) => s.deviation && s.deviation.cents < 0)
			.map((s) => s.account.name),
		withPlan: active.filter((s) => s.sections.length).length
	};
}
