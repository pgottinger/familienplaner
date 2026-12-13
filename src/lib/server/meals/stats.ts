/**
 * Essensstatistik (Issue #28) aus dem Essensplan (vergangene Tage bis heute) und den
 * Bewertungen: was am häufigsten auf den Tisch kam, was neu ausprobiert wurde, welche
 * Lieblingsgerichte lange nicht dran waren und wer wie bewertet.
 */
import { asc, eq, lte } from 'drizzle-orm';
import { mealPlanEntry, person, recipe, recipeRating, recipeTag, tag } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { RATINGS, type Rating } from '../../meals/ratings.ts';
import {
	dayNumber,
	periodDays,
	spanDays,
	spanStart,
	type StatsPeriodKey
} from '../stats/common.ts';

export interface CookedRecipe {
	id: string;
	title: string;
	count: number;
	lastDate: string;
}

export interface MealStats {
	/** Betrachtete Tage (Zeitraum, aber nicht vor dem ersten Plan-Eintrag). */
	days: number;
	/** Tage mit einem Eintrag im Plan. */
	plannedDays: number;
	/** Davon mit Rezept (Rest: Freitext wie „Reste“). */
	recipeDays: number;
	distinctRecipes: number;
	topRecipes: CookedRecipe[];
	/** Häufigste Freitext-Einträge („Reste“, „Essen gehen“). */
	topTexts: { text: string; count: number }[];
	/** Im Zeitraum zum ersten Mal überhaupt im Plan. */
	newRecipes: { id: string; title: string; date: string }[];
	/** Planungstage je Tag (Rezepte mit Tag). */
	byTag: { name: string; count: number }[];
	/** Gern gegessen (Bewertungssumme > 0), aber am längsten nicht im Plan – unabhängig vom Zeitraum. */
	missed: { id: string; title: string; lastDate: string | null; daysAgo: number | null }[];
	/** Bewertungen je Person (gesamt). */
	ratingsByPerson: {
		id: string;
		name: string;
		farbe: string;
		kuerzel: string;
		counts: Record<Rating, number>;
		total: number;
	}[];
	/** Rezepte insgesamt und davon unbewertet. */
	recipeCount: number;
	unratedCount: number;
	firstPlanDate: string | null;
}

interface PlanRow {
	date: string;
	recipeId: string | null;
	text: string | null;
}

interface Input {
	/** Alle Plan-Einträge bis heute (aufsteigend). */
	plan: PlanRow[];
	recipes: { id: string; title: string }[];
	ratings: { recipeId: string; personId: string; rating: string }[];
	recipeTags: { recipeId: string; name: string }[];
	persons: { id: string; name: string; farbe: string; kuerzel: string }[];
}

