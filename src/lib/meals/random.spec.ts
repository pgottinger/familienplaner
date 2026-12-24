import { describe, expect, it } from 'vitest';
import { fillConfirmText } from './random.ts';

describe('fillConfirmText', () => {
	it('fragt vor dem Füllen mit der Zahl der freien Tage nach', () => {
		expect(fillConfirmText(5, [])).toBe('5 freie Tage zufällig mit Gerichten füllen?');
	});

	it('nennt einen einzelnen freien Tag in der Einzahl', () => {
		expect(fillConfirmText(1, [])).toBe('1 freien Tag zufällig mit Gerichten füllen?');
	});

	it('nennt die gewählten Tags des Filters', () => {
		expect(fillConfirmText(3, ['Vegetarisch', 'schnell'])).toBe(
			'3 freie Tage zufällig mit Gerichten füllen (nur Vegetarisch + schnell)?'
		);
	});
});
