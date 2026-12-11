import { describe, expect, it } from 'vitest';
import { parseEventForm } from './event-form.ts';

const PERSONS = ['p', 'c', 'n', 'j'];

function fd(values: Record<string, string | string[]>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) {
		for (const item of Array.isArray(v) ? v : [v]) form.append(k, item);
	}
	return form;
}

function ok(values: Record<string, string | string[]>) {
	const r = parseEventForm(fd(values), PERSONS);
	if (!r.ok) throw new Error(JSON.stringify(r.errors));
	return r.event;
}

function errors(values: Record<string, string | string[]>) {
	const r = parseEventForm(fd(values), PERSONS);
	if (r.ok) throw new Error('erwartete Fehler');
	return r.errors;
}

describe('Formular „Neuer Termin“', () => {
	it('minimaler Termin mit Uhrzeit: Ende = Start + 1 h, Enddatum = Startdatum', () => {
		expect(ok({ title: ' Zahnarzt ', startDate: '2026-12-15', startTime: '9:30' })).toEqual({
			title: 'Zahnarzt',
			personIds: [],
			allDay: false,
			startDate: '2026-12-15',
			endDate: '2026-12-15',
			startTime: '09:30',
			endTime: '10:30',
			location: null,
			description: null,
			recurrence: { frequency: 'none', end: { type: 'never' } }
		});
	});

	it('Pflichtfelder und Werte zum Wiederbefüllen', () => {
		const r = parseEventForm(
			fd({ title: '  ', personIds: ['c'], location: ' Praxis ', allDay: 'on' }),
			PERSONS
		);
		expect(r.ok).toBe(false);
		if (r.ok) return;
		expect(Object.keys(r.errors).sort()).toEqual(['startDate', 'title']);
		expect(r.values).toMatchObject({
			title: '',
			personIds: ['c'],
			location: 'Praxis',
			allDay: 'on'
		});
	});

	it('Titellänge', () => {
		expect(
			errors({ title: 'x'.repeat(201), startDate: '2026-12-15', allDay: 'on' }).title
		).toContain('200');
		expect(
			ok({ title: 'x'.repeat(200), startDate: '2026-12-15', allDay: 'on' }).title
		).toHaveLength(200);
	});

	it('Personen: nur gültige IDs, Reihenfolge der Personenliste, ohne Doppelte', () => {
		expect(
			ok({ title: 'x', startDate: '2026-12-15', allDay: 'on', personIds: ['j', 'p', 'j'] })
				.personIds
		).toEqual(['p', 'j']);
		expect(
			errors({ title: 'x', startDate: '2026-12-15', allDay: 'on', personIds: ['p', 'fremd'] })
				.personIds
		).toBeDefined();
	});

	it('Datum: gültig, Ende nicht vor Beginn', () => {
		expect(errors({ title: 'x', startDate: '2026-02-30', allDay: 'on' }).startDate).toContain(
			'gültiges'
		);
		expect(
			errors({ title: 'x', startDate: '2026-12-15', endDate: '2026-12-14', allDay: 'on' }).endDate
		).toBe('Das Ende darf nicht vor dem Beginn liegen.');
		expect(
			errors({ title: 'x', startDate: '2026-12-15', endDate: 'morgen', allDay: 'on' }).endDate
		).toContain('gültiges');
	});

	it('ganztägig mehrtägig ignoriert Uhrzeiten', () => {
		expect(
			ok({
				title: 'Urlaub',
				allDay: 'on',
				startDate: '2026-12-20',
				endDate: '2026-12-27',
				startTime: 'quatsch',
				endTime: '08:00'
			})
		).toMatchObject({ allDay: true, endDate: '2026-12-27', startTime: null, endTime: null });
	});

	it('Uhrzeiten: Pflicht, Format, Ende nach Beginn', () => {
		expect(errors({ title: 'x', startDate: '2026-12-15' }).startTime).toBeDefined();
		expect(errors({ title: 'x', startDate: '2026-12-15', startTime: '24:00' }).startTime).toContain(
			'gültige'
		);
		expect(
			errors({ title: 'x', startDate: '2026-12-15', startTime: '10:00', endTime: '9:60' }).endTime
		).toContain('gültige');
		expect(
			errors({ title: 'x', startDate: '2026-12-15', startTime: '10:00', endTime: '10:00' }).endTime
		).toBe('Das Ende muss nach dem Beginn liegen.');
		expect(
			errors({ title: 'x', startDate: '2026-12-15', startTime: '22:00', endTime: '01:00' }).endTime
		).toBe('Das Ende muss nach dem Beginn liegen.');
	});

	it('über Mitternacht nur mit späterem Enddatum; Standard-Ende höchstens 23:59', () => {
		expect(
			ok({
				title: 'x',
				startDate: '2026-12-15',
				endDate: '2026-12-16',
				startTime: '22:00',
				endTime: '01:00'
			})
		).toMatchObject({ endDate: '2026-12-16', endTime: '01:00' });
		expect(ok({ title: 'x', startDate: '2026-12-15', startTime: '23:30' }).endTime).toBe('23:59');
		expect(
			ok({ title: 'x', startDate: '2026-12-15', endDate: '2026-12-17', startTime: '08:00' }).endTime
		).toBe('08:00');
		expect(
			errors({ title: 'x', startDate: '2026-12-15', startTime: '23:59' }).endTime
		).toBeDefined();
	});

	it('Tage der Zeitumstellung: Wandzeiten werden unverändert übernommen', () => {
		// 29.03.2026: 02:00 → 03:00; 25.10.2026: 03:00 → 02:00
		expect(
			ok({ title: 'x', startDate: '2026-03-29', startTime: '01:30', endTime: '03:30' })
		).toMatchObject({ startTime: '01:30', endTime: '03:30' });
		expect(ok({ title: 'x', startDate: '2026-03-29', startTime: '01:30' }).endTime).toBe('02:30');
		expect(
			ok({ title: 'x', startDate: '2026-10-25', startTime: '02:15', endTime: '02:45' })
		).toMatchObject({ startDate: '2026-10-25', startTime: '02:15', endTime: '02:45' });
	});

	it('Ort und Beschreibung: getrimmt, leer → null, Länge begrenzt', () => {
		expect(
			ok({
				title: 'x',
				startDate: '2026-12-15',
				allDay: 'on',
				location: ' Praxis ',
				description: ' '
			})
		).toMatchObject({ location: 'Praxis', description: null });
		expect(
			errors({ title: 'x', startDate: '2026-12-15', allDay: 'on', location: 'x'.repeat(501) })
				.location
		).toBeDefined();
		expect(
			errors({ title: 'x', startDate: '2026-12-15', allDay: 'on', description: 'x'.repeat(4001) })
				.description
		).toBeDefined();
	});

	describe('Wiederholung', () => {
		const base = { title: 'x', startDate: '2026-12-15', allDay: 'on' };

		it('Standard: keine; Ende-Angaben werden dann ignoriert', () => {
			expect(ok({ ...base, endType: 'count', count: '0' }).recurrence).toEqual({
				frequency: 'none',
				end: { type: 'never' }
			});
		});

		it.each(['daily', 'weekly', 'biweekly', 'monthly', 'yearly'])('%s ohne Ende', (frequency) => {
			expect(ok({ ...base, frequency }).recurrence).toEqual({ frequency, end: { type: 'never' } });
		});

		it('ungültige Frequenz oder Endart', () => {
			expect(errors({ ...base, frequency: 'hourly' }).frequency).toBeDefined();
			expect(errors({ ...base, frequency: 'weekly', endType: 'bald' }).endType).toBeDefined();
		});

		it('bis Datum (≥ Startdatum)', () => {
			expect(
				ok({ ...base, frequency: 'weekly', endType: 'until', untilDate: '2026-12-15' }).recurrence
			).toEqual({ frequency: 'weekly', end: { type: 'until', date: '2026-12-15' } });
			expect(
				errors({ ...base, frequency: 'weekly', endType: 'until', untilDate: '2026-12-14' })
					.untilDate
			).toContain('vor dem Beginn');
			expect(errors({ ...base, frequency: 'weekly', endType: 'until' }).untilDate).toBeDefined();
		});

		it('Anzahl 1–500', () => {
			expect(
				ok({ ...base, frequency: 'monthly', endType: 'count', count: '12' }).recurrence
			).toEqual({ frequency: 'monthly', end: { type: 'count', count: 12 } });
			for (const count of ['0', '501', '2.5', '-1', 'zehn', '']) {
				expect(errors({ ...base, frequency: 'monthly', endType: 'count', count }).count).toBe(
					'Bitte eine Anzahl von 1 bis 500 angeben.'
				);
			}
			expect(
				ok({ ...base, frequency: 'monthly', endType: 'count', count: '500' }).recurrence.end
			).toEqual({ type: 'count', count: 500 });
		});
	});
});
