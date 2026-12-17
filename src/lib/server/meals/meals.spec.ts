import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
	activity,
	article,
	mealPlanEntry,
	person,
	purchase,
	shoppingItem,
	tag
} from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	addItem,
	createList,
	findArticleByName,
	listItems,
	moveItemToList,
	saveRecurringArticle,
	setChecked
} from '../shopping/index.ts';
import { parseIngredients } from '../../meals/ingredients.ts';
import { splitTags, suggestTags } from '../../meals/tags.ts';
import {
	addNeedsToLists,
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
	parsePlanText,
	parseRecipeForm,
	planRandom,
	restoreEntry,
	setEntry,
	setRating,
	shoppingNeeds,
	toggleRating,
	yesterdayToRate,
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

	it('listet Rezepte alphabetisch (deutsch, ohne Groß-/Kleinschreibung)', () => {
		for (const t of [
			'Zucchini-Pfanne',
			'apfelstrudel',
			'Öko-Bowl',
			'Chili',
			'Ähren-Brot',
			'Nudeln'
		]) {
			create(t);
		}
		expect(listRecipes(db, anna, TODAY).map((r) => r.title)).toEqual([
			'Ähren-Brot',
			'apfelstrudel',
			'Chili',
			'Nudeln',
			'Öko-Bowl',
			'Zucchini-Pfanne'
		]);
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

	it('Rückgängig nach Entfernen nur, wenn der Tag noch frei ist', () => {
		const a = create('A');
		setEntry(db, '2026-12-14', { recipeId: a }, anna);
		clearEntry(db, '2026-12-14');
		expect(restoreEntry(db, '2026-12-14', { recipeId: a }, ben)).toBe(true);
		expect(getEntry(db, '2026-12-14')?.recipeId).toBe(a);
		expect(restoreEntry(db, '2026-12-14', { text: 'Reste' }, ben)).toBe(false);
		expect(getEntry(db, '2026-12-14')?.recipeId).toBe(a);
	});

	it('Verschieben fügt ein: Tage dazwischen rücken nach (leere eingeschlossen)', () => {
		const a = create('A');
		const b = create('B');
		const c = create('C');
		setEntry(db, '2026-12-14', { recipeId: a }, anna);
		setEntry(db, '2026-12-15', { recipeId: b }, anna);
		setEntry(db, '2026-12-17', { text: 'Reste' }, anna);
		setEntry(db, '2026-12-20', { recipeId: c }, anna);
		const plan = () => listPlan(db, '2026-12-14', 7).map((d) => d.title ?? '–');

		// Nach hinten: A auf Do (17.) → B, leerer Tag und Reste rücken einen Tag vor.
		expect(moveEntry(db, '2026-12-14', '2026-12-17', ben)).toBe(true);
		expect(plan()).toEqual(['B', '–', 'Reste', 'A', '–', '–', 'C']);
		expect(getEntry(db, '2026-12-17')?.updatedBy).toBe(ben);

		// Nach vorn: C (20.) auf Mo (14.) → alles dazwischen einen Tag später.
		expect(moveEntry(db, '2026-12-20', '2026-12-14', ben)).toBe(true);
		expect(plan()).toEqual(['C', 'B', '–', 'Reste', 'A', '–', '–']);

		// Leerer Ausgangstag: nichts zu verschieben.
		expect(moveEntry(db, '2026-12-16', '2026-12-18', ben)).toBe(false);
		expect(plan()).toEqual(['C', 'B', '–', 'Reste', 'A', '–', '–']);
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

		const result = addNeedsToLists(
			db,
			needs.map((need) => ({ need, listId: list.id })),
			anna
		);
		expect(result).toEqual([{ listId: list.id, added: 3, duplicates: 1 }]);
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

describe('Geschäft je Zutat', () => {
	it('schlägt Stammgeschäft, zuletzt benutzte Liste oder letzten Kauf vor', () => {
		const aldi = createList(db, 'Aldi');
		const rewe = createList(db, 'Rewe');
		const dm = createList(db, 'DM');
		const id = create('Test', '200 g Feta\n1 Gurke\n1 Zahnpasta\n1 Brot\nSalz');
		setEntry(db, '2026-12-14', { recipeId: id }, anna);
		// Feta: zuletzt auf Rewe eingetragen (gelernt beim Eintragen)
		addItem(db, { listId: rewe.id, name: 'Feta', quantity: null, personId: anna });
		// Zahnpasta: Stammartikel mit Stammgeschäft DM
		saveRecurringArticle(db, {
			name: 'Zahnpasta',
			defaultQuantity: null,
			intervalDays: 30,
			listId: dm.id
		});
		// Brot: nur aus der Kaufhistorie bekannt (Aldi)
		const brot = findArticleByName(db, 'Brot')!;
		db.insert(purchase)
			.values({
				articleId: brot.id,
				name: 'Brot',
				listId: aldi.id,
				listName: 'Aldi',
				boughtAt: new Date()
			})
			.run();

		const byName = Object.fromEntries(
			shoppingNeeds(db, '2026-12-14', '2026-12-14').map((n) => [n.name, n.listId])
		);
		expect(byName).toEqual({
			Feta: rewe.id,
			Gurke: null,
			Zahnpasta: dm.id,
			Brot: aldi.id,
			Salz: null
		});
	});

	it('trägt auf mehrere Listen ein und lernt nur bei normalen Artikeln', () => {
		const aldi = createList(db, 'Aldi');
		const rewe = createList(db, 'Rewe');
		const id = create('Test', '200 g Feta\n1 Gurke\n1 Zahnpasta');
		setEntry(db, '2026-12-14', { recipeId: id }, anna);
		saveRecurringArticle(db, {
			name: 'Zahnpasta',
			defaultQuantity: null,
			intervalDays: 30,
			listId: null
		});
		const needs = shoppingNeeds(db, '2026-12-14', '2026-12-14');
		const target: Record<string, string> = { Feta: rewe.id, Gurke: aldi.id, Zahnpasta: rewe.id };
		const result = addNeedsToLists(
			db,
			needs.map((need) => ({ need, listId: target[need.name] })),
			anna
		);
		expect(result).toEqual([
			{ listId: rewe.id, added: 2, duplicates: 0 },
			{ listId: aldi.id, added: 1, duplicates: 0 }
		]);
		expect(listItems(db, rewe.id).map((i) => i.name)).toEqual(['Feta', 'Zahnpasta']);
		expect(listItems(db, aldi.id).map((i) => i.name)).toEqual(['Gurke']);
		expect(findArticleByName(db, 'Feta')!.listId).toBe(rewe.id);
		expect(findArticleByName(db, 'Gurke')!.listId).toBe(aldi.id);
		// Stammartikel behält „alle Listen“.
		expect(findArticleByName(db, 'Zahnpasta')!.listId).toBeNull();
	});
});

describe('Schon eingetragene Zutaten verschieben', () => {
	it('kennt den offenen Eintrag und verschiebt ihn samt gemerktem Geschäft', () => {
		const aldi = createList(db, 'Aldi');
		const rewe = createList(db, 'Rewe');
		const id = create('Test', '200 g Feta\n1 Gurke');
		setEntry(db, '2026-12-14', { recipeId: id }, anna);
		addNeedsToLists(
			db,
			shoppingNeeds(db, '2026-12-14', '2026-12-14').map((need) => ({ need, listId: aldi.id })),
			anna
		);
		const feta = shoppingNeeds(db, '2026-12-14', '2026-12-14').find((n) => n.name === 'Feta')!;
		expect(feta.openItem).toMatchObject({ listId: aldi.id, listName: 'Aldi' });

		expect(moveItemToList(db, aldi.id, feta.openItem!.itemId, rewe.id)).toBe(true);
		expect(listItems(db, aldi.id).map((i) => i.name)).toEqual(['Gurke']);
		expect(listItems(db, rewe.id).map((i) => [i.name, i.quantity])).toEqual([['Feta', '200 g']]);
		expect(findArticleByName(db, 'Feta')!.listId).toBe(rewe.id);
		expect(
			shoppingNeeds(db, '2026-12-14', '2026-12-14').find((n) => n.name === 'Feta')!.onList
		).toBe('Rewe');
	});

	it('verschiebt nichts Abgehaktes und legt nichts doppelt an', () => {
		const aldi = createList(db, 'Aldi');
		const rewe = createList(db, 'Rewe');
		const a = addItem(db, { listId: aldi.id, name: 'Feta', quantity: null, personId: anna }).item;
		addItem(db, { listId: rewe.id, name: 'Feta', quantity: null, personId: anna });
		expect(moveItemToList(db, aldi.id, a.id, rewe.id)).toBe(true);
		expect(listItems(db, aldi.id)).toEqual([]);
		expect(listItems(db, rewe.id)).toHaveLength(1);

		const b = addItem(db, { listId: aldi.id, name: 'Gurke', quantity: null, personId: anna }).item;
		setChecked(db, aldi.id, b.id, true, anna);
		expect(moveItemToList(db, aldi.id, b.id, rewe.id)).toBe(false);
		expect(listItems(db, aldi.id).map((i) => i.name)).toEqual(['Gurke']);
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

	it('Freitext für einen Plan-Tag muss 1–60 Zeichen haben (auch beim Rückgängigmachen)', () => {
		expect(parsePlanText(form({ text: '  Reste ' }))).toEqual({ text: 'Reste' });
		expect(parsePlanText(form({ text: '' })).error).toBeTruthy();
		expect(parsePlanText(form({ text: 'x'.repeat(60) })).error).toBeUndefined();
		expect(parsePlanText(form({ text: 'x'.repeat(61) })).error).toBeTruthy();
	});

	it('splitTags und suggestTags', () => {
		expect(splitTags(' a ,, b , A ')).toEqual(['a', 'b']);
		expect(suggestTags(['schnell', 'Scharf', 'vegetarisch'], 'sch')).toEqual(['schnell', 'Scharf']);
		expect(suggestTags(['schnell', 'Scharf'], 'SCH', ['scharf'])).toEqual(['schnell']);
	});
});

describe('Bewertungen mehrerer Personen (Issue #68)', () => {
	const YESTERDAY = '2026-12-13';
	const ratingActivities = () =>
		db
			.select({ personId: activity.personId })
			.from(activity)
			.where(eq(activity.kind, 'rating'))
			.all()
			.map((a) => a.personId)
			.sort();
	const ratingsOf = (id: string) =>
		Object.fromEntries(getRecipeDetail(db, id)!.ratings.map((r) => [r.name, r.rating]));

	it('zwei Personen bewerten dasselbe Gericht gleich: beide Bewertungen und beide Punkte bleiben', () => {
		const id = create('Pizza');
		setRating(db, id, anna, 'gern');
		setRating(db, id, ben, 'gern');
		expect(ratingsOf(id)).toEqual({ Anna: 'gern', Ben: 'gern' });
		expect(ratingActivities()).toEqual([anna, ben].sort());
	});

	it('am Familiengerät bewertet die gewählte Person; dieselbe Bewertung noch einmal nimmt ihre zurück', () => {
		const id = create('Pizza');
		setRating(db, id, anna, 'gern');
		// Ben wählt dieselbe Bewertung wie Anna – das darf Annas nicht berühren.
		expect(toggleRating(db, id, ben, 'gern')).toBe(true);
		expect(ratingsOf(id)).toEqual({ Anna: 'gern', Ben: 'gern' });
		expect(toggleRating(db, id, ben, 'nicht')).toBe(true);
		expect(ratingsOf(id)).toEqual({ Anna: 'gern', Ben: 'nicht' });
		expect(toggleRating(db, id, ben, 'nicht')).toBe(true);
		expect(ratingsOf(id)).toEqual({ Anna: 'gern' });
		expect(ratingActivities()).toEqual([anna]);
	});

	it('am Familiengerät wird ein unbekanntes Rezept nicht bewertet', () => {
		expect(toggleRating(db, crypto.randomUUID(), anna, 'gern')).toBe(false);
	});

	it('„Wie war gestern“ verschwindet für eine Person nach ihrer Bewertung und zeigt die der anderen', () => {
		const id = create('Pizza');
		setEntry(db, YESTERDAY, { recipeId: id }, anna);
		setRating(db, id, ben, 'geht');
		const forAnna = yesterdayToRate(db, TODAY, anna)!;
		expect(forAnna).toMatchObject({ recipeId: id, title: 'Pizza', date: YESTERDAY });
		expect(forAnna.ratings.map((r) => [r.name, r.rating])).toEqual([['Ben', 'geht']]);
		expect(yesterdayToRate(db, TODAY, ben)).toBeNull();
	});

	it('„Wie war gestern“ bleibt am Familiengerät nach der ersten Bewertung stehen, bis alle bewertet haben', () => {
		const id = create('Pizza');
		setEntry(db, YESTERDAY, { recipeId: id }, anna);
		setRating(db, id, anna, 'gern');
		expect(yesterdayToRate(db, TODAY, null)!.ratings.map((r) => r.name)).toEqual(['Anna']);
		setRating(db, id, ben, 'nicht');
		expect(yesterdayToRate(db, TODAY, null)).toBeNull();
	});

	it('„Wie war gestern“ gibt es nicht für einen leeren Tag oder Freitext', () => {
		expect(yesterdayToRate(db, TODAY, anna)).toBeNull();
		setEntry(db, YESTERDAY, { text: 'Reste' }, anna);
		expect(yesterdayToRate(db, TODAY, null)).toBeNull();
	});
});
