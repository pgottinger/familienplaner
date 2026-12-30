/**
 * Texte der Demo-Daten, die zur Jahreszeit passen müssen (Issue #222), und Hilfen für
 * Schultage. Reine Funktionen über Kalendertage "YYYY-MM-DD".
 */
import { addDays, weekdayMon } from '../../dates.ts';
import { schoolHolidayOn } from '../../calendar/school-holidays.ts';

export interface SeasonTexts {
	/** z. B. „Osterurlaub“ */
	vacation: string;
	/** Termin im Garten bzw. zu Hause an einem Nachmittag. */
	afternoon: string;
	/** Schon erledigtes Todo in der Liste für den Urlaub. */
	packed: string;
}

export function seasonTexts(date: string): SeasonTexts {
	const month = Number(date.slice(5, 7));
	if (month === 12 || month <= 2) {
		return {
			vacation: 'Winterurlaub',
			afternoon: 'Spielenachmittag mit den Nachbarn',
			packed: 'Skisachen durchsehen'
		};
	}
	if (month <= 5) {
		return {
			vacation: month === 5 ? 'Pfingsturlaub' : 'Osterurlaub',
			afternoon: 'Frühlingsputz im Garten',
			packed: 'Skisachen einlagern'
		};
	}
	if (month <= 9) {
		return {
			vacation: 'Sommerurlaub',
			afternoon: 'Grillfest mit den Nachbarn',
			packed: 'Badesachen durchsehen'
		};
	}
	return {
		vacation: 'Herbsturlaub',
		afternoon: 'Laub rechen im Garten',
		packed: 'Regenjacken durchsehen'
	};
}

/** Schultag: Montag bis Freitag außerhalb der Schulferien. */
export function isSchoolDay(date: string): boolean {
	return weekdayMon(date) < 5 && schoolHolidayOn(date) === null;
}

/** Der Tag selbst oder der nächste (`step` 1) bzw. vorige (`step` −1) Schultag. */
export function nearestSchoolDay(date: string, step: 1 | -1): string {
	let day = date;
	while (!isSchoolDay(day)) day = addDays(day, step);
	return day;
}

/** Zweiter Montag im September eines Jahres: Beginn des Schuljahrs in Baden-Württemberg. */
function schoolYearStart(year: number): string {
	const first = `${year}-09-01`;
	return addDays(first, ((7 - weekdayMon(first)) % 7) + 7);
}

/** Beginn des Schuljahrs, in dem `date` liegt (in den Sommerferien das vergangene). */
export function currentSchoolYearStart(date: string): string {
	const year = Number(date.slice(0, 4));
	const start = schoolYearStart(year);
	return start <= date ? start : schoolYearStart(year - 1);
}

/**
 * Letzter Tag `monthDay` ("MM-DD", nicht der 29.02.) bis einschließlich `today`, `back`
 * Jahre davor.
 */
export function lastYearly(today: string, monthDay: string, back = 0): string {
	const year = Number(today.slice(0, 4));
	const latest = `${year}-${monthDay}` <= today ? year : year - 1;
	return `${latest - back}-${monthDay}`;
}
