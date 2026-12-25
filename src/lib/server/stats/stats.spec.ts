import { beforeEach, describe, expect, it } from 'vitest';
import { mealPlanEntry, person, todoItem } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { addItem, clearDone, createList, setDone } from '../todos/index.ts';
import { todoStats } from '../todos/stats.ts';
import {
	newChoreValues,
	saveChore,
	setOccurrenceDone,
	setOccurrenceTaken
} from '../chores/index.ts';
import { choreStats } from '../chores/stats.ts';
import { createRecipe, setRating } from '../meals/recipes.ts';
import { mealStats } from '../meals/stats.ts';
import { bucketStarts, countByBucket, spanDays } from './common.ts';
import { eq } from 'drizzle-orm';

// Sonntag; die Woche beginnt am Montag, 7.12.
const TODAY = '2026-12-13';
const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00Z`);

function addPerson(db: Db, name: string, kuerzel: string) {
	return db
		.insert(person)
		.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

let db: Db;
let anna: string;
let ben: string;

beforeEach(() => {
	db = createTestDb();
	anna = addPerson(db, 'Anna', 'A');
	ben = addPerson(db, 'Ben', 'B');
});

describe('Gemeinsame Bausteine', () => {
	it('Abschnitte lückenlos, Zeitraum nie vor dem ersten Datenpunkt', () => {
		expect(bucketStarts('2026-11-25', TODAY, 'week')).toEqual([
			'2026-11-23',
			'2026-11-30',
			'2026-12-07'
		]);
		expect(bucketStarts('2025-12-20', '2026-02-01', 'month')).toEqual([
			'2025-12-01',
			'2026-01-01',
			'2026-02-01'
		]);
		expect(spanDays(30, '2026-12-10', TODAY)).toBe(4);
		expect(spanDays(null, null, TODAY)).toBe(1);
		expect(
			countByBucket(['2026-12-08', '2026-12-09', '2026-11-01'], '2026-12-01', TODAY, 'week')
		).toEqual([
			{ start: '2026-11-30', value: 0 },
			{ start: '2026-12-07', value: 2 }
		]);
	});
});

describe('Todo-Statistik', () => {
	it('zählt Erledigtes auch nach „Erledigte löschen“, pünktlich und offen', () => {
		const list = createList(db, 'Haushalt');
		const add = (title: string, dueDate: string | null) =>
			addItem(db, list, { title, note: null, dueDate, assigneeIds: [] }, anna);
		const a = add('Keller', '2026-12-10');
		const b = add('Fenster', '2026-12-08');
		add('Steuer', '2026-12-01'); // offen, überfällig
		add('Irgendwann', null); // offen
		setDone(db, a, true, anna, at('2026-12-09')); // pünktlich
		setDone(db, b, true, ben, at('2026-12-11')); // zu spät
		clearDone(db, list);

		const s = todoStats(db, '30', TODAY, at(TODAY));
		expect(s).toMatchObject({ done: 2, doneWithDue: 2, doneOnTime: 1, open: 2, overdue: 1 });
		expect(s.byPerson.map((p) => [p.name, p.count])).toEqual([
			['Anna', 1],
			['Ben', 1]
		]);
		expect(s.byList).toEqual([{ name: 'Haushalt', done: 2, open: 2 }]);
		expect(s.oldestOpen.map((o) => o.title)).toEqual(['Steuer', 'Irgendwann']);
		expect(s.buckets.at(-1)).toEqual({ start: '2026-12-07', value: 2 });
	});

	it('älteste offene nach Anlegedatum', () => {
		const list = createList(db, 'Haushalt');
		const id = addItem(
			db,
			list,
			{ title: 'Alt', note: null, dueDate: null, assigneeIds: [] },
			anna
		);
		db.update(todoItem)
			.set({ createdAt: at('2026-11-13') })
			.where(eq(todoItem.id, id))
			.run();
		const s = todoStats(db, '30', TODAY, at(TODAY));
		expect(s.oldestOpen[0]).toMatchObject({ title: 'Alt', ageDays: 30 });
	});
});

describe('Aufgabenstatistik', () => {
	it('fällig = vergangene Male plus erledigtes laufendes Mal', () => {
		// wöchentlich ab 23.11.: Wochen 23.11., 30.11. (vorbei), 7.12. (läuft)
		const id = saveChore(
			db,
			null,
			{ ...newChoreValues(db), name: 'Müll', mode: 'open', frequency: 'week:1' },
			'2026-11-23'
		);
		setOccurrenceTaken(db, id, '2026-11-23', true, ben);
		setOccurrenceDone(db, id, '2026-11-23', true, ben, at('2026-11-24'));
		let s = choreStats(db, '30', TODAY, at(TODAY));
		expect(s.chores[0]).toMatchObject({ name: 'Müll', due: 2, done: 1, takenOver: 1 });
		expect(s.byPerson).toEqual([expect.objectContaining({ name: 'Ben', count: 1, takenOver: 1 })]);

		setOccurrenceDone(db, id, '2026-12-07', true, anna, at('2026-12-08'));
		s = choreStats(db, '30', TODAY, at(TODAY));
		expect(s).toMatchObject({ due: 3, done: 2, takenOver: 1 });
		expect(s.chores[0].doneBy.map((p) => p.name)).toEqual(['Anna', 'Ben']);
	});

	it('zählt nicht vor dem Beginn der Aufgabe', () => {
		saveChore(
			db,
			null,
			{ ...newChoreValues(db), name: 'Bad', mode: 'open', frequency: 'day:1' },
			'2026-12-11'
		);
		const s = choreStats(db, '365', TODAY, at(TODAY));
		expect(s.chores[0]).toMatchObject({ due: 2, done: 0 }); // 11. und 12., der 13. läuft
	});
});

describe('Essensstatistik', () => {
	it('häufigste Gerichte, Neues, Freitext, Tags und lange nicht Gegessenes', () => {
		const fields = (title: string, tags: string[] = []) => ({
			title,
			sourceUrl: null,
			instructions: null,
			ingredients: [],
			tags
		});
		const pasta = createRecipe(db, fields('Pasta', ['schnell']), anna).id;
		const curry = createRecipe(db, fields('Curry', ['vegetarisch']), anna).id;
		const suppe = createRecipe(db, fields('Suppe'), anna).id;
		setRating(db, suppe, anna, 'gern');
		setRating(db, curry, ben, 'nicht');
		const plan = (date: string, recipeId: string | null, text: string | null = null) =>
			db.insert(mealPlanEntry).values({ date, recipeId, text }).run();
		plan('2026-10-01', suppe);
		plan('2026-12-01', pasta);
		plan('2026-12-05', pasta);
		plan('2026-12-06', curry);
		plan('2026-12-07', null, 'Reste');
		plan('2026-12-08', null, 'reste ');
		plan('2026-12-20', pasta); // Zukunft zählt nicht

		const s = mealStats(db, '30', TODAY);
		expect(s).toMatchObject({ plannedDays: 5, recipeDays: 3, distinctRecipes: 2 });
		expect(s.topRecipes.map((r) => [r.title, r.count])).toEqual([
			['Pasta', 2],
			['Curry', 1]
		]);
		expect(s.topTexts).toEqual([{ text: 'Reste', count: 2 }]);
		expect(s.newRecipes.map((r) => r.title)).toEqual(['Curry', 'Pasta']);
		expect(s.byTag).toEqual([
			{ name: 'schnell', count: 2 },
			{ name: 'vegetarisch', count: 1 }
		]);
		expect(s.missed).toEqual([{ id: suppe, title: 'Suppe', lastDate: '2026-10-01', daysAgo: 73 }]);
		expect(s.ratingsByPerson.map((p) => [p.name, p.counts])).toEqual([
			['Anna', { gern: 1, geht: 0, nicht: 0 }],
			['Ben', { gern: 0, geht: 0, nicht: 1 }]
		]);
		expect(s.unratedCount).toBe(1);
	});
});
