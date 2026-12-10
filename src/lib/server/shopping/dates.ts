/** Zeitzone der Familie; der Container läuft ggf. in UTC. */
export const TIME_ZONE = 'Europe/Berlin';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** Fortlaufende Tagesnummer des lokalen Kalendertags (unabhängig von Uhrzeit/Sommerzeit). */
function dayNumber(date: Date): number {
	const s = dayFormat.format(date); // YYYY-MM-DD
	return Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 864e5;
}

/** Ganze Kalendertage von `then` bis `now` (0 = heute, 1 = gestern …). */
export function daysSince(then: Date, now: Date): number {
	return dayNumber(now) - dayNumber(then);
}
