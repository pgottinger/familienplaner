/**
 * Einmalzahlungen in ein Depot, einzeln oder wiederkehrend (z. B. jedes Jahr der Bonus):
 * Monate, in denen gezahlt wird. Rein und deterministisch.
 */
import { addMonths } from './months.ts';

/** Abstand der Zahlungen in Monaten; 0 = einmalig. Monatlich gehört in die Rate. */
export const DEPOSIT_INTERVALS = [0, 12, 6, 3] as const;
export type DepositInterval = (typeof DEPOSIT_INTERVALS)[number];

export const DEPOSIT_INTERVAL_LABELS: Record<DepositInterval, string> = {
	0: 'einmalig',
	12: 'jährlich',
	6: 'halbjährlich',
	3: 'vierteljährlich'
};

export interface DepositSchedule {
	/** Monat der (ersten) Zahlung. */
	month: string;
	/** 0 = einmalig, sonst alle so viele Monate. */
	everyMonths: number;
	/** Letzter möglicher Monat; null = ohne Ende. Nur wiederkehrend. */
	toMonth: string | null;
}

/** Text zum Abstand; Unbekanntes als „alle 4 Monate“. */
export function intervalLabel(everyMonths: number): string {
	return (
		(DEPOSIT_INTERVAL_LABELS as Record<number, string>)[everyMonths] ?? `alle ${everyMonths} Monate`
	);
}

/** Alle Monate mit Zahlung bis einschließlich `until`. */
export function depositMonths(d: DepositSchedule, until: string): string[] {
	const end = d.toMonth && d.toMonth < until ? d.toMonth : until;
	if (d.everyMonths <= 0) return d.month <= until ? [d.month] : [];
	const out: string[] = [];
	for (let m = d.month; m <= end; m = addMonths(m, d.everyMonths)) out.push(m);
	return out;
}

/** Erste Zahlung ab `from` (einschließlich); null, wenn keine mehr kommt. */
export function nextDeposit(d: DepositSchedule, from: string): string | null {
	if (d.month >= from) return d.month;
	if (d.everyMonths <= 0) return null;
	let m = d.month;
	while (m < from) m = addMonths(m, d.everyMonths);
	return d.toMonth && m > d.toMonth ? null : m;
}
