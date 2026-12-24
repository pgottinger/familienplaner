/**
 * Formulare des Bereichs Schule (Issue #66): Lesen und Prüfen aller Eingaben. Längen,
 * Formate und feste Werte nach docs/sicherheit.md (Abschnitt 7); IDs nur als UUID.
 * Ob Bezüge (Person, Fach, Stunde) existieren und zusammengehören, prüfen die Fachfunktionen.
 */
import { formString } from '../auth/persons.ts';
import { isSubjectColor } from '../../school/colors.ts';
import { normalizeGrade } from '../../school/grades.ts';
import { KUERZEL_MAX } from '../../school/subjects.ts';
import { isDate, normalizeTime, toMinutes } from '../../school/time.ts';
import { BLOCK_KINDS, CHANGE_KINDS, type BlockKind, type ChangeKind } from '../../school/day.ts';

export const SUBJECT_NAME_MAX = 40;
export { KUERZEL_MAX };
export const BRING_MAX = 80;
export const BLOCK_TITLE_MAX = 40;
export const REASON_MAX = 60;
export const NOTE_MAX = 200;
export const GRADE_SUBJECT_MAX = 40;

/** Obergrenzen (Sicherheitsregel „Mengen begrenzen“). */
export const LIMITS = {
	periods: 12,
	subjects: 30,
	blocks: 20,
	plansPerPerson: 10,
	changesPerPerson: 400,
	gradesPerPerson: 1000
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID_RE.test(value);
}

type Errors<K extends string> = Partial<Record<K, string>>;

function tooLong(value: string, max: number): boolean {
	return [...value].length > max;
}

function intIn(value: string, min: number, max: number): number | null {
	if (!/^\d{1,2}$/.test(value)) return null;
	const n = Number(value);
	return n >= min && n <= max ? n : null;
}

/** Wochentag des Plans aus dem Formular (1–5) oder null. */
export function parseWeekday(value: string): number | null {
	return intIn(value, 1, 5);
}

/** Stundennummer (1–12) oder null. */
export function parsePeriodNumber(value: string): number | null {
	return intIn(value, 1, LIMITS.periods);
}

