import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	createSection,
	getAccount,
	lastClosedMonth,
	listBalances,
	listSections,
	parseSectionForm
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { addMonths, ALL_MONTHS } from '#lib/finance/months.ts';
import { sortSections } from '#lib/finance/savings.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function account(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a) error(404, 'Konto nicht gefunden');
	return a;
}

/**
 * Neuer Abschnitt (US-11). Erster Abschnitt: beginnt nach dem letzten Stand mit diesem als
 * Startstand. Weitere: ab dem laufenden Monat, Rate und Rendite vom bisherigen Abschnitt.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const a = account(event.params.id);
	const sections = sortSections(listSections(db, a.id));
	const last = sections.at(-1);
	const latest = listBalances(db, a.id).at(-1);
	const fromMonth = last
		? addMonths(lastClosedMonth(new Date()), 1)
		: latest
			? addMonths(latest.month, 1)
			: ((a.kind === 'vl' ? a.vlStartMonth : null) ?? addMonths(lastClosedMonth(new Date()), 1));
	return {
		account: { id: a.id, name: a.name },
		first: !last,
		values: {
			fromMonth,
			start: !last && latest ? euroInput(latest.balanceCents) : '',
			rate: last ? euroInput(last.rateCents) : '',
			// Ratenmonate des bisherigen Abschnitts übernehmen, nicht ab dem neuen Monat
			// verschieben (Review F-K7).
			rhythm: last && last.rateMonths !== ALL_MONTHS ? 'keep' : 'monthly',
			mask: last && last.rateMonths !== ALL_MONTHS ? String(last.rateMonths) : '',
			returnPct: last?.returnMilliPct ? String(last.returnMilliPct / 1000).replace('.', ',') : '',
			target: last?.targetCents ? euroInput(last.targetCents) : '',
			targetMonth: last?.targetMonth ?? '',
			loaded: ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const { values, fields, errors } = parseSectionForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createSection(db, a.id, fields, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/sparplan`);
	}
};
