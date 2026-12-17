import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import {
	clearEntry,
	formDate,
	getEntry,
	getRecipe,
	getRecipeDetail,
	listPlan,
	listTags,
	moveEntry,
	PLAN_DAYS,
	planRandom,
	restoreEntry,
	setRating
} from '#lib/server/meals/index.ts';
import { daysBetween, todayInBerlin } from '#lib/server/todos/index.ts';
import { addDays } from '#lib/meals/format.ts';
import { weekdayMon } from '#lib/calendar/month-view.ts';
import { parseRating } from '#lib/meals/ratings.ts';
import { formText } from '#lib/server/shopping/index.ts';
import { count } from 'drizzle-orm';
import { recipe } from '#lib/server/db/schema.ts';
import { notify, requirePerson } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Gestriges Gericht, falls die angemeldete Person es noch nicht bewertet hat. */
function unratedYesterday(personId: string | undefined, today: string) {
	if (!personId) return null;
	const date = addDays(today, -1);
	const entry = getEntry(db, date);
	if (!entry?.recipeId) return null;
	const r = getRecipeDetail(db, entry.recipeId);
	if (!r || r.ratings.some((x) => x.personId === personId)) return null;
	return { recipeId: r.id, title: r.title, date };
}

export const load: PageServerLoad = ({ locals, depends }) => {
	depends('live:meals');
	const today = todayInBerlin();
	// Wochenraster (breite Bildschirme): volle Wochen Mo–So rund um die 14 Tage.
	const weekStart = addDays(today, -weekdayMon(today));
	const lastDay = addDays(today, PLAN_DAYS - 1);
	const weekEnd = addDays(lastDay, 6 - weekdayMon(lastDay));
	return {
		today,
		days: listPlan(db, today, PLAN_DAYS),
		weekDays: listPlan(db, weekStart, daysBetween(weekStart, weekEnd) + 1),
		tags: listTags(db),
		recipeCount: db.select({ n: count() }).from(recipe).get()?.n ?? 0,
		yesterday: unratedYesterday(locals.person?.id, today)
	};
};

/** Gewählte Tags des Zufallsfilters. */
const formTags = (form: FormData) =>
	form.getAll('tag').filter((t): t is string => typeof t === 'string' && t.length > 0);

export const actions: Actions = {
	/** Würfel an einem Tag: ein zufälliges Gericht (mit Tag-Filter). */
	random: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const date = formDate(form, 'date');
		const tags = formTags(form);
		if (!date) return fail(400, { tags, randomMessage: 'Unbekannter Tag.' });
		const n = planRandom(db, [date], tags, actingPersonId(locals));
		if (n === 0) {
			return fail(400, { tags, randomMessage: 'Kein passendes Rezept gefunden.' });
		}
		notify(me);
		return { tags, randomDate: date };
	},
	/** Alle freien Tage der nächsten 14 Tage zufällig füllen. */
	fill: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const tags = formTags(await request.formData());
		const today = todayInBerlin();
		const free = listPlan(db, today, PLAN_DAYS)
			.filter((d) => !d.title)
			.map((d) => d.date);
		if (free.length === 0) return { tags, randomMessage: 'Alle Tage sind schon verplant.' };
		const n = planRandom(db, free, tags, actingPersonId(locals));
		if (n === 0) return fail(400, { tags, randomMessage: 'Kein passendes Rezept gefunden.' });
		notify(me);
		return { tags, randomMessage: n === 1 ? '1 Tag gefüllt.' : `${n} Tage gefüllt.` };
	},
	/** Ziehen und Ablegen: Eintrag auf einen anderen Tag, die Tage dazwischen rücken nach. */
	move: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const from = formDate(form, 'from');
		const to = formDate(form, 'to');
		if (!from || !to) return fail(400, { moveError: 'Unbekannter Tag.' });
		if (!moveEntry(db, from, to, actingPersonId(locals))) {
			return fail(409, { moveError: 'An diesem Tag ist nichts mehr geplant.' });
		}
		notify(me);
		return { moved: to };
	},
	/** Gericht bzw. Freitext von einem Tag entfernen. */
	clear: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const date = formDate(await request.formData(), 'date');
		if (!date) return fail(400, { moveError: 'Unbekannter Tag.' });
		const entry = getEntry(db, date);
		if (!entry) return { cleared: null };
		clearEntry(db, date);
		notify(me);
		// Für „Rückgängig“ (auch nach „Leeren“ auf der Tagesseite, die hierher sendet).
		const title = entry.recipeId
			? (getRecipe(db, entry.recipeId)?.title ?? '')
			: (entry.text ?? '');
		return { cleared: { date, recipeId: entry.recipeId, text: entry.text, title } };
	},
	/** „Rückgängig“ nach dem Entfernen – nur, wenn der Tag noch frei ist. */
	restore: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const date = formDate(form, 'date');
		const recipeId = formText(form, 'recipeId');
		const text = formText(form, 'text');
		if (!date || (!recipeId && !text)) return fail(400, { moveError: 'Unbekannter Tag.' });
		const value = recipeId ? { recipeId } : { text };
		if (!restoreEntry(db, date, value, actingPersonId(locals))) {
			return fail(409, { moveError: 'An diesem Tag ist inzwischen etwas anderes geplant.' });
		}
		notify(me);
		return { restored: date };
	},
	rate: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const recipeId = formText(form, 'recipeId');
		if (!setRating(db, recipeId, me.id, parseRating(form.get('rating')))) {
			error(404, 'Rezept nicht gefunden.');
		}
		notify(me);
		return { rated: true };
	}
};
