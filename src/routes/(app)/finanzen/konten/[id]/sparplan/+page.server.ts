import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	accountVl,
	deleteDeposit,
	deleteSection,
	getAccount,
	getDeposit,
	getSection,
	listDeposits,
	listSections,
	restoreDeposit,
	restoreSection
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { intervalLabel, nextDeposit } from '#lib/finance/deposits.ts';
import { addMonths } from '#lib/finance/months.ts';
import { RHYTHM_LABELS, rhythmOf } from '#lib/finance/savings.ts';
import { deletedToast, formId, notifyFinance, requireFinance } from '../../../shared.server.ts';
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
		deleted: deletedToast(event, 'savings_plan', a.id),
		deletedDeposit: deletedToast(event, 'savings_deposit', a.id),
		account: { id: a.id, name: a.name, depot: a.kind === 'depot' },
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
			.reverse(),
		/** Einmalzahlungen (nur Depots), nach Monat; vor dem ersten Abschnitt zählen sie nicht. */
		deposits: listDeposits(db, a.id).map((d) => ({
			id: d.id,
			month: d.month,
			/** Nur wiederkehrend, z. B. „jährlich“. */
			repeat: d.everyMonths ? intervalLabel(d.everyMonths) : null,
			toMonth: d.toMonth,
			amountCents: d.amountCents,
			comment: d.comment,
			beforePlan: sections.length > 0 && nextDeposit(d, sections[0].fromMonth) === null
		}))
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
		redirect(303, `/finanzen/konten/${a.id}/sparplan?geloescht=${result.token}`);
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
		return { restored: 'Abschnitt' };
	},
	/** Einmalzahlung sofort löschen, mit „Rückgängig“. Kommt von ihrer Seite. */
	deleteDeposit: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const id = formId(await event.request.formData(), 'id');
		const deposit = id && isUuid(id) ? getDeposit(db, id) : null;
		if (!deposit || deposit.accountId !== a.id) {
			return fail(400, { sectionError: 'Einmalzahlung nicht gefunden.' });
		}
		const result = deleteDeposit(db, deposit.id, actor);
		if (!result.ok) return fail(409, { sectionError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/sparplan?geloescht=${result.token}`);
	},
	restoreDeposit: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token)) {
			return fail(400, { sectionError: 'Wiederherstellen nicht möglich.' });
		}
		const result = restoreDeposit(db, token, a.id, actor);
		if (!result.ok) return fail(409, { sectionError: result.error });
		notifyFinance();
		return { restored: 'Einmalzahlung' };
	}
};
