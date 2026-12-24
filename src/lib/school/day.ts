/**
 * Ein Schultag eines Kindes (Issue #66): Aus Plan, Ferien, Feiertagen und der Änderung des
 * Tages wird berechnet, welche Stunden stattfinden, wann das Kind aus ist und was mit muss.
 * Nichts davon wird gespeichert („Abgeleitetes berechnen“). Läuft auch im Browser.
 */
import { holidaysInYear } from '../calendar/holidays.ts';
import { schoolHolidayOn } from '../calendar/school-holidays.ts';
import { weekdayMon } from '../chores/periods.ts';
import { toMinutes } from './time.ts';

/** Wochentage des Plans: 1 = Montag … 5 = Freitag. */
export const WEEKDAYS = [1, 2, 3, 4, 5] as const;
export const WEEKDAY_LABELS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
export const WEEKDAY_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];

export type BlockKind = 'care' | 'club';
export const BLOCK_KINDS: readonly BlockKind[] = ['care', 'club'];
export const BLOCK_KIND_LABELS: Record<BlockKind, string> = { care: 'Betreuung', club: 'AG' };

export type ChangeKind = 'cancel' | 'end_early' | 'off' | 'info';
export const CHANGE_KINDS: readonly ChangeKind[] = ['cancel', 'end_early', 'off', 'info'];
export const CHANGE_KIND_LABELS: Record<ChangeKind, string> = {
	cancel: 'Stunden fallen aus',
	end_early: 'Schluss früher',
	off: 'Schulfrei',
	info: 'Nur Hinweis'
};

export interface PlanPeriod {
	number: number;
	start: string;
	end: string;
}

export interface PlanSubject {
	id: string;
	name: string;
	kuerzel: string;
	farbe: string;
	bring: string | null;
}

export interface PlanLesson {
	weekday: number;
	period: number;
	subjectId: string;
}

export interface PlanBlock {
	id: string;
	weekday: number;
	start: string;
	end: string;
	title: string;
	kind: BlockKind;
}

/** Ein Plan mit allem, was zum Rechnen nötig ist. */
export interface PlanData {
	id: string;
	personId: string;
	validFrom: string;
	periods: PlanPeriod[];
	subjects: PlanSubject[];
	lessons: PlanLesson[];
	blocks: PlanBlock[];
}

export interface DayChange {
	id: string;
	date: string;
	kind: ChangeKind;
	/** Ausfallende Stunden (bei "cancel"). */
	periods: number[];
	/** Schluss um (bei "end_early"). */
	endTime: string | null;
	/** Grund (bei "off"). */
	reason: string | null;
	bring: string | null;
	note: string | null;
}

export type DayStatus =
	'weekend' | 'no_plan' | 'off' | 'public_holiday' | 'school_holiday' | 'school';

export interface DayLesson {
	period: number;
	start: string;
	end: string;
	subject: PlanSubject;
	cancelled: boolean;
}

export interface BringItem {
	/** Wie zuerst geschrieben, z. B. „Sportbeutel“. */
	label: string;
	/** Herkunft: Fachnamen, „Änderung“ für den Zusatz aus der Änderung des Tages. */
	from: string[];
}

export interface SchoolDay {
	date: string;
	status: DayStatus;
	/** Name des Feiertags, der Ferien oder Grund für „schulfrei“. */
	label: string | null;
	/** Letzter Ferientag (nur bei "school_holiday"). */
	holidayUntil: string | null;
	planId: string | null;
	lessons: DayLesson[];
	blocks: PlanBlock[];
	/** Ende der letzten nicht ausgefallenen Stunde. */
	lessonsEndAt: string | null;
	/** „aus um“: späteres Ende von Unterricht und Betreuung/AG. */
	endsAt: string | null;
	bring: BringItem[];
	change: DayChange | null;
}

/** Quelle für den Zusatz „Mitnehmen“ einer Änderung. */
export const CHANGE_SOURCE = 'Änderung';

/** Der am `date` gültige Plan: der mit dem spätesten `validFrom <= date`. */
export function planOn<P extends { validFrom: string }>(
	plans: readonly P[],
	date: string
): P | null {
	let best: P | null = null;
	for (const p of plans) {
		if (p.validFrom <= date && (!best || p.validFrom > best.validFrom)) best = p;
	}
	return best;
}

