import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { createVersion, listVersions, parseVersionForm } from '#lib/server/finance/index.ts';
import { addMonths, monthOfDate } from '#lib/finance/months.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Neue Version (US-7): Kopie einer bestehenden, Standard ab nächstem Januar, Name = Jahr. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const versions = listVersions(db);
	const year = Number(monthOfDate(new Date()).slice(0, 4)) + 1;
	const taken = new Set(versions.map((v) => v.validFrom));
	let validFrom = `${year}-01`;
	while (taken.has(validFrom)) validFrom = addMonths(validFrom, 1);
	const source = versions.find((v) => v.state.status === 'current') ?? versions[0];
	return {
		versions: versions.map((v) => ({ id: v.id, name: v.name })),
		values: {
			name: versions.length ? String(year) : String(year - 1),
			validFrom: versions.length ? validFrom : `${year - 1}-01`,
			copyFrom: source?.id ?? ''
		}
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const { values, fields, errors } = parseVersionForm(await event.request.formData());
		if (!fields) return fail(400, { values, errors });
		const result = createVersion(db, fields, actor);
		if (!result.ok)
			return fail(409, { values, errors: { [result.field ?? 'form']: result.error } });
		notifyFinance();
		redirect(303, `/finanzen/plan?version=${result.id}`);
	}
};
