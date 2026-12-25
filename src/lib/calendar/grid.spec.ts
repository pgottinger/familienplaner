import { describe, expect, it } from 'vitest';
import {
	FAMILY_KEY,
	alignSlots,
	bandRow,
	buildPlanner,
	compareEvents,
	contentRow,
	eventsOnDay,
	isAllPersons,
	isOvernight,
	listDays,
	monthDays,
	monthRange,
	parseMonth,
	plannerTemplate,
	scrollAnchorIndex,
	shiftMonth,
	slotKey
} from './grid.ts';
import type { CalendarEvent } from './types.ts';

let nextId = 1;
function ev(partial: Partial<CalendarEvent> & { startDate: string }): CalendarEvent {
	const id = partial.id ?? `e${nextId++}`;
	return {
		id,
		title: partial.title ?? id,
		rawTitle: partial.rawTitle ?? partial.title ?? id,
		allDay: partial.allDay ?? partial.startTime == null,
		startDate: partial.startDate,
		endDate: partial.endDate ?? partial.startDate,
		startTime: partial.startTime ?? null,
		endTime: partial.endTime ?? null,
		location: null,
		description: null,
		htmlLink: null,
		personIds: partial.personIds ?? [],
		recurringEventId: null
	};
}

const P = ['a', 'b', 'c'];

describe('Monatsfunktionen', () => {
	it('parseMonth akzeptiert gültige Monate, sonst aktueller Monat', () => {
		expect(parseMonth('2027-02', '2026-12-11')).toBe('2027-02');
		expect(parseMonth('2027-13', '2026-12-11')).toBe('2026-12');
		expect(parseMonth('abc', '2026-12-11')).toBe('2026-12');
		expect(parseMonth(null, '2026-12-11')).toBe('2026-12');
		expect(parseMonth('0001-01', '2026-12-11')).toBe('2026-12');
	});

	it('shiftMonth über Jahresgrenzen', () => {
		expect(shiftMonth('2026-12', 1)).toBe('2027-01');
		expect(shiftMonth('2027-01', -1)).toBe('2026-12');
		expect(shiftMonth('2026-05', -17)).toBe('2024-12');
	});

	it('monthRange inklusive Schaltjahr', () => {
		expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
		expect(monthRange('2026-02').to).toBe('2026-02-28');
		expect(monthRange('2026-12').to).toBe('2026-12-31');
	});

	it('monthDays mit Wochenende, Feiertag, heute', () => {
		const days = monthDays('2026-12', '2026-12-11');
		expect(days).toHaveLength(31);
		expect(days[0]).toMatchObject({ date: '2026-12-01', day: 1, weekday: 2, weekend: false });
		expect(days[4]).toMatchObject({ date: '2026-12-05', weekend: true });
		expect(days[10].today).toBe(true);
		expect(days.filter((d) => d.today)).toHaveLength(1);
		expect(days[24].holiday).toBe('1. Weihnachtstag');
		expect(days[23].holiday).toBeNull();
	});

	it('monthDays markiert die Schulferien (Weihnachtsferien ab 23.12.2026)', () => {
		const days = monthDays('2026-12', '2026-12-11');
		expect(days[21].schoolHoliday).toBeNull();
		expect(days[22].schoolHoliday).toEqual({
			name: 'Weihnachtsferien',
			from: '2026-12-23',
			to: '2027-01-09'
		});
		expect(days[30].schoolHoliday?.name).toBe('Weihnachtsferien');
		// Feiertag und Ferien am selben Tag
		expect(days[24]).toMatchObject({ holiday: '1. Weihnachtstag' });
		expect(days[24].schoolHoliday?.name).toBe('Weihnachtsferien');
	});

	it('monthDays kennt Ferien auch in kommenden Jahren (Sommer 2028)', () => {
		const days = monthDays('2028-09', '2026-12-11');
		expect(days[8].schoolHoliday?.name).toBe('Sommerferien');
		expect(days[9].schoolHoliday).toBeNull();
	});
});

