import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	calendarYear,
	deletePension,
	getPension,
	listSubsidyModels,
	parsePensionForm,
	pensionYearCount,
	savePension
} from '#lib/server/finance/index.ts';
import { notifyFinance, ownerOptions, requireFinance } from '../../../../shared.server.ts';
import { pensionAccountOr404 } from '../pension.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Vertrag einrichten oder ändern (US-17, US-18): Fördermodell, zulageberechtigte Person mit
 * Geburtsdatum, erstes Beitragsjahr und Kinder mit Kinderzulage (Personen der App mit
 * Geburtsjahr; das Geburtsjahr steht nur hier, nicht an der Person, T-5).
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = pensionAccountOr404(event.params.id);
	const p = getPension(db, a.id);
	const models = listSubsidyModels(db);
	return {
		account: { id: a.id, name: a.name },
		exists: !!p,
		years: p ? pensionYearCount(db, a.id) : 0,
		models: models.map((m) => ({ id: m.id, name: m.name })),
		persons: ownerOptions(),
		values: {
			modelId: p?.modelId ?? models[0]?.id ?? '',
			beneficiaryPersonId: p ? (p.beneficiaryPersonId ?? '') : (a.ownerPersonId ?? ''),
			birthDate: p?.birthDate ?? '',
			fromYear: String(p?.fromYear ?? calendarYear(new Date())),
			childPerson: p?.children.map((c) => c.personId ?? '') ?? [],
			childBirthYear: p?.children.map((c) => String(c.birthYear)) ?? [],
			childUntil: p?.children.map((c) => (c.untilYear === null ? '' : String(c.untilYear))) ?? [],
			loaded: p ? String(p.updatedAt.getTime()) : ''
		}
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const a = pensionAccountOr404(event.params.id);
		const { values, fields, loadedAt, errors } = parsePensionForm(
			await event.request.formData(),
			listSubsidyModels(db).map((m) => m.id),
			ownerOptions()
		);
		if (!fields) return fail(400, { values, errors });
		const result = savePension(db, a.id, fields, loadedAt, actor);
		if (!result.ok) {
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		}
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}/vorsorge`);
	},
	delete: (event) => {
		const actor = requireFinance(event);
		const a = pensionAccountOr404(event.params.id);
		const result = deletePension(db, a.id, actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}`);
	}
};
