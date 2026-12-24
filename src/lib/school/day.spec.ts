import { describe, expect, it } from 'vitest';
import {
	planOn,
	planWeekday,
	schoolDay,
	splitBring,
	type DayChange,
	type PlanData,
	type PlanLesson
} from './day.ts';

/** Zeitraster wie die Vorlage: 8 Stunden, die 6. endet 13:05. */
const PERIODS = [
	['07:45', '08:30'],
	['08:35', '09:20'],
	['09:40', '10:25'],
	['10:30', '11:15'],
	['11:30', '12:15'],
	['12:20', '13:05'],
	['13:50', '14:35'],
	['14:40', '15:25']
].map(([start, end], i) => ({ number: i + 1, start, end }));

const SUBJECTS = [
	{ id: 'ma', name: 'Mathe', kuerzel: 'M', farbe: 'blue', bring: null },
	{ id: 'sp', name: 'Sport', kuerzel: 'Sp', farbe: 'green', bring: 'Sportbeutel' },
	{ id: 'de', name: 'Deutsch', kuerzel: 'D', farbe: 'red', bring: null },
	{ id: 'mu', name: 'Musik', kuerzel: 'Mu', farbe: 'violet', bring: 'Flöte' },
	{ id: 'bio', name: 'Biologie', kuerzel: 'Bio', farbe: 'lime', bring: 'Biobuch, Sportbeutel ' },
	{ id: 'sw', name: 'Schwimmen', kuerzel: 'Sw', farbe: 'sky', bring: 'sportbeutel; Badesachen' }
];

/** Donnerstag (4): 1–2 Mathe, 3–4 Sport, 5 Deutsch, 6 Musik, 7–8 Biologie. */
function lessons(weekday: number, ids: string[]): PlanLesson[] {
	return ids.map((subjectId, i) => ({ weekday, period: i + 1, subjectId }));
}

function plan(extra: Partial<PlanData> = {}): PlanData {
	return {
		id: 'plan-tom',
		personId: 'tom',
		validFrom: '2026-09-14',
		periods: PERIODS,
		subjects: SUBJECTS,
		lessons: [
			...lessons(4, ['ma', 'ma', 'sp', 'sp', 'de', 'mu', 'bio', 'bio']),
			...lessons(5, ['de', 'ma'])
		],
		blocks: [],
		...extra
	};
}

function change(extra: Partial<DayChange>): DayChange {
	return {
		id: 'c1',
		date: '2026-12-17',
		kind: 'info',
		periods: [],
		endTime: null,
		reason: null,
		bring: null,
		note: null,
		...extra
	};
}

const THU = '2026-12-17';

