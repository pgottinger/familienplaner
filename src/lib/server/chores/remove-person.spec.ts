import { beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { chore, person } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { deletePerson } from '../auth/persons.ts';
import { getChoreValues, newChoreValues, saveChore, type ChoreFormValues } from './index.ts';
import { removePersonFromChores } from './remove-person.ts';

function addPerson(db: Db, name: string, kuerzel: string, admin = false) {
	return db
		.insert(person)
		.values({
			name,
			kuerzel,
			farbe: '#2563eb',
			pinHash: 'x',
			role: admin ? 'parent' : 'child',
			isAdmin: admin
		})
		.returning({ id: person.id })
		.get().id;
}

// Mittwoch, 23.12.2026 (Woche ab Montag, 21.12.), mittags in Berlin.
const NOW = new Date('2026-12-23T11:00:00Z');
const TODAY = '2026-12-23';

describe('Person löschen: Einteilung der Wochenaufgaben bleibt (#107)', () => {
	let db: Db;
	let eva: { id: string; name: string };
	let anna: string;
	let ben: string;
	let clara: string;

	beforeEach(() => {
		db = createTestDb();
		eva = { id: addPerson(db, 'Eva', 'E', true), name: 'Eva' };
		anna = addPerson(db, 'Anna', 'A');
		ben = addPerson(db, 'Ben', 'B');
		clara = addPerson(db, 'Clara', 'C');
	});

	const values = (extra: Partial<ChoreFormValues>): ChoreFormValues => ({
		...newChoreValues(db),
		name: 'Müll',
		...extra
	});

	/** Reihum-Aufgabe; `start` ist der Tag, an dem `currentId` dran ist (Anker). */
	function rotation(ids: string[], period: string, start: string, currentId = ids[0]) {
		return saveChore(
			db,
			null,
			values({
				frequency: period,
				mode: 'rotation',
				rotation: period,
				rotationPersonIds: ids,
				currentId
			}),
			start
		);
	}

	/** Wer ist am `date` dran (und in welcher Zuteilung)? */
	const at = (id: string, date: string) => {
		const v = getChoreValues(db, id, date)!.values;
		return v.mode === 'rotation' ? v.currentId : `${v.mode}:${v.fixedPersonIds.join()}`;
	};
	const order = (id: string) => getChoreValues(db, id, TODAY)!.values.rotationPersonIds;

	it('wöchentlich: wer gerade dran ist, bleibt dran; danach geht es reihum weiter', () => {
		// 7.12. Anna, 14.12. Ben, 21.12. Clara
		const id = rotation([anna, ben, clara], 'week:1', '2026-12-07');
		expect(at(id, TODAY)).toBe(clara);

		expect(deletePerson(db, eva, anna, NOW)).toBeNull();
		expect(order(id)).toEqual([ben, clara]);
		expect(at(id, TODAY)).toBe(clara);
		expect(at(id, '2026-12-28')).toBe(ben);
		expect(at(id, '2027-01-04')).toBe(clara);
	});

	it('wöchentlich: die Person in der Mitte fällt heraus, ohne die anderen zu verschieben', () => {
		const id = rotation([anna, ben, clara], 'week:1', '2026-12-21');
		expect(deletePerson(db, eva, ben, NOW)).toBeNull();
		expect(at(id, TODAY)).toBe(anna);
		expect(at(id, '2026-12-28')).toBe(clara);
		expect(at(id, '2027-01-04')).toBe(anna);
	});

	it('ist die gelöschte Person gerade dran, übernimmt die nächste in der Reihenfolge', () => {
		const middle = rotation([anna, ben, clara], 'week:1', '2026-12-14'); // 21.12. Ben
		const last = rotation([anna, ben, clara], 'week:1', '2026-12-07'); // 21.12. Clara
		expect(deletePerson(db, eva, clara, NOW)).toBeNull();
		expect(at(last, TODAY)).toBe(anna); // nach der letzten: die erste
		expect(at(last, '2026-12-28')).toBe(ben);
		expect(at(middle, TODAY)).toBe(ben); // Ben war dran und bleibt
		expect(deletePerson(db, eva, ben, NOW)).toBeNull();
		expect(at(middle, TODAY)).toBe(`fixed:${anna}`);
	});

	it('alle zwei Wochen: die Wechsel-Grenzen bleiben, wo sie waren', () => {
		// 30.11.–13.12. Anna, 14.12.–27.12. Ben, ab 28.12. Clara
		const id = rotation([anna, ben, clara], 'week:2', '2026-11-30');
		expect(at(id, TODAY)).toBe(ben);
		expect(deletePerson(db, eva, anna, NOW)).toBeNull();
		expect(at(id, '2026-12-27')).toBe(ben);
		expect(at(id, '2026-12-28')).toBe(clara);
		expect(at(id, '2027-01-10')).toBe(clara);
		expect(at(id, '2027-01-11')).toBe(ben);
	});

	it('monatlich: im laufenden Monat bleibt die Einteilung', () => {
		// Oktober Anna, November Ben, Dezember Clara
		const id = rotation([anna, ben, clara], 'month:1', '2026-10-01');
		expect(deletePerson(db, eva, clara, NOW)).toBeNull();
		expect(at(id, TODAY)).toBe(anna);
		expect(at(id, '2027-01-15')).toBe(ben);
		expect(at(id, '2027-02-01')).toBe(anna);
	});

	it('bleibt bei „Reihum“ eine Person, wird die Aufgabe fest; bleibt keine, offen', () => {
		const two = rotation([anna, ben], 'week:1', '2026-12-21');
		const fixed = saveChore(db, null, values({ mode: 'fixed', fixedPersonIds: [anna] }), TODAY);
		const fixedTwo = saveChore(
			db,
			null,
			values({ mode: 'fixed', fixedPersonIds: [anna, ben] }),
			TODAY
		);
		expect(deletePerson(db, eva, anna, NOW)).toBeNull();
		expect(at(two, TODAY)).toBe(`fixed:${ben}`);
		expect(db.select().from(chore).where(eq(chore.id, two)).get()?.rotationAnchor).toBeNull();
		expect(at(fixed, TODAY)).toBe('open:');
		expect(at(fixedTwo, TODAY)).toBe(`fixed:${ben}`);
	});

	it('Aufgaben ohne die Person bleiben unberührt', () => {
		const id = rotation([ben, clara], 'week:1', '2026-12-07');
		const before = db.select().from(chore).where(eq(chore.id, id)).get();
		removePersonFromChores(db, anna, TODAY);
		expect(db.select().from(chore).where(eq(chore.id, id)).get()).toEqual(before);
	});

	it('scheitert das Löschen, bleiben auch die Aufgaben beim Alten (eine Transaktion)', () => {
		const id = rotation([anna, ben, clara], 'week:1', '2026-12-07');
		db.run(sql`DROP TABLE fin_audit`);
		// Anna als Elternteil: das Löschen wird protokolliert, das Protokoll fehlt → Fehler.
		db.update(person).set({ role: 'parent' }).where(eq(person.id, anna)).run();
		expect(() => deletePerson(db, eva, anna, NOW)).toThrow();
		expect(order(id)).toEqual([anna, ben, clara]);
		expect(at(id, '2026-12-28')).toBe(anna);
	});
});
