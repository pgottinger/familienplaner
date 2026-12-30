import { beforeEach, describe, expect, it } from 'vitest';
import { berlinDateTime } from '../../dates.ts';
import type { GoogleClient, GoogleEvent } from '../calendar/google.ts';
import { createDemoGoogle, expandSeries } from './calendar.ts';

const NOW = new Date('2027-03-16T06:40:00Z');
const series = (rule: string, date = '2027-03-16'): GoogleEvent => ({
	id: 'serie',
	summary: 'T: Fußball',
	status: 'confirmed',
	start: { dateTime: `${date}T17:00:00`, timeZone: 'Europe/Berlin' },
	end: { dateTime: `${date}T18:30:00`, timeZone: 'Europe/Berlin' },
	recurrence: [`RRULE:${rule}`]
});
const days = (events: GoogleEvent[]) =>
	events.map((e) => (e.start!.date ?? e.start!.dateTime!).slice(0, 10));

describe('Serien der Demo', () => {
	it('löst eine wöchentliche Serie mit gleicher Uhrzeit auf, auch über die Zeitumstellung', () => {
		const list = expandSeries(series('FREQ=WEEKLY;COUNT=3'), '2028-01-01');
		expect(days(list)).toEqual(['2027-03-16', '2027-03-23', '2027-03-30']);
		expect(list[2]).toMatchObject({
			id: 'serie_20270330',
			recurringEventId: 'serie',
			end: { dateTime: '2027-03-30T18:30:00' }
		});
		expect(list[2].recurrence).toBeUndefined();
	});

	it('endet am letzten Tag der Regel bzw. am Horizont', () => {
		expect(days(expandSeries(series('FREQ=DAILY'), '2027-03-18'))).toHaveLength(3);
		expect(
			days(expandSeries(series('FREQ=WEEKLY;INTERVAL=2;UNTIL=20270413T215959Z'), '2028-01-01'))
		).toEqual(['2027-03-16', '2027-03-30', '2027-04-13']);
	});

	it('überspringt Tage, die es nicht gibt', () => {
		expect(days(expandSeries(series('FREQ=MONTHLY;COUNT=3', '2027-01-31'), '2028-01-01'))).toEqual([
			'2027-01-31',
			'2027-03-31',
			'2027-05-31'
		]);
		expect(days(expandSeries(series('FREQ=YEARLY', '2028-02-29'), '2032-12-31'))).toEqual([
			'2028-02-29',
			'2032-02-29'
		]);
	});

	it('zeigt eine unbekannte Regel nicht, statt zu scheitern', () => {
		expect(expandSeries(series('FREQ=HOURLY'), '2028-01-01')).toEqual([]);
		expect(expandSeries({ id: 'x', recurrence: ['RRULE:FREQ=DAILY'] }, '2028-01-01')).toEqual([]);
	});
});

describe('Ersatz für Google', () => {
	let google: GoogleClient;
	const titles = async () =>
		(await google.listEvents({ timeMin: '', timeMax: '' })).items?.map((e) => e.summary);

	beforeEach(() => {
		google = createDemoGoogle([series('FREQ=WEEKLY;COUNT=3')], () => NOW);
	});

	it('legt Termine an, ändert und löscht sie', async () => {
		const created = await google.insertEvent({
			summary: 'Kino',
			location: 'Stadt',
			start: { date: berlinDateTime(NOW).date },
			end: { date: '2027-03-17' }
		});
		expect(await titles()).toContain('Kino');
		const changed = await google.patchEvent(created.id, {
			summary: 'Theater',
			location: null,
			start: { date: null, dateTime: '2027-03-16T19:00:00', timeZone: 'Europe/Berlin' }
		});
		expect(changed.updated).not.toBe(created.updated);
		expect(changed.location).toBeUndefined();
		expect(changed.start).toEqual({ dateTime: '2027-03-16T19:00:00', timeZone: 'Europe/Berlin' });
		await google.deleteEvent(created.id);
		expect(await titles()).not.toContain('Theater');
		await expect(google.getEvent(created.id)).rejects.toMatchObject({ status: 404 });
		await expect(google.deleteEvent(created.id)).resolves.toBeUndefined();
	});

	it('ändert und löscht einzelne Termine einer Serie', async () => {
		await google.patchEvent('serie_20270323', { summary: 'T: Turnier' });
		await google.deleteEvent('serie_20270330');
		expect((await titles())?.sort()).toEqual(['T: Fußball', 'T: Turnier']);
		// Auch ein geänderter Termin lässt sich löschen und taucht nicht wieder auf.
		await google.deleteEvent('serie_20270323');
		expect(await titles()).toEqual(['T: Fußball']);
	});

	it('ändert oder löscht die ganze Serie samt einzeln geänderter Termine', async () => {
		await google.patchEvent('serie_20270323', { summary: 'T: Turnier' });
		await google.patchEvent('serie', { summary: 'T: Handball' });
		expect(await titles()).toEqual(['T: Handball', 'T: Handball', 'T: Handball']);
		await google.patchEvent('serie', { recurrence: [] });
		expect(await titles()).toEqual(['T: Handball']);
		await google.deleteEvent('serie');
		expect(await titles()).toEqual([]);
	});
});
