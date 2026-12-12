import { beforeEach, describe, expect, it } from 'vitest';
import { article, mealPlanEntry, person, shoppingItem, tag } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { addItem, createList, listItems } from '../shopping/index.ts';
import { parseIngredients } from '../../meals/ingredients.ts';
import { splitTags, suggestTags } from '../../meals/tags.ts';
import {
	addNeedsToList,
	clearEntry,
	createRecipe,
	deleteRecipe,
	filterRecipes,
	getEntry,
	getRecipeDetail,
	listPlan,
	listRecipes,
	listTags,
	moveEntry,
	parseRecipeForm,
	planRandom,
	setEntry,
	setRating,
	shoppingNeeds,
	updateRecipe,
	type RecipeFields
} from './index.ts';

let db: Db;
let anna: string;
let ben: string;

const TODAY = '2026-12-14';

function recipeFields(title: string, ingredients = '', tags: string[] = []): RecipeFields {
	return {
		title,
		sourceUrl: null,
		instructions: null,
		ingredients: parseIngredients(ingredients),
		tags
	};
}
const create = (title: string, ingredients = '', tags: string[] = []) =>
	createRecipe(db, recipeFields(title, ingredients, tags), anna).id;

beforeEach(() => {
	db = createTestDb();
	const add = (name: string, kuerzel: string) =>
		db.insert(person).values({ name, kuerzel, farbe: '#000', pinHash: 'x' }).returning().get().id;
	anna = add('Anna', 'A');
	ben = add('Ben', 'B');
});

describe('Rezepte', () => {
	it('legt Rezept mit Zutaten (als Katalogartikel) und Tags an', () => {
		const id = create('Lasagne', '500 g Hackfleisch\n2 Dosen Tomaten', ['Ofen', 'Familie']);
		const r = getRecipeDetail(db, id)!;
		expect(r.ingredients.map((i) => [i.name, i.amount, i.unit])).toEqual([
			['Hackfleisch', 500, 'g'],
			['Tomaten', 2, 'Dose']
		]);
		expect(r.ingredients.every((i) => i.articleId)).toBe(true);
		expect(r.tags).toEqual(['Familie', 'Ofen']);
		expect(
			db
				.select()
				.from(article)
				.all()
				.map((a) => a.name)
				.sort()
		).toEqual(['Hackfleisch', 'Tomaten']);
	});

	it('ordnet Singular und Plural demselben Artikel zu', () => {
		create('Chili', '2 Zwiebeln');
		const id = create('Suppe', '1 Zwiebel\n2 Eier');
		create('Kuchen', '1 Ei');
		expect(
			db
				.select()
				.from(article)
				.all()
				.map((a) => a.name)
				.sort()
		).toEqual(['Eier', 'Zwiebeln']);
		expect(getRecipeDetail(db, id)!.ingredients.map((i) => i.name)).toEqual(['Zwiebel', 'Eier']);
	});

	it('nutzt vorhandene Artikel und Tags (Groß-/Kleinschreibung egal)', () => {
		addItem(db, {
			listId: createList(db, 'Rewe').id,
			name: 'Milch',
			quantity: null,
			personId: anna
		});
		create('Pfannkuchen', '500 ml milch', ['Süß']);
		create('Grießbrei', '1 l Milch', ['süß']);
		expect(db.select().from(article).all()).toHaveLength(1);
		expect(listTags(db)).toEqual(['Süß']);
	});

	it('räumt ungenutzte Tags beim Ändern und Löschen auf', () => {
		const id = create('Salat', '', ['schnell', 'vegetarisch']);
		updateRecipe(db, id, recipeFields('Salat', '', ['vegetarisch']));
		expect(listTags(db)).toEqual(['vegetarisch']);
		deleteRecipe(db, id);
		expect(db.select().from(tag).all()).toEqual([]);
	});

	it('Löschen behält Plan-Einträge als Freitext', () => {
		const id = create('Chili');
		setEntry(db, '2026-12-01', { recipeId: id }, anna);
		deleteRecipe(db, id);
		expect(getEntry(db, '2026-12-01')).toMatchObject({ recipeId: null, text: 'Chili' });
	});

	it('Suche über Titel, Zutaten und Tags; Tag-Filter verlangt alle Tags', () => {
		create('Lasagne', '500 g Hackfleisch', ['Ofen']);
		create('Gemüsecurry', '1 Dose Kokosmilch', ['vegetarisch', 'schnell']);
		create('Rührei', '4 Eier', ['vegetarisch']);
		const all = listRecipes(db, anna, TODAY);
		const titles = (q: string, tags: string[] = []) =>
			filterRecipes(all, q, tags).map((r) => r.title);
		expect(titles('hack')).toEqual(['Lasagne']);
		expect(titles('KOKOS curry')).toEqual(['Gemüsecurry']);
		expect(titles('vegetar')).toEqual(['Gemüsecurry', 'Rührei']);
		expect(titles('', ['vegetarisch', 'schnell'])).toEqual(['Gemüsecurry']);
		expect(titles('')).toHaveLength(3);
	});

	it('Bewertungen je Person; zuletzt gekocht', () => {
		const id = create('Pizza');
		setRating(db, id, anna, 'gern');
		setRating(db, id, ben, 'nicht');
		setRating(db, id, ben, 'geht');
		setEntry(db, '2026-12-10', { recipeId: id }, anna);
		setEntry(db, '2026-12-20', { recipeId: id }, anna);
		const [r] = listRecipes(db, anna, TODAY);
		expect(r.ratingCounts).toEqual({ gern: 1, geht: 1, nicht: 0 });
		expect(r.myRating).toBe('gern');
		expect(r.lastCooked).toBe('2026-12-10');
		setRating(db, id, anna, null);
		expect(getRecipeDetail(db, id)!.ratings.map((x) => x.name)).toEqual(['Ben']);
	});
});

