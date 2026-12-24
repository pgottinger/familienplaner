import { describe, expect, it } from 'vitest';
import { normalizeGrade } from './grades.ts';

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
