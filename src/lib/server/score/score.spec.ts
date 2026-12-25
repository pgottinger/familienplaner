import { beforeEach, describe, expect, it } from 'vitest';
import { activity, person, type Activity } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { addItem as addTodo, createList as createTodoList, setDone } from '../todos/index.ts';
import {
	addItem as addShoppingItem,
	createList as createShoppingList,
	finishShopping,
	setChecked
} from '../shopping/index.ts';
import {
	newChoreValues,
	saveChore,
	setOccurrenceDone,
	setOccurrenceTaken
} from '../chores/index.ts';
import { createRecipe, setRating } from '../meals/recipes.ts';
import type { PersonRef } from '../auth/persons.ts';
import { computeLeaderboard, leaderboard, POINTS } from './index.ts';
import type { ActivityKind } from './log.ts';

// Sonntag; die Woche beginnt am Montag, 7.12.
const TODAY = '2026-12-13';
const MONDAY = '2026-12-07';
const NOW = new Date('2026-12-13T10:00:00Z');

function addPerson(db: Db, name: string, kuerzel: string) {
	return db
		.insert(person)
		.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

const kinds = (db: Db) =>
	db
		.select()
		.from(activity)
		.all()
		.map((a) => a.kind)
		.sort();

describe('Protokoll', () => {
	let db: Db;
	let anna: string;
	let ben: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'A');
		ben = addPerson(db, 'Ben', 'B');
	});

	it('Todo: Abhaken protokolliert einmal, Wieder-Öffnen nimmt es zurück', () => {
		const list = createTodoList(db, 'Haushalt');
		const id = addTodo(
			db,
			list,
			{ title: 'Keller', note: null, dueDate: null, assigneeIds: [] },
			anna
		);
		setDone(db, id, true, anna, NOW);
		setDone(db, id, true, ben, NOW); // schon erledigt: bleibt bei Anna
		const rows = db.select().from(activity).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ kind: 'todo', personId: anna, title: 'Keller' });
		setDone(db, id, false, anna, NOW);
		expect(kinds(db)).toEqual([]);
	});

	it('Aufgabe: Bonus nur, wenn die Person sie vorher übernommen hat', () => {
		const id = saveChore(
			db,
			null,
			{ ...newChoreValues(db), name: 'Müll', mode: 'open', frequency: 'week:1' },
			TODAY
		);
		setOccurrenceTaken(db, id, MONDAY, true, ben);
		setOccurrenceDone(db, id, MONDAY, true, ben, NOW);
		const [row] = db.select().from(activity).all();
		expect(row).toMatchObject({ kind: 'chore', personId: ben, period: MONDAY, takenOver: true });

		setOccurrenceDone(db, id, MONDAY, false, ben, NOW);
		expect(kinds(db)).toEqual([]);
		setOccurrenceDone(db, id, MONDAY, true, anna, NOW);
		const [again] = db.select().from(activity).all();
		expect(again).toMatchObject({ personId: anna, takenOver: false, title: 'Müll' });
	});

	it('Aufgabe: merkt sich beim Abhaken die Punkte der Aufgabe, spätere Änderungen gelten erst danach', () => {
		const values = {
			...newChoreValues(db),
			name: 'Bad putzen',
			mode: 'open' as const,
			frequency: 'day:1',
			points: '25'
		};
		const id = saveChore(db, null, values, TODAY);
		setOccurrenceDone(db, id, '2026-12-12', true, anna, NOW);
		saveChore(db, id, { ...values, points: '5' }, TODAY);
		setOccurrenceDone(db, id, TODAY, true, anna, NOW);
		expect(
			db
				.select({ period: activity.period, points: activity.points })
				.from(activity)
				.orderBy(activity.period)
				.all()
		).toEqual([
			{ period: '2026-12-12', points: 25 },
			{ period: TODAY, points: 5 }
		]);
		expect(leaderboard(db, TODAY).current.standings[0]).toMatchObject({ points: 30 });
	});

	it('Einkauf: ein Eintrag pro abgeschlossenem Wagen, leerer Wagen zählt nicht', () => {
		const list = createShoppingList(db, 'Supermarkt').id;
		for (const name of ['Milch', 'Brot']) {
			const { item } = addShoppingItem(db, { listId: list, name, quantity: null, personId: anna });
			setChecked(db, list, item.id, true, anna, NOW);
		}
		expect(finishShopping(db, list, ben, NOW)).toBe(2);
		expect(finishShopping(db, list, ben, NOW)).toBe(0);
		const rows = db.select().from(activity).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			kind: 'shopping',
			personId: ben,
			title: 'Supermarkt',
			count: 2
		});
	});

	it('Bewertung: zählt einmal je Person und Gericht, Zurücknehmen entfernt sie', () => {
		const recipe = createRecipe(
			db,
			{ title: 'Lasagne', sourceUrl: null, instructions: null, ingredients: [], tags: [] },
			anna
		).id;
		setRating(db, recipe, anna, 'gern');
		setRating(db, recipe, anna, 'geht');
		setRating(db, recipe, ben, 'nicht');
		expect(kinds(db)).toEqual(['rating', 'rating']);
		setRating(db, recipe, anna, null);
		expect(
			db
				.select()
				.from(activity)
				.all()
				.map((a) => a.personId)
		).toEqual([ben]);
	});
});

