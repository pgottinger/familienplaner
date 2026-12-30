/**
 * Erfundene Kalendertermine der Demo-Familie (Anna, Ben, Tom, Mia) im Format der
 * Google-Calendar-API, relativ zum Demo-Tag. Die Personen werden wie in echt über das
 * Kürzel vor dem Titel zugeordnet („T: Fußball“, „A+B: Kino“); ohne Kürzel gilt ein
 * Termin für die ganze Familie.
 *
 * Genutzt vom Demo-Modus (`calendar.ts`, Issue #222) und von den Screenshots der Website
 * (`scripts/demo/clock.mjs`).
 */
import { TIME_ZONE, addDays, weekdayMon } from '../../dates.ts';
import type { GoogleEvent } from '../calendar/google.ts';
import { isSchoolDay, nearestSchoolDay, seasonTexts } from './season.ts';

/** Drei Schultage am Stück für die Klassenfahrt: vor dem Urlaub ab Tag 14, sonst danach. */
function classTripStart(today: string): string {
	const fits = (date: string) => [0, 1, 2].every((n) => isSchoolDay(addDays(date, n)));
	for (let n = 6; n <= 11; n++) if (fits(addDays(today, n))) return addDays(today, n);
	let date = addDays(today, 20);
	while (!fits(date)) date = addDays(date, 1);
	return date;
}

/**
 * Termine rund um `today`: wiederkehrende Termine fünf Wochen zurück und sechs voraus,
 * dazu einzelne Termine, mehrtägige Balken und Termine für alle.
 */
export function demoEvents(today: string): GoogleEvent[] {
	const events: GoogleEvent[] = [];
	let n = 0;
	const timed = (
		date: string,
		from: string,
		to: string,
		summary: string,
		extra: Partial<GoogleEvent> = {}
	) => {
		events.push({
			id: `demo${++n}`,
			status: 'confirmed',
			updated: '2027-01-01T00:00:00.000Z',
			summary,
			start: { dateTime: `${date}T${from}:00`, timeZone: TIME_ZONE },
			end: { dateTime: `${date}T${to}:00`, timeZone: TIME_ZONE },
			...extra
		});
	};
	// Ganztägig: `days` Tage ab `date` (Google: Ende exklusiv).
	const allDay = (
		date: string,
		days: number,
		summary: string,
		extra: Partial<GoogleEvent> = {}
	) => {
		events.push({
			id: `demo${++n}`,
			status: 'confirmed',
			updated: '2027-01-01T00:00:00.000Z',
			summary,
			start: { date },
			end: { date: addDays(date, days) },
			...extra
		});
	};
	const d = (offset: number) => addDays(today, offset);

	// Wiederkehrende Termine (als einzelne Termine, wie Google sie mit singleEvents liefert).
	for (let i = -35; i <= 42; i++) {
		const date = d(i);
		const wd = weekdayMon(date) + 1;
		if (wd === 2 || wd === 4)
			timed(date, '17:00', '18:30', 'T: Fußballtraining', { location: 'Sportplatz Lindenweg' });
		if (wd === 3) timed(date, '15:30', '16:15', 'M: Schwimmkurs', { location: 'Hallenbad' });
		if (wd === 1) timed(date, '19:30', '20:45', 'A: Yoga');
		if (wd === 5 && i % 14 === 3) timed(date, '18:00', '19:00', 'M: Flötenunterricht');
		if (wd === 6 && i > -10 && i < 30 && i % 14 === 4)
			timed(date, '10:00', '12:00', 'T: Fußball – Heimspiel', {
				location: 'Sportplatz Lindenweg'
			});
	}

	// Heute und die nächsten Tage
	timed(d(0), '08:15', '09:00', 'A: Zahnarzt', { location: 'Praxis Dr. Weber' });
	timed(d(0), '12:30', '13:30', 'B: Mittagessen mit Jens');
	timed(d(0), '19:00', '20:00', 'Gemeinsam kochen: Pizza-Abend');
	timed(d(1), '16:30', '17:00', 'M: Kinderarzt (U-Untersuchung)', {
		location: 'Kinderarztpraxis am Markt',
		description: 'Impfpass und Vorsorgeheft mitnehmen'
	});
	timed(nearestSchoolDay(d(2), 1), '19:30', '21:00', 'A+B: Elternabend 7b', {
		location: 'Gymnasium, Raum 204'
	});
	allDay(d(3), 2, 'B: Dienstreise Hamburg');
	timed(d(3), '20:00', '22:30', 'A: Kino mit Sabine');
	allDay(d(4), 2, 'Oma Hilde und Opa Karl zu Besuch');
	timed(d(4), '14:00', '17:30', 'M: Kindergeburtstag bei Lena', {
		location: 'Rosenstraße 12'
	});
	allDay(classTripStart(today), 3, 'T: Klassenfahrt Bodensee');
	timed(d(7), '09:00', '10:00', 'B: Auto in die Werkstatt', { location: 'Autohaus Maier' });
	allDay(d(11), 1, 'Geburtstag Oma Hilde');
	timed(d(12), '15:00', '18:00', seasonTexts(d(12)).afternoon);
	allDay(d(14), 6, `${seasonTexts(d(14)).vacation} im Allgäu`, {
		location: 'Ferienwohnung Alpenblick, Oberstdorf'
	});
	timed(d(22), '10:30', '11:00', 'T+M: Zahnarzt Kontrolle', { location: 'Praxis Dr. Weber' });
	timed(d(24), '18:00', '22:00', 'A+B: Hochzeitstag – Restaurant', {
		location: 'Trattoria da Luca'
	});
	allDay(d(30), 1, 'T: Geburtstag Tom 🎉');

	// Vergangene Termine im Monat
	allDay(d(-8), 3, 'A: Fortbildung Stuttgart');
	timed(nearestSchoolDay(d(-6), -1), '15:00', '16:00', 'M: Elterngespräch Grundschule', {
		location: 'Klassenzimmer 1b'
	});
	timed(d(-3), '11:00', '17:00', 'Familienausflug Wilhelma');
	timed(d(-2), '09:30', '11:00', 'B: Laufen mit Marco');
	allDay(d(-14), 1, 'Mülltonnen-Tausch (Stadt)');
	return events;
}