describe('Sortierung und Tage', () => {
	it('ganztägig vor Uhrzeit, dann Beginn, dann Titel', () => {
		const list = [
			ev({ startDate: '2026-12-01', startTime: '10:00', title: 'B' }),
			ev({ startDate: '2026-12-01', title: 'Ganztag' }),
			ev({ startDate: '2026-12-01', startTime: '08:00', title: 'Z' }),
			ev({ startDate: '2026-12-01', startTime: '10:00', title: 'A' })
		].sort(compareEvents);
		expect(list.map((e) => e.title)).toEqual(['Ganztag', 'Z', 'A', 'B']);
	});

	it('eventsOnDay berücksichtigt mehrtägige Termine', () => {
		const long = ev({ startDate: '2026-12-01', endDate: '2026-12-05' });
		const other = ev({ startDate: '2026-12-06' });
		expect(eventsOnDay([long, other], '2026-12-05')).toEqual([long]);
		expect(eventsOnDay([long, other], '2026-12-06')).toEqual([other]);
	});

	it('isAllPersons braucht alle (mindestens zwei) Personen', () => {
		expect(isAllPersons(ev({ startDate: '2026-12-01', personIds: ['a', 'b', 'c'] }), P)).toBe(true);
		expect(isAllPersons(ev({ startDate: '2026-12-01', personIds: ['a', 'c'] }), P)).toBe(false);
		expect(isAllPersons(ev({ startDate: '2026-12-01', personIds: ['a'] }), ['a'])).toBe(false);
		// Unbekannte (gelöschte) Personen zählen nicht.
		expect(isAllPersons(ev({ startDate: '2026-12-01', personIds: ['a', 'x'] }), ['a', 'b'])).toBe(
			false
		);
	});
});

