/**
 * Gesetzliche Feiertage in Baden-Württemberg (Feiertagsgesetz BW, § 1).
 * Mariä Himmelfahrt, Reformationstag, Buß- und Bettag sind in BW keine
 * gesetzlichen Feiertage.
 */

/** Ostersonntag nach der Gaußschen Osterformel (Anonymer Gregorianischer Algorithmus). */
export function easterSunday(year: number): { month: number; day: number } {
	const a = year % 19;
	const b = Math.floor(year / 100);
	const c = year % 100;
	const d = Math.floor(b / 4);
	const e = b % 4;
	const f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4);
	const k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31);
	const day = ((h + l - 7 * m + 114) % 31) + 1;
	return { month, day };
}

function iso(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

/** Alle Feiertage des Jahres: "YYYY-MM-DD" → Name. */
export function holidaysInYear(year: number): Map<string, string> {
	const easter = easterSunday(year);
	const easterMs = Date.UTC(year, easter.month - 1, easter.day);
	const fromEaster = (days: number) => iso(easterMs + days * 86_400_000);
	const fixed = (month: number, day: number) => iso(Date.UTC(year, month - 1, day));

	const list: [string, string][] = [
		[fixed(1, 1), 'Neujahr'],
		[fixed(1, 6), 'Heilige Drei Könige'],
		[fromEaster(-2), 'Karfreitag'],
		[fromEaster(1), 'Ostermontag'],
		[fixed(5, 1), 'Tag der Arbeit'],
		[fromEaster(39), 'Christi Himmelfahrt'],
		[fromEaster(50), 'Pfingstmontag'],
		[fromEaster(60), 'Fronleichnam'],
		[fixed(10, 3), 'Tag der Deutschen Einheit'],
		[fixed(11, 1), 'Allerheiligen'],
		[fixed(12, 25), '1. Weihnachtstag'],
		[fixed(12, 26), '2. Weihnachtstag']
	];
	// Theoretisch können zwei Feiertage zusammenfallen (z. B. 1. Mai und Himmelfahrt).
	const map = new Map<string, string>();
	for (const [date, name] of list.sort((x, y) => x[0].localeCompare(y[0]))) {
		map.set(date, map.has(date) ? `${map.get(date)} / ${name}` : name);
	}
	return map;
}

/** Feiertage eines Monats (`month` 1–12): "YYYY-MM-DD" → Name. */
export function holidaysInMonth(year: number, month: number): Map<string, string> {
	const prefix = `${year}-${String(month).padStart(2, '0')}-`;
	return new Map([...holidaysInYear(year)].filter(([date]) => date.startsWith(prefix)));
}

/** Kurzformen für die schmale Datumsspalte. */
const SHORT_NAMES: Record<string, string> = {
	Neujahr: 'Neujahr',
	'Heilige Drei Könige': '3 Könige',
	Karfreitag: 'Karfreitag',
	Ostermontag: 'Ostermo.',
	'Tag der Arbeit': '1. Mai',
	'Christi Himmelfahrt': 'Himmelf.',
	Pfingstmontag: 'Pfingstmo.',
	Fronleichnam: 'Fronleich.',
	'Tag der Deutschen Einheit': 'Dt. Einheit',
	Allerheiligen: 'Allerheil.',
	'1. Weihnachtstag': '1. Weihn.',
	'2. Weihnachtstag': '2. Weihn.'
};

/** Kurzform eines (ggf. zusammengesetzten) Feiertagsnamens, z. B. „1. Weihn.“. */
export function shortHolidayName(name: string): string {
	return name
		.split(' / ')
		.map((n) => SHORT_NAMES[n] ?? n)
		.join('/');
}
