import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	getAccount,
	getSection,
	listSections,
	parseSectionForm,
	updateSection
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { ALL_MONTHS } from '#lib/finance/months.ts';
import { sortSections } from '#lib/finance/savings.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function findSection(id: string, sectionId: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	const s = a && isUuid(sectionId) ? getSection(db, sectionId) : null;
	if (!a || !s || s.accountId !== a.id) error(404, 'Abschnitt nicht gefunden');
	return { a, s };
}

/** Abschnitt bearbeiten (US-11); Löschen sendet an die Sparplan-Seite (Rückgängig dort). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { a, s } = findSection(event.params.id, event.params.abschnitt);
	const monthly = s.rateMonths === ALL_MONTHS;
	return {
		account: { id: a.id, name: a.name },
		id: s.id,
		first: sortSections(listSections(db, a.id))[0]?.id === s.id,
		values: {
			fromMonth: s.fromMonth,
			start: s.startCents === null ? '' : euroInput(s.startCents),
			rate: euroInput(s.rateCents),
			// Bisherige Monate bleiben, auch wenn sich „Ab Monat“ ändert (Review F-K7).
			rhythm: monthly ? 'monthly' : 'keep',
			mask: monthly ? '' : String(s.rateMonths),
			returnPct: s.returnMilliPct ? String(s.returnMilliPct / 1000).replace('.', ',') : '',
			target: s.targetCents === null ? '' : euroInput(s.targetCents),
			targetMonth: s.targetMonth ?? '',
			loaded: String(s.updatedAt.getTime())
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const { a, s } = findSection(event.params.id, event.params.abschnitt);
		const { values, fields, loadedAt, errors } = parseSectionForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = updateSection(db, s.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/sparplan`);
	}
};
