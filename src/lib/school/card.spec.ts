import { describe, expect, it } from 'vitest';
import { cardDetail, schoolCard, type CardEntry } from './card.ts';
import { schoolDay, type PlanData } from './day.ts';

const plan = (personId: string): PlanData => ({
	id: `p-${personId}`,
	personId,
	validFrom: '2026-09-14',
	periods: [
		{ number: 1, start: '07:45', end: '08:30' },
		{ number: 2, start: '08:35', end: '09:20' }
	],
	subjects: [{ id: 's', name: 'Sport', kuerzel: 'S', farbe: 'blue', bring: 'Sportbeutel' }],
	lessons: [
		{ weekday: 4, period: 1, subjectId: 's' },
		{ weekday: 4, period: 2, subjectId: 's' },
		{ weekday: 5, period: 1, subjectId: 's' }
	],
	blocks: [{ id: 'b', weekday: 5, start: '08:30', end: '14:00', title: 'Kernzeit', kind: 'care' }]
});

const child = (id: string, name: string) => ({
	id,
	name,
	kuerzel: name.slice(0, 2),
	farbe: '#000'
});

/** Wie `overview`: je Kind die Tage samt Datum. */
function entry(id: string, name: string, dates: string[], withPlan = true): CardEntry {
	return {
		child: child(id, name),
		days: dates.map((d) => schoolDay(d, withPlan ? plan(id) : null, null))
	};
}

const week = ['2026-12-17', '2026-12-18', '2026-12-21'];

describe('Karte „Schule heute/morgen“', () => {
	it('zeigt bis 14:59 den heutigen Tag, ab 15:00 den nächsten (Berliner Zeit)', () => {
		const entries = [entry('tom', 'Tom', week)];
		const before = schoolCard(entries, new Date('2026-12-17T13:59:00Z'));
		expect(before).toMatchObject({ date: '2026-12-17', title: 'Schule heute' });
		const after = schoolCard(entries, new Date('2026-12-17T14:00:00Z'));
		expect(after).toMatchObject({ date: '2026-12-18', title: 'Schule morgen' });
	});

	it('springt am Freitag ab 15 Uhr auf Montag', () => {
		const card = schoolCard([entry('tom', 'Tom', week)], new Date('2026-12-18T14:00:00Z'));
		expect(card).toMatchObject({ date: '2026-12-21', title: 'Schule Montag' });
		expect(card?.rows[0].day.status).toBe('school');
	});

	it('zeigt am letzten Schultag ab 15 Uhr die Ferien statt einer Packliste (T-6)', () => {
		const card = schoolCard(
			[entry('tom', 'Tom', ['2026-12-22', '2026-12-23', '2026-12-24'])],
			new Date('2026-12-22T14:00:00Z')
		);
		expect(card?.title).toBe('Schule morgen');
		expect(card?.rows[0].day).toMatchObject({ status: 'school_holiday', bring: [] });
	});

	it('zeigt einem angemeldeten Kind nur die eigene Zeile, Eltern alle Kinder', () => {
		const entries = [entry('tom', 'Tom', week), entry('mia', 'Mia', week)];
		const now = new Date('2026-12-17T07:00:00Z');
		expect(schoolCard(entries, now, 'mia')?.rows.map((r) => r.child.name)).toEqual(['Mia']);
		expect(schoolCard(entries, now, 'papa')?.rows.map((r) => r.child.name)).toEqual(['Tom', 'Mia']);
	});

	it('lässt Kinder ohne Plan am Tag weg und ist ohne Zeilen null', () => {
		const now = new Date('2026-12-17T07:00:00Z');
		const card = schoolCard([entry('tom', 'Tom', week), entry('ben', 'Ben', week, false)], now);
		expect(card?.rows.map((r) => r.child.name)).toEqual(['Tom']);
		expect(schoolCard([entry('ben', 'Ben', week, false)], now)).toBeNull();
		expect(schoolCard([], now)).toBeNull();
	});

	it('ist null, wenn die geladenen Tage offline nicht mehr reichen', () => {
		expect(schoolCard([entry('tom', 'Tom', week)], new Date('2026-12-22T07:00:00Z'))).toBeNull();
	});

	it('nennt Unterrichtsende und Betreuung, wenn die Betreuung länger dauert', () => {
		const [thu, fri] = entry('tom', 'Tom', week).days;
		expect(cardDetail(thu)).toEqual([]);
		expect(cardDetail(fri)).toEqual(['Unterricht bis 8:30', 'Kernzeit bis 14:00']);
		expect(fri.endsAt).toBe('14:00');
	});
});