describe('buildPlanner', () => {
	it('legt Spalten mit Spuren an: Personen, dann Familie', () => {
		const p = buildPlanner('2026-12', '2026-12-11', P, []);
		expect(p.columns.map((c) => c.key)).toEqual(['a', 'b', 'c', FAMILY_KEY]);
		expect(p.columns.map((c) => c.contentTrack)).toEqual([2, 3, 4, 5]);
		expect(p.columns[3].personId).toBeNull();
		expect(p.trackCount).toBe(5);
		expect(p.bars).toEqual([]);
		expect(bandRow(0)).toBe(2);
		expect(contentRow(0)).toBe(3);
		expect(bandRow(1)).toBe(4);
	});

	it('eintägige Termine landen in jeder betroffenen Spalte, ohne Person bei Familie', () => {
		const zahnarzt = ev({ startDate: '2026-12-03', startTime: '09:00', personIds: ['a', 'c'] });
		const fam = ev({ startDate: '2026-12-03', personIds: [] });
		const ghost = ev({ startDate: '2026-12-04', personIds: ['geloescht'] });
		const p = buildPlanner('2026-12', '2026-12-11', P, [zahnarzt, fam, ghost]);
		expect(p.cells.a[2]).toEqual([zahnarzt]);
		expect(p.cells.b[2]).toEqual([]);
		expect(p.cells.c[2]).toEqual([zahnarzt]);
		expect(p.cells[FAMILY_KEY][2]).toEqual([fam]);
		expect(p.cells[FAMILY_KEY][3]).toEqual([ghost]);
	});

	it('Termine aller Personen werden zum Band über die Zeile (auch mehrtägig)', () => {
		const party = ev({ startDate: '2026-12-24', personIds: ['c', 'b', 'a'] });
		const urlaub = ev({ startDate: '2026-12-30', endDate: '2027-01-06', personIds: P });
		const p = buildPlanner('2026-12', '2026-12-11', P, [party, urlaub]);
		expect(p.bands[23]).toEqual([{ event: party, continuesBefore: false, continuesAfter: false }]);
		expect(p.bands[29]).toEqual([{ event: urlaub, continuesBefore: false, continuesAfter: true }]);
		expect(p.bands[30]).toEqual([{ event: urlaub, continuesBefore: true, continuesAfter: true }]);
		expect(p.cells.a[23]).toEqual([]);
		expect(p.bars).toEqual([]);
	});

	it('mehrtägige Termine werden Balken mit Spuren bei Überlappung', () => {
		const lang = ev({
			id: 'lang',
			startDate: '2026-12-01',
			endDate: '2026-12-10',
			personIds: ['a']
		});
		const mitte = ev({
			id: 'mitte',
			startDate: '2026-12-05',
			endDate: '2026-12-07',
			personIds: ['a']
		});
		const danach = ev({
			id: 'danach',
			startDate: '2026-12-11',
			endDate: '2026-12-12',
			personIds: ['a']
		});
		const p = buildPlanner('2026-12', '2026-12-11', P, [danach, mitte, lang]);
		const a = p.columns[0];
		expect(a.laneCount).toBe(2);
		expect(a.firstTrack).toBe(2);
		expect(a.contentTrack).toBe(4);
		expect(p.columns[1].contentTrack).toBe(5);
		expect(p.trackCount).toBe(7);
		const byId = Object.fromEntries(p.bars.map((b) => [b.event.id, b]));
		expect(byId.lang).toMatchObject({ lane: 0, track: 2, startIndex: 0, endIndex: 9 });
		expect(byId.mitte).toMatchObject({ lane: 1, track: 3, startIndex: 4, endIndex: 6 });
		// Spur 0 ist ab dem 11. wieder frei.
		expect(byId.danach).toMatchObject({ lane: 0, track: 2, startIndex: 10, endIndex: 11 });
	});

	it('direkt anschließende Balken teilen sich keine Spur am gleichen Tag', () => {
		const x = ev({ startDate: '2026-12-01', endDate: '2026-12-03', personIds: ['b'] });
		const y = ev({ startDate: '2026-12-03', endDate: '2026-12-04', personIds: ['b'] });
		const p = buildPlanner('2026-12', '2026-12-11', P, [x, y]);
		expect(p.bars.map((b) => b.lane)).toEqual([0, 1]);
	});

	it('Balken für mehrere Personen erscheinen in jeder Spalte', () => {
		const kur = ev({ startDate: '2026-12-14', endDate: '2026-12-18', personIds: ['a', 'b'] });
		const p = buildPlanner('2026-12', '2026-12-11', P, [kur]);
		expect(p.bars.map((b) => [b.columnKey, b.track])).toEqual([
			['a', 2],
			['b', 4]
		]);
		expect(p.columns.map((c) => c.contentTrack)).toEqual([3, 5, 6, 7]);
	});

	it('schneidet am Monatsrand ab und markiert das', () => {
		const vorher = ev({ startDate: '2026-11-28', endDate: '2026-12-02', personIds: ['a'] });
		const nachher = ev({ startDate: '2026-12-30', endDate: '2027-01-02' });
		const p = buildPlanner('2026-12', '2026-12-11', P, [vorher, nachher]);
		expect(p.bars.find((b) => b.event === vorher)).toMatchObject({
			startIndex: 0,
			endIndex: 1,
			clippedStart: true,
			clippedEnd: false
		});
		expect(p.bars.find((b) => b.event === nachher)).toMatchObject({
			columnKey: FAMILY_KEY,
			startIndex: 29,
			endIndex: 30,
			clippedStart: false,
			clippedEnd: true
		});
	});

	it('mehrtägiger Termin mit nur einem Tag im Monat wird ein Eintrag', () => {
		const e = ev({ startDate: '2026-12-31', endDate: '2027-01-03', personIds: ['c'] });
		const p = buildPlanner('2026-12', '2026-12-11', P, [e]);
		expect(p.bars).toEqual([]);
		expect(p.cells.c[30]).toEqual([e]);
	});

	it('ignoriert Termine außerhalb des Monats und kaputte Zeiträume', () => {
		const out = ev({ startDate: '2027-01-01', personIds: ['a'] });
		const broken = ev({ startDate: '2026-12-05', endDate: '2026-12-01', personIds: ['a'] });
		const p = buildPlanner('2026-12', '2026-12-11', P, [out, broken]);
		expect(p.cells.a.flat()).toEqual([]);
		expect(p.bars).toEqual([]);
	});

	it('funktioniert mit nur einer Person (kein Band)', () => {
		const e = ev({ startDate: '2026-12-02', personIds: ['a'] });
		const p = buildPlanner('2026-12', '2026-12-11', ['a'], [e]);
		expect(p.cells.a[1]).toEqual([e]);
		expect(p.bands.flat()).toEqual([]);
	});

	it('Termine über Mitternacht sind ein Eintrag am Starttag (bzw. am Folgetag im Folgemonat)', () => {
		const dienst = ev({
			startDate: '2026-12-19',
			endDate: '2026-12-20',
			startTime: '22:00',
			endTime: '06:00',
			personIds: ['b']
		});
		const silvester = ev({
			startDate: '2026-12-31',
			endDate: '2027-01-01',
			startTime: '19:00',
			endTime: '02:00',
			personIds: ['a', 'b']
		});
		const dez = buildPlanner('2026-12', '2026-12-11', P, [dienst, silvester]);
		expect(dez.bars).toEqual([]);
		expect(dez.cells.b[18]).toEqual([dienst]);
		expect(dez.cells.b[19]).toEqual([]);
		expect(dez.cells.a[30]).toEqual([silvester]);
		const jan = buildPlanner('2027-01', '2026-12-11', P, [silvester]);
		expect(jan.cells.a[0]).toEqual([silvester]);
	});

	it('isOvernight nur für < 24 h mit Uhrzeit', () => {
		const base = { startDate: '2026-12-19', endDate: '2026-12-20', startTime: '22:00' };
		expect(isOvernight(ev({ ...base, endTime: '06:00' }))).toBe(true);
		expect(isOvernight(ev({ ...base, endTime: '23:00' }))).toBe(false);
		expect(isOvernight(ev({ startDate: '2026-12-19', endDate: '2026-12-20' }))).toBe(false);
		expect(isOvernight(ev({ ...base, endDate: '2026-12-21', endTime: '06:00' }))).toBe(false);
	});
});

