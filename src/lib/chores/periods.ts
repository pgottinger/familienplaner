/**
 * Zeiträume und Rotation der Wochenaufgaben. Reine Funktionen auf Kalendertagen
 * ("YYYY-MM-DD", ohne Uhrzeit), nutzbar auf Server und Client.
 *
 * Ein Zeitraum ist `count` × `unit` lang und beginnt bei Wochen immer an einem Montag,
 * bei Monaten am 1. Gezählt wird ab einem Anker (Beginn des ersten Zeitraums), damit
 * auch „alle 2 Wochen“ eindeutig ist.
 */
import { addDays, daysBetween, mondayOf } from '../dates.ts';

export const PERIOD_UNITS = ['day', 'week', 'month'] as const;
export type PeriodUnit = (typeof PERIOD_UNITS)[number];

/** Zuständigkeit: reihum, fest eingeteilt oder offen (wer Zeit hat). */
export const ASSIGN_MODES = ['rotation', 'fixed', 'open'] as const;
export type AssignMode = (typeof ASSIGN_MODES)[number];

export interface Period {
	unit: PeriodUnit;
	count: number;
}

/** Beginn der Einheit, in der `date` liegt (Tag selbst, Montag, Monatserster). */
export function startOfUnit(unit: PeriodUnit, date: string): string {
	if (unit === 'week') return mondayOf(date);
	if (unit === 'month') return `${date.slice(0, 7)}-01`;
	return date;
}

/** `start` (Beginn einer Einheit) um `n` Einheiten verschieben. */
export function addUnits(unit: PeriodUnit, start: string, n: number): string {
	if (unit === 'day') return addDays(start, n);
	if (unit === 'week') return addDays(start, 7 * n);
	const months = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1 + n;
	return `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, '0')}-01`;
}

/** Ganze Einheiten von `from` bis `to` (beide Beginn einer Einheit). */
function unitsBetween(unit: PeriodUnit, from: string, to: string): number {
	if (unit === 'month') {
		return (
			(Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
			Number(to.slice(5, 7)) -
			Number(from.slice(5, 7))
		);
	}
	const days = daysBetween(from, to);
	return unit === 'week' ? Math.round(days / 7) : days;
}

/** Nummer des Zeitraums, in dem `date` liegt (0 = der am Anker beginnende; negativ davor). */
function periodNumber(period: Period, anchor: string, date: string): number {
	return Math.floor(
		unitsBetween(period.unit, anchor, startOfUnit(period.unit, date)) / period.count
	);
}

/** Beginn des Zeitraums, in dem `date` liegt. */
export function periodStart(period: Period, anchor: string, date: string): string {
	return addUnits(period.unit, anchor, periodNumber(period, anchor, date) * period.count);
}

/** Letzter Tag des Zeitraums, der an `start` beginnt. */
export function periodEnd(period: Period, start: string): string {
	return addDays(addUnits(period.unit, start, period.count), -1);
}

/**
 * Wer ist am `date` dran? Im Zeitraum ab `anchor` ist es die Person an Stelle
 * `anchorIndex`; danach geht es je Zeitraum eine Stelle weiter (vorher zurück).
 */
export function rotationIndex(
	period: Period,
	anchor: string,
	anchorIndex: number,
	size: number,
	date: string
): number {
	if (size <= 0) return -1;
	const i = (anchorIndex + periodNumber(period, anchor, date)) % size;
	return i < 0 ? i + size : i;
}

/** Ungefähre Länge in Tagen (nur zum Vergleichen von Zeiträumen). */
export function approxDays(period: Period): number {
	return period.count * (period.unit === 'day' ? 1 : period.unit === 'week' ? 7 : 30);
}

/**
 * Sortiert nach Wiederholung: tägliche zuerst, dann wöchentliche, alle 2 Wochen, monatliche.
 * Bei gleicher Wiederholung bleibt die bisherige Reihenfolge (eigene Sortierung) erhalten.
 */
export function sortByFrequency<T extends { frequency: Period }>(items: T[]): T[] {
	return [...items].sort((a, b) => approxDays(a.frequency) - approxDays(b.frequency));
}

// ---------------------------------------------------------------------------
// Auswahl im Formular
// ---------------------------------------------------------------------------

export interface PeriodOption {
	/** Formularwert, z. B. "week:2". */
	value: string;
	/** „wöchentlich“ – für „Wie oft?“. */
	frequency: string;
	/** „jede Woche“ – für „Wechsel“. */
	rotation: string;
}

export const PERIOD_OPTIONS: PeriodOption[] = [
	{ value: 'day:1', frequency: 'täglich', rotation: 'jeden Tag' },
	{ value: 'week:1', frequency: 'wöchentlich', rotation: 'jede Woche' },
	{ value: 'week:2', frequency: 'alle 2 Wochen', rotation: 'alle 2 Wochen' },
	{ value: 'month:1', frequency: 'monatlich', rotation: 'jeden Monat' }
];

export function periodValue(period: Period): string {
	return `${period.unit}:${period.count}`;
}

/** Formularwert → Zeitraum (nur Werte aus `PERIOD_OPTIONS`). */
export function parsePeriod(value: string): Period | null {
	if (!PERIOD_OPTIONS.some((o) => o.value === value)) return null;
	const [unit, count] = value.split(':');
	return { unit: unit as PeriodUnit, count: Number(count) };
}

export function frequencyLabel(period: Period): string {
	return (
		PERIOD_OPTIONS.find((o) => o.value === periodValue(period))?.frequency ??
		`alle ${period.count} ${period.unit === 'day' ? 'Tage' : period.unit === 'week' ? 'Wochen' : 'Monate'}`
	);
}

export function rotationLabel(period: Period): string {
	return (
		PERIOD_OPTIONS.find((o) => o.value === periodValue(period))?.rotation ?? frequencyLabel(period)
	);
}
