import { describe, expect, it } from 'vitest';
import { groupBySubject, normalizeGrade } from './grades.ts';

describe('normalizeGrade', () => {
	it.each([
		['1', '1'],
		['2+', '2+'],
		['2-', '2-'],
		['2 –', '2-'],
		['2,5', '2,5'],
		['2.5', '2,5'],
		['2,50', '2,5'],
		['3,0', '3'],
		['1,25', '1,25'],
		['6', '6'],
		['6+', '6+'],
		['6,0', '6']
	])('%s wird %s', (input, expected) => {
		expect(normalizeGrade(input)).toBe(expected);
	});

	it.each(['0', '7', '6-', '6,5', '2++', 'gut', '', '2,555', '+2'])('%s ist keine Note', (v) => {
		expect(normalizeGrade(v)).toBeNull();
	});
});

describe('groupBySubject', () => {
	it('ohne Noten gibt es keine Fächer', () => {
		expect(groupBySubject([])).toEqual([]);
	});

	it('Fächer stehen alphabetisch, Umlaute eingeordnet, Noten in der Reihenfolge der Eingabe', () => {
		const grades = [
			{ subject: 'Physik', grade: '3' },
			{ subject: 'Mathe', grade: '2-' },
			{ subject: 'Ökologie', grade: '1' },
			{ subject: 'Mathe', grade: '1' }
		];
		expect(groupBySubject(grades).map((s) => [s.name, s.grades.map((g) => g.grade)])).toEqual([
			['Mathe', ['2-', '1']],
			['Ökologie', ['1']],
			['Physik', ['3']]
		]);
	});

	it('andere Groß- und Kleinschreibung zählt zum selben Fach', () => {
		const groups = groupBySubject([{ subject: 'Mathe' }, { subject: 'MATHE' }]);
		expect(groups.map((s) => [s.name, s.grades.length])).toEqual([['Mathe', 2]]);
	});
});
