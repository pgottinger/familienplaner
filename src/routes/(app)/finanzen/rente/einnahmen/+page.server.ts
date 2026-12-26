import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deletedRetirementLabel,
	parseDeductions,
	restoreRetirementIncome,
	saveDeductions,
	setRetirementAccount
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { formId, notifyFinance, requireFinance } from '../../shared.server.ts';
import { pctText, viewOrSetup } from '../retirement.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Einnahmen in der Rente (Issue #153): Renten je Person, Konten und pauschale Abzüge. */
export const load: PageServerLoad = (event) => {
	const actor = requireFinance(event);
	event.depends('live:finance');
	const v = viewOrSetup();
	const token = event.url.searchParams.get('geloescht');
	const label =
		token && isUuid(token) ? deletedRetirementLabel(db, 'retirement_income', token, actor) : null;
	const d = v.settings.deductions;
	return {
		deleted: token && label !== null ? { token, label } : null,
		last: v.last,
		grossCents: v.main.incomes.reduce((s, i) => s + i.grossCents, 0),
		persons: v.persons.map((p) => ({
			id: p.personId,
			name: p.name,
			start: p.start,
			incomes: v.incomes
				.filter((i) => i.row.personId === p.personId)
				.map((i) => ({
					id: i.row.id,
					name: i.row.name,
					kind: i.row.kind,
					payout: i.row.payout,
					statedOn: i.row.statedOn,
					from: i.from,
					later: i.from !== p.start,
					startCents: i.row.valueBasis === 'start' ? i.row.amountCents : null,
					grossCents: i.grossCents,
					outdated: i.outdated
				}))
		})),
		assets: v.assets.map((a) => ({ ...a, drawCents: v.pensionDraws.get(a.id) ?? null })),
		free: {
			cents: v.assetsCents,
			drawCents: v.assetsDrawCents,
			reserveCents: v.settings.reserveCents,
			consume: v.settings.consume,
			until: v.consumeUntil
		},
		deductions: {
			loaded: String(v.settings.updatedAt.getTime()),
			values: {
				statutory: pctText(d.statutory, 2),
				company: pctText(d.company, 2),
				private: pctText(d.private, 2),
				pension: pctText(d.pension, 2),
				assets: pctText(d.assets, 2)
			}
		}
	};
};

export const actions: Actions = {
	account: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id') ?? '';
		const result = setRetirementAccount(db, id, formId(form, 'included') === 'yes', actor);
		if (!result.ok) return fail(409, { listError: result.error });
		notifyFinance();
		return { saved: 'Gespeichert.' };
	},
	deductions: async (event) => {
		const actor = requireFinance(event);
		const { values, errors, loaded, fields } = parseDeductions(await event.request.formData());
		if (!fields) return fail(400, { deductions: { values, errors, loaded } });
		const result = saveDeductions(db, fields, loaded, actor);
		if (!result.ok) {
			return fail(409, { deductions: { values, errors: { form: result.error }, loaded } });
		}
		notifyFinance();
		return { saved: 'Gespeichert.' };
	},
	restore: async (event) => {
		const actor = requireFinance(event);
		const token = formId(await event.request.formData(), 'token') ?? '';
		if (!isUuid(token)) return fail(400, { listError: 'Wiederherstellen nicht möglich.' });
		const result = restoreRetirementIncome(db, token, actor);
		if (!result.ok) return fail(409, { listError: result.error });
		notifyFinance();
		return { saved: 'Wiederhergestellt.' };
	}
};
