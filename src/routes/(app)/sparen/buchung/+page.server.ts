import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { todayInBerlin } from '#lib/dates.ts';
import {
	addEntry,
	listAccounts,
	listEntries,
	listRules,
	parseEntryForm
} from '#lib/server/savings/index.ts';
import { accountView } from '#lib/savings/ledger.ts';
import { accountHref, holderFromQuery, notify, requireEditor } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Neue Buchung für ein Sparkonto (nur Eltern): Einzahlung, Entnahme, Sparrate aussetzen. */
export const load: PageServerLoad = ({ locals, url, depends }) => {
	requireEditor(locals);
	depends('live:savings');
	const holder = holderFromQuery(listAccounts(db), url);
	const today = todayInBerlin();
	const view = accountView(
		listRules(db, holder.accountId),
		listEntries(db, holder.accountId),
		today
	);
	return {
		holder: { id: holder.id, name: holder.name },
		balance: view.balance,
		values: { kind: 'deposit', date: today, amount: '', note: '' },
		today
	};
};

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const me = requireEditor(locals);
		const holder = holderFromQuery(listAccounts(db), url);
		const { values, data, errors } = parseEntryForm(await request.formData());
		if (!data) return fail(400, { values, errors, error: null });
		const result = addEntry(db, holder.id, data, actingPersonId(locals), todayInBerlin());
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, accountHref(holder.id));
	}
};
