/**
 * Erfundene Kalendertermine der Demo-Familie (Anna, Ben, Tom, Mia) im Format der
 * Google-Calendar-API, relativ zum Demo-Tag. Die Personen werden wie in echt über das
 * Kürzel vor dem Titel zugeordnet („T: Fußball“, „A+B: Kino“); ohne Kürzel gilt ein
 * Termin für die ganze Familie.
 */

/** "YYYY-MM-DD" + n Tage. */
export function addDays(date, n) {
	const d = new Date(`${date}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

/** Wochentag 1 = Montag … 7 = Sonntag. */
export function weekday(date) {
	return ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

/** Abstand von Europe/Berlin zu UTC an einem Tag, z. B. "+01:00". */
function berlinOffset(date) {
	const name = new Intl.DateTimeFormat('en-US', {
		timeZone: 'Europe/Berlin',
		timeZoneName: 'longOffset'
	})
		.formatToParts(new Date(`${date}T12:00:00Z`))
		.find((p) => p.type === 'timeZoneName').value;
	return name.replace('GMT', '') || '+00:00';
}

/**
 * Termine rund um `today`: wiederkehrende Termine fünf Wochen zurück und sechs voraus,
 * dazu einzelne Termine, mehrtägige Balken und Termine für alle.
 */
export function demoEvents(today) {
	const events = [];
	let n = 0;
	const timed = (date, from, to, summary, extra = {}) => {
		const off = berlinOffset(date);
		events.push({
			id: `demo${++n}`,
			status: 'confirmed',
			updated: '2027-01-01T00:00:00.000Z',
			summary,
			start: { dateTime: `${date}T${from}:00${off}`, timeZone: 'Europe/Berlin' },
			end: { dateTime: `${date}T${to}:00${off}`, timeZone: 'Europe/Berlin' },
			...extra
		});
	};
	// Ganztägig: `days` Tage ab `date` (Google: Ende exklusiv).
	const allDay = (date, days, summary, extra = {}) => {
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
	const d = (offset) => addDays(today, offset);

	// Wiederkehrende Termine (als einzelne Termine, wie Google sie mit singleEvents liefert).
	for (let i = -35; i <= 42; i++) {
		const date = d(i);
		const wd = weekday(date);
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
	timed(d(2), '19:30', '21:00', 'A+B: Elternabend 7b', { location: 'Gymnasium, Raum 204' });
	allDay(d(3), 2, 'B: Dienstreise Hamburg');
	timed(d(3), '20:00', '22:30', 'A: Kino mit Sabine');
	allDay(d(4), 2, 'Oma Hilde und Opa Karl zu Besuch');
	timed(d(4), '14:00', '17:30', 'M: Kindergeburtstag bei Lena', {
		location: 'Rosenstraße 12'
	});
	allDay(d(6), 3, 'T: Klassenfahrt Bodensee');
	timed(d(7), '09:00', '10:00', 'B: Auto in die Werkstatt', { location: 'Autohaus Maier' });
	allDay(d(11), 1, 'Geburtstag Oma Hilde');
	timed(d(12), '15:00', '18:00', 'Frühlingsputz im Garten');
	allDay(d(14), 6, 'Osterurlaub im Allgäu', { location: 'Ferienwohnung Alpenblick, Oberstdorf' });
	timed(d(22), '10:30', '11:00', 'T+M: Zahnarzt Kontrolle', { location: 'Praxis Dr. Weber' });
	timed(d(24), '18:00', '22:00', 'A+B: Hochzeitstag – Restaurant', {
		location: 'Trattoria da Luca'
	});
	allDay(d(30), 1, 'T: Geburtstag Tom 🎉');

	// Vergangene Termine im Monat
	allDay(d(-8), 3, 'A: Fortbildung Stuttgart');
	timed(d(-6), '15:00', '16:00', 'M: Elterngespräch Grundschule', { location: 'Klassenzimmer 1b' });
	timed(d(-3), '11:00', '17:00', 'Familienausflug Wilhelma');
	timed(d(-2), '09:30', '11:00', 'B: Laufen mit Marco');
	allDay(d(-14), 1, 'Mülltonnen-Tausch (Stadt)');
	return events;
}