describe('scrollAnchorIndex', () => {
	it('heute, oder Beginn eines laufenden Balkens (max. 3 Tage zurück)', () => {
		const reise = ev({ startDate: '2026-12-09', endDate: '2026-12-11', personIds: ['a'] });
		const lang = ev({ startDate: '2026-12-01', endDate: '2026-12-20', personIds: ['b'] });
		const vorbei = ev({ startDate: '2026-12-01', endDate: '2026-12-03', personIds: ['c'] });
		expect(scrollAnchorIndex(buildPlanner('2026-12', '2026-12-11', P, []))).toBe(10);
		expect(scrollAnchorIndex(buildPlanner('2026-12', '2026-12-11', P, [reise, vorbei]))).toBe(8);
		expect(scrollAnchorIndex(buildPlanner('2026-12', '2026-12-11', P, [lang]))).toBe(7);
		expect(scrollAnchorIndex(buildPlanner('2027-01', '2026-12-11', P, [lang]))).toBe(-1);
	});
});

describe('Gleiche Uhrzeit auf gleicher Höhe (Issue #8)', () => {
	const D = '2026-12-15';
	const at = (time: string | null, personIds: string[], title = time ?? 'ganztägig') =>
		ev({ startDate: D, startTime: time, endTime: time, personIds, title });

	it('slotKey: ganztägig zuerst, sonst Beginn; vom Vortag hereinlaufend an den Anfang', () => {
		expect(slotKey(at(null, ['a']), D)).toBe('');
		expect(slotKey(at('16:00', ['a']), D)).toBe('16:00');
		const nacht = ev({
			startDate: '2026-12-14',
			endDate: D,
			startTime: '22:00',
			endTime: '06:00',
			personIds: ['a']
		});
		expect(slotKey(nacht, D)).toBe('00:00');
	});

	it('richtet gleiche Uhrzeiten über Spalten aus und lässt Lücken frei', () => {
		const a10 = at('10:00', ['a']);
		const a16 = at('16:00', ['a']);
		const b16 = at('16:00', ['b']);
		const { rows, count } = alignSlots({ a: [a10, a16], b: [b16], c: [] }, D);
		expect(count).toBe(2);
		expect(rows.a).toEqual([0, 1]);
		// Bens 16:00-Termin steht neben Annas 16:00-Termin, nicht oben.
		expect(rows.b).toEqual([1]);
		expect(rows.c).toEqual([]);
	});

	it('mehrere Termine zur gleichen Uhrzeit in einer Spalte bekommen eigene Zeilen', () => {
		const a1 = at('16:00', ['a'], 'Eins');
		const a2 = at('16:00', ['a'], 'Zwei');
		const b17 = at('17:00', ['b']);
		const cAllDay = at(null, ['c']);
		const { rows, count } = alignSlots({ a: [a1, a2], b: [b17], c: [cAllDay] }, D);
		// Zeilen: ganztägig (1), 16:00 (2), 17:00 (1)
		expect(count).toBe(4);
		expect(rows.c).toEqual([0]);
		expect(rows.a).toEqual([1, 2]);
		expect(rows.b).toEqual([3]);
	});

	it('buildPlanner: gemeinsamer Termin steht bei beiden Personen in derselben Zeile', () => {
		const yogaA = at('10:30', ['a'], 'Yoga');
		const zahnarztAB = at('14:00', ['a', 'b'], 'Zahnarzt');
		const p = buildPlanner('2026-12', '2026-12-11', P, [yogaA, zahnarztAB]);
		const i = 14;
		expect(p.cells.a[i].map((e) => e.title)).toEqual(['Yoga', 'Zahnarzt']);
		expect(p.cells.b[i].map((e) => e.title)).toEqual(['Zahnarzt']);
		expect(p.cellRows.a[i]).toEqual([0, 1]);
		expect(p.cellRows.b[i]).toEqual([1]);
		expect(p.slotCounts[i]).toBe(2);
		expect(p.slotCounts[13]).toBe(0);
	});
});

