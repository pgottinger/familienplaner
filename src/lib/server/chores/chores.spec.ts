import { beforeEach, describe, expect, it } from 'vitest';
import { person } from '../db/schema.ts';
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

			expect(setOccurrenceTaken(db, id, '2026-12-01', anna)).toBe(true);
			const mine = myChores(db, TODAY, anna);
			expect(mine.unassigned).toBe(0);
			expect(mine.mine.map((c) => c.name)).toEqual(['Müll']);

			setOccurrenceTaken(db, id, '2026-12-01', null);
			expect(myChores(db, TODAY, anna).unassigned).toBe(1);
		});

		it('Übernehmen gilt nur für dieses eine Mal', () => {
			const id = saveChore(
				db,
				null,
				values({ rotationPersonIds: [anna, ben], currentId: anna }),
				TODAY
			);
			setOccurrenceTaken(db, id, MONDAY, ben);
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
			expect(setOccurrenceDone(db, id, MONDAY, true, ben)).toBe(true);
			expect(setOccurrenceDone(db, id, MONDAY, true, anna)).toBe(true);
			const occ = listCurrent(db, TODAY, anna)[0].occurrences[0];
			expect(occ.done).toBe(true);
			expect(occ.doneBy?.name).toBe('Ben');
			expect(myChores(db, TODAY, anna).unassigned).toBe(0);

			setOccurrenceDone(db, id, MONDAY, false, anna);
			expect(listCurrent(db, TODAY, anna)[0].occurrences[0].done).toBe(false);
		});

		it('lehnt Daten ab, an denen kein Zeitraum beginnt', () => {
			const id = saveChore(db, null, values({ mode: 'open' }), TODAY);
			expect(setOccurrenceDone(db, id, '2026-12-08', true, anna)).toBe(false);
			expect(setOccurrenceDone(db, id, 'kaputt', true, anna)).toBe(false);
			expect(setOccurrenceDone(db, 'gibt-es-nicht', MONDAY, true, anna)).toBe(false);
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
		setOccurrenceTaken(db, id, '2026-12-21', anna);
		const detail = getChoreDetail(db, id, TODAY, anna, 4)!;
		expect(detail.occurrences.map((o) => [o.periodStart, o.assignees[0].name, o.taken])).toEqual([
			['2026-12-07', 'Ben', false],
			['2026-12-14', 'Clara', false],
			['2026-12-21', 'Anna', true],
			['2026-12-28', 'Ben', false]
		]);
		expect(getChoreDetail(db, 'gibt-es-nicht', TODAY, anna, 4)).toBeUndefined();
	});

	it('entfernt gelöschte Personen aus der Rotation', () => {
		saveChore(db, null, values({ rotationPersonIds: [anna, ben, clara], currentId: anna }), TODAY);
		db.delete(person).run();
		const occ = listCurrent(db, TODAY, anna)[0].occurrences[0];
		expect(occ.assignees).toEqual([]);
	});
});
