import { describe, expect, it } from 'vitest';
import { doneChores, doneDetail, doneWhen } from './done.ts';

const jaro = { id: 'j', name: 'Jaro' };
const tina = { id: 't', name: 'Christina' };
const TODAY = '2026-12-17';
// 17.12.2026, 14:03 in Berlin (Winterzeit, UTC+1)
const TODAY_1403 = Date.parse('2026-12-17T13:03:00Z');

function chore(
	id: string,
	name: string,
	done: boolean,
	doneBy: typeof jaro | null = null,
	doneAt: number | null = null
) {
	return { id, name, frequency: 'egal', occurrence: { done, doneBy, doneAt } };
}

describe('Erledigte Aufgaben auf dem Familiengerät', () => {
	it('zeigt nur erledigte Aufgaben, das zuletzt Erledigte zuerst', () => {
		const list = doneChores([
			chore('1', 'Müll rausbringen', true, jaro, TODAY_1403 - 3_600_000),
			chore('2', 'Spülmaschine', false),
			chore('3', 'Wäsche', true, tina, TODAY_1403)
		]);
		expect(list).toEqual([
			{ id: '3', name: 'Wäsche', doneBy: tina, doneAt: TODAY_1403 },
			{ id: '1', name: 'Müll rausbringen', doneBy: jaro, doneAt: TODAY_1403 - 3_600_000 }
		]);
	});

	it('stellt Aufgaben ohne Zeitpunkt ans Ende und sortiert Gleichstand nach Name', () => {
		const list = doneChores([
			chore('1', 'Zimmer', true, jaro, null),
			chore('2', 'Bad', true, null, null),
			chore('3', 'Ölen', true, tina, TODAY_1403),
			chore('4', 'Abwasch', true, tina, TODAY_1403)
		]);
		expect(list.map((c) => c.name)).toEqual(['Abwasch', 'Ölen', 'Bad', 'Zimmer']);
	});

	it('ohne Erledigtes bleibt die Liste leer', () => {
		expect(doneChores([chore('1', 'Müll', false)])).toEqual([]);
	});
});

describe('Zeitpunkt des Abhakens', () => {
	it('heute und gestern mit Uhrzeit in Berliner Zeit, älter als Datum', () => {
		expect(doneWhen(TODAY_1403, TODAY)).toBe('heute, 14:03');
		// 23:30 UTC am 16.12. ist in Berlin schon der 17.12., 00:30
		expect(doneWhen(Date.parse('2026-12-16T23:30:00Z'), TODAY)).toBe('heute, 00:30');
		expect(doneWhen(Date.parse('2026-12-16T08:05:00Z'), TODAY)).toBe('gestern, 09:05');
		expect(doneWhen(Date.parse('2026-12-14T10:00:00Z'), TODAY)).toBe('Mo, 14.12.');
	});

	it('beachtet die Sommerzeit', () => {
		expect(doneWhen(Date.parse('2026-07-01T05:00:00Z'), '2026-07-01')).toBe('heute, 07:00');
	});

	it('Unterzeile nennt Bearbeiter und Zeitpunkt, soweit bekannt', () => {
		expect(doneDetail({ doneBy: jaro, doneAt: TODAY_1403 }, TODAY)).toBe('von Jaro · heute, 14:03');
		expect(doneDetail({ doneBy: null, doneAt: TODAY_1403 }, TODAY)).toBe('heute, 14:03');
		expect(doneDetail({ doneBy: jaro, doneAt: null }, TODAY)).toBe('von Jaro');
		expect(doneDetail({ doneBy: null, doneAt: null }, TODAY)).toBe('');
	});
});