describe('schoolDay – Unterricht', () => {
	it('ein normaler Donnerstag hat alle Stunden in Reihenfolge, aus um 15:25', () => {
		const day = schoolDay(THU, plan(), null);
		expect(day.status).toBe('school');
		expect(day.lessons.map((l) => l.subject.kuerzel)).toEqual([
			'M',
			'M',
			'Sp',
			'Sp',
			'D',
			'Mu',
			'Bio',
			'Bio'
		]);
		expect(day.lessons.every((l) => !l.cancelled)).toBe(true);
		expect(day.lessonsEndAt).toBe('15:25');
		expect(day.endsAt).toBe('15:25');
		expect(day.planId).toBe('plan-tom');
	});

	it('Mitnehmen: 2× Sport ist 1× Sportbeutel, Groß-/Kleinschreibung und Leerzeichen zählen nicht (T-22)', () => {
		const day = schoolDay(THU, plan(), change({ bring: 'Schere, Kleber, sportbeutel' }));
		expect(day.bring).toEqual([
			{ label: 'Sportbeutel', from: ['Sport', 'Biologie', 'Änderung'] },
			{ label: 'Flöte', from: ['Musik'] },
			{ label: 'Biobuch', from: ['Biologie'] },
			{ label: 'Schere', from: ['Änderung'] },
			{ label: 'Kleber', from: ['Änderung'] }
		]);
	});

	it('Semikolon trennt Mitnehm-Angaben ebenfalls', () => {
		const p = plan({ lessons: lessons(4, ['sw']) });
		expect(schoolDay(THU, p, null).bring.map((b) => b.label)).toEqual([
			'sportbeutel',
			'Badesachen'
		]);
	});

	it('die Kernzeit nach der letzten Stunde bestimmt „aus um“ (T-17)', () => {
		const p = plan({
			lessons: lessons(4, ['de', 'ma', 'sp', 'sp']),
			blocks: [
				{ id: 'b1', weekday: 4, start: '11:15', end: '14:00', title: 'Kernzeit', kind: 'care' }
			]
		});
		const day = schoolDay(THU, p, null);
		expect(day.lessonsEndAt).toBe('11:15');
		expect(day.endsAt).toBe('14:00');
		expect(day.blocks.map((b) => b.title)).toEqual(['Kernzeit']);
	});

	it('Betreuung und AGs anderer Tage erscheinen nicht, die eigenen nach Beginn sortiert', () => {
		const p = plan({
			blocks: [
				{ id: 'b2', weekday: 4, start: '15:30', end: '16:30', title: 'Theater-AG', kind: 'club' },
				{ id: 'b1', weekday: 4, start: '13:05', end: '14:00', title: 'Mittag', kind: 'care' },
				{ id: 'b3', weekday: 3, start: '13:05', end: '17:00', title: 'Hort', kind: 'care' }
			]
		});
		const day = schoolDay(THU, p, null);
		expect(day.blocks.map((b) => b.id)).toEqual(['b1', 'b2']);
		expect(day.endsAt).toBe('16:30');
	});

	it('ein Plan ohne Stunden an diesem Tag ist ein Schultag ohne Einträge (T-24)', () => {
		const day = schoolDay('2026-12-16', plan(), null);
		expect(day.status).toBe('school');
		expect(day.lessons).toEqual([]);
		expect(day.endsAt).toBeNull();
		expect(day.bring).toEqual([]);
	});

	it('ein leerer Plan ohne Zeitraster stürzt nicht ab (T-24)', () => {
		const day = schoolDay(THU, plan({ periods: [], subjects: [] }), null);
		expect(day.status).toBe('school');
		expect(day.lessons).toEqual([]);
		expect(day.lessonsEndAt).toBeNull();
	});

	it('Stunden ohne Eintrag im Zeitraster oder mit unbekanntem Fach werden ausgelassen', () => {
		const p = plan({
			lessons: [
				{ weekday: 4, period: 1, subjectId: 'ma' },
				{ weekday: 4, period: 11, subjectId: 'ma' },
				{ weekday: 4, period: 2, subjectId: 'weg' }
			]
		});
		expect(schoolDay(THU, p, null).lessons.map((l) => l.period)).toEqual([1]);
	});

	it('Schaltjahr: Di 29.02.2028 ist ein Schultag (T-23)', () => {
		const p = plan({ lessons: lessons(2, ['ma']) });
		const day = schoolDay('2028-02-29', p, null);
		expect(day.status).toBe('school');
		expect(day.lessons).toHaveLength(1);
	});
});

