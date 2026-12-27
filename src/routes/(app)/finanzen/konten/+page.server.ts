import { db } from '#lib/server/db/index.ts';
import { loadSavings, reorderAccount, savingsOverview } from '#lib/server/finance/index.ts';
import { ACCOUNT_KIND_LABELS } from '#lib/finance/accounts.ts';
import { monthOfDate } from '#lib/finance/months.ts';
import { vlPhaseText } from '#lib/finance/vl.ts';
import { formId, notifyFinance, ownerOptions, requireFinance } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Konten (US-3, Stufe 2), nach Kontoart gruppiert (Issue #184), archivierte darunter; je
 * Konto der letzte Stand und die Abweichung zum Soll. `?sortieren` zeigt die Griffe.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const now = new Date();
	const owners = new Map(ownerOptions().map((p) => [p.id, p.name]));
	const savings = loadSavings(db, now);
	const overview = savingsOverview(savings, now);
	const accounts = savings.map(({ account: a, latest, deviation, vl }) => ({
		id: a.id,
		label: a.name,
		kind: a.kind,
		kindLabel: ACCOUNT_KIND_LABELS[a.kind],
		bank: a.bank,
		owner: a.ownerPersonId ? (owners.get(a.ownerPersonId) ?? '') : 'gemeinsam',
		isMain: a.isMain,
		liquidity: a.liquidity,
		vl: vl && vlPhaseText(vl, monthOfDate(now)),
		archived: !!a.archivedAt,
		attorneyMissing: !a.archivedAt && !a.powerOfAttorney.trim(),
		latest: latest && { month: latest.month, cents: latest.balanceCents },
		deviation
	}));
	return {
		sorting: event.url.searchParams.has('sortieren'),
		totalCents: overview.totalCents,
		latestMonth: overview.latestMonth,
		mixedMonths: overview.mixedMonths,
		active: accounts.filter((a) => !a.archived),
		archived: accounts.filter((a) => a.archived)
	};
};

export const actions: Actions = {
	reorder: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id');
		if (id && reorderAccount(db, id, formId(form, 'beforeId'), formId(form, 'afterId'), actor)) {
			notifyFinance();
		}
	}
};