/** Wochentag des Plans (1–5) oder 0 am Wochenende. */
export function planWeekday(date: string): number {
	const d = weekdayMon(date) + 1;
	return d <= 5 ? d : 0;
}

/** „Sportbeutel, Turnschuhe“ → einzelne Dinge (Komma oder Semikolon). */
export function splitBring(text: string | null): string[] {
	if (!text) return [];
	return text
		.split(/[,;]/)
		.map((s) => s.trim())
		.filter(Boolean);
}

function maxTime(times: (string | null)[]): string | null {
	let best: string | null = null;
	for (const t of times) if (t && (!best || toMinutes(t) > toMinutes(best))) best = t;
	return best;
}

function empty(date: string, status: DayStatus, plan: PlanData | null, change: DayChange | null) {
	return {
		date,
		status,
		label: null,
		holidayUntil: null,
		planId: plan?.id ?? null,
		lessons: [],
		blocks: [],
		lessonsEndAt: null,
		endsAt: null,
		bring: [],
		change
	} satisfies SchoolDay;
}

/**
 * Der Schultag am `date` nach `plan` (der an diesem Tag gültige, siehe `planOn`) und der
 * Änderung des Tages. Reihenfolge der Prüfungen: Wochenende → kein Plan → schulfrei laut
 * Änderung → gesetzlicher Feiertag → Schulferien → Unterricht.
 */
export function schoolDay(
	date: string,
	plan: PlanData | null,
	change: DayChange | null
): SchoolDay {
	const weekday = planWeekday(date);
	if (weekday === 0) return empty(date, 'weekend', plan, change);
	if (!plan) return empty(date, 'no_plan', plan, change);
	if (change?.kind === 'off') {
		return { ...empty(date, 'off', plan, change), label: change.reason || 'Schulfrei' };
	}
	const publicHoliday = holidaysInYear(Number(date.slice(0, 4))).get(date);
	if (publicHoliday)
		return { ...empty(date, 'public_holiday', plan, change), label: publicHoliday };
	const holiday = schoolHolidayOn(date);
	if (holiday) {
		return {
			...empty(date, 'school_holiday', plan, change),
			label: holiday.name,
			holidayUntil: holiday.to
		};
	}

	const periods = new Map(plan.periods.map((p) => [p.number, p]));
	const subjects = new Map(plan.subjects.map((s) => [s.id, s]));
	const cancelled = new Set(change?.kind === 'cancel' ? change.periods : []);
	const endLimit =
		change?.kind === 'end_early' && change.endTime ? toMinutes(change.endTime) : Infinity;

	const lessons: DayLesson[] = plan.lessons
		.filter((l) => l.weekday === weekday)
		.flatMap((l) => {
			const period = periods.get(l.period);
			const subject = subjects.get(l.subjectId);
			if (!period || !subject) return [];
			return [
				{
					period: l.period,
					start: period.start,
					end: period.end,
					subject,
					cancelled: cancelled.has(l.period) || toMinutes(period.end) > endLimit
				}
			];
		})
		.sort((a, b) => a.period - b.period);

	const blocks = plan.blocks
		.filter((b) => b.weekday === weekday)
		.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));

	const lessonsEndAt = maxTime(lessons.filter((l) => !l.cancelled).map((l) => l.end));
	const endsAt = maxTime([lessonsEndAt, ...blocks.map((b) => b.end)]);

	const bring = new Map<string, BringItem>();
	const addBring = (text: string | null, source: string) => {
		for (const label of splitBring(text)) {
			const key = label.toLocaleLowerCase('de');
			const item = bring.get(key);
			if (!item) bring.set(key, { label, from: [source] });
			else if (!item.from.includes(source)) item.from.push(source);
		}
	};
	for (const l of lessons) if (!l.cancelled) addBring(l.subject.bring, l.subject.name);
	if (change) addBring(change.bring, CHANGE_SOURCE);

	return {
		...empty(date, 'school', plan, change),
		lessons,
		blocks,
		lessonsEndAt,
		endsAt,
		bring: [...bring.values()]
	};
}

/** Findet an diesem Tag Unterricht oder Betreuung statt (Status „school“)? */
export function isSchoolDay(day: SchoolDay): boolean {
	return day.status === 'school';
}