describe('schoolDay – Änderungen', () => {
	it('Stunden 7 und 8 fallen aus: durchgestrichen, aus um 13:05, kein Biobuch (T-18)', () => {
		const day = schoolDay(THU, plan(), change({ kind: 'cancel', periods: [7, 8] }));
		expect(day.lessons.filter((l) => l.cancelled).map((l) => l.period)).toEqual([7, 8]);
		expect(day.lessons).toHaveLength(8);
		expect(day.endsAt).toBe('13:05');
		expect(day.bring.map((b) => b.label)).not.toContain('Biobuch');
		expect(day.bring.find((b) => b.label === 'Sportbeutel')?.from).toEqual(['Sport']);
	});

	it('Schluss um 11:30 streicht alle späteren Stunden, die Betreuung bleibt (T-19)', () => {
		const p = plan({
			blocks: [
				{ id: 'b1', weekday: 4, start: '13:05', end: '14:00', title: 'Kernzeit', kind: 'care' }
			]
		});
		const day = schoolDay(THU, p, change({ kind: 'end_early', endTime: '11:30' }));
		expect(day.lessons.filter((l) => !l.cancelled).map((l) => l.period)).toEqual([1, 2, 3, 4]);
		expect(day.lessonsEndAt).toBe('11:15');
		expect(day.endsAt).toBe('14:00');
		expect(day.blocks).toHaveLength(1);
	});

	it('eine Stunde, die über den frühen Schluss hinausgeht, fällt aus', () => {
		const day = schoolDay(THU, plan(), change({ kind: 'end_early', endTime: '12:00' }));
		expect(day.lessonsEndAt).toBe('11:15');
		expect(day.lessons[4].cancelled).toBe(true);
	});

	it('Schluss um 7:00 vor der ersten Stunde: alles fällt aus, kein Absturz (T-20)', () => {
		const day = schoolDay(THU, plan(), change({ kind: 'end_early', endTime: '07:00' }));
		expect(day.lessons.every((l) => l.cancelled)).toBe(true);
		expect(day.lessonsEndAt).toBeNull();
		expect(day.endsAt).toBeNull();
		expect(day.bring).toEqual([]);
	});

	it('alle Stunden fallen aus: nur der Zusatz der Änderung bleibt zum Mitnehmen', () => {
		const day = schoolDay(
			THU,
			plan(),
			change({ kind: 'cancel', periods: [1, 2, 3, 4, 5, 6, 7, 8], bring: 'Turnschuhe' })
		);
		expect(day.lessonsEndAt).toBeNull();
		expect(day.bring).toEqual([{ label: 'Turnschuhe', from: ['Änderung'] }]);
	});

	it('schulfrei mit Grund: Status off, keine Stunden, kein Mitnehmen', () => {
		const day = schoolDay(THU, plan(), change({ kind: 'off', reason: 'Pädagogischer Tag' }));
		expect(day.status).toBe('off');
		expect(day.label).toBe('Pädagogischer Tag');
		expect(day.lessons).toEqual([]);
		expect(day.bring).toEqual([]);
		expect(day.change?.kind).toBe('off');
	});

	it('schulfrei ohne Grund heißt „Schulfrei“', () => {
		expect(schoolDay(THU, plan(), change({ kind: 'off' })).label).toBe('Schulfrei');
	});

	it('schulfrei an einem Ferientag: Status off, kein zweiter Hinweis (T-21)', () => {
		const day = schoolDay(
			'2026-12-28',
			plan(),
			change({ date: '2026-12-28', kind: 'off', reason: 'Beweglicher Ferientag' })
		);
		expect(day.status).toBe('off');
		expect(day.label).toBe('Beweglicher Ferientag');
		expect(day.holidayUntil).toBeNull();
	});

	it('ein Hinweis ändert keine Stunden, bringt aber seinen Zusatz mit', () => {
		const day = schoolDay(
			THU,
			plan(),
			change({ kind: 'info', bring: 'Werkzeug', note: 'Ausflug' })
		);
		expect(day.lessons.every((l) => !l.cancelled)).toBe(true);
		expect(day.bring.at(-1)).toEqual({ label: 'Werkzeug', from: ['Änderung'] });
		expect(day.change?.note).toBe('Ausflug');
	});
});