function checkLength<K extends string>(
	errors: Errors<K>,
	key: K,
	value: string,
	max: number,
	what: string
) {
	if (tooLong(value, max)) errors[key] = `${what} darf höchstens ${max} Zeichen haben.`;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export interface PlanFormValues {
	personId: string;
	validFrom: string;
	/** Kopie von diesem Plan (leer = neu mit Vorlage). */
	copyFromId: string;
}

export function parsePlanForm(form: FormData): {
	values: PlanFormValues;
	errors: Errors<'person' | 'validFrom' | 'copyFrom'>;
} {
	const values = {
		personId: formString(form, 'person'),
		validFrom: formString(form, 'validFrom'),
		copyFromId: formString(form, 'copyFrom')
	};
	const errors: Errors<'person' | 'validFrom' | 'copyFrom'> = {};
	if (!isUuid(values.personId)) errors.person = 'Bitte ein Kind auswählen.';
	if (!isDate(values.validFrom)) errors.validFrom = 'Bitte ein gültiges Datum eingeben.';
	if (values.copyFromId && !isUuid(values.copyFromId)) errors.copyFrom = 'Unbekannter Plan.';
	return { values, errors };
}

// ---------------------------------------------------------------------------
// Zeitraster
// ---------------------------------------------------------------------------

export interface PeriodValues {
	start: string;
	end: string;
}

/**
 * Zeitraster: Felder `start` und `end`, je Stunde einmal in Reihenfolge (1. Stunde zuerst).
 * Ganz leere Zeilen fallen weg. Jede Stunde endet nach ihrem Beginn und beginnt frühestens,
 * wenn die vorige endet. Fehler je Zeile (Index ab 0) in `rows`.
 */
export function parsePeriodsForm(form: FormData): {
	values: PeriodValues[];
	periods: PeriodValues[] | null;
	error: string | null;
	rows: Record<number, string>;
} {
	const starts = form.getAll('start').map((v) => (typeof v === 'string' ? v.trim() : ''));
	const ends = form.getAll('end').map((v) => (typeof v === 'string' ? v.trim() : ''));
	const values: PeriodValues[] = [];
	for (let i = 0; i < Math.max(starts.length, ends.length); i++) {
		const start = starts[i] ?? '';
		const end = ends[i] ?? '';
		if (start || end) values.push({ start, end });
	}
	const rows: Record<number, string> = {};
	if (values.length > LIMITS.periods) {
		return {
			values,
			periods: null,
			error: `Höchstens ${LIMITS.periods} Stunden.`,
			rows
		};
	}
	const periods: PeriodValues[] = [];
	values.forEach((v, i) => {
		const start = normalizeTime(v.start);
		const end = normalizeTime(v.end);
		const previous = periods.at(-1);
		if (!start || !end) rows[i] = 'Bitte Uhrzeiten wie 7:45 eingeben.';
		else if (toMinutes(start) >= toMinutes(end)) rows[i] = 'Das Ende muss nach dem Beginn liegen.';
		else if (previous && toMinutes(start) < toMinutes(previous.end))
			rows[i] = 'Die Stunde beginnt, bevor die vorige endet.';
		// Nur gültige Zeilen sind Maßstab für die nächste.
		else periods.push({ start, end });
	});

	const ok = Object.keys(rows).length === 0;
	return {
		values,
		periods: ok ? periods : null,
		error: ok ? null : 'Bitte die markierten Zeilen prüfen.',
		rows
	};
}

// ---------------------------------------------------------------------------
// Fach
// ---------------------------------------------------------------------------

export interface SubjectFormValues {
	name: string;
	kuerzel: string;
	farbe: string;
	bring: string;
}

export function parseSubjectForm(form: FormData): {
	values: SubjectFormValues;
	errors: Errors<'name' | 'kuerzel' | 'farbe' | 'bring'>;
} {
	const values = {
		name: formString(form, 'name'),
		kuerzel: formString(form, 'kuerzel'),
		farbe: formString(form, 'farbe'),
		bring: formString(form, 'bring')
	};
	const errors: Errors<'name' | 'kuerzel' | 'farbe' | 'bring'> = {};
	if (!values.name) errors.name = 'Bitte einen Namen eingeben.';
	else checkLength(errors, 'name', values.name, SUBJECT_NAME_MAX, 'Der Name');
	checkLength(errors, 'kuerzel', values.kuerzel, KUERZEL_MAX, 'Das Kürzel');
	if (values.farbe && !isSubjectColor(values.farbe)) errors.farbe = 'Bitte eine Farbe auswählen.';
	checkLength(errors, 'bring', values.bring, BRING_MAX, '„Mitnehmen“');
	return { values, errors };
}

// ---------------------------------------------------------------------------
// Stunde im Wochenraster
// ---------------------------------------------------------------------------

export interface LessonFormValues {
	weekday: number;
	period: number;
	/** null = Stunde leeren. */
	subjectId: string | null;
}

export function parseLessonForm(form: FormData): LessonFormValues | null {
	const weekday = parseWeekday(formString(form, 'weekday'));
	const period = parsePeriodNumber(formString(form, 'period'));
	const subject = formString(form, 'subject');
	if (weekday === null || period === null) return null;
	if (subject && !isUuid(subject)) return null;
	return { weekday, period, subjectId: subject || null };
}

// ---------------------------------------------------------------------------
// Betreuung / AG
// ---------------------------------------------------------------------------

export interface BlockFormValues {
	weekday: string;
	start: string;
	end: string;
	title: string;
	kind: string;
}

export interface BlockData {
	weekday: number;
	start: string;
	end: string;
	title: string;
	kind: BlockKind;
}

export function parseBlockForm(form: FormData): {
	values: BlockFormValues;
	data: BlockData | null;
	errors: Errors<'weekday' | 'start' | 'end' | 'title' | 'kind'>;
} {
	const values = {
		weekday: formString(form, 'weekday'),
		start: formString(form, 'start'),
		end: formString(form, 'end'),
		title: formString(form, 'title'),
		kind: formString(form, 'kind')
	};
	const errors: Errors<'weekday' | 'start' | 'end' | 'title' | 'kind'> = {};
	const weekday = parseWeekday(values.weekday);
	if (weekday === null) errors.weekday = 'Bitte einen Wochentag auswählen.';
	const start = normalizeTime(values.start);
	const end = normalizeTime(values.end);
	if (!start) errors.start = 'Bitte eine Uhrzeit wie 13:00 eingeben.';
	if (!end) errors.end = 'Bitte eine Uhrzeit wie 14:00 eingeben.';
	else if (start && toMinutes(start) >= toMinutes(end))
		errors.end = 'Das Ende muss nach dem Beginn liegen.';
	if (!values.title) errors.title = 'Bitte einen Titel eingeben.';
	else checkLength(errors, 'title', values.title, BLOCK_TITLE_MAX, 'Der Titel');
	if (!(BLOCK_KINDS as readonly string[]).includes(values.kind))
		errors.kind = 'Bitte die Art auswählen.';
	const ok = Object.keys(errors).length === 0;
	return {
		values,
		errors,
		data: ok
			? {
					weekday: weekday!,
					start: start!,
					end: end!,
					title: values.title,
					kind: values.kind as BlockKind
				}
			: null
	};
}

// ---------------------------------------------------------------------------
// Änderung für einen Tag
// ---------------------------------------------------------------------------

export interface ChangeFormValues {
	personId: string;
	date: string;
	kind: string;
	periods: string[];
	endTime: string;
	reason: string;
	bring: string;
	note: string;
}

export interface ChangeData {
	personId: string;
	date: string;
	kind: ChangeKind;
	periods: number[];
	endTime: string | null;
	reason: string | null;
	bring: string | null;
	note: string | null;
}

export type ChangeErrors = Errors<
	'person' | 'date' | 'kind' | 'periods' | 'endTime' | 'reason' | 'bring' | 'note'
>;

/** Prüft die Werte einer Änderung (aus dem Formular oder beim Wiederherstellen). */
export function checkChange(values: ChangeFormValues): {
	data: ChangeData | null;
	errors: ChangeErrors;
} {
	const errors: ChangeErrors = {};
	if (!isUuid(values.personId)) errors.person = 'Bitte ein Kind auswählen.';
	if (!isDate(values.date)) errors.date = 'Bitte ein gültiges Datum eingeben.';
	const kind = (CHANGE_KINDS as readonly string[]).includes(values.kind)
		? (values.kind as ChangeKind)
		: null;
	if (!kind) errors.kind = 'Bitte die Art der Änderung auswählen.';

	let periods: number[] = [];
	let endTime: string | null = null;
	if (kind === 'cancel') {
		const nums = values.periods.map(parsePeriodNumber);
		if (nums.some((n) => n === null)) errors.periods = 'Unbekannte Stunde.';
		periods = [...new Set(nums.filter((n): n is number => n !== null))].sort((a, b) => a - b);
		if (!errors.periods && periods.length === 0)
			errors.periods = 'Bitte mindestens eine Stunde auswählen.';
	}
	if (kind === 'end_early') {
		endTime = normalizeTime(values.endTime);
		if (!endTime) errors.endTime = 'Bitte eine Uhrzeit wie 11:30 eingeben.';
	}
	if (kind === 'off') checkLength(errors, 'reason', values.reason, REASON_MAX, 'Der Grund');
	checkLength(errors, 'bring', values.bring, BRING_MAX, '„Mitnehmen“');
	checkLength(errors, 'note', values.note, NOTE_MAX, 'Die Notiz');
	if (kind === 'info' && !values.bring && !values.note)
		errors.note = 'Bitte etwas zum Mitnehmen oder eine Notiz eingeben.';

	if (Object.keys(errors).length > 0 || !kind) return { data: null, errors };
	return {
		errors,
		data: {
			personId: values.personId,
			date: values.date,
			kind,
			periods,
			endTime,
			reason: kind === 'off' ? values.reason || null : null,
			bring: values.bring || null,
			note: values.note || null
		}
	};
}

export function parseChangeForm(form: FormData): {
	values: ChangeFormValues;
	data: ChangeData | null;
	errors: ChangeErrors;
} {
	const values: ChangeFormValues = {
		personId: formString(form, 'person'),
		date: formString(form, 'date'),
		kind: formString(form, 'kind'),
		periods: form.getAll('periods').filter((v): v is string => typeof v === 'string'),
		endTime: formString(form, 'endTime'),
		reason: formString(form, 'reason'),
		bring: formString(form, 'bring'),
		note: formString(form, 'note')
	};
	return { values, ...checkChange(values) };
}

// ---------------------------------------------------------------------------
// Note
// ---------------------------------------------------------------------------

export interface GradeFormValues {
	personId: string;
	date: string;
	subject: string;
	grade: string;
	note: string;
}

export interface GradeData {
	personId: string;
	date: string;
	subject: string;
	grade: string;
	note: string | null;
}

export type GradeErrors = Errors<'person' | 'date' | 'subject' | 'grade' | 'note'>;

export function checkGrade(values: GradeFormValues): {
	data: GradeData | null;
	errors: GradeErrors;
} {
	const errors: GradeErrors = {};
	if (!isUuid(values.personId)) errors.person = 'Bitte ein Kind auswählen.';
	if (!isDate(values.date)) errors.date = 'Bitte ein gültiges Datum eingeben.';
	if (!values.subject) errors.subject = 'Bitte ein Fach eingeben.';
	else checkLength(errors, 'subject', values.subject, GRADE_SUBJECT_MAX, 'Das Fach');
	const grade = normalizeGrade(values.grade);
	if (!grade) errors.grade = 'Bitte eine Note von 1 bis 6 eingeben, z. B. 2, 2- oder 2,5.';
	checkLength(errors, 'note', values.note, NOTE_MAX, 'Die Notiz');
	if (Object.keys(errors).length > 0 || !grade) return { data: null, errors };
	return {
		errors,
		data: {
			personId: values.personId,
			date: values.date,
			subject: values.subject,
			grade,
			note: values.note || null
		}
	};
}

export function parseGradeForm(form: FormData): {
	values: GradeFormValues;
	data: GradeData | null;
	errors: GradeErrors;
} {
	const values: GradeFormValues = {
		personId: formString(form, 'person'),
		date: formString(form, 'date'),
		subject: formString(form, 'subject'),
		grade: formString(form, 'grade'),
		note: formString(form, 'note')
	};
	return { values, ...checkGrade(values) };
}
