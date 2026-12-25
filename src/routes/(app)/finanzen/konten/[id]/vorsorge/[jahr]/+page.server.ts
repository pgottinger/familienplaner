import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	calendarYear,
	loadPensionView,
	parsePensionYearForm,
	savePensionYear
} from '#lib/server/finance/index.ts';
import { euroInput } from '#lib/finance/money.ts';
import { notifyFinance, requireFinance } from '../../../../shared.server.ts';
import { pensionAccountOr404 } from '../pension.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Vertrag und Jahr der Route; Jahre vom Vertragsbeginn bis ein Jahr nach dem laufenden. */
function target(id: string, jahr: string) {
	const a = pensionAccountOr404(id);
	const view = loadPensionView(db, a.id);
	const year = /^\d{4}$/.test(jahr) ? Number(jahr) : NaN;
	const last = Math.max(calendarYear(new Date()), view?.pension.fromYear ?? 0) + 1;
	if (!view || !(year >= view.pension.fromYear && year <= last)) {
		error(404, 'Beitragsjahr nicht gefunden');
	}
	return { a, view, year };
}

/**
 * Beitragsjahr (US-17): Eigenbeitrag von Hand (leer = aus dem Plan), Mindesteigenbeitrag laut
 * Anbieter (Riester alt, E-13), erhaltene Zulage mit Datum, Steuervorteil laut Bescheid (nur
 * Dokumentation, E-14) und Kommentar.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const { a, view, year } = target(event.params.id, event.params.jahr);
	const y = view.years.find((x) => x.year === year);
	const e = y?.entry ?? null;
	const money = (c: number | null | undefined) =>
		c === null || c === undefined ? '' : euroInput(c);
	const params = y?.rule?.params;
	return {
		account: { id: a.id, name: a.name },
		year,
		exists: !!e,
		planned: y && y.ownSource !== 'manual' ? y.ownCents : null,
		plannedSource: y?.ownSource === 'savings' ? 'Sparplan' : 'Plan',
		expectedCents: y?.expectedCents ?? null,
		/** Mindesteigenbeitrag aus dem Einkommen (Riester alt): Feld „laut Anbieter“ zeigen. */
		askMinOwn:
			params?.minOwn?.incomeShareBp !== undefined || (e?.minContributionCents ?? null) !== null,
		values: {
			own: money(e?.ownContributionCents),
			minOwn: money(e?.minContributionCents),
			received: money(e?.receivedCents),
			receivedOn: e?.receivedOn ?? '',
			taxBenefit: money(e?.taxBenefitCents),
			comment: e?.comment ?? '',
			loaded: e ? String(e.updatedAt.getTime()) : ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const { a, year } = target(event.params.id, event.params.jahr);
		const { values, fields, loadedAt, errors } = parsePensionYearForm(
			await event.request.formData()
		);
		if (!fields) return fail(400, { values, errors });
		const result = savePensionYear(db, a.id, year, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/vorsorge`);
	}
};