describe('schoolDay – Ferien, Feiertage, Wochenende', () => {
	it('am ersten Ferientag nach dem letzten Schultag: Weihnachtsferien, nichts mitnehmen (T-6)', () => {
		expect(schoolDay('2026-12-22', plan({ lessons: lessons(2, ['ma']) }), null).status).toBe(
			'school'
		);
		const day = schoolDay('2026-12-23', plan(), null);
		expect(day.status).toBe('school_holiday');
		expect(day.label).toBe('Weihnachtsferien');
		expect(day.holidayUntil).toBe('2027-01-09');
		expect(day.bring).toEqual([]);
		expect(day.lessons).toEqual([]);
	});

	it('Fr 08.01.2027 Ferien, Sa 09.01. Wochenende, Mo 11.01. wieder Schule (T-7)', () => {
		expect(schoolDay('2027-01-08', plan(), null).status).toBe('school_holiday');
		expect(schoolDay('2027-01-09', plan(), null).status).toBe('weekend');
		expect(schoolDay('2027-01-11', plan(), null).status).toBe('school');
	});

	it('Gründonnerstag 25.03.2027 und Sa 31.10.2026 gelten als schulfrei (T-8)', () => {
		expect(schoolDay('2027-03-25', plan(), null)).toMatchObject({
			status: 'school_holiday',
			label: 'Osterferien'
		});
		// Samstag: Wochenende wird zuerst geprüft; Fr 30.10. liegt in den Herbstferien.
		expect(schoolDay('2026-10-31', plan(), null).status).toBe('weekend');
		expect(schoolDay('2026-10-30', plan(), null).status).toBe('school_holiday');
	});

	it('Christi Himmelfahrt Do 06.05.2027 ist ein Feiertag (T-9)', () => {
		expect(schoolDay('2027-05-06', plan(), null)).toMatchObject({
			status: 'public_holiday',
			label: 'Christi Himmelfahrt'
		});
	});

	it('Fronleichnam in den Pfingstferien: der Feiertag geht vor (T-10)', () => {
		const day = schoolDay('2027-05-27', plan(), null);
		expect(day.status).toBe('public_holiday');
		expect(day.label).toBe('Fronleichnam');
		expect(day.lessons).toEqual([]);
	});

	it('Tag der Arbeit Fr 01.05.2026 ist ein Feiertag, der Tag davor ein Schultag', () => {
		expect(schoolDay('2026-05-01', plan(), null).status).toBe('public_holiday');
		expect(schoolDay('2026-04-30', plan(), null).status).toBe('school');
	});

	it('Neujahr fällt in die Ferien und ist trotzdem Feiertag', () => {
		expect(schoolDay('2027-01-01', plan(), null)).toMatchObject({
			status: 'public_holiday',
			label: 'Neujahr'
		});
	});

	it('am Wochenende gibt es keinen Plan, auch mit Änderung', () => {
		const day = schoolDay('2026-12-19', plan(), change({ date: '2026-12-19', kind: 'off' }));
		expect(day.status).toBe('weekend');
		expect(day.lessons).toEqual([]);
	});

	it('ohne Plan: no_plan, auch in den Ferien', () => {
		expect(schoolDay(THU, null, null).status).toBe('no_plan');
		expect(schoolDay('2026-12-23', null, null).status).toBe('no_plan');
	});
});

describe('planOn', () => {
	const plans = [
		{ id: 'a', validFrom: '2026-09-14' },
		{ id: 'b', validFrom: '2027-02-01' },
		{ id: 'c', validFrom: '2027-09-13' }
	];

	it('wählt den spätesten Plan, der schon gilt (T-30)', () => {
		expect(planOn(plans, '2027-01-31')?.id).toBe('a');
		expect(planOn(plans, '2027-02-01')?.id).toBe('b');
		expect(planOn(plans, '2028-01-01')?.id).toBe('c');
	});

	it('vor dem ersten Plan gibt es keinen (T-31)', () => {
		expect(planOn(plans, '2026-09-13')).toBeNull();
		expect(planOn([], '2026-09-13')).toBeNull();
	});

	it('die Reihenfolge der Eingabe spielt keine Rolle', () => {
		expect(planOn([...plans].reverse(), '2027-03-01')?.id).toBe('b');
	});
});

describe('Hilfen', () => {
	it('planWeekday: Mo = 1 … Fr = 5, Wochenende = 0', () => {
		expect(planWeekday('2026-12-14')).toBe(1);
		expect(planWeekday('2026-12-18')).toBe(5);
		expect(planWeekday('2026-12-19')).toBe(0);
		expect(planWeekday('2026-12-20')).toBe(0);
	});

	it('splitBring zerlegt und lässt Leeres weg', () => {
		expect(splitBring('a, b;; c ,')).toEqual(['a', 'b', 'c']);
		expect(splitBring(null)).toEqual([]);
		expect(splitBring('')).toEqual([]);
	});
});
