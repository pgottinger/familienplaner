import { describe, expect, it } from 'vitest';
import { assignPersons, matchAttendees, parseTitlePrefix, type CalendarPerson } from './assign.ts';

const persons: CalendarPerson[] = [
	{ id: 'a', name: 'Anna', kuerzel: 'A', googleEmail: 'anna@gmail.com' },
	{ id: 'b', name: 'Ben', kuerzel: 'B', googleEmail: null },
	{ id: 'm', name: 'Anna Maria', kuerzel: 'AM', googleEmail: 'am@example.org' }
];

describe('Personen-Präfix im Titel', () => {
	it.each([
		['A+B: Zahnarzt', ['a', 'b'], 'Zahnarzt'],
		['A: Zahnarzt', ['a'], 'Zahnarzt'],
		['a + b : Zahnarzt', ['a', 'b'], 'Zahnarzt'],
		['Anna, Ben: Kino', ['a', 'b'], 'Kino'],
		['[Anna, Ben] Zahnarzt', ['a', 'b'], 'Zahnarzt'],
		['[A+B] Zahnarzt', ['a', 'b'], 'Zahnarzt'],
		['[b]: Training', ['b'], 'Training'],
		['ANNA MARIA: Chor', ['m'], 'Chor'],
		['AM+A: Ausflug', ['m', 'a'], 'Ausflug'],
		['B+B: doppelt', ['b'], 'doppelt'],
		['A: Termin: mit Doppelpunkt', ['a'], 'Termin: mit Doppelpunkt']
	])('%s', (raw, ids, title) => {
		expect(parseTitlePrefix(raw, persons)).toEqual({ personIds: ids, title });
	});

	it.each([
		'Info: Elternabend',
		'A+X: Zahnarzt',
		'[Anna, Oma] Geburtstag',
		'A+: kaputt',
		'Zahnarzt',
		'10:30 Treffen',
		'Treffen um 10:30',
		'A B: Leerzeichen',
		'[] leer'
	])('bleibt unverändert: %s', (raw) => {
		expect(parseTitlePrefix(raw, persons)).toBeNull();
		expect(assignPersons(raw, [], persons).title).toBe(raw);
	});

	it('Kürzel hat Vorrang vor gleichlautendem Namen', () => {
		const p: CalendarPerson[] = [
			{ id: '1', name: 'B', kuerzel: 'X', googleEmail: null },
			{ id: '2', name: 'Berta', kuerzel: 'B', googleEmail: null }
		];
		expect(parseTitlePrefix('B: x', p)?.personIds).toEqual(['2']);
	});
});

describe('Zuordnung', () => {
	it('Präfix vor Gästen', () => {
		expect(assignPersons('B: Sport', ['anna@gmail.com'], persons)).toEqual({
			title: 'Sport',
			personIds: ['b']
		});
	});

	it('Gäste-E-Mails ohne Groß-/Kleinschreibung', () => {
		expect(matchAttendees([' Anna@Gmail.com', 'fremd@x.de', 'am@example.org'], persons)).toEqual([
			'a',
			'm'
		]);
		expect(assignPersons('Elternabend', ['anna@gmail.com'], persons)).toEqual({
			title: 'Elternabend',
			personIds: ['a']
		});
	});

	it('ohne Treffer: Familie', () => {
		expect(assignPersons('Info: Elternabend', ['fremd@x.de'], persons)).toEqual({
			title: 'Info: Elternabend',
			personIds: []
		});
	});

	it('leerer Titel', () => {
		expect(assignPersons('', [], persons).title).toBe('(ohne Titel)');
		expect(assignPersons('A:', [], persons)).toEqual({ title: '(ohne Titel)', personIds: ['a'] });
	});
});
