import { describe, expect, it } from 'vitest';
import {
	addDays,
	barClipPath,
	buildMonthView,
	isBarEvent,
	isoWeek,
	monthViewRange,
	startTimeOn,
	weekdayMon
} from './month-view.ts';
import type { CalendarEvent } from './types.ts';

let nextId = 1;
function ev(p: Partial<CalendarEvent> & { startDate: string }): CalendarEvent {
	const id = p.id ?? `e${nextId++}`;
	return {
		id,
		title: p.title ?? id,
		rawTitle: p.title ?? id,
		allDay: p.allDay ?? p.startTime == null,
		startDate: p.startDate,
		endDate: p.endDate ?? p.startDate,
		startTime: p.startTime ?? null,
		endTime: p.endTime ?? null,
		location: null,
		description: null,
		htmlLink: null,
		personIds: p.personIds ?? [],
		recurringEventId: null
	};
}

describe('Datumshilfen', () => {
	it('weekdayMon, addDays, isoWeek', () => {
		expect(weekdayMon('2026-12-07')).toBe(0); // Montag
		expect(weekdayMon('2026-12-13')).toBe(6); // Sonntag
		expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
		expect(isoWeek('2026-12-28')).toBe(53);
		expect(isoWeek('2027-01-04')).toBe(1);
		expect(isoWeek('2027-01-01')).toBe(53);
		expect(isoWeek('2026-01-01')).toBe(1);
		expect(isoWeek('2026-12-11')).toBe(50);
	});

	it('monthViewRange: volle Wochen Mo–So', () => {
		expect(monthViewRange('2026-12')).toEqual({ from: '2026-11-30', to: '2027-01-03' });
		expect(monthViewRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
		expect(monthViewRange('2027-01')).toEqual({ from: '2026-12-28', to: '2027-01-31' });
	});

	it('isBarEvent: ganztägig/mehrtägig ja, über Mitternacht nein', () => {
		expect(isBarEvent(ev({ startDate: '2026-12-01' }))).toBe(true);
		expect(isBarEvent(ev({ startDate: '2026-12-01', startTime: '10:00', endTime: '11:00' }))).toBe(
			false
		);
		expect(
			isBarEvent(
				ev({ startDate: '2026-12-01', endDate: '2026-12-03', startTime: '10:00', endTime: '11:00' })
			)
		).toBe(true);
		expect(
			isBarEvent(
				ev({ startDate: '2026-12-19', endDate: '2026-12-20', startTime: '22:00', endTime: '06:00' })
			)
		).toBe(false);
	});
});

describe('buildMonthView', () => {
	it('Wochen, Tage des Nachbarmonats, heute, Feiertage', () => {
		const v = buildMonthView('2026-12', '2026-12-11', [], 4);
		expect(v.weeks).toHaveLength(5);
		expect(v.weeks.map((w) => w.kw)).toEqual([49, 50, 51, 52, 53]);
		const first = v.weeks[0].days[0];
		expect(first).toMatchObject({ date: '2026-11-30', inMonth: false, weekday: 0 });
		expect(v.weeks[1].days[4]).toMatchObject({ date: '2026-12-11', today: true, inMonth: true });
		expect(v.weeks[3].days[4]).toMatchObject({ date: '2026-12-25', holiday: '1. Weihnachtstag' });
		expect(v.weeks[4].days[4]).toMatchObject({
			date: '2027-01-01',
			holiday: 'Neujahr',
			inMonth: false
		});
		expect(v.weeks[0].days[5].weekend).toBe(true);
	});

	it('markiert Schulferien auch an Tagen des Nachbarmonats', () => {
		const v = buildMonthView('2026-12', '2026-12-11', [], 4);
		expect(v.weeks[3].days[1]).toMatchObject({ date: '2026-12-22', schoolHoliday: null });
		expect(v.weeks[3].days[2].schoolHoliday?.name).toBe('Weihnachtsferien');
		expect(v.weeks[4].days[6]).toMatchObject({ date: '2027-01-03', inMonth: false });
		expect(v.weeks[4].days[6].schoolHoliday?.name).toBe('Weihnachtsferien');
		expect(v.weeks[0].days[0].schoolHoliday).toBeNull();
	});

	it('mehrtägige Balken brechen an Wochengrenzen um und bekommen Spuren', () => {
		const lang = ev({ id: 'lang', startDate: '2026-12-10', endDate: '2026-12-15' });
		const kurz = ev({ id: 'kurz', startDate: '2026-12-11', endDate: '2026-12-12' });
		const v = buildMonthView('2026-12', '2026-12-11', [kurz, lang], 4);
		const w50 = v.weeks[1];
		expect(w50.bars).toEqual([
			expect.objectContaining({
				event: lang,
				start: 3,
				span: 4,
				row: 0,
				continuesBefore: false,
				continuesAfter: true
			}),
			expect.objectContaining({ event: kurz, start: 4, span: 2, row: 1 })
		]);
		expect(v.weeks[2].bars).toEqual([
			expect.objectContaining({
				event: lang,
				start: 0,
				span: 2,
				row: 0,
				continuesBefore: true,
				continuesAfter: false
			})
		]);
	});

	it('Termine mit Uhrzeit füllen freie Zeilen; über Mitternacht nur am Starttag', () => {
		const balken = ev({ startDate: '2026-12-14', endDate: '2026-12-16' });
		const a = ev({ id: 'a', startDate: '2026-12-15', startTime: '09:00', endTime: '10:00' });
		const b = ev({ id: 'b', startDate: '2026-12-17', startTime: '08:00', endTime: '09:00' });
		const nacht = ev({
			id: 'n',
			startDate: '2026-12-19',
			endDate: '2026-12-20',
			startTime: '22:00',
			endTime: '06:00'
		});
		const v = buildMonthView('2026-12', '2026-12-11', [balken, a, b, nacht], 4);
		const w = v.weeks[2];
		expect(w.chips).toEqual([
			{ event: a, day: 1, row: 1 },
			{ event: b, day: 3, row: 0 },
			{ event: nacht, day: 5, row: 0 }
		]);
		expect(w.days[6].eventCount).toBe(0);
	});

	it('über Mitternacht aus dem Vormonat: am Endtag', () => {
		const silvester = ev({
			startDate: '2026-12-31',
			endDate: '2027-01-01',
			startTime: '19:00',
			endTime: '02:00'
		});
		// Januar 2027 beginnt am 28.12., der Starttag liegt also im Bereich.
		expect(buildMonthView('2027-01', '2026-12-11', [silvester], 4).weeks[0].chips[0].day).toBe(3);
		// Februar 2027: liegt gar nicht im Bereich.
		expect(
			buildMonthView('2027-02', '2026-12-11', [silvester], 4).weeks.flatMap((w) => w.chips)
		).toEqual([]);
	});

	it('Überlauf: maxRows-1 Zeilen plus „+N“, Balken werden an verdeckten Tagen geteilt', () => {
		const balken = ev({ id: 'balken', startDate: '2026-12-14', endDate: '2026-12-16' });
		const viele = ['08:00', '09:00', '10:00', '11:00'].map((t, i) =>
			ev({ id: `t${i}`, startDate: '2026-12-15', startTime: t, endTime: t })
		);
		const zweiter = ev({ id: 'zweiter', startDate: '2026-12-14', endDate: '2026-12-16' });
		const v = buildMonthView('2026-12', '2026-12-11', [balken, zweiter, ...viele], 3);
		const w = v.weeks[2];
		// Di (Index 1) braucht 6 Zeilen → 2 sichtbar + „+4“.
		expect(w.more).toEqual([{ day: 1, date: '2026-12-15', count: 4 }]);
		expect(w.chips.filter((c) => c.day === 1)).toEqual([]);
		// Beide Balken liegen in Zeile 0 und 1 und bleiben durchgehend sichtbar.
		expect(w.bars.map((b) => [b.event.id, b.start, b.span, b.row])).toEqual([
			['balken', 0, 3, 0],
			['zweiter', 0, 3, 1]
		]);
		expect(w.days[1].eventCount).toBe(6);
	});

	it('Balken in einer verdeckten Zeile wird in sichtbare Stücke geteilt', () => {
		const a = ev({ id: 'a', startDate: '2026-12-14', endDate: '2026-12-16' });
		const b = ev({ id: 'b', startDate: '2026-12-14', endDate: '2026-12-16' });
		const c = ev({ id: 'c', startDate: '2026-12-14', endDate: '2026-12-16' });
		const voll = ['08:00', '09:00'].map((t, i) =>
			ev({ id: `t${i}`, startDate: '2026-12-15', startTime: t, endTime: t })
		);
		const v = buildMonthView('2026-12', '2026-12-11', [a, b, c, ...voll], 3);
		const w = v.weeks[2];
		// c liegt in Zeile 2; am Di ist Zeile 2 das „+N“ → c erscheint Mo und Mi einzeln.
		expect(w.bars.filter((x) => x.event.id === 'c')).toEqual([
			expect.objectContaining({ start: 0, span: 1, continuesBefore: false, continuesAfter: true }),
			expect.objectContaining({ start: 2, span: 1, continuesBefore: true, continuesAfter: false })
		]);
		expect(w.more).toEqual([{ day: 1, date: '2026-12-15', count: 3 }]);
	});
});

describe('barClipPath', () => {
	it('schneidet einen Balken, der im Bild beginnt und endet, nicht zu', () => {
		expect(barClipPath({ continuesBefore: false, continuesAfter: false })).toBeUndefined();
	});

	it('setzt Pfeilspitzen an die Kanten, an denen der Termin weitergeht', () => {
		expect(barClipPath({ continuesBefore: true, continuesAfter: false })).toBe(
			'polygon(5px 0, 0 50%, 5px 100%, 100% 100%, 100% 0)'
		);
		expect(barClipPath({ continuesBefore: false, continuesAfter: true })).toBe(
			'polygon(0 0, 0 100%, calc(100% - 5px) 100%, 100% 50%, calc(100% - 5px) 0)'
		);
		expect(barClipPath({ continuesBefore: true, continuesAfter: true })).toBe(
			'polygon(5px 0, 0 50%, 5px 100%, calc(100% - 5px) 100%, 100% 50%, calc(100% - 5px) 0)'
		);
	});
});

describe('startTimeOn', () => {
	const party = ev({
		startDate: '2026-12-31',
		endDate: '2027-01-01',
		startTime: '20:00',
		endTime: '02:00',
		allDay: false
	});

	it('zeigt die Beginnzeit nur am ersten Tag', () => {
		expect(startTimeOn(party, '2026-12-31')).toBe('20:00');
		expect(startTimeOn(party, '2027-01-01')).toBe('');
	});

	it('zeigt bei ganztägigen Terminen keine Zeit', () => {
		expect(startTimeOn(ev({ startDate: '2026-12-31', allDay: true }), '2026-12-31')).toBe('');
	});
});
