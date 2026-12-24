/**
 * Welcher Tag ist gerade gemeint (Issue #66, E-4)? Bis 15:00 Uhr Berliner Zeit „heute“,
 * danach der nächste Tag; Wochenenden werden übersprungen (Freitag ab 15 Uhr → Montag).
 * Ferien und Feiertage nicht: Dort zeigt die Karte den Hinweis statt einer Packliste.
 * Läuft auch im Browser (Startseite und Familiengerät wählen den Tag selbst).
 */
import { addDays, weekdayMon } from '../chores/periods.ts';
import { berlinParts } from './time.ts';

export const SWITCH_TIME = '15:00';

/** Nächster Werktag Mo–Fr ab `date` (einschließlich). */
export function nextWeekday(date: string): string {
	let d = date;
	while (weekdayMon(d) >= 5) d = addDays(d, 1);
	return d;
}

/** Der gemeinte Tag zum Zeitpunkt `now`. */
export function focusDate(now: Date): string {
	const { date, time } = berlinParts(now);
	return nextWeekday(time >= SWITCH_TIME ? addDays(date, 1) : date);
}

/** Die nächsten `n` Werktage Mo–Fr ab `date` (einschließlich). */
export function weekdaysFrom(date: string, n: number): string[] {
	const days: string[] = [];
	let d = nextWeekday(date);
	while (days.length < n) {
		days.push(d);
		d = nextWeekday(addDays(d, 1));
	}
	return days;
}

const WEEKDAY_NAMES = [
	'Montag',
	'Dienstag',
	'Mittwoch',
	'Donnerstag',
	'Freitag',
	'Samstag',
	'Sonntag'
];

/** Überschrift der Karte: „heute“, „morgen“ oder der Wochentag („Montag“). */
export function focusLabel(focus: string, today: string): string {
	if (focus === today) return 'heute';
	if (focus === addDays(today, 1)) return 'morgen';
	return WEEKDAY_NAMES[weekdayMon(focus)];
}