describe('Essensplan', () => {
	it('zeigt 14 Tage mit Rezept und Freitext', () => {
		const id = create('Lasagne', '', ['Ofen']);
		setEntry(db, TODAY, { recipeId: id }, anna);
		setEntry(db, '2026-12-15', { text: '  Essen   gehen ' }, anna);
		const plan = listPlan(db, TODAY);
		expect(plan).toHaveLength(14);
		expect(plan[0]).toMatchObject({ title: 'Lasagne', isText: false, tags: ['Ofen'] });
		expect(plan[1]).toMatchObject({ title: 'Essen gehen', isText: true, recipeId: null });
		expect(plan[13]).toMatchObject({ date: '2026-12-27', title: null });
		clearEntry(db, TODAY);
		expect(listPlan(db, TODAY)[0].title).toBeNull();
	});

	it('Verschieben auf freien Tag und Tauschen mit belegtem', () => {
		const a = create('A');
		const b = create('B');
		setEntry(db, '2026-12-14', { recipeId: a }, anna);
		setEntry(db, '2026-12-15', { recipeId: b }, anna);
		expect(moveEntry(db, '2026-12-14', '2026-12-16', ben)).toBe(true);
		expect(getEntry(db, '2026-12-14')).toBeUndefined();
		expect(getEntry(db, '2026-12-16')?.recipeId).toBe(a);
		moveEntry(db, '2026-12-16', '2026-12-15', ben);
		expect(getEntry(db, '2026-12-15')?.recipeId).toBe(a);
		expect(getEntry(db, '2026-12-16')?.recipeId).toBe(b);
		expect(moveEntry(db, '2026-12-20', '2026-12-21', ben)).toBe(false);
	});

	it('Zufall: Tag-Filter, meidet „nicht wieder“ und kürzlich Gekochtes', () => {
		const veg = create('Gemüsecurry', '', ['vegetarisch']);
		const veg2 = create('Rührei', '', ['vegetarisch']);
		const meat = create('Gulasch');
		const bad = create('Leber', '', ['vegetarisch']);
		setRating(db, bad, anna, 'nicht');
		setEntry(db, '2026-12-08', { recipeId: veg }, anna);

		const n = planRandom(db, ['2026-12-14'], ['Vegetarisch'], anna, () => 0);
		expect(n).toBe(1);
		// Gemüsecurry vor 6 Tagen gekocht, Leber „nicht wieder“ → Rührei.
		expect(getEntry(db, '2026-12-14')?.recipeId).toBe(veg2);

		// Mehrere Tage ohne Wiederholung, Fallback wenn die Auswahl nicht reicht.
		const filled = planRandom(db, ['2026-12-16', '2026-12-17', '2026-12-18'], [], anna);
		expect(filled).toBe(3);
		const ids = ['2026-12-16', '2026-12-17', '2026-12-18'].map((d) => getEntry(db, d)!.recipeId);
		expect(new Set(ids).size).toBe(3);
		expect(ids).not.toContain(bad);
		expect(ids).toContain(meat);

		expect(planRandom(db, ['2026-12-20'], ['gibtsnicht'], anna)).toBe(0);
	});

	it('Zufall: zu wenige Rezepte → keine Wiederholung an Nachbartagen', () => {
		create('A');
		create('B');
		create('C');
		const dates = Array.from({ length: 9 }, (_, i) => `2026-12-${String(14 + i).padStart(2, '0')}`);
		expect(planRandom(db, dates, [], anna)).toBe(9);
		const ids = dates.map((d) => getEntry(db, d)!.recipeId);
		for (let i = 1; i < ids.length; i++) {
			expect(ids[i]).not.toBe(ids[i - 1]);
			if (i > 1) expect(ids[i]).not.toBe(ids[i - 2]);
		}
	});

	it('Zufall würfelt nicht dasselbe Gericht erneut', () => {
		const a = create('A');
		const b = create('B');
		setEntry(db, TODAY, { recipeId: a }, anna);
		planRandom(db, [TODAY], [], anna, () => 0);
		expect(getEntry(db, TODAY)?.recipeId).toBe(b);
	});
});

