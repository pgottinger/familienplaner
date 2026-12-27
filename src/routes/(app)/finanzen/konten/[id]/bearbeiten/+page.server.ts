import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	accountLegCount,
	balanceCount,
	sectionCount,
	deleteAccount,
	depositCount,
	getAccount,
	parseAccountForm,
	setAccountArchived,
	updateAccount
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, ownerOptions, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function account(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a) error(404, 'Konto nicht gefunden');
	return a;
}

/** Konto bearbeiten, archivieren oder (ohne Buchungen) löschen (US-3, US-21). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const a = account(event.params.id);
	return {
		id: a.id,
		archived: !!a.archivedAt,
		legCount: accountLegCount(db, a.id),
		balanceCount: balanceCount(db, a.id),
		sectionCount: sectionCount(db, a.id),
		depositCount: depositCount(db, a.id),
		persons: ownerOptions(),
		values: {
			name: a.name,
			kind: a.kind,
			bank: a.bank,
			ownerPersonId: a.ownerPersonId ?? '',
			powerOfAttorney: a.powerOfAttorney,
			description: a.description,
			isMain: a.isMain,
			liquidity: a.liquidity,
			cycleStartDay: String(a.cycleStartDay),
			startBalance: euroInput(a.startBalanceCents),
			startFromBalance: a.startFromBalance,
			buffer: euroInput(a.bufferCents),
			taxAllowance: a.taxAllowanceCents ? euroInput(a.taxAllowanceCents) : '',
			partialExemption: String(a.partialExemptionBp),
			churchTax: String(a.churchTaxBp),
			vlStart: a.vlStartMonth ?? '',
			vlAvailable: a.vlAvailableFrom ?? ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const form = await event.request.formData();
		const { values, fields, errors } = parseAccountForm(
			form,
			ownerOptions().map((p) => p.id)
		);
		if (!fields) return fail(400, { values, errors });
		const result = updateAccount(db, a.id, fields, actor, undefined, {
			liquidityChosen: form.get('liquidityChosen') === '1'
		});
		if (!result.ok) return fail(409, { values, errors: { form: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}`);
	},
	archive: (event) => {
		const actor = requireFinance(event);
		const result = setAccountArchived(db, account(event.params.id).id, true, actor);
		if (!result.ok) return fail(409, { archiveError: result.error });
		notifyFinance();
		redirect(303, '/finanzen/konten');
	},
	unarchive: (event) => {
		const actor = requireFinance(event);
		setAccountArchived(db, account(event.params.id).id, false, actor);
		notifyFinance();
		redirect(303, '/finanzen/konten');
	},
	delete: (event) => {
		const actor = requireFinance(event);
		const result = deleteAccount(db, account(event.params.id).id, actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, '/finanzen/konten');
	}
};
