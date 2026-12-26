import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	accountVl,
	deleteSection,
	getAccount,
	getSection,
	listSections,
	restoreSection
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { addMonths } from '#lib/finance/months.ts';
import { RHYTHM_LABELS, rhythmOf } from '#lib/finance/savings.ts';
import { formId, notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function account(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a) error(404, 'Konto nicht gefunden');
	return a;
}

/** Sparplan eines Kontos (US-11): Abschnitte ab Monat, neueste zuerst. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = account(event.params.id);
	const sections = listSections(db, a.id);
	const vl = accountVl(a, sections);
	return {
		account: { id: a.id, name: a.name },
		vl: vl && {
			lastRate: addMonths(vl.restFrom, -1),
			restFrom: vl.restFrom,
			availableFrom: vl.availableFrom
		},
		sections: sections
			.map((s) => ({
				id: s.id,
				fromMonth: s.fromMonth,
				startCents: s.startCents,
				rateCents: s.rateCents,
				rhythm: RHYTHM_LABELS[rhythmOf(s.rateMonths, s.fromMonth)],
				returnMilliPct: s.returnMilliPct,
				targetCents: s.targetCents,
				targetMonth: s.targetMonth
			}))
			.reverse()
	};
};

export const actions: Actions = {
	/** Abschnitt sofort löschen, mit „Rückgängig“ (US-21). Kommt von der Seite des Abschnitts. */
	deleteSection: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const id = formId(await event.request.formData(), 'id');
		const section = id && isUuid(id) ? getSection(db, id) : null;
		if (!section || section.accountId !== a.id) {
			return fail(400, { sectionError: 'Abschnitt nicht gefunden.' });
		}
		const result = deleteSection(db, section.id, actor);
		if (!result.ok) return fail(409, { sectionError: result.error });
		notifyFinance();
		return { deleted: { label: result.label, token: result.token } };
	},
	restoreSection: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token)) {
			return fail(400, { sectionError: 'Wiederherstellen nicht möglich.' });
		}
		const result = restoreSection(db, token, a.id, actor);
		if (!result.ok) return fail(409, { sectionError: result.error });
		notifyFinance();
		return { restored: true };
	}
};
