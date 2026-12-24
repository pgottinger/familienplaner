import { describe, expect, it } from 'vitest';
import {
	checkChange,
	isUuid,
	parseBlockForm,
	parseChangeForm,
	parseGradeForm,
	parseLessonForm,
	parsePeriodsForm,
	parsePlanForm,
	parseSubjectForm
} from './parse.ts';

const ID = '0b7f8c5e-3a1d-4c2b-9e8f-1a2b3c4d5e6f';

function fd(values: Record<string, string | string[]>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) {
		for (const x of Array.isArray(v) ? v : [v]) form.append(k, x);
	}
	return form;
}

describe('isUuid', () => {
	it('nimmt nur UUIDs', () => {
		expect(isUuid(ID)).toBe(true);
		expect(isUuid('1')).toBe(false);
		expect(isUuid(`${ID}x`)).toBe(false);
		expect(isUuid(42)).toBe(false);
	});
});

describe('Plan', () => {
	it('liest Person, Datum und Vorlage', () => {
		const { values, errors } = parsePlanForm(
			fd({ person: ID, validFrom: '2026-09-14', copyFrom: '' })
		);
		expect(errors).toEqual({});
		expect(values).toEqual({ personId: ID, validFrom: '2026-09-14', copyFromId: '' });
	});

	it('meldet fehlende Person, ungültiges Datum und eine Kopie ohne UUID (T-36)', () => {
		const { errors } = parsePlanForm(fd({ person: 'x', validFrom: '2027-02-29', copyFrom: '1' }));
		expect(Object.keys(errors).sort()).toEqual(['copyFrom', 'person', 'validFrom']);
	});
});

describe('Zeitraster', () => {
	it('liest Zeilen in Reihenfolge, normiert Uhrzeiten und lässt leere Zeilen weg', () => {
		const r = parsePeriodsForm(fd({ start: ['7:45', '', '8.35'], end: ['8:30', '', '09:20'] }));
		expect(r.error).toBeNull();
		expect(r.periods).toEqual([
			{ start: '07:45', end: '08:30' },
			{ start: '08:35', end: '09:20' }
		]);
	});

	it('meldet 25:00, Start nach Ende und Überschneidung je Zeile (T-36)', () => {
		const r = parsePeriodsForm(
			fd({
				start: ['25:00', '08:35', '09:00', '09:10', '09:40'],
				end: ['08:30', '09:20', '08:45', '09:50', '10:25']
			})
		);
		expect(r.periods).toBeNull();
		expect(r.error).toBe('Bitte die markierten Zeilen prüfen.');
		expect(r.rows).toEqual({
			0: 'Bitte Uhrzeiten wie 7:45 eingeben.',
			2: 'Das Ende muss nach dem Beginn liegen.',
			3: 'Die Stunde beginnt, bevor die vorige endet.'
		});
	});

	it('mehr als 12 Stunden werden abgelehnt (T-37)', () => {
		const starts = Array.from({ length: 13 }, (_, i) => `${7 + i}:00`);
		const ends = Array.from({ length: 13 }, (_, i) => `${7 + i}:45`);
		const r = parsePeriodsForm(fd({ start: starts, end: ends }));
		expect(r.periods).toBeNull();
		expect(r.error).toBe('Höchstens 12 Stunden.');
	});

	it('ein leeres Formular ergibt ein leeres Raster', () => {
		expect(parsePeriodsForm(fd({})).periods).toEqual([]);
	});
});

describe('Fach', () => {
	it('ein Name genügt', () => {
		const { values, errors } = parseSubjectForm(fd({ name: ' Mathe ' }));
		expect(errors).toEqual({});
		expect(values).toEqual({ name: 'Mathe', kuerzel: '', farbe: '', bring: '' });
	});

	it('Name 41 Zeichen, Kürzel 5 Zeichen, Mitnehmen 81 Zeichen, CSS als Farbe (T-36)', () => {
		const { errors } = parseSubjectForm(
			fd({
				name: 'x'.repeat(41),
				kuerzel: 'abcde',
				farbe: 'red;background:url(x)',
				bring: 'y'.repeat(81)
			})
		);
		expect(Object.keys(errors).sort()).toEqual(['bring', 'farbe', 'kuerzel', 'name']);
	});

	it('Grenzwerte sind erlaubt, Umlaute zählen als ein Zeichen', () => {
		const { errors } = parseSubjectForm(
			fd({ name: 'ä'.repeat(40), kuerzel: 'Bio!', farbe: 'teal', bring: 'ü'.repeat(80) })
		);
		expect(errors).toEqual({});
	});

	it('ohne Namen gibt es einen Fehler', () => {
		expect(parseSubjectForm(fd({ name: '  ' })).errors.name).toBe('Bitte einen Namen eingeben.');
	});
});

describe('Stunde im Wochenraster', () => {
	it('liest Wochentag, Stunde und Fach; leeres Fach leert', () => {
		expect(parseLessonForm(fd({ weekday: '3', period: '2', subject: ID }))).toEqual({
			weekday: 3,
			period: 2,
			subjectId: ID
		});
		expect(parseLessonForm(fd({ weekday: '3', period: '2', subject: '' }))?.subjectId).toBeNull();
	});

	it.each([
		[{ weekday: '6', period: '1', subject: ID }, 'Wochentag 6'],
		[{ weekday: '0', period: '1', subject: ID }, 'Wochentag 0'],
		[{ weekday: '1', period: '13', subject: ID }, 'Stunde 13'],
		[{ weekday: '1', period: '1.5', subject: ID }, 'Stunde 1.5'],
		[{ weekday: '1', period: '1', subject: 'abc' }, 'Fach ohne UUID']
	])('%o wird abgelehnt (%s, T-36)', (values) => {
		expect(parseLessonForm(fd(values))).toBeNull();
	});
});

