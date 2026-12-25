import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { formString } from '#lib/server/auth/persons.ts';
import { todayInBerlin } from '#lib/dates.ts';
import { euroInput } from '#lib/finance/money.ts';
import {
	accountOf,
	childrenWithoutAccount,
	deleteAccount,
	deleteRule,
	isUuid,
	listAccounts,
	listEntries,
	listRules,
	parseRuleForm,
	saveRule
} from '#lib/server/savings/index.ts';
import { formatPercent } from '#lib/savings/format.ts';
import { ruleFor } from '#lib/savings/ledger.ts';
import { suggestedMonth } from '#lib/savings/plan.ts';
import { accountHref, holderFromQuery, notify, requireEditor } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Kinder mit und ohne Sparkonto: hier wird das Sparkonto auch angelegt. */
function holders() {
	return [...listAccounts(db), ...childrenWithoutAccount(db)];
}

/** Sparplan eines Kindes (nur Eltern): Versionen ab Monat, neue Version, Konto löschen. */
export const load: PageServerLoad = ({ locals, url, depends }) => {
	requireEditor(locals);
	depends('live:savings');
	const holder = holderFromQuery(holders(), url);
	const account = accountOf(db, holder.id);
	const rules = account ? listRules(db, account.id) : [];
	const today = todayInBerlin();
	const current = ruleFor(rules, today.slice(0, 7)) ?? rules[0];
	return {
		holder: { id: holder.id, name: holder.name },
		hasAccount: !!account,
		rules,
		entries: account ? listEntries(db, account.id) : [],
		today,
		values: {
			fromMonth: suggestedMonth(!!account, today),
			rate: euroInput(current?.rateCents ?? 500),
			interest: formatPercent(current?.interestBp ?? 300).replace(' %', ''),
			interval: current?.interval ?? 'quarterly'
		}
	};
};

export const actions: Actions = {
	save: async ({ request, locals, url }) => {
		const me = requireEditor(locals);
		const holder = holderFromQuery(holders(), url);
		const { values, data, errors } = parseRuleForm(await request.formData());
		if (!data) return fail(400, { values, errors, error: null });
		const result = saveRule(db, holder.id, data);
		if (!result.ok) return fail(400, { values, errors, error: result.error });
		notify(me);
		redirect(303, accountHref(holder.id));
	},

	/** Version löschen (mit Rückfrage im Browser); die letzte bleibt. */
	deleteRule: async ({ request, locals, url }) => {
		const me = requireEditor(locals);
		const holder = holderFromQuery(holders(), url);
		const id = formString(await request.formData(), 'id');
		const result = isUuid(id)
			? deleteRule(db, holder.id, id)
			: { ok: false as const, error: 'Die Version fehlt.' };
		if (!result.ok) return fail(400, { ruleError: result.error });
		notify(me);
		return { ruleDeleted: true };
	},

	/** Sparkonto mit Sparplan und allen Buchungen löschen (mit Rückfrage im Browser). */
	deleteAccount: ({ locals, url }) => {
		const me = requireEditor(locals);
		const holder = holderFromQuery(holders(), url);
		if (!deleteAccount(db, holder.id)) return fail(404, { ruleError: 'Das Sparkonto fehlt.' });
		notify(me);
		redirect(303, '/sparen');
	}
};