/** Reine Auswertung (testbar ohne DB). */
export function computeMealStats(
	input: Input,
	days: number | null,
	today: string,
	limit = 5
): MealStats {
	const plan = input.plan.filter((p) => p.date <= today);
	const firstPlanDate = plan[0]?.date ?? null;
	const span = spanDays(days, firstPlanDate, today);
	const from = spanStart(span, today);
	const inSpan = plan.filter((p) => p.date >= from);
	const title = new Map(input.recipes.map((r) => [r.id, r.title]));

	const cooked = new Map<string, CookedRecipe>();
	const texts = new Map<string, { text: string; count: number }>();
	for (const p of inSpan) {
		if (p.recipeId && title.has(p.recipeId)) {
			const c = cooked.get(p.recipeId) ?? {
				id: p.recipeId,
				title: title.get(p.recipeId)!,
				count: 0,
				lastDate: p.date
			};
			c.count++;
			if (p.date > c.lastDate) c.lastDate = p.date;
			cooked.set(p.recipeId, c);
		} else if (p.text?.trim()) {
			const key = p.text.trim().toLocaleLowerCase('de');
			const t = texts.get(key) ?? { text: p.text.trim(), count: 0 };
			t.count++;
			texts.set(key, t);
		}
	}

	// Erstes und letztes Mal je Rezept über den ganzen Plan
	const firstDate = new Map<string, string>();
	const lastDate = new Map<string, string>();
	for (const p of plan) {
		if (!p.recipeId) continue;
		if (!firstDate.has(p.recipeId)) firstDate.set(p.recipeId, p.date);
		lastDate.set(p.recipeId, p.date);
	}
	const newRecipes = [...firstDate]
		.filter(([id, d]) => d >= from && title.has(id))
		.map(([id, date]) => ({ id, title: title.get(id)!, date }))
		.sort((a, b) => b.date.localeCompare(a.date));

	const tagsOf = new Map<string, string[]>();
	for (const t of input.recipeTags) {
		tagsOf.set(t.recipeId, [...(tagsOf.get(t.recipeId) ?? []), t.name]);
	}
	const tagCounts = new Map<string, number>();
	for (const p of inSpan) {
		for (const name of (p.recipeId && tagsOf.get(p.recipeId)) || []) {
			tagCounts.set(name, (tagCounts.get(name) ?? 0) + 1);
		}
	}

	const score = new Map<string, number>();
	for (const r of input.ratings) {
		const delta = r.rating === 'gern' ? 1 : r.rating === 'nicht' ? -1 : 0;
		score.set(r.recipeId, (score.get(r.recipeId) ?? 0) + delta);
	}
	const missed = input.recipes
		.filter((r) => (score.get(r.id) ?? 0) > 0)
		.map((r) => {
			const last = lastDate.get(r.id) ?? null;
			return {
				id: r.id,
				title: r.title,
				lastDate: last,
				daysAgo: last ? dayNumber(today) - dayNumber(last) : null
			};
		})
		// Nie gekocht zuerst, dann am längsten her
		.sort((a, b) => (a.lastDate ?? '').localeCompare(b.lastDate ?? ''))
		.filter((r) => r.daysAgo === null || r.daysAgo >= 14)
		.slice(0, limit);

	const ratingsByPerson = input.persons
		.map((p) => {
			const counts = Object.fromEntries(RATINGS.map((r) => [r, 0])) as Record<Rating, number>;
			for (const r of input.ratings) {
				if (r.personId === p.id && r.rating in counts) counts[r.rating as Rating]++;
			}
			return { ...p, counts, total: RATINGS.reduce((n, r) => n + counts[r], 0) };
		})
		.filter((p) => p.total > 0)
		.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'de'));

	const rated = new Set(input.ratings.map((r) => r.recipeId));

	return {
		days: span,
		plannedDays: inSpan.length,
		recipeDays: inSpan.filter((p) => p.recipeId && title.has(p.recipeId)).length,
		distinctRecipes: cooked.size,
		topRecipes: [...cooked.values()]
			.sort(
				(a, b) =>
					b.count - a.count ||
					b.lastDate.localeCompare(a.lastDate) ||
					a.title.localeCompare(b.title, 'de')
			)
			.slice(0, limit * 2),
		topTexts: [...texts.values()].sort((a, b) => b.count - a.count).slice(0, limit),
		newRecipes,
		byTag: [...tagCounts]
			.map(([name, count]) => ({ name, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de')),
		missed,
		ratingsByPerson,
		recipeCount: input.recipes.length,
		unratedCount: input.recipes.filter((r) => !rated.has(r.id)).length,
		firstPlanDate
	};
}

export function mealStats(db: Db, period: StatsPeriodKey, today: string): MealStats {
	const plan = db
		.select({
			date: mealPlanEntry.date,
			recipeId: mealPlanEntry.recipeId,
			text: mealPlanEntry.text
		})
		.from(mealPlanEntry)
		.where(lte(mealPlanEntry.date, today))
		.orderBy(asc(mealPlanEntry.date))
		.all();
	return computeMealStats(
		{
			plan,
			recipes: db.select({ id: recipe.id, title: recipe.title }).from(recipe).all(),
			ratings: db
				.select({
					recipeId: recipeRating.recipeId,
					personId: recipeRating.personId,
					rating: recipeRating.rating
				})
				.from(recipeRating)
				.all(),
			recipeTags: db
				.select({ recipeId: recipeTag.recipeId, name: tag.name })
				.from(recipeTag)
				.innerJoin(tag, eq(tag.id, recipeTag.tagId))
				.all(),
			persons: db
				.select({ id: person.id, name: person.name, farbe: person.farbe, kuerzel: person.kuerzel })
				.from(person)
				.orderBy(asc(person.createdAt))
				.all()
		},
		periodDays(period),
		today
	);
}