describe('Betreuung / AG', () => {
	it('liest einen gültigen Eintrag', () => {
		const r = parseBlockForm(
			fd({ weekday: '2', start: '13:05', end: '14:00', title: 'Kernzeit', kind: 'care' })
		);
		expect(r.errors).toEqual({});
		expect(r.data).toEqual({
			weekday: 2,
			start: '13:05',
			end: '14:00',
			title: 'Kernzeit',
			kind: 'care'
		});
	});

	it('meldet jeden Fehler einzeln', () => {
		const r = parseBlockForm(
			fd({ weekday: '7', start: 'x', end: '', title: 'z'.repeat(41), kind: 'party' })
		);
		expect(r.data).toBeNull();
		expect(Object.keys(r.errors).sort()).toEqual(['end', 'kind', 'start', 'title', 'weekday']);
	});

	it('Ende vor Beginn und fehlender Titel', () => {
		const r = parseBlockForm(
			fd({ weekday: '1', start: '14:00', end: '13:00', title: '', kind: 'club' })
		);
		expect(r.errors).toEqual({
			end: 'Das Ende muss nach dem Beginn liegen.',
			title: 'Bitte einen Titel eingeben.'
		});
	});
});

describe('Änderung', () => {
	const base = { person: ID, date: '2026-12-17' };

	it('Stunden fallen aus: sortiert, ohne Dopplungen', () => {
		const r = parseChangeForm(fd({ ...base, kind: 'cancel', periods: ['6', '5', '6'] }));
		expect(r.errors).toEqual({});
		expect(r.data).toMatchObject({ kind: 'cancel', periods: [5, 6], endTime: null, reason: null });
	});

	it('Stunden fallen aus ohne Auswahl oder mit Stunde 13 ist ein Fehler', () => {
		expect(parseChangeForm(fd({ ...base, kind: 'cancel' })).errors.periods).toBe(
			'Bitte mindestens eine Stunde auswählen.'
		);
		expect(parseChangeForm(fd({ ...base, kind: 'cancel', periods: ['13'] })).errors.periods).toBe(
			'Unbekannte Stunde.'
		);
	});

	it('Schluss früher braucht eine Uhrzeit', () => {
		expect(
			parseChangeForm(fd({ ...base, kind: 'end_early', endTime: '11.30' })).data?.endTime
		).toBe('11:30');
		expect(
			parseChangeForm(fd({ ...base, kind: 'end_early', endTime: '25:00' })).errors.endTime
		).toBeTruthy();
	});

	it('schulfrei mit Grund; der Grund gilt nur dort', () => {
		expect(
			parseChangeForm(fd({ ...base, kind: 'off', reason: 'Pädagogischer Tag' })).data?.reason
		).toBe('Pädagogischer Tag');
		expect(
			parseChangeForm(fd({ ...base, kind: 'info', reason: 'x', note: 'Ausflug' })).data?.reason
		).toBeNull();
		expect(
			parseChangeForm(fd({ ...base, kind: 'off', reason: 'r'.repeat(61) })).errors.reason
		).toBeTruthy();
	});

	it('ein reiner Hinweis braucht Mitnehmen oder Notiz', () => {
		expect(parseChangeForm(fd({ ...base, kind: 'info' })).errors.note).toBeTruthy();
		expect(parseChangeForm(fd({ ...base, kind: 'info', bring: 'Schere' })).data?.bring).toBe(
			'Schere'
		);
	});

	it('unbekannte Art, Person ohne UUID, ungültiges Datum, zu lange Texte (T-36)', () => {
		const r = parseChangeForm(
			fd({
				person: '1',
				date: '2026-02-30',
				kind: 'x',
				bring: 'b'.repeat(81),
				note: 'n'.repeat(201)
			})
		);
		expect(r.data).toBeNull();
		expect(Object.keys(r.errors).sort()).toEqual(['bring', 'date', 'kind', 'note', 'person']);
	});

	it('checkChange nimmt dieselben Regeln für „Rückgängig“', () => {
		expect(
			checkChange({
				personId: ID,
				date: '2026-12-17',
				kind: 'cancel',
				periods: ['1'],
				endTime: '',
				reason: '',
				bring: '',
				note: ''
			}).data?.periods
		).toEqual([1]);
	});
});

describe('Note', () => {
	it('liest und normiert die Note', () => {
		const r = parseGradeForm(
			fd({ person: ID, date: '2026-12-10', subject: 'Mathe', grade: '2.5', note: '' })
		);
		expect(r.errors).toEqual({});
		expect(r.data).toEqual({
			personId: ID,
			date: '2026-12-10',
			subject: 'Mathe',
			grade: '2,5',
			note: null
		});
	});

	it('meldet Note 7, fehlendes Fach, falsches Datum und zu lange Notiz', () => {
		const r = parseGradeForm(
			fd({ person: ID, date: 'gestern', subject: '', grade: '7', note: 'n'.repeat(201) })
		);
		expect(r.data).toBeNull();
		expect(Object.keys(r.errors).sort()).toEqual(['date', 'grade', 'note', 'subject']);
	});

	it('Fach mit 41 Zeichen und Person ohne UUID', () => {
		const r = parseGradeForm(
			fd({ person: 'x', date: '2026-12-10', subject: 's'.repeat(41), grade: '1' })
		);
		expect(Object.keys(r.errors).sort()).toEqual(['person', 'subject']);
	});
});