describe('Wertung', () => {
	const persons: PersonRef[] = [
		{ id: 'a', name: 'Anna', kuerzel: 'A', farbe: '#000' },
		{ id: 'b', name: 'Ben', kuerzel: 'B', farbe: '#000' },
		{ id: 'c', name: 'Clara', kuerzel: 'C', farbe: '#000' }
	];
	let n = 0;
	const row = (
		kind: ActivityKind,
		personId: string | null,
		at: string,
		extra: Partial<Activity> = {}
	): Activity => ({
		id: `r${n++}`,
		kind,
		personId,
		at: new Date(at),
		refId: 'x',
		period: null,
		title: kind,
		takenOver: false,
		count: null,
		listId: null,
		listName: null,
		dueDate: null,
		amountCents: null,
		points: null,
		...extra
	});

	it('zählt Punkte je Woche (Montag–Sonntag, Berliner Zeit)', () => {
		const rows = [
			// Sonntag 6.12., 23:30 Berlin = Vorwoche
			row('chore', 'a', '2026-12-06T22:30:00Z'),
			// Sonntag 6.12., 23:30 UTC = Montag 0:30 Berlin = laufende Woche
			row('chore', 'b', '2026-12-06T23:30:00Z', { takenOver: true }),
			row('todo', 'b', '2026-12-08T10:00:00Z'),
			row('shopping', 'c', '2026-12-09T10:00:00Z', { count: 25 }),
			row('rating', 'c', '2026-12-09T11:00:00Z'),
			row('todo', null, '2026-12-09T12:00:00Z') // ohne Person: zählt nicht
		];
		const b = computeLeaderboard(rows, persons, TODAY, 4);
		expect(b.current.start).toBe(MONDAY);
		expect(b.current.standings.map((s) => [s.person.name, s.points, s.rank])).toEqual([
			['Ben', POINTS.chore + POINTS.takenOver + POINTS.todo, 1],
			['Clara', POINTS.shopping + POINTS.rating, 2],
			['Anna', 0, 3]
		]);
		expect(b.current.winners.map((p) => p.name)).toEqual(['Ben']);
		expect(b.previous.start).toBe('2026-11-30');
		expect(b.previous.winners.map((p) => p.name)).toEqual(['Anna']);
		expect(b.trophies).toEqual([{ person: persons[0], count: 1 }]);
		expect(b.history).toHaveLength(4);
		expect(b.feed.map((f) => f.kind)).toEqual(['todo', 'rating', 'shopping', 'todo', 'chore']);
		expect(b.titles.map((t) => [t.title, t.persons.map((p) => p.name)])).toEqual([
			['Haushaltsheld', ['Ben']],
			['Erlediger', ['Ben']],
			['Einkaufsprofi', ['Clara']],
			['Feinschmecker', ['Clara']]
		]);
	});

	it('Aufgaben zählen mit ihren eigenen Punkten, ältere Einträge ohne Punkte mit dem Standard', () => {
		const rows = [
			row('chore', 'a', '2026-12-08T10:00:00Z', { points: 20 }),
			row('chore', 'a', '2026-12-08T11:00:00Z', { points: 3, takenOver: true }),
			row('chore', 'b', '2026-12-08T12:00:00Z') // vor Issue #81 protokolliert
		];
		const b = computeLeaderboard(rows, persons, TODAY, 1);
		expect(b.current.standings.map((s) => [s.person.name, s.points])).toEqual([
			['Anna', 20 + 3 + POINTS.takenOver],
			['Ben', POINTS.chore],
			['Clara', 0]
		]);
		expect(b.feed.map((f) => f.points)).toEqual([POINTS.chore, 3 + POINTS.takenOver, 20]);
	});

	it('Gleichstand: gleicher Platz, mehrere Sieger; ohne Punkte kein Sieger', () => {
		const rows = [
			row('todo', 'a', '2026-12-01T10:00:00Z'),
			row('todo', 'b', '2026-12-02T10:00:00Z')
		];
		const b = computeLeaderboard(rows, persons, TODAY, 2);
		expect(b.previous.standings.map((s) => s.rank)).toEqual([1, 1, 3]);
		expect(b.previous.winners.map((p) => p.name)).toEqual(['Anna', 'Ben']);
		expect(b.current.winners).toEqual([]);
		expect(b.history[1].winners).toEqual([]);
	});

	it('liest aus der Datenbank', () => {
		const db = createTestDb();
		const anna = addPerson(db, 'Anna', 'A');
		db.insert(activity)
			.values({ kind: 'chore', personId: anna, at: NOW, refId: 'x', title: 'Müll' })
			.run();
		const b = leaderboard(db, TODAY);
		expect(b.current.standings[0]).toMatchObject({ points: POINTS.chore, rank: 1 });
		expect(b.history).toHaveLength(8);
	});
});
