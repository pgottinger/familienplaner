/**
 * Anzeige von Fälligkeiten. Fälligkeiten sind reine Kalendertage ("YYYY-MM-DD")
 * ohne Uhrzeit; „heute“ kommt aus `todayInBerlin` (`src/lib/dates.ts`).
 */
import { daysBetween, isValidDate } from '../../dates.ts';

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;

/** Kurzform „Fr, 12.12.“ (mit Jahr, wenn es nicht das Jahr von `today` ist). */
export function formatShortDate(value: string, today?: string): string {
	if (!isValidDate(value)) return value;
	const d = new Date(`${value}T00:00:00Z`);
	const dd = String(d.getUTCDate()).padStart(2, '0');
	const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
	const year = d.getUTCFullYear();
	const withYear = today && !today.startsWith(`${year}-`) ? String(year) : '';
	return `${WEEKDAYS[d.getUTCDay()]}, ${dd}.${mm}.${withYear}`;
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'later';

export interface DueInfo {
	/** Anzeigetext, z. B. „heute“, „morgen“, „überfällig seit 2 Tagen“, „Fr, 12.12.“. */
	label: string;
	tone: DueTone;
}

/** Relativer Fälligkeitstext bezogen auf `today` ("YYYY-MM-DD", Berlin). */
export function dueInfo(dueDate: string, today: string): DueInfo {
	const diff = daysBetween(today, dueDate);
	if (diff < -1) return { label: `überfällig seit ${-diff} Tagen`, tone: 'overdue' };
	if (diff === -1) return { label: 'überfällig seit gestern', tone: 'overdue' };
	if (diff === 0) return { label: 'heute', tone: 'today' };
	if (diff === 1) return { label: 'morgen', tone: 'soon' };
	return { label: formatShortDate(dueDate, today), tone: 'later' };
}
