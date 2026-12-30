import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { setTaxRelevant } from '#lib/server/finance/index.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import { taxView } from '../tax.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Posten für die Einkommensteuer auswählen (Issue #219), auch in gesperrten Versionen. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const view = taxView(event.url);
	return {
		version: { id: view.version.id, name: view.version.name },
		year: view.year,
		categories: view.choices.map((c) => ({
			id: c.id,
			name: c.name,
			items: c.items.map(({ item, amount }) => ({
				id: item.id,
				name: item.name,
				checked: item.taxRelevant,
				/** Betrag im Jahr, null = gilt dann nicht. */
				cents: amount?.cents ?? null
			}))
		}))
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const { version, year } = taxView(event.url);
		const form = await event.request.formData();
		const ids = (key: string) => form.getAll(key).filter((v) => typeof v === 'string');
		const changed = setTaxRelevant(db, version.id, ids('loaded'), ids('item'), actor);
		if (changed === null) error(404, 'Version nicht gefunden');
		if (changed > 0) notifyFinance();
		redirect(303, `/finanzen/plan/steuer?version=${version.id}&jahr=${year}`);
	}
};
