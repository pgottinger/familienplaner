/**
 * Prüft das Formular „Neuer Termin“.
 * Feldnamen: title, personIds (mehrfach), allDay ("on"), startDate, endDate, startTime,
 * endTime, location, description, frequency, endType ("never"|"until"|"count"),
 * untilDate, count. Fehlermeldungen deutsch, Schlüssel = Feldname.
 *
 * Regeln:
 * - Titel Pflicht (max. TITLE_MAX Zeichen), Startdatum Pflicht.
 * - Enddatum: Standard = Startdatum, nicht vor dem Start.
 * - Mit Uhrzeit: Start Pflicht (HH:MM); Ende Standard = Start + 1 h, höchstens 23:59
 *   (über Mitternacht nur über ein späteres Enddatum); Ende muss nach dem Beginn liegen.
 *   Verglichen wird die Wandzeit in Berlin – Google rechnet Sommer-/Winterzeit selbst.
 * - Ganztägig: Uhrzeiten werden ignoriert.
 * - Personen: nur gültige IDs.
 * - Wiederholung: frequency (Standard none), endType never|until|count, untilDate ≥
 *   Startdatum, count 1–COUNT_MAX.
 */
import type {
	NewCalendarEvent,
	NewEventRecurrence,
	RecurrenceFrequency
} from '../../calendar/types.ts';
import { isValidDate } from '../todos/dates.ts';

export type EventFormValues = Record<string, string | string[]>;

export const TITLE_MAX = 200;
export const LOCATION_MAX = 500;
export const DESCRIPTION_MAX = 4000;
export const COUNT_MAX = 500;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FREQUENCIES: RecurrenceFrequency[] = [
	'none',
	'daily',
	'weekly',
	'biweekly',
	'monthly',
	'yearly'
];
const END_TYPES = ['never', 'until', 'count'] as const;
const TEXT_FIELDS = [
	'title',
	'startDate',
	'endDate',
	'startTime',
	'endTime',
	'location',
	'description',
	'frequency',
	'endType',
	'untilDate',
	'count'
] as const;

function str(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
}

/** "HH:MM" → Minuten; null, wenn ungültig. Akzeptiert auch "H:MM" und "HH:MM:SS". */
function parseTime(value: string): string | null {
	const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
	if (!m) return null;
	const t = `${m[1].padStart(2, '0')}:${m[2]}`;
	return TIME_RE.test(t) ? t : null;
}

function plusOneHour(time: string): string {
	const [h, m] = time.split(':').map(Number);
	const total = h * 60 + m + 60;
	if (total >= 24 * 60) return '23:59';
	return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function parseEventForm(
	form: FormData,
	validPersonIds: string[]
):
	| { ok: true; event: NewCalendarEvent }
	| { ok: false; errors: Record<string, string>; values: EventFormValues } {
	const values: EventFormValues = {};
	for (const key of TEXT_FIELDS) values[key] = str(form, key);
	const personIds = [
		...new Set(
			form
				.getAll('personIds')
				.filter((v): v is string => typeof v === 'string')
				.map((v) => v.trim())
				.filter(Boolean)
		)
	];
	values.personIds = personIds;
	const allDayRaw = str(form, 'allDay');
	const allDay = allDayRaw === 'on' || allDayRaw === 'true' || allDayRaw === '1';
	values.allDay = allDay ? 'on' : '';

	const v = values as Record<(typeof TEXT_FIELDS)[number], string>;
	const errors: Record<string, string> = {};

	// Titel
	if (!v.title) errors.title = 'Bitte einen Titel eingeben.';
	else if ([...v.title].length > TITLE_MAX)
		errors.title = `Der Titel darf höchstens ${TITLE_MAX} Zeichen haben.`;

	// Personen (Reihenfolge wie Personenliste)
	if (personIds.some((id) => !validPersonIds.includes(id)))
		errors.personIds = 'Unbekannte Person ausgewählt – bitte die Seite neu laden.';
	const orderedPersonIds = validPersonIds.filter((id) => personIds.includes(id));

	// Datum
	const startDate = v.startDate;
	if (!startDate) errors.startDate = 'Bitte ein Startdatum wählen.';
	else if (!isValidDate(startDate)) errors.startDate = 'Bitte ein gültiges Startdatum wählen.';
	const endDate = v.endDate || startDate;
	if (v.endDate && !isValidDate(v.endDate)) errors.endDate = 'Bitte ein gültiges Enddatum wählen.';
	else if (!errors.startDate && startDate && endDate < startDate)
		errors.endDate = 'Das Ende darf nicht vor dem Beginn liegen.';

	// Uhrzeit
	let startTime: string | null = null;
	let endTime: string | null = null;
	if (!allDay) {
		startTime = parseTime(v.startTime);
		if (!v.startTime) errors.startTime = 'Bitte eine Startzeit angeben (oder „ganztägig“).';
		else if (!startTime) errors.startTime = 'Bitte eine gültige Startzeit angeben (HH:MM).';
		if (v.endTime) {
			endTime = parseTime(v.endTime);
			if (!endTime) errors.endTime = 'Bitte eine gültige Endzeit angeben (HH:MM).';
		} else if (startTime) {
			endTime = endDate > startDate ? startTime : plusOneHour(startTime);
		}
		if (
			startTime &&
			endTime &&
			!errors.startDate &&
			!errors.endDate &&
			`${endDate}T${endTime}` <= `${startDate}T${startTime}`
		) {
			errors.endTime = 'Das Ende muss nach dem Beginn liegen.';
		}
	}

	// Ort, Beschreibung
	if ([...v.location].length > LOCATION_MAX)
		errors.location = `Der Ort darf höchstens ${LOCATION_MAX} Zeichen haben.`;
	if ([...v.description].length > DESCRIPTION_MAX)
		errors.description = `Die Beschreibung darf höchstens ${DESCRIPTION_MAX} Zeichen haben.`;

	// Wiederholung
	const frequency = (v.frequency || 'none') as RecurrenceFrequency;
	let end: NewEventRecurrence['end'] = { type: 'never' };
	if (!FREQUENCIES.includes(frequency)) {
		errors.frequency = 'Bitte eine gültige Wiederholung wählen.';
	} else if (frequency !== 'none') {
		const endType = (v.endType || 'never') as (typeof END_TYPES)[number];
		if (!END_TYPES.includes(endType)) {
			errors.endType = 'Bitte wählen, wann die Wiederholung endet.';
		} else if (endType === 'until') {
			if (!v.untilDate || !isValidDate(v.untilDate))
				errors.untilDate = 'Bitte ein gültiges Datum für das Ende der Wiederholung wählen.';
			else if (!errors.startDate && v.untilDate < startDate)
				errors.untilDate = 'Die Wiederholung darf nicht vor dem Beginn enden.';
			else end = { type: 'until', date: v.untilDate };
		} else if (endType === 'count') {
			const n = /^\d+$/.test(v.count) ? Number(v.count) : NaN;
			if (!Number.isInteger(n) || n < 1 || n > COUNT_MAX)
				errors.count = `Bitte eine Anzahl von 1 bis ${COUNT_MAX} angeben.`;
			else end = { type: 'count', count: n };
		}
	}

	if (Object.keys(errors).length > 0) return { ok: false, errors, values };
	return {
		ok: true,
		event: {
			title: v.title,
			personIds: orderedPersonIds,
			allDay,
			startDate,
			endDate,
			startTime: allDay ? null : startTime,
			endTime: allDay ? null : endTime,
			location: v.location || null,
			description: v.description || null,
			recurrence: { frequency, end: frequency === 'none' ? { type: 'never' } : end }
		}
	};
}
