import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { db } from '#lib/server/db/index.ts';
import {
	amountInput,
	formText,
	parseAmount,
	parsePeriod,
	recentTrips,
	setTripAmount,
	shoppingStats,
	spendingStats,
	STATS_PERIODS
} from '#lib/server/shopping/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { notify, requirePerson } from '../../einkauf/shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, depends }) => {
	depends('live:shopping');
	const period = parsePeriod(url.searchParams.get('zeitraum'));
	const trips = recentTrips(db, 10);
	// Betrag eines Einkaufs bearbeiten ohne JavaScript: ?betrag=<id> öffnet das Feld in der Zeile.
	const editId = url.searchParams.get('betrag');
	return {
		period,
		periods: STATS_PERIODS.map((p) => ({ key: p.key, label: p.label })),
		stats: shoppingStats(db, period),
		spending: spendingStats(db, period, todayInBerlin()),
		trips: trips.map((t) => ({ ...t, amountInput: amountInput(t.amountCents) })),
		editId: trips.some((t) => t.id === editId) ? editId : null
	};
};

export const actions: Actions = {
	amount: async ({ request, locals, url }) => {
		const me = requirePerson(locals);
		const form = await request.formData();
		const id = formText(form, 'id');
		const raw = formText(form, 'amount');
		const cents = parseAmount(raw);
		if (cents === undefined) {
			return fail(400, {
				amount: { id, value: raw, error: 'Bitte einen Betrag wie 42,50 angeben.' }
			});
		}
		if (!setTripAmount(db, id, cents))
			return fail(404, { amount: { id, value: raw, error: 'Diesen Einkauf gibt es nicht mehr.' } });
		notify(me);
		// Zurück ohne ?betrag, Zeitraum behalten
		const period = url.searchParams.get('zeitraum');
		redirect(303, `${resolve('/(app)/statistik/einkauf')}${period ? `?zeitraum=${period}` : ''}`);
	}
};