describe('Zutaten in die Einkaufsliste', () => {
	it('fasst Zutaten im Zeitraum zusammen und trägt sie ein', () => {
		const list = createList(db, 'Rewe');
		const lasagne = create('Lasagne', '500 g Hackfleisch\n2 Zwiebeln\nSalz');
		const chili = create('Chili', '400 g Hackfleisch\n1 Zwiebel\n1 Dose Kidneybohnen');
		setEntry(db, '2026-12-14', { recipeId: lasagne }, anna);
		setEntry(db, '2026-12-16', { recipeId: chili }, anna);
		setEntry(db, '2026-12-25', { recipeId: chili }, anna);
		setEntry(db, '2026-12-15', { text: 'Reste' }, anna);
		addItem(db, { listId: list.id, name: 'Salz', quantity: null, personId: anna });

		const needs = shoppingNeeds(db, '2026-12-14', '2026-12-20');
		expect(needs.map((n) => [n.name, n.quantity, n.onList])).toEqual([
			['Hackfleisch', '900 g', null],
			['Zwiebeln', '3', null],
			['Salz', null, 'Rewe'],
			['Kidneybohnen', '1 Dose', null]
		]);

		const result = addNeedsToList(db, list.id, needs, anna);
		expect(result).toEqual({ added: 3, duplicates: 1 });
		const items = listItems(db, list.id);
		expect(items.map((i) => [i.name, i.quantity, i.source])).toEqual([
			['Salz', null, 'manuell'],
			['Hackfleisch', '900 g', 'essensplan'],
			['Zwiebeln', '3', 'essensplan'],
			['Kidneybohnen', '1 Dose', 'essensplan']
		]);
		expect(db.select().from(shoppingItem).all()).toHaveLength(4);
		expect(db.select().from(mealPlanEntry).all()).toHaveLength(4);
	});
});

describe('Formular und Tags', () => {
	const form = (fields: Record<string, string>) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(fields)) f.set(k, v);
		return f;
	};

	it('prüft Titel und Link, ergänzt https://', () => {
		expect(parseRecipeForm(form({ title: '' })).errors.title).toBeTruthy();
		expect(
			parseRecipeForm(form({ title: 'X', sourceUrl: 'javascript:alert(1)' })).errors.sourceUrl
		).toBeTruthy();
		const ok = parseRecipeForm(
			form({
				title: ' Lasagne ',
				sourceUrl: 'www.chefkoch.de/rezepte/1',
				ingredients: '500 g Hack\r\n\r\n1 Ei',
				instructions: 'Schritt 1\r\n\r\nSchritt 2',
				tags: 'Ofen, ofen, schnell'
			})
		);
		expect(ok.errors).toEqual({});
		expect(ok.values).toMatchObject({
			title: 'Lasagne',
			sourceUrl: 'https://www.chefkoch.de/rezepte/1',
			instructions: 'Schritt 1\n\nSchritt 2',
			tags: ['Ofen', 'schnell']
		});
		expect(ok.values.ingredients).toHaveLength(2);
	});

	it('splitTags und suggestTags', () => {
		expect(splitTags(' a ,, b , A ')).toEqual(['a', 'b']);
		expect(suggestTags(['schnell', 'Scharf', 'vegetarisch'], 'sch')).toEqual(['schnell', 'Scharf']);
		expect(suggestTags(['schnell', 'Scharf'], 'SCH', ['scharf'])).toEqual(['schnell']);
	});
});
