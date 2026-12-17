import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { publish } from '#lib/server/events.ts';
import { addNeedsToLists, formDate, shoppingNeeds } from '#lib/server/meals/index.ts';
import {
	ensureDefaultList,
	formText,
	listLists,
	moveItemToList,
	pickStartList
} from '#lib/server/shopping/index.ts';
import { daysBetween, isValidDate, todayInBerlin } from '#lib/server/todos/index.ts';
import { addDays } from '#lib/meals/format.ts';
import { lastListId } from '../../einkauf/shared.server.ts';
import { requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Standard: heute und die nächsten 6 Tage. */
const DEFAULT_DAYS = 7;
/** Längster wählbarer Zeitraum. */
const MAX_DAYS = 62;

/** Zeitraum aus ?von=&bis= (gültig, von ≤ bis, höchstens 62 Tage). */
function parseRange(von: string | null, bis: string | null, today: string) {
	const from = von && isValidDate(von) ? von : today;
	let to = bis && isValidDate(bis) ? bis : addDays(from, DEFAULT_DAYS - 1);
	if (to < from) to = from;
	if (daysBetween(from, to) >= MAX_DAYS) to = addDays(from, MAX_DAYS - 1);
	return { from, to };
}

export const load: PageServerLoad = ({ url, cookies, depends }) => {
	depends('live:meals');
	depends('live:shopping');
	const today = todayInBerlin();
	const { from, to } = parseRange(url.searchParams.get('von'), url.searchParams.get('bis'), today);
	const lists = ensureDefaultList(db).lists.map((l) => ({ id: l.id, name: l.name }));
	const defaultListId = pickStartList(lists, lastListId(cookies)) ?? lists[0]?.id ?? '';
	return {
		today,
		from,
		to,
		// Ziel-Liste je Zutat: gemerktes Geschäft, sonst die zuletzt benutzte Liste.
		needs: shoppingNeeds(db, from, to).map((n) => ({
			...n,
			known: n.listId !== null,
			listId: n.listId ?? defaultListId
		})),
		lists,
		defaultListId
	};
};

export const actions: Actions = {
	/**
	 * Ausgewählte Zutaten eintragen – jede auf ihre Liste (Feld `list:<Schlüssel>`,
	 * sonst die Standardliste).
	 */
	add: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const from = formDate(form, 'from');
		const to = formDate(form, 'to');
		if (!from || !to) return fail(400, { addError: 'Bitte einen Zeitraum wählen.' });
		const lists = new Map(listLists(db).map((l) => [l.id, l.name]));
		const fallback = formText(form, 'defaultListId');
		const picked = new Set(form.getAll('pick').map(String));
		// Neu berechnen statt Mengen aus dem Formular zu übernehmen.
		const items = [];
		for (const need of shoppingNeeds(db, from, to)) {
			if (!picked.has(need.key)) continue;
			const listId = formText(form, `list:${need.key}`) || fallback;
			if (!lists.has(listId)) {
				return fail(400, { addError: 'Eine gewählte Einkaufsliste gibt es nicht mehr.' });
			}
			items.push({ need, listId });
		}
		if (items.length === 0) {
			return fail(400, { addError: 'Bitte mindestens eine Zutat auswählen.' });
		}
		const results = addNeedsToLists(db, items, actingPersonId(locals));
		for (const r of results) publish({ topic: 'shopping', listId: r.listId, personId: me.id });
		return { results: results.map((r) => ({ ...r, listName: lists.get(r.listId) ?? '' })) };
	},
	/** Schon eingetragene Zutat auf eine andere Liste verschieben (Korrektur). */
	move: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const itemId = formText(form, 'itemId');
		const from = formText(form, 'fromListId');
		const to = formText(form, 'toListId');
		const lists = new Map(listLists(db).map((l) => [l.id, l.name]));
		if (!lists.has(to)) return fail(400, { moveError: 'Diese Einkaufsliste gibt es nicht mehr.' });
		if (moveItemToList(db, from, itemId, to)) {
			publish({ topic: 'shopping', listId: from, personId: me.id });
			publish({ topic: 'shopping', listId: to, personId: me.id });
		}
		return { moved: lists.get(to) };
	}
};
