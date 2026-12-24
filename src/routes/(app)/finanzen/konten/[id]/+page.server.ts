import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	buildAccountSavings,
	deleteBalance,
	getAccount,
	lastClosedMonth,
	loadPensionView,
	listBalances,
	listSections,
	restoreBalance
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { ACCOUNT_KIND_LABELS } from '#lib/finance/accounts.ts';
import { isMonth } from '#lib/finance/months.ts';
import { RHYTHM_LABELS, rhythmOf, sectionAt } from '#lib/finance/savings.ts';
import { formId, notifyFinance, ownerOptions, requireFinance } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function account(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a) error(404, 'Konto nicht gefunden');
	return a;
}

/** Kontoseite (US-10, Bild 6): Beschreibung, Soll/Ist, Verlauf und Monatsliste. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = account(event.params.id);
	const now = new Date();
	const s = buildAccountSavings(a, listBalances(db, a.id), listSections(db, a.id), now);
	const owner = a.ownerPersonId
		? (ownerOptions().find((p) => p.id === a.ownerPersonId)?.name ?? '')
		: 'gemeinsam';
	const latestMonth = s.history.at(-1)?.month ?? null;
	// Altersvorsorge (Stufe 4): Vertrag und erwartete Zulage des laufenden Beitragsjahres.
	const pension = a.kind === 'pension' ? loadPensionView(db, a.id, now) : null;
	const pensionYear = pension?.years.find((y) => y.year === pension.currentYear) ?? null;
	const current = latestMonth ? sectionAt(s.sections, latestMonth) : null;
	return {
		account: {
			id: a.id,
			name: a.name,
			subtitle: [ACCOUNT_KIND_LABELS[a.kind], a.bank, owner].filter(Boolean).join(' · '),
			description: a.description,
			archived: !!a.archivedAt,
			pension: a.kind === 'pension'
		},
		pension: pension && {
			model: pension.model?.name ?? null,
			year: pension.currentYear,
			expectedCents: pensionYear?.expectedCents ?? null,
			state: pensionYear?.stateCents !== null && pensionYear?.stateCents !== undefined
		},
		latest: s.latest && {
			month: s.latest.month,
			cents: s.latest.balanceCents,
			soll: s.sollAtLatest,
			deviation: s.deviation
		},
		plan: current && {
			rateCents: current.rateCents,
			rhythm: RHYTHM_LABELS[rhythmOf(current.rateMonths, current.fromMonth)],
			returnMilliPct: current.returnMilliPct,
			fromMonth: current.fromMonth,
			sections: s.sections.length
		},
		target: s.target,
		/** Bis hierher zählt „erreicht“, danach „voraussichtlich“ (Prognose, F-K6). */
		until: lastClosedMonth(now),
		hasSections: s.sections.length > 0,
		// Neueste Monate zuerst; Lücken bleiben als eigene Zeile stehen (US-10).
		months: s.history
			.map((h) => ({
				month: h.month,
				cents: h.entry?.balanceCents ?? null,
				contribution: h.entry?.contributionCents ?? null,
				comment: h.entry?.comment ?? '',
				change: h.change,
				valueChange: h.valueChange,
				soll: h.soll,
				deviation: h.deviation
			}))
			.reverse(),
		chart: s.history.map((h) => ({
			month: h.month,
			ist: h.entry?.balanceCents ?? null,
			soll: h.soll
		}))
	};
};

export const actions: Actions = {
	/** Stand sofort löschen, mit „Rückgängig“ (US-21). Kommt von der Seite des Monats. */
	deleteBalance: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const form = await event.request.formData();
		const month = formId(form, 'month');
		const loaded = Number(formId(form, 'loaded') ?? '');
		if (!month || !isMonth(month)) return fail(400, { balanceError: 'Monat nicht gefunden.' });
		const result = deleteBalance(
			db,
			a.id,
			month,
			Number.isSafeInteger(loaded) && loaded > 0 ? loaded : null,
			actor
		);
		if (!result.ok) return fail(409, { balanceError: result.error });
		notifyFinance();
		return { deleted: { label: result.label, token: result.token } };
	},
	restoreBalance: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token)) {
			return fail(400, { balanceError: 'Wiederherstellen nicht möglich.' });
		}
		const result = restoreBalance(db, token, a.id, actor);
		if (!result.ok) return fail(409, { balanceError: result.error });
		notifyFinance();
		return { restored: true };
	}
};