describe('plannerTemplate', () => {
	it('gibt jeder Spalte ihre Balkenspuren und eine Inhaltsspur, die Familie etwas schmaler', () => {
		const urlaub = ev({ startDate: '2026-12-01', endDate: '2026-12-03', personIds: ['a'] });
		const t = plannerTemplate(buildPlanner('2026-12', '2026-12-11', ['a'], [urlaub]), false);
		expect(t.columns).toBe('4rem 1.375rem minmax(6.25rem, 1fr) minmax(5.75rem, 1fr)');
	});

	it('hängt mit Essen eine weitere Spalte an', () => {
		const t = plannerTemplate(buildPlanner('2026-12', '2026-12-11', ['a'], []), true);
		expect(t.columns).toBe('4rem minmax(6.25rem, 1fr) minmax(5.75rem, 1fr) minmax(6.25rem, 1fr)');
	});

	it('lässt Tage mit Band ohne Mindesthöhe in der Inhaltszeile', () => {
		const alle = ev({ startDate: '2026-12-02', personIds: P, allDay: true });
		const t = plannerTemplate(buildPlanner('2026-12', '2026-12-11', P, [alle]), false);
		expect(t.rows.startsWith('0 auto minmax(2.5rem, auto) auto minmax(0.25rem, auto) ')).toBe(true);
	});

	it('spannt das Band von der ersten bis zur letzten Personenspalte', () => {
		const p = buildPlanner('2026-12', '2026-12-11', P, []);
		expect(plannerTemplate(p, false).bandColumn).toBe('2 / 5');
	});

	it('legt das Band ohne Personen in die erste Spalte nach dem Datum', () => {
		const p = buildPlanner('2026-12', '2026-12-11', [], []);
		expect(plannerTemplate(p, false).bandColumn).toBe('2 / 3');
	});
});

describe('listDays', () => {
	it('zeigt Tage mit Terminen, heute, Feiertage und den Beginn der Schulferien', () => {
		const days = monthDays('2026-10', '2026-10-14');
		const rows = listDays(days, [ev({ startDate: '2026-10-20' })]);
		// 3.10. Tag der Deutschen Einheit, Herbstferien ab 26.10. (danach ohne Namen).
		expect(rows.map((r) => r.day.date)).toEqual([
			'2026-10-03',
			'2026-10-14',
			'2026-10-20',
			'2026-10-26'
		]);
		expect(rows[2].events).toHaveLength(1);
	});

	it('zeigt laufende Schulferien am ersten Tag des Monats', () => {
		const rows = listDays(monthDays('2027-01', '2026-12-20'), []);
		// Weihnachtsferien seit 23.12.2026; 1.1. Neujahr, 6.1. Heilige Drei Könige.
		expect(rows.map((r) => r.day.date)).toEqual(['2027-01-01', '2027-01-06']);
		const september = listDays(monthDays('2026-09', '2026-12-20'), []);
		expect(september.map((r) => r.day.date)).toEqual(['2026-09-01']);
	});

	it('kommt ohne Tage aus', () => {
		expect(listDays([], [])).toEqual([]);
	});
});
