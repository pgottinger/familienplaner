import { describe, expect, it } from 'vitest';
import {
	actionSuffix,
	calendarNotice,
	calendarQuery,
	editEventQuery,
	newEventQuery
} from './links.ts';

// Heute ist im Dezember 2026.
const december = { month: '2026-12', currentMonth: '2026-12', view: 'raster' };

describe('calendarQuery', () => {
	it('lässt aktuellen Monat und Rasteransicht weg', () => {
		expect(calendarQuery(december)).toBe('');
	});

	it('behält einen anderen Monat und die Ansicht', () => {
		expect(calendarQuery({ ...december, month: '2027-01', view: 'liste' })).toBe(
			'?monat=2027-01&ansicht=liste'
		);
	});

	it('überschreibt Monat und Ansicht und lässt sie weg, wenn sie dem Standard entsprechen', () => {
		const state = { ...december, month: '2027-01', view: 'monat' };
		expect(calendarQuery(state, { monat: '2026-12', ansicht: 'raster' })).toBe('');
		expect(calendarQuery(state, { monat: '2026-11' })).toBe('?monat=2026-11&ansicht=monat');
	});

	it('kodiert Termin- und Foto-Kennungen', () => {
		expect(calendarQuery(december, { termin: 'abc_20261224T180000Z', anhang: 'a/b' })).toBe(
			'?termin=abc_20261224T180000Z&anhang=a%2Fb'
		);
		expect(calendarQuery(december, { termin: 'x y' })).toBe('?termin=x%20y');
	});
});

describe('newEventQuery', () => {
	it('kommt ohne Angaben ohne Query aus', () => {
		expect(newEventQuery('raster')).toBe('');
	});

	it('nimmt Tag, Person und eine andere Ansicht mit', () => {
		expect(newEventQuery('liste', '2026-12-24', 'p 1')).toBe(
			'?datum=2026-12-24&person=p%201&ansicht=liste'
		);
	});

	it('lässt die Person für die Spalte „Familie“ weg', () => {
		expect(newEventQuery('raster', '2026-12-24', null)).toBe('?datum=2026-12-24');
	});
});

describe('editEventQuery', () => {
	it('unterscheidet Einzeltermin, Serie und Löschen', () => {
		expect(editEventQuery('raster', false)).toBe('');
		expect(editEventQuery('raster', true)).toBe('?serie=1');
		expect(editEventQuery('monat', false, true)).toBe('?ansicht=monat&loeschen=1');
	});
});

describe('actionSuffix', () => {
	it('hängt die Query an eine Action-URL an', () => {
		expect('?/refresh' + actionSuffix('?monat=2027-01')).toBe('?/refresh&monat=2027-01');
		expect('?/refresh' + actionSuffix('')).toBe('?/refresh');
	});
});

describe('calendarNotice', () => {
	it.each([
		['angelegt', 'Termin angelegt.'],
		['geaendert', 'Termin geändert.'],
		['geloescht', 'Termin gelöscht.']
	])('meldet nach „%s“: %s', (param, text) => {
		expect(calendarNotice(new URLSearchParams(param))).toBe(text);
	});

	it('meldet ohne passenden Parameter nichts', () => {
		expect(calendarNotice(new URLSearchParams('monat=2027-01'))).toBeNull();
	});
});
