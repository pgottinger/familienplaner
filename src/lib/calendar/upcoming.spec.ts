import { describe, expect, it } from 'vitest';
import { groupUpcoming, wallDays } from './upcoming.ts';
import type { CalendarEvent } from './types.ts';

function ev(id: string, startDate: string, endDate = startDate, startTime?: string): CalendarEvent {
	return {
		id,
		title: id,
		rawTitle: id,
		allDay: !startTime,
		startDate,
		endDate,
		startTime: startTime ?? null,
		endTime: null,
		location: null,
		description: null,
		htmlLink: null,
		personIds: [],
		recurringEventId: null
	};
}

describe('groupUpcoming', () => {
	it('gruppiert nach Tag, laufende Termine unter heute, ohne Doppelte', () => {
		const today = '2026-12-11';
		const urlaub = ev('urlaub', '2026-12-09', '2026-12-13');
		const arzt = ev('arzt', '2026-12-11', '2026-12-11', '09:00');
		const sport = ev('sport', '2026-12-14', '2026-12-14', '17:00');
		const fam = ev('fam', '2026-12-11', '2026-12-11', '08:00');
		const alt = ev('alt', '2026-12-01');
		const groups = groupUpcoming([sport, arzt, urlaub, alt], [fam, arzt], today);
		expect(groups.map((g) => [g.date, g.events.map((e) => e.id)])).toEqual([
			['2026-12-11', ['urlaub', 'fam', 'arzt']],
			['2026-12-14', ['sport']]
		]);
	});

	it('leer bleibt leer', () => {
		expect(groupUpcoming([], [], '2026-12-11')).toEqual([]);
	});
});

describe('wallDays', () => {
	const party = ev('party', '2026-12-31', '2027-01-01', '20:00');

	it('zeigt heute und morgen auch ohne Termine', () => {
		expect(wallDays([], '2026-12-30')).toEqual([
			{ date: '2026-12-30', events: [] },
			{ date: '2026-12-31', events: [] }
		]);
	});

	it('übernimmt die Termine von heute und morgen und hängt spätere Tage an', () => {
		const days = [
			{ date: '2026-12-31', events: [party] },
			{ date: '2027-01-02', events: [party] }
		];
		// Jahreswechsel: morgen ist der 1. Januar.
		const result = wallDays(days, '2026-12-31');
		expect(result.map((d) => [d.date, d.events.length])).toEqual([
			['2026-12-31', 1],
			['2027-01-01', 0],
			['2027-01-02', 1]
		]);
	});
});
