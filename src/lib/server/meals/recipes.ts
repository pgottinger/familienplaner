import { and, asc, eq, inArray, isNotNull, lte, max } from 'drizzle-orm';
import {
	mealPlanEntry,
	person,
	recipe,
	recipeIngredient,
	recipeRating,
	recipeTag,
	tag,
	type Recipe
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { findArticleByName, findOrCreateArticle } from '../shopping/articles.ts';
import { cleanText, nameKey } from '../shopping/text.ts';
import { logRating, unlogRating } from '../score/log.ts';
import type { ParsedIngredient } from '../../meals/ingredients.ts';
import { RATINGS, type Rating } from '../../meals/ratings.ts';

export { filterRecipes } from '../../meals/search.ts';

export interface RecipeFields {
	title: string;
	sourceUrl: string | null;
	instructions: string | null;
	ingredients: ParsedIngredient[];
	tags: string[];
}

export interface IngredientRow extends ParsedIngredient {
	id: string;
	articleId: string | null;
}

export interface RecipeRatingView {
	personId: string;
	name: string;
	kuerzel: string;
	farbe: string;
	rating: Rating;
}

export interface RecipeDetail extends Recipe {
	ingredients: IngredientRow[];
	tags: string[];
	ratings: RecipeRatingView[];
}

export interface RecipeSummary {
	id: string;
	title: string;
	tags: string[];
	/** Zutatennamen (für die Suche). */
	ingredientNames: string[];
	/** Anzahl Bewertungen je Stufe. */
	ratingCounts: Record<Rating, number>;
	/** Bewertung der angemeldeten Person. */
	myRating: Rating | null;
	/** Zuletzt gekocht (letzter Plan-Tag bis heute), "YYYY-MM-DD". */
	lastCooked: string | null;
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** Alle Tags alphabetisch. */
export function listTags(db: Db): string[] {
	return db
		.select({ name: tag.name })
		.from(tag)
		.all()
		.map((t) => t.name)
		.sort((a, b) => a.localeCompare(b, 'de'));
}

/** Tag per normalisiertem Namen finden oder anlegen. */
function findOrCreateTag(db: Db, name: string): string {
	const key = nameKey(name);
	const existing = db.select({ id: tag.id }).from(tag).where(eq(tag.nameKey, key)).get();
	if (existing) return existing.id;
	return db
		.insert(tag)
		.values({ name: cleanText(name), nameKey: key })
		.returning()
		.get().id;
}

/** Entfernt Tags, die an keinem Rezept mehr hängen. */
function deleteUnusedTags(db: Db): void {
	const used = new Set(
		db
			.select({ id: recipeTag.tagId })
			.from(recipeTag)
			.all()
			.map((r) => r.id)
	);
	const unused = db
		.select({ id: tag.id })
		.from(tag)
		.all()
		.map((t) => t.id)
		.filter((id) => !used.has(id));
	if (unused.length) db.delete(tag).where(inArray(tag.id, unused)).run();
}

function tagsByRecipe(db: Db): Map<string, string[]> {
	const result = new Map<string, string[]>();
	for (const r of db
		.select({ recipeId: recipeTag.recipeId, name: tag.name })
		.from(recipeTag)
		.innerJoin(tag, eq(tag.id, recipeTag.tagId))
		.all()) {
		const list = result.get(r.recipeId) ?? [];
		list.push(r.name);
		result.set(r.recipeId, list);
	}
	for (const list of result.values()) list.sort((a, b) => a.localeCompare(b, 'de'));
	return result;
}

// ---------------------------------------------------------------------------
// Rezepte
// ---------------------------------------------------------------------------

// Einfache deutsche Plural-Endungen: Zwiebel/Zwiebeln, Möhre/Möhren, Ei/Eier.
const PLURAL_SUFFIXES = ['n', 'en', 'e', 'er'];

/** Mögliche Singular-/Pluralformen eines Namens (ohne den Namen selbst). */
export function nameVariants(name: string): string[] {
	const variants = new Set<string>();
	for (const suffix of PLURAL_SUFFIXES) {
		variants.add(name + suffix);
		if (name.length > suffix.length + 2 && name.endsWith(suffix)) {
			variants.add(name.slice(0, -suffix.length));
		}
	}
	variants.delete(name);
	return [...variants];
}

/**
 * Artikel zu einer Zutat: gleicher Name, sonst ein vorhandener Artikel in
 * Singular- bzw. Pluralform („1 Zwiebel“ → „Zwiebeln“), sonst neu angelegt.
 */
export function findArticleForIngredient(db: Db, name: string) {
	const exact = findArticleByName(db, name);
	if (exact) return exact;
	for (const variant of nameVariants(cleanText(name))) {
		const found = findArticleByName(db, variant);
		if (found) return found;
	}
	return findOrCreateArticle(db, name);
}

function writeChildren(db: Db, recipeId: string, fields: RecipeFields): void {
	db.delete(recipeIngredient).where(eq(recipeIngredient.recipeId, recipeId)).run();
	fields.ingredients.forEach((ing, i) => {
		const art = findArticleForIngredient(db, ing.name);
		db.insert(recipeIngredient)
			.values({
				recipeId,
				articleId: art.id,
				// Name wie im Rezept geschrieben („1 Zwiebel“), verknüpft mit „Zwiebeln“.
				name: cleanText(ing.name),
				amount: ing.amount,
				unit: ing.unit,
				note: ing.note,
				position: i + 1
			})
			.run();
	});
	db.delete(recipeTag).where(eq(recipeTag.recipeId, recipeId)).run();
	const tagIds = new Set(fields.tags.map((t) => findOrCreateTag(db, t)));
	for (const tagId of tagIds) db.insert(recipeTag).values({ recipeId, tagId }).run();
	deleteUnusedTags(db);
}

export function createRecipe(db: Db, fields: RecipeFields, personId: string | null): Recipe {
	return db.transaction((tx) => {
		const created = tx
			.insert(recipe)
			.values({
				title: cleanText(fields.title),
				titleKey: nameKey(fields.title),
				sourceUrl: fields.sourceUrl,
				instructions: fields.instructions,
				createdBy: personId
			})
			.returning()
			.get();
		writeChildren(tx, created.id, fields);
		return created;
	});
}

export function updateRecipe(db: Db, id: string, fields: RecipeFields): boolean {
	return db.transaction((tx) => {
		const res = tx
			.update(recipe)
			.set({
				title: cleanText(fields.title),
				titleKey: nameKey(fields.title),
				sourceUrl: fields.sourceUrl,
				instructions: fields.instructions,
				updatedAt: new Date()
			})
			.where(eq(recipe.id, id))
			.run();
		if (res.changes === 0) return false;
		writeChildren(tx, id, fields);
		return true;
	});
}

/**
 * Löscht ein Rezept. Plan-Einträge (auch vergangene) behalten den Titel als
 * Freitext, damit die Historie lesbar bleibt.
 */
export function deleteRecipe(db: Db, id: string): boolean {
	return db.transaction((tx) => {
		const r = getRecipe(tx, id);
		if (!r) return false;
		tx.update(mealPlanEntry)
			.set({ text: r.title, recipeId: null })
			.where(eq(mealPlanEntry.recipeId, id))
			.run();
		tx.delete(recipe).where(eq(recipe.id, id)).run();
		deleteUnusedTags(tx);
		return true;
	});
}

export function getRecipe(db: Db, id: string): Recipe | undefined {
	return db.select().from(recipe).where(eq(recipe.id, id)).get();
}

export function getRecipeDetail(db: Db, id: string): RecipeDetail | undefined {
	const r = getRecipe(db, id);
	if (!r) return undefined;
	const ingredients = db
		.select({
			id: recipeIngredient.id,
			articleId: recipeIngredient.articleId,
			name: recipeIngredient.name,
			amount: recipeIngredient.amount,
			unit: recipeIngredient.unit,
			note: recipeIngredient.note
		})
		.from(recipeIngredient)
		.where(eq(recipeIngredient.recipeId, id))
		.orderBy(asc(recipeIngredient.position))
		.all();
	const tags = db
		.select({ name: tag.name })
		.from(recipeTag)
		.innerJoin(tag, eq(tag.id, recipeTag.tagId))
		.where(eq(recipeTag.recipeId, id))
		.all()
		.map((t) => t.name)
		.sort((a, b) => a.localeCompare(b, 'de'));
	const ratings = db
		.select({
			personId: person.id,
			name: person.name,
			kuerzel: person.kuerzel,
			farbe: person.farbe,
			rating: recipeRating.rating
		})
		.from(recipeRating)
		.innerJoin(person, eq(person.id, recipeRating.personId))
		.where(eq(recipeRating.recipeId, id))
		.orderBy(asc(person.name))
		.all()
		.filter((r): r is RecipeRatingView => isRating(r.rating));
	return { ...r, ingredients, tags, ratings };
}

function isRating(value: string): value is Rating {
	return (RATINGS as readonly string[]).includes(value);
}

/** Zuletzt gekocht je Rezept (letzter Plan-Tag bis einschließlich `today`). */
export function lastCookedByRecipe(db: Db, today: string): Map<string, string> {
	return new Map(
		db
			.select({ recipeId: mealPlanEntry.recipeId, date: max(mealPlanEntry.date) })
			.from(mealPlanEntry)
			.where(and(isNotNull(mealPlanEntry.recipeId), lte(mealPlanEntry.date, today)))
			.groupBy(mealPlanEntry.recipeId)
			.all()
			.map((r) => [r.recipeId!, r.date!])
	);
}

/** Alle Rezepte mit Tags, Zutatennamen und Bewertungen, alphabetisch. */
export function listRecipes(db: Db, personId: string | null, today: string): RecipeSummary[] {
	const tags = tagsByRecipe(db);
	const ingredients = new Map<string, string[]>();
	for (const i of db
		.select({ recipeId: recipeIngredient.recipeId, name: recipeIngredient.name })
		.from(recipeIngredient)
		.orderBy(asc(recipeIngredient.position))
		.all()) {
		const list = ingredients.get(i.recipeId) ?? [];
		list.push(i.name);
		ingredients.set(i.recipeId, list);
	}
	const counts = new Map<string, Record<Rating, number>>();
	const mine = new Map<string, Rating>();
	for (const r of db.select().from(recipeRating).all()) {
		if (!isRating(r.rating)) continue;
		const c = counts.get(r.recipeId) ?? { gern: 0, geht: 0, nicht: 0 };
		c[r.rating]++;
		counts.set(r.recipeId, c);
		if (r.personId === personId) mine.set(r.recipeId, r.rating);
	}
	const cooked = lastCookedByRecipe(db, today);
	return db
		.select({ id: recipe.id, title: recipe.title })
		.from(recipe)
		.orderBy(asc(recipe.titleKey))
		.all()
		.map((r) => ({
			id: r.id,
			title: r.title,
			tags: tags.get(r.id) ?? [],
			ingredientNames: ingredients.get(r.id) ?? [],
			ratingCounts: counts.get(r.id) ?? { gern: 0, geht: 0, nicht: 0 },
			myRating: mine.get(r.id) ?? null,
			lastCooked: cooked.get(r.id) ?? null
		}))
		.sort((a, b) => a.title.localeCompare(b.title, 'de'));
}

// ---------------------------------------------------------------------------
// Bewertungen
// ---------------------------------------------------------------------------

/** Setzt die eigene Bewertung; `null` nimmt sie zurück. */
export function setRating(
	db: Db,
	recipeId: string,
	personId: string,
	rating: Rating | null
): boolean {
	const r = getRecipe(db, recipeId);
	if (!r) return false;
	const where = and(eq(recipeRating.recipeId, recipeId), eq(recipeRating.personId, personId));
	db.transaction((tx) => {
		if (rating === null) {
			tx.delete(recipeRating).where(where).run();
			unlogRating(tx, recipeId, personId);
			return;
		}
		const now = new Date();
		tx.insert(recipeRating)
			.values({ recipeId, personId, rating, ratedAt: now })
			.onConflictDoUpdate({
				target: [recipeRating.recipeId, recipeRating.personId],
				set: { rating, ratedAt: now }
			})
			.run();
		logRating(tx, recipeId, r.title, personId, now);
	});
	return true;
}

/**
 * Bewertung am Familiengerät (Issue #68): Das Gerät zeigt keine „eigene“ Bewertung an,
 * deshalb schickt es immer die angetippte Stufe. Hat die gewählte Person genau diese
 * schon, wird sie zurückgenommen – wie das erneute Antippen am Handy.
 */
export function toggleRating(db: Db, recipeId: string, personId: string, rating: Rating): boolean {
	const current = db
		.select({ rating: recipeRating.rating })
		.from(recipeRating)
		.where(and(eq(recipeRating.recipeId, recipeId), eq(recipeRating.personId, personId)))
		.get()?.rating;
	return setRating(db, recipeId, personId, current === rating ? null : rating);
}

/** Punkte je Rezept: gern wieder +1, geht so 0, nicht wieder −1 (Summe aller Personen). */
export function ratingScores(db: Db): Map<string, number> {
	const scores = new Map<string, number>();
	for (const r of db.select().from(recipeRating).all()) {
		const delta = r.rating === 'gern' ? 1 : r.rating === 'nicht' ? -1 : 0;
		scores.set(r.recipeId, (scores.get(r.recipeId) ?? 0) + delta);
	}
	return scores;
}
