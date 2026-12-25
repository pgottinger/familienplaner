import { beforeEach, describe, expect, it } from 'vitest';
import { activity, chore, choreOccurrence, person } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	getChoreDetail,
	getChoreValues,
	listCurrent,
	listWeek,
	myChores,
	newChoreValues,
	parseChoreForm,
	parsePoints,
	reorderChore,
	saveChore,
	setOccurrenceDone,
	setOccurrenceTaken,
	type ChoreFormValues
} from './index.ts';

// Sonntag; die Woche beginnt am Montag, 7.12.
const TODAY = '2026-12-13';
const MONDAY = '2026-12-07';

function addPerson(db: Db, name: string, kuerzel: string) {
	return db
		.insert(person)
		.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

function fd(values: Record<string, string | string[]>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) {
		for (const x of Array.isArray(v) ? v : [v]) form.append(k, x);
	}
	return form;
}

describe('Wochenaufgaben', () => {
	let db: Db;
	let anna: string;
	let ben: string;
	let clara: string;

	const values = (extra: Partial<ChoreFormValues>): ChoreFormValues => ({
		...newChoreValues(db),
		name: 'Müll',
		...extra
	});

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'A');
		ben = addPerson(db, 'Ben', 'B');
		clara = addPerson(db, 'Clara', 'C');
	});

	describe('Formular', () => {
		it('verlangt Namen, zwei Personen bei „Reihum“ und eine bei „Fest“', () => {
			const r1 = parseChoreForm(
				db,
				fd({
					name: '',
					frequency: 'week:1',
					mode: 'rotation',
					rotation: 'week:1',
					rotationPerson: [anna]
				})
			);
			expect(Object.keys(r1.errors).sort()).toEqual(['name', 'rotationPersons']);
			const r2 = parseChoreForm(db, fd({ name: 'Bad', frequency: 'week:1', mode: 'fixed' }));
			expect(r2.errors.fixedPersons).toBeDefined();
			const r3 = parseChoreForm(db, fd({ name: 'Bad', frequency: 'month:1', mode: 'open' }));
			expect(r3.errors).toEqual({});
		});

		it('nimmt Punkte von 1 bis 50 an, leer gilt der Standard', () => {
			const points = (value?: string) => {
				const f = fd({ name: 'Bad', frequency: 'week:1', mode: 'open' });
				if (value !== undefined) f.set('points', value);
				return parseChoreForm(db, f);
			};
			expect(points('1').errors).toEqual({});
			expect(points(' 50 ').values.points).toBe('50');
			expect(points('').values.points).toBe('10');
			expect(points().values.points).toBe('10');
			for (const bad of ['0', '51', '2.5', '-3', 'viel', '1e1']) {
				const r = points(bad);
				expect(r.errors.points, bad).toBe('Bitte eine ganze Zahl von 1 bis 50 eingeben.');
				expect(r.values.points).toBe(bad);
			}
			expect(parsePoints('007')).toBe(7);
			expect(parsePoints('1000')).toBeNull();
		});

		it('lehnt einen Wechsel ab, der öfter ist als die Aufgabe', () => {
			const { errors } = parseChoreForm(
				db,
				fd({
					name: 'Bad',
					frequency: 'week:1',
					mode: 'rotation',
					rotation: 'day:1',
					rotationPerson: [anna, ben]
				})
			);
			expect(errors.rotation).toBeDefined();
		});

		it('übernimmt die Reihenfolge und setzt „jetzt dran“ auf eine Person der Reihe', () => {
			const { values: v, errors } = parseChoreForm(
				db,
				fd({
					name: 'Müll',
					frequency: 'week:1',
					mode: 'rotation',
					rotation: 'week:1',
					rotationPerson: [clara, anna],
					current: ben
				})
			);
			expect(errors).toEqual({});
			expect(v.rotationPersonIds).toEqual([clara, anna]);
			expect(v.currentId).toBe(clara);
		});
	});

	describe('Rotation', () => {
		it('wechselt wöchentlich in der gewählten Reihenfolge, beginnend mit „jetzt dran“', () => {
			saveChore(
				db,
				null,
				values({ rotationPersonIds: [anna, clara, ben], currentId: clara }),
				TODAY
			);
			const who = (date: string) =>
				listCurrent(db, date, anna)[0].occurrences[0].assignees.map((p) => p.name);
			expect(who(TODAY)).toEqual(['Clara']);
			expect(who('2026-12-14')).toEqual(['Ben']);
			expect(who('2026-12-21')).toEqual(['Anna']);
			expect(who('2026-12-28')).toEqual(['Clara']);
		});

		it('tägliche Aufgabe mit wöchentlichem Wechsel: dieselbe Person die ganze Woche', () => {
			saveChore(
				db,
				null,
				values({
					name: 'Spülmaschine',
					frequency: 'day:1',
					rotation: 'week:1',
					rotationPersonIds: [anna, ben],
					currentId: anna
				}),
				TODAY
			);
			const [week] = listWeek(db, MONDAY, anna);
			expect(week.occurrences).toHaveLength(7);
			expect(new Set(week.occurrences.map((o) => o.assignees[0].name))).toEqual(new Set(['Anna']));
			const [next] = listWeek(db, '2026-12-14', anna);
			expect(next.occurrences.every((o) => o.assignees[0].name === 'Ben')).toBe(true);
		});

		it('Umbenennen verschiebt nicht, wer dran ist; „jetzt dran“ ändern schon', () => {
			const id = saveChore(
				db,
				null,
				values({ rotationPersonIds: [anna, ben], currentId: anna }),
				'2026-12-01'
			);
			// Zwei Wochen später ist wieder Anna dran (Anna, Ben, Anna).
			const later = '2026-12-15';
			const edit = getChoreValues(db, id, later)!.values;
			expect(edit.currentId).toBe(anna);
			saveChore(db, id, { ...edit, name: 'Restmüll' }, later);
			expect(listCurrent(db, '2026-12-22', anna)[0].occurrences[0].assignees[0].id).toBe(ben);

			saveChore(db, id, { ...edit, currentId: ben }, later);
			expect(listCurrent(db, later, anna)[0].occurrences[0].assignees[0].id).toBe(ben);
			expect(listCurrent(db, '2026-12-22', anna)[0].occurrences[0].assignees[0].id).toBe(anna);
		});
	});

	describe('Punkte', () => {
		it('neue Aufgaben haben 10 Punkte; geänderte Punkte werden gespeichert und angezeigt', () => {
			expect(newChoreValues(db).points).toBe('10');
			const id = saveChore(db, null, values({ rotationPersonIds: [anna, ben] }), TODAY);
			expect(getChoreDetail(db, id, TODAY, anna)!.points).toBe(10);

			const edit = getChoreValues(db, id, TODAY)!.values;
			expect(edit.points).toBe('10');
			saveChore(db, id, { ...edit, points: '30' }, TODAY);
			expect(getChoreValues(db, id, TODAY)!.values.points).toBe('30');
			expect(listWeek(db, MONDAY, anna)[0].points).toBe(30);
			// Punkte ändern verschiebt nicht, wer dran ist.
			expect(listCurrent(db, TODAY, anna)[0].occurrences[0].assignees[0].id).toBe(anna);
		});

		it('speichert keine ungültigen Punkte', () => {
			expect(() => saveChore(db, null, values({ points: '0' }), TODAY)).toThrow(/Punkte/);
			expect(db.select().from(chore).all()).toHaveLength(0);
		});
	});

	describe('Fest und offen', () => {
		it('feste Aufgabe gehört allen gewählten Personen', () => {
			saveChore(db, null, values({ mode: 'fixed', fixedPersonIds: [ben, clara] }), TODAY);
			const [c] = listCurrent(db, TODAY, ben);
			expect(c.occurrences[0].assignees.map((p) => p.name)).toEqual(['Ben', 'Clara']);
			expect(c.occurrences[0].mine).toBe(true);
		});

		it('offene Aufgabe kann übernommen und zurückgegeben werden', () => {
			const id = saveChore(db, null, values({ mode: 'open', frequency: 'month:1' }), TODAY);
			expect(myChores(db, TODAY, anna)).toEqual({ mine: [], unassigned: 1 });

			expect(setOccurrenceTaken(db, id, '2026-12-01', true, anna)).toBe('ok');
			const mine = myChores(db, TODAY, anna);
			expect(mine.unassigned).toBe(0);
			expect(mine.mine.map((c) => c.name)).toEqual(['Müll']);

			setOccurrenceTaken(db, id, '2026-12-01', false, anna);
			expect(myChores(db, TODAY, anna).unassigned).toBe(1);
		});

		it('Startseite zeigt eigene Aufgaben nach Wiederholung sortiert', () => {
			const fixed = (name: string, frequency: string) =>
				saveChore(
					db,
					null,
					values({ name, frequency, mode: 'fixed', fixedPersonIds: [anna] }),
					TODAY
				);
			fixed('Fenster', 'month:1');
			fixed('Müll', 'week:1');
			fixed('Bad', 'week:2');
			fixed('Tisch decken', 'day:1');
			expect(myChores(db, TODAY, anna).mine.map((c) => c.name)).toEqual([
				'Tisch decken',
				'Müll',
				'Bad',
				'Fenster'
			]);
		});

		it('Übernehmen gilt nur für dieses eine Mal', () => {
			const id = saveChore(
				db,
				null,
				values({ rotationPersonIds: [anna, ben], currentId: anna }),
				TODAY
			);
			setOccurrenceTaken(db, id, MONDAY, true, ben);
			expect(listCurrent(db, TODAY, ben)[0].occurrences[0]).toMatchObject({
				taken: true,
				mine: true
			});
			// Nächste Woche ist laut Rotation ohnehin Ben dran, danach wieder Anna.
			expect(listCurrent(db, '2026-12-21', ben)[0].occurrences[0].assignees[0].id).toBe(anna);
		});
	});

	describe('Abhaken', () => {
		it('merkt sich, wer abgehakt hat, und überschreibt das nicht', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			const first = new Date('2026-12-15T09:30:00Z');
			expect(setOccurrenceDone(db, id, MONDAY, true, ben, first)).toBe('ok');
			expect(setOccurrenceDone(db, id, MONDAY, true, anna)).toBe('ok');
			const occ = listCurrent(db, TODAY, anna)[0].occurrences[0];
			expect(occ.done).toBe(true);
			expect(occ.doneBy?.name).toBe('Ben');
			expect(occ.doneAt).toBe(first.getTime());
			expect(myChores(db, TODAY, anna).unassigned).toBe(0);

			setOccurrenceDone(db, id, MONDAY, false, ben);
			expect(listCurrent(db, TODAY, anna)[0].occurrences[0]).toMatchObject({
				done: false,
				doneBy: null,
				doneAt: null
			});
		});

		it('lehnt Daten ab, an denen kein Zeitraum beginnt', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			expect(setOccurrenceDone(db, id, '2026-12-08', true, anna)).toBe('not-found');
			expect(setOccurrenceDone(db, id, 'kaputt', true, anna)).toBe('not-found');
			expect(setOccurrenceDone(db, 'gibt-es-nicht', MONDAY, true, anna)).toBe('not-found');
		});

		it('ein Kind kann eine von jemand anderem erledigte Aufgabe nicht wieder öffnen (TM-06)', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			setOccurrenceDone(db, id, MONDAY, true, ben, new Date('2026-12-08T10:00:00Z'));
			expect(setOccurrenceDone(db, id, MONDAY, false, { id: anna, role: 'child' })).toBe(
				'forbidden'
			);
			expect(listCurrent(db, TODAY, anna)[0].occurrences[0]).toMatchObject({
				done: true,
				doneBy: { id: ben }
			});
			expect(db.select().from(activity).all()).toHaveLength(1);
		});

		it('die Person selbst und Eltern können eine erledigte Aufgabe wieder öffnen (TM-06)', () => {
			const id = saveChore(db, null, values({ mode: 'open', frequency: 'day:1' }), TODAY);
			setOccurrenceDone(db, id, '2026-12-12', true, ben);
			setOccurrenceDone(db, id, TODAY, true, ben);
			expect(setOccurrenceDone(db, id, '2026-12-12', false, { id: ben, role: 'child' })).toBe('ok');
			expect(setOccurrenceDone(db, id, TODAY, false, { id: anna, role: 'parent' })).toBe('ok');
			expect(db.select().from(activity).all()).toHaveLength(0);
		});

		it('ohne Person erledigte Aufgaben darf jeder wieder öffnen (TM-06)', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			setOccurrenceDone(db, id, MONDAY, true, ben);
			db.update(choreOccurrence).set({ doneBy: null }).run();
			expect(setOccurrenceDone(db, id, MONDAY, false, anna)).toBe('ok');
			expect(listCurrent(db, TODAY, anna)[0].occurrences[0].done).toBe(false);
		});

		it('eine Übernahme kann nur abgeben, wer übernommen hat, oder ein Elternteil (TM-06)', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			setOccurrenceTaken(db, id, MONDAY, true, ben);
			expect(setOccurrenceTaken(db, id, MONDAY, false, { id: anna, role: 'child' })).toBe(
				'forbidden'
			);
			expect(listCurrent(db, TODAY, ben)[0].occurrences[0]).toMatchObject({ taken: true });
			expect(setOccurrenceTaken(db, id, MONDAY, false, { id: clara, role: 'parent' })).toBe('ok');
			expect(listCurrent(db, TODAY, ben)[0].occurrences[0].taken).toBe(false);

			setOccurrenceTaken(db, id, MONDAY, true, ben);
			expect(setOccurrenceTaken(db, id, MONDAY, false, ben)).toBe('ok');
			// Nichts übernommen: Abgeben ändert nichts und ist erlaubt.
			expect(setOccurrenceTaken(db, id, MONDAY, false, anna)).toBe('ok');
		});

		it('eigene erledigte Aufgaben verschwinden von der Startseite', () => {
			const id = saveChore(db, null, values({ mode: 'fixed', fixedPersonIds: [anna] }), TODAY);
			expect(myChores(db, TODAY, anna).mine).toHaveLength(1);
			setOccurrenceDone(db, id, MONDAY, true, anna);
			expect(myChores(db, TODAY, anna).mine).toHaveLength(0);
		});
	});

	it('Übersicht: aktuelles Mal und die nächsten, mit Übernahmen', () => {
		const id = saveChore(
			db,
			null,
			values({ rotationPersonIds: [anna, ben, clara], currentId: ben }),
			TODAY
		);
		setOccurrenceTaken(db, id, '2026-12-21', true, anna);
		const detail = getChoreDetail(db, id, TODAY, anna, 4)!;
		expect(detail.occurrences.map((o) => [o.periodStart, o.assignees[0].name, o.taken])).toEqual([
			['2026-12-07', 'Ben', false],
			['2026-12-14', 'Clara', false],
			['2026-12-21', 'Anna', true],
			['2026-12-28', 'Ben', false]
		]);
		expect(getChoreDetail(db, 'gibt-es-nicht', TODAY, anna, 4)).toBeUndefined();
	});

	describe('Sortieren', () => {
		const names = (unit: string) =>
			listCurrent(db, TODAY, anna)
				.filter((c) => c.frequency.unit === unit)
				.map((c) => c.name);

		it('verschiebt innerhalb der Gruppe; die anderen rücken nach', () => {
			const ids = ['A', 'B', 'C', 'D'].map((name) =>
				saveChore(db, null, values({ name, mode: 'open' }), TODAY)
			);
			const daily = saveChore(
				db,
				null,
				values({ name: 'T', mode: 'open', frequency: 'day:1' }),
				TODAY
			);
			expect(reorderChore(db, ids[3], ids[0])).toBe(true);
			expect(names('week')).toEqual(['D', 'A', 'B', 'C']);
			expect(reorderChore(db, ids[3], null)).toBe(true);
			expect(names('week')).toEqual(['A', 'B', 'C', 'D']);
			expect(reorderChore(db, ids[0], null, ids[2])).toBe(true);
			expect(names('week')).toEqual(['B', 'C', 'A', 'D']);
			// Ziel aus einer anderen Gruppe oder unbekannt: nichts passiert.
			expect(reorderChore(db, ids[1], daily)).toBe(false);
			expect(reorderChore(db, 'gibt-es-nicht', ids[1])).toBe(false);
			expect(names('week')).toEqual(['B', 'C', 'A', 'D']);
		});

		it('nummeriert neu, wenn zwischen zwei Positionen kein Platz ist', () => {
			const ids = ['A', 'B', 'C'].map((name) =>
				saveChore(db, null, values({ name, mode: 'open' }), TODAY)
			);
			// Gleiche Positionen (z. B. Altdaten): C zwischen A und B passt nicht ohne Neunummerierung.
			db.update(chore).set({ position: 5 }).run();
			expect(names('week')).toEqual(['A', 'B', 'C']);
			expect(reorderChore(db, ids[2], ids[1])).toBe(true);
			expect(names('week')).toEqual(['A', 'C', 'B']);
			const positions = db
				.select({ p: chore.position })
				.from(chore)
				.all()
				.map((r) => r.p);
			expect(new Set(positions).size).toBe(3);
		});
	});

	it('entfernt gelöschte Personen aus der Rotation', () => {
		saveChore(db, null, values({ rotationPersonIds: [anna, ben, clara], currentId: anna }), TODAY);
		db.delete(person).run();
		const occ = listCurrent(db, TODAY, anna)[0].occurrences[0];
		expect(occ.assignees).toEqual([]);
	});
});
