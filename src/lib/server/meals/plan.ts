import { and, asc, count, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import {
	article,
	mealPlanEntry,
	person,
	recipe,
	recipeIngredient,
	recipeTag,
	tag
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { addDays } from '../../calendar/month-view.ts';
import type { PlannedIngredient } from '../../meals/ingredients.ts';
import { cleanText, nameKey } from '../shopping/text.ts';
import { daysBetween } from '../todos/dates.ts';
import { getRecipe, getRecipeDetail, ratingScores, type RecipeRatingView } from './recipes.ts';

/** Der Plan zeigt heute und die folgenden Tage. */
export const PLAN_DAYS = 14;
/** Zufallsauswahl meidet Rezepte, die so viele Tage vorher oder nachher geplant sind. */
export const RANDOM_GAP_DAYS = 14;

export interface PlanDay {
	date: string;
	recipeId: string | null;
	/** Rezepttitel bzw. Freitext; null = nichts geplant. */
	title: string | null;
	/** true = Freitext ohne Rezept. */
	isText: boolean;
	tags: string[];
}

/** Alle Tage von `from` bis `to` (inklusive). */
export function dateRange(from: string, to: string): string[] {
	const days: string[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
	return days;
}

/** Plan-Tage `from` … `from + days − 1`, leere Tage inklusive. */
export function listPlan(db: Db, from: string, days = PLAN_DAYS): PlanDay[] {
	const to = addDays(from, days - 1);
	const entries = db
		.select({
			date: mealPlanEntry.date,
			recipeId: mealPlanEntry.recipeId,
			text: mealPlanEntry.text,
			title: recipe.title
		})
		.from(mealPlanEntry)
		.leftJoin(recipe, eq(recipe.id, mealPlanEntry.recipeId))
		.where(and(gte(mealPlanEntry.date, from), lte(mealPlanEntry.date, to)))
		.all();
	const ids = entries.map((e) => e.recipeId).filter((id): id is string => !!id);
	const tags = new Map<string, string[]>();
	if (ids.length) {
		for (const r of db
			.select({ recipeId: recipeTag.recipeId, name: tag.name })
			.from(recipeTag)
			.innerJoin(tag, eq(tag.id, recipeTag.tagId))
			.where(inArray(recipeTag.recipeId, ids))
			.all()) {
			tags.set(r.recipeId, [...(tags.get(r.recipeId) ?? []), r.name]);
		}
	}
	const byDate = new Map(entries.map((e) => [e.date, e]));
	return dateRange(from, to).map((date) => {
		const e = byDate.get(date);
		const title = e?.title ?? e?.text ?? null;
		return {
			date,
			recipeId: e?.recipeId ?? null,
			title,
			isText: !!e && !e.recipeId && !!e.text,
			tags: e?.recipeId ? (tags.get(e.recipeId) ?? []).sort((a, b) => a.localeCompare(b, 'de')) : []
		};
	});
}

export function getEntry(db: Db, date: string) {
	return db.select().from(mealPlanEntry).where(eq(mealPlanEntry.date, date)).get();
}

export interface YesterdayToRate {
	recipeId: string;
	title: string;
	date: string;
	/** Bisherige Bewertungen (wer wie). */
	ratings: RecipeRatingView[];
}

/**
 * „Wie war gestern …?“ auf dem Essensplan: das gestrige Gericht, solange es noch zu
 * bewerten ist – für eine Person, bis sie selbst bewertet hat; am Familiengerät
 * (`personId` null, dort ist nichts „meins“), bis alle Personen bewertet haben.
 */
export function yesterdayToRate(
	db: Db,
	today: string,
	personId: string | null
): YesterdayToRate | null {
	const date = addDays(today, -1);
	const entry = getEntry(db, date);
	if (!entry?.recipeId) return null;
	const r = getRecipeDetail(db, entry.recipeId);
	if (!r) return null;
	const done = personId
		? r.ratings.some((x) => x.personId === personId)
		: r.ratings.length >= (db.select({ n: count() }).from(person).get()?.n ?? 0);
	if (done) return null;
	return { recipeId: r.id, title: r.title, date, ratings: r.ratings };
}

/** Setzt ein Rezept oder einen Freitext für einen Tag (ersetzt Vorhandenes). */
export function setEntry(
	db: Db,
	date: string,
	value: { recipeId: string } | { text: string },
	personId: string | null
): boolean {
	const fields =
		'recipeId' in value
			? { recipeId: value.recipeId, text: null }
			: { recipeId: null, text: cleanText(value.text) };
	if ('recipeId' in value && !getRecipe(db, value.recipeId)) return false;
	db.insert(mealPlanEntry)
		.values({ date, ...fields, updatedBy: personId, updatedAt: new Date() })
		.onConflictDoUpdate({
			target: mealPlanEntry.date,
			set: { ...fields, updatedBy: personId, updatedAt: new Date() }
		})
		.run();
	return true;
}

export function clearEntry(db: Db, date: string): void {
	db.delete(mealPlanEntry).where(eq(mealPlanEntry.date, date)).run();
}

/**
 * „Rückgängig“ nach dem Entfernen: trägt das Gericht wieder ein, aber nur, wenn
 * der Tag inzwischen noch frei ist. Gibt false zurück, wenn nicht.
 */
export function restoreEntry(
	db: Db,
	date: string,
	value: { recipeId: string } | { text: string },
	personId: string | null
): boolean {
	if (getEntry(db, date)) return false;
	return setEntry(db, date, value, personId);
}

/**
 * Verschiebt den Eintrag von `from` auf `to` wie beim Sortieren einer Liste:
 * Die Tage dazwischen (samt `to`) rücken um einen Tag in Richtung `from` nach,
 * leere Tage eingeschlossen. Gibt false zurück, wenn an `from` nichts geplant ist.
 */
export function moveEntry(db: Db, from: string, to: string, personId: string | null): boolean {
	if (from === to) return !!getEntry(db, from);
	return db.transaction((tx) => {
		if (!getEntry(tx, from)) return false;
		const [first, last] = from < to ? [from, to] : [to, from];
		const entries = tx
			.select()
			.from(mealPlanEntry)
			.where(and(gte(mealPlanEntry.date, first), lte(mealPlanEntry.date, last)))
			.all();
		const step = from < to ? -1 : 1;
		const now = new Date();
		tx.delete(mealPlanEntry)
			.where(and(gte(mealPlanEntry.date, first), lte(mealPlanEntry.date, last)))
			.run();
		for (const e of entries) {
			tx.insert(mealPlanEntry)
				.values({
					date: e.date === from ? to : addDays(e.date, step),
					recipeId: e.recipeId,
					text: e.text,
					updatedBy: personId,
					updatedAt: now
				})
				.run();
		}
		return true;
	});
}

// ---------------------------------------------------------------------------
// Zufallsauswahl
// ---------------------------------------------------------------------------

/** Rezepte, die alle `tags` haben (leer = alle), ohne „unterm Strich nicht wieder“. */
function candidates(db: Db, tags: string[]): { id: string; weight: number }[] {
	const scores = ratingScores(db);
	let ids = db
		.select({ id: recipe.id })
		.from(recipe)
		.all()
		.map((r) => r.id);
	const wanted = [...new Set(tags.map(nameKey))];
	if (wanted.length) {
		const tagIds = db
			.select({ id: tag.id })
			.from(tag)
			.where(inArray(tag.nameKey, wanted))
			.all()
			.map((t) => t.id);
		if (tagIds.length < wanted.length) return [];
		const counts = new Map<string, number>();
		for (const r of db
			.select({ recipeId: recipeTag.recipeId })
			.from(recipeTag)
			.where(inArray(recipeTag.tagId, tagIds))
			.all()) {
			counts.set(r.recipeId, (counts.get(r.recipeId) ?? 0) + 1);
		}
		ids = ids.filter((id) => counts.get(id) === tagIds.length);
	}
	return (
		ids
			.map((id) => ({ id, score: scores.get(id) ?? 0 }))
			.filter((r) => r.score >= 0)
			// Beliebte Gerichte (mehr „gern wieder“) kommen doppelt so oft dran.
			.map((r) => ({ id: r.id, weight: r.score > 0 ? 2 : 1 }))
	);
}

/**
 * Abstand in Tagen zum nächstgelegenen geplanten Termin je Rezept (±14 Tage um
 * `date`), ohne die Tage in `pendingDates` (werden gerade neu belegt).
 */
function distances(db: Db, date: string, pendingDates: Set<string>): Map<string, number> {
	const result = new Map<string, number>();
	for (const r of db
		.select({ id: mealPlanEntry.recipeId, date: mealPlanEntry.date })
		.from(mealPlanEntry)
		.where(
			and(
				isNotNull(mealPlanEntry.recipeId),
				gte(mealPlanEntry.date, addDays(date, -RANDOM_GAP_DAYS)),
				lte(mealPlanEntry.date, addDays(date, RANDOM_GAP_DAYS))
			)
		)
		.all()) {
		if (pendingDates.has(r.date)) continue;
		const d = Math.abs(daysBetween(date, r.date));
		result.set(r.id!, Math.min(result.get(r.id!) ?? Infinity, d));
	}
	return result;
}

function weightedPick(pool: { id: string; weight: number }[], random: () => number): string | null {
	const total = pool.reduce((s, r) => s + r.weight, 0);
	if (!total) return null;
	let x = random() * total;
	for (const r of pool) {
		x -= r.weight;
		if (x < 0) return r.id;
	}
	return pool[pool.length - 1].id;
}

/**
 * Wählt für die angegebenen Tage zufällig Rezepte aus und trägt sie ein
 * (vorhandene Einträge an diesen Tagen werden ersetzt). Gemieden werden Rezepte,
 * die ±14 Tage um den Tag geplant sind. Reicht die Auswahl nicht, kommt das
 * Rezept dran, dessen nächster geplanter Termin am weitesten entfernt ist – so
 * gibt es keine Wiederholung an aufeinanderfolgenden Tagen, solange es mehrere
 * passende Rezepte gibt. Gibt die Anzahl der belegten Tage zurück (0 = keine
 * passenden Rezepte).
 */
export function planRandom(
	db: Db,
	dates: string[],
	tags: string[],
	personId: string | null,
	random: () => number = Math.random
): number {
	return db.transaction((tx) => {
		const pool = candidates(tx, tags);
		if (!pool.length) return 0;
		const pending = new Set(dates);
		let filled = 0;
		for (const date of dates) {
			// Beim erneuten Würfeln nicht dasselbe Gericht noch einmal (wenn es Alternativen gibt).
			const current = getEntry(tx, date)?.recipeId ?? null;
			const options = pool.length > 1 ? pool.filter((r) => r.id !== current) : pool;
			const dist = distances(tx, date, pending);
			const fresh = options.filter((r) => !dist.has(r.id));
			let id = weightedPick(fresh, random);
			if (!id) {
				const best = Math.max(...options.map((r) => dist.get(r.id)!));
				id = weightedPick(
					options.filter((r) => dist.get(r.id) === best),
					random
				);
			}
			if (!id) continue;
			setEntry(tx, date, { recipeId: id }, personId);
			pending.delete(date);
			filled++;
		}
		return filled;
	});
}

// ---------------------------------------------------------------------------
// Zutaten für die Einkaufsliste
// ---------------------------------------------------------------------------

/**
 * Zutaten aller geplanten Rezepte zwischen `from` und `to`, nach Tag und
 * Reihenfolge. Name = Artikelname aus dem Katalog (so steht er dann auch auf
 * der Einkaufsliste), sonst wie im Rezept.
 */
export function plannedIngredients(db: Db, from: string, to: string): PlannedIngredient[] {
	return db
		.select({
			date: mealPlanEntry.date,
			recipeTitle: recipe.title,
			articleId: recipeIngredient.articleId,
			name: sql<string>`coalesce(${article.name}, ${recipeIngredient.name})`,
			amount: recipeIngredient.amount,
			unit: recipeIngredient.unit,
			note: recipeIngredient.note
		})
		.from(mealPlanEntry)
		.innerJoin(recipe, eq(recipe.id, mealPlanEntry.recipeId))
		.innerJoin(recipeIngredient, eq(recipeIngredient.recipeId, recipe.id))
		.leftJoin(article, eq(article.id, recipeIngredient.articleId))
		.where(and(gte(mealPlanEntry.date, from), lte(mealPlanEntry.date, to)))
		.orderBy(asc(mealPlanEntry.date), asc(recipeIngredient.position))
		.all();
}
