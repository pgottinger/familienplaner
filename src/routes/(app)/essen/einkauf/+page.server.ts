import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import { addNeedsToList, formDate, shoppingNeeds } from '#lib/server/meals/index.ts';
import { ensureDefaultList, formText, getList, pickStartList } from '#lib/server/shopping/index.ts';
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
	return {
		today,
		from,
		to,
		needs: shoppingNeeds(db, from, to),
		lists,
		defaultListId: pickStartList(lists, lastListId(cookies)) ?? lists[0]?.id ?? ''
	};
};

export const actions: Actions = {
	/** Ausgewählte Zutaten auf die gewählte Einkaufsliste setzen. */
	add: async ({ request, locals }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const from = formDate(form, 'from');
		const to = formDate(form, 'to');
		const listId = formText(form, 'listId');
		const list = getList(db, listId);
		if (!from || !to) return fail(400, { addError: 'Bitte einen Zeitraum wählen.' });
		if (!list) return fail(400, { addError: 'Diese Einkaufsliste gibt es nicht mehr.' });
		const picked = new Set(form.getAll('pick').map(String));
		// Neu berechnen statt Werte aus dem Formular zu übernehmen.
		const needs = shoppingNeeds(db, from, to).filter((n) => picked.has(n.key));
		if (needs.length === 0)
			return fail(400, { addError: 'Bitte mindestens eine Zutat auswählen.' });
		const { added, duplicates } = addNeedsToList(db, list.id, needs, me.id);
		publish({ topic: 'shopping', listId: list.id, personId: me.id });
		return { added, duplicates, listId: list.id, listName: list.name };
	}
};
