import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { todayInBerlin } from '#lib/dates.ts';
import {
	childrenWithoutAccount,
	deleteEntry,
	isUuid,
	listAccounts,
	listEntries,
	listRules,
	restoreEntry
} from '#lib/server/savings/index.ts';
import { accountView, forecast, ruleFor } from '#lib/savings/ledger.ts';
import { parseTrialRate } from '#lib/savings/format.ts';
import { canEdit, chooseHolder, notify, requireEditor, requirePerson } from './shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Buchungen im Kontoauszug, bis „Alle Buchungen“ getippt wird. */
const STATEMENT_ROWS = 8;

/** Sparkonto eines Kindes (Issue #157): Stand, Nächstes, Prognose, Zinsen erklärt, Kontoauszug. */
export const load: PageServerLoad = ({ locals, url, cookies, depends }) => {
	depends('live:savings');
	requirePerson(locals);
	const editor = canEdit(locals);
	const holders = listAccounts(db);
	const holder = chooseHolder(holders, url, cookies, locals);
	const missing = editor ? childrenWithoutAccount(db) : [];
	const today = todayInBerlin();
	if (!holder) return { holders, holder, missing, editor, today, account: null };

	const rules = listRules(db, holder.accountId);
	const entries = listEntries(db, holder.accountId);
	const view = accountView(rules, entries, today);
	const trialRate = parseTrialRate(url.searchParams.get('rate'));
	const all = url.searchParams.has('alle');
	return {
		holders,
		holder,
		missing,
		editor,
		today,
		account: {
			self: !locals.device && holder.id === locals.person?.id,
			rule: ruleFor(rules, today.slice(0, 7)) ?? rules.at(-1) ?? null,
			balance: view.balance,
			paid: view.paid,
			interest: view.interest,
			nextInterest: view.nextInterest,
			nextRate: view.nextRate,
			skips: view.skips,
			statement: all ? view.statement : view.statement.slice(0, STATEMENT_ROWS),
			statementCount: view.statement.length,
			all,
			trialRate,
			forecast: forecast(rules, entries, today, trialRate)
		}
	};
};

export const actions: Actions = {
	/** Buchung der Eltern löschen: sofort, mit „Rückgängig“. */
	deleteEntry: async ({ request, locals }) => {
		const me = requireEditor(locals);
		const form = await request.formData();
		const personId = formString(form, 'person');
		const id = formString(form, 'id');
		const deleted = isUuid(personId) && isUuid(id) ? deleteEntry(db, personId, id) : undefined;
		if (!deleted) return fail(404, { entryError: 'Die Buchung fehlt.' });
		notify(me);
		return { deletedEntry: deleted };
	},

	restoreEntry: async ({ request, locals }) => {
		const me = requireEditor(locals);
		const result = restoreEntry(
			db,
			await request.formData(),
			actingPersonId(locals),
			todayInBerlin()
		);
		if (!result.ok) return fail(400, { entryError: result.error });
		notify(me);
		return { restored: true };
	}
};
