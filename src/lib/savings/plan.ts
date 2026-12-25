/**
 * Kleine Rechnungen der Eltern-Seiten des Kindersparplans (Issue #157): Zustand einer
 * Version, Vorschau beim Ändern des Sparplans und „Kontostand danach“ bei einer Buchung.
 */
import { parseEuro } from '../finance/money.ts';
import { addMonths } from '../finance/months.ts';
import { forecast, type EntryKind, type SavingsEntry, type SavingsRule } from './ledger.ts';

export type RuleStatus = 'current' | 'future' | 'past';

/** „gilt jetzt“, „ab …“ (Zukunft) oder abgelöst. */
export function ruleStatus(
	rules: Pick<SavingsRule, 'fromMonth'>[],
	rule: Pick<SavingsRule, 'fromMonth'>,
	todayMonth: string
): RuleStatus {
	if (rule.fromMonth > todayMonth) return 'future';
	const newerStarted = rules.some((r) => r.fromMonth > rule.fromMonth && r.fromMonth <= todayMonth);
	return newerStarted ? 'past' : 'current';
}

/** Monat, den das Formular für eine neue Version vorschlägt: der nächste, ohne Konto der jetzige. */
export function suggestedMonth(hasAccount: boolean, today: string): string {
	return hasAccount ? addMonths(today.slice(0, 7), 1) : today.slice(0, 7);
}

/**
 * Stand am Ende der Prognose mit dem bisherigen Plan und mit der geänderten Version
 * (ersetzt eine Version desselben Monats). `null`, wenn die Eingabe (noch) nicht passt.
 */
export function rulePreview(
	rules: SavingsRule[],
	entries: SavingsEntry[],
	today: string,
	change: SavingsRule | null
): { month: string; before: number; after: number } | null {
	if (!change) return null;
	const next = [...rules.filter((r) => r.fromMonth !== change.fromMonth), change];
	const before = forecast(rules, entries, today).end;
	const after = forecast(next, entries, today).end;
	if (!after) return null;
	return {
		month: after.month,
		before: before ? before.paid + before.interest : 0,
		after: after.paid + after.interest
	};
}

/** Kontostand nach einer Buchung; `null`, wenn der Betrag (noch) nicht passt. */
export function balanceAfter(balance: number, kind: EntryKind, amount: string): number | null {
	if (kind === 'skip') return null;
	const parsed = parseEuro(amount);
	if (!parsed.ok || parsed.cents <= 0) return null;
	return kind === 'withdrawal' ? balance - parsed.cents : balance + parsed.cents;
}

/** Link auf die Kontoseite mit Kind, ausprobierter Sparrate und „Alle Buchungen“. */
export function accountLink(
	base: string,
	personId: string,
	opts: { rate?: number | null; all?: boolean } = {}
): string {
	const query = [`kind=${encodeURIComponent(personId)}`];
	if (opts.rate !== undefined && opts.rate !== null) query.push(`rate=${opts.rate}`);
	if (opts.all) query.push('alle');
	return `${base}?${query.join('&')}`;
}
