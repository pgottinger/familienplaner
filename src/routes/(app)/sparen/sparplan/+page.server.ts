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

/**
 * Kind, dessen Sparplan gespeichert wird: mit Konto aus `?kind=`, ohne Konto aus dem Feld
 * „Kind“ des Formulars (Anlegen), nur Kinder ohne Konto.
 */
function holderForSave(url: URL, form: FormData) {
	const account = listAccounts(db).find((h) => h.id === url.searchParams.get('kind'));
	if (account) return account;
	const wanted = formString(form, 'person') || url.searchParams.get('kind');
	return childrenWithoutAccount(db).find((c) => c.id === wanted) ?? null;
}

/**
 * Sparplan eines Kindes (nur Eltern): Versionen ab Monat, neue Version, Konto löschen.
 * Ohne Konto (ohne `?kind=` oder mit einem Kind ohne Konto) wird ein Sparkonto angelegt;
 * das Kind wählt man dann im Formular, `?kind=` belegt die Auswahl nur vor.
 */
export const load: PageServerLoad = ({ locals, url, depends }) => {
	requireEditor(locals);
	depends('live:savings');
	const today = todayInBerlin();
	const wanted = url.searchParams.get('kind');
	const holder = listAccounts(db).find((h) => h.id === wanted);
	if (!holder) {
		const choices = childrenWithoutAccount(db);
		if (!choices.length) redirect(303, '/sparen');
		return {
			holder: null,
			choices: choices.map((c) => ({ id: c.id, name: c.name })),
			hasAccount: false,
			rules: [],
			entries: [],
			today,
			values: {
				person:
					choices.length === 1 ? choices[0].id : (choices.find((c) => c.id === wanted)?.id ?? ''),
				fromMonth: suggestedMonth(false, today),
				rate: euroInput(500),
				interest: formatPercent(300).replace(' %', ''),
				interval: 'quarterly'
			}
		};
	}
	const account = accountOf(db, holder.id)!;
	const rules = listRules(db, account.id);
	const current = ruleFor(rules, today.slice(0, 7)) ?? rules[0];
	return {
		holder: { id: holder.id, name: holder.name },
		choices: [],
		hasAccount: true,
		rules,
		entries: listEntries(db, account.id),
		today,
		values: {
			person: holder.id,
			fromMonth: suggestedMonth(true, today),
			rate: euroInput(current?.rateCents ?? 500),
			interest: formatPercent(current?.interestBp ?? 300).replace(' %', ''),
			interval: current?.interval ?? 'quarterly'
		}
	};
};

export const actions: Actions = {
	save: async ({ request, locals, url }) => {
		const me = requireEditor(locals);
		const form = await request.formData();
		const holder = holderForSave(url, form);
		const parsed = parseRuleForm(form);
		const values = { ...parsed.values, person: formString(form, 'person') };
		const errors: typeof parsed.errors & { person?: string } = parsed.errors;
		if (!holder) errors.person = 'Bitte ein Kind wählen.';
		if (!holder || !parsed.data) return fail(400, { values, errors, error: null });
		const data = parsed.data;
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
