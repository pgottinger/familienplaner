import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deletePensionYear,
	loadPensionView,
	restorePensionYear
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import {
	deletedToast,
	formId,
	notifyFinance,
	ownerOptions,
	requireFinance
} from '../../../shared.server.ts';
import { pensionAccountOr404 } from './pension.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Altersvorsorge eines Kontos (US-17, US-18, Bild 8): Fördermodell, Kinder mit Kinderzulage
 * und je Beitragsjahr Eigenbeitrag, erwartete Zulage nach den Stufen der Fassung, erhaltene
 * Zulage und Differenz. Ohne Vertrag geht es zum Formular.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = pensionAccountOr404(event.params.id);
	const view = loadPensionView(db, a.id);
	if (!view) redirect(303, `/finanzen/konten/${a.id}/vorsorge/vertrag`);
	const persons = new Map(ownerOptions().map((p) => [p.id, p.name]));
	const p = view.pension;
	return {
		deleted: deletedToast(event, 'pension_year', a.id),
		account: { id: a.id, name: a.name, archived: !!a.archivedAt },
		contract: {
			model: view.model && { id: view.model.id, name: view.model.name },
			beneficiary: p.beneficiaryPersonId ? (persons.get(p.beneficiaryPersonId) ?? '–') : null,
			birthDate: p.birthDate,
			fromYear: p.fromYear,
			children: p.children.map((c) => ({
				name: c.name,
				birthYear: c.birthYear,
				untilYear: c.untilYear
			})),
			stateWindow: view.stateWindow
		},
		currentYear: view.currentYear,
		// Neueste Jahre zuerst (Bild 8: Beitragsjahr oben, „Frühere Jahre“ darunter).
		years: view.years
			.map((y) => ({
				year: y.year,
				rule: y.rule && {
					fromYear: y.rule.fromYear,
					source: y.rule.source,
					checkedOn: y.rule.checkedOn,
					invalid: !y.rule.params
				},
				ownCents: y.ownCents,
				ownSource: y.ownSource,
				ownMonthlyCents: y.ownMonthlyCents,
				subsidy: y.subsidy && {
					lines: [
						...y.subsidy.base,
						...y.subsidy.children,
						...(y.subsidy.starterCents
							? [{ label: 'Berufseinsteigerbonus', cents: y.subsidy.starterCents }]
							: [])
					],
					minOwnCents: y.subsidy.minOwnCents,
					minOwnReached: y.subsidy.minOwnReached,
					hints: y.subsidy.hints
				},
				stateCents: y.stateCents,
				expectedCents: y.expectedCents,
				receivedCents: y.entry?.receivedCents ?? null,
				receivedOn: y.entry?.receivedOn ?? null,
				taxBenefitCents: y.entry?.taxBenefitCents ?? null,
				comment: y.entry?.comment ?? '',
				differenceCents: y.differenceCents,
				hasEntry: !!y.entry
			}))
			.reverse()
	};
};

export const actions: Actions = {
	/** Angaben eines Jahres sofort löschen, mit „Rückgängig“ (US-21). Kommt von der Seite des Jahres. */
	deleteYear: async (event) => {
		const actor = requireFinance(event);
		const a = pensionAccountOr404(event.params.id);
		const year = Number(formId(await event.request.formData(), 'year') ?? '');
		if (!Number.isInteger(year)) return fail(400, { yearError: 'Jahr nicht gefunden.' });
		const result = deletePensionYear(db, a.id, year, actor);
		if (!result.ok) return fail(409, { yearError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/vorsorge?geloescht=${result.token}`);
	},
	restoreYear: async (event) => {
		const actor = requireFinance(event);
		const a = pensionAccountOr404(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token))
			return fail(400, { yearError: 'Wiederherstellen nicht möglich.' });
		const result = restorePensionYear(db, token, a.id, actor);
		if (!result.ok) return fail(409, { yearError: result.error });
		notifyFinance();
		return { restored: true };
	}
};
