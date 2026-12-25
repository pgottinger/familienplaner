import type { Period } from './periods.ts';

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
const MONTHS = [
	'Januar',
	'Februar',
	'März',
	'April',
	'Mai',
	'Juni',
	'Juli',
	'August',
	'September',
	'Oktober',
	'November',
	'Dezember'
] as const;

function utc(date: string): Date {
	return new Date(`${date}T00:00:00Z`);
}

/** „So, 20.12.“ */
export function shortDate(date: string): string {
	const d = utc(date);
	return `${WEEKDAYS[d.getUTCDay()]}, ${date.slice(8, 10)}.${date.slice(5, 7)}.`;
}

/** Wochentag-Kürzel „Mo“. */
export function weekdayShort(date: string): string {
	return WEEKDAYS[utc(date).getUTCDay()];
}

/** Wann ist dieses Mal dran? „heute“, „Mo, 14.12.“, „bis So, 20.12.“, „Dezember“. */
export function occurrenceLabel(
	frequency: Period,
	start: string,
	end: string,
	today: string
): string {
	if (frequency.unit === 'day' && frequency.count === 1) {
		return start === today ? 'heute' : shortDate(start);
	}
	if (frequency.unit === 'month' && frequency.count === 1) {
		const month = MONTHS[Number(start.slice(5, 7)) - 1];
		return start.slice(0, 4) === today.slice(0, 4) ? month : `${month} ${start.slice(0, 4)}`;
	}
	return `bis ${shortDate(end)}`;
}

/** Überschrift der Woche: „7.–13. Dezember“ bzw. „28. Dez. – 3. Jan.“. */
export function weekRangeLabel(monday: string, sunday: string): string {
	const d1 = Number(monday.slice(8, 10));
	const d2 = Number(sunday.slice(8, 10));
	const m1 = Number(monday.slice(5, 7)) - 1;
	const m2 = Number(sunday.slice(5, 7)) - 1;
	if (m1 === m2) return `${d1}.–${d2}. ${MONTHS[m1]}`;
	return `${d1}. ${MONTHS[m1].slice(0, 3)}. – ${d2}. ${MONTHS[m2].slice(0, 3)}.`;
}

/**
 * Notiz als Aufzählung: jede nicht leere Zeile ein Punkt. Vorhandene Aufzählungszeichen
 * („-“, „*“, „•“) werden entfernt, weil die Anzeige selbst welche setzt.
 */
export function noteLines(note: string | null): string[] {
	if (!note?.trim()) return [];
	return note
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.map((line) =>
			line
				.trim()
				.replace(/^[-*•–]\s+/, '')
				.trim()
		)
		.filter(Boolean);
}

/** Name für Screenreader: „Bad putzen, Mo 14.12.: erledigt von Anna“ bzw. „…: Anna, Ben“. */
export function occurrenceDayLabel(
	choreName: string,
	occ: {
		periodStart: string;
		done: boolean;
		doneBy: { name: string } | null;
		assignees: readonly { name: string }[];
	}
): string {
	const who = occ.done
		? `erledigt${occ.doneBy ? ` von ${occ.doneBy.name}` : ''}`
		: occ.assignees.length
			? occ.assignees.map((p) => p.name).join(', ')
			: 'offen';
	const day = `${weekdayShort(occ.periodStart)} ${occ.periodStart.slice(8, 10)}.${occ.periodStart.slice(5, 7)}.`;
	return `${choreName}, ${day}: ${who}`;
}
