import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteVersion,
	getVersion,
	listAccounts,
	parseVersionForm,
	setVersionLock,
	updateVersion
} from '#lib/server/finance/index.ts';
import { isUuid, LIMITS } from '#lib/server/finance/parse.ts';
import { notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function version(id: string) {
	const v = isUuid(id) ? getVersion(db, id) : null;
	if (!v) error(404, 'Version nicht gefunden');
	return v;
}

/** Version bearbeiten (Name, Beginn, Hauptkonten), sperren/entsperren (E-4) und löschen (US-21). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const v = version(event.params.id);
	return {
		version: {
			id: v.id,
			name: v.name,
			validFrom: v.validFrom,
			validTo: v.state.validTo,
			status: v.state.status,
			locked: v.state.locked,
			superseded: v.state.superseded,
			lockMode: v.lockMode,
			mainAccountIds: v.mainAccountIds,
			itemCount: v.itemCount
		},
		accounts: listAccounts(db)
			.filter((a) => !a.archivedAt || v.mainAccountIds.includes(a.id))
			.map((a) => ({ id: a.id, name: a.name }))
	};
};

export const actions: Actions = {
	save: async (event) => {
		const actor = requireFinance(event);
		const v = version(event.params.id);
		const form = await event.request.formData();
		form.set('copyFrom', '');
		const { values, fields, errors } = parseVersionForm(form);
		// Mehrfachauswahl (Kontrollkästchen); nur UUIDs, höchstens so viele wie Konten.
		const mainAccountIds = [
			...new Set(form.getAll('mainAccountIds').filter((x): x is string => isUuid(x)))
		].slice(0, LIMITS.accounts);
		// Stand beim Laden des Formulars (verstecktes Feld): veraltete Formulare ablehnen.
		const loaded = form.get('loadedMainAccountIds');
		const loadedMainAccountIds =
			typeof loaded === 'string'
				? loaded.split(',').filter(isUuid).slice(0, LIMITS.accounts)
				: undefined;
		if (!fields) return fail(400, { values: { ...values, mainAccountIds }, errors });
		const result = updateVersion(
			db,
			v.id,
			{ name: fields.name, validFrom: fields.validFrom, mainAccountIds, loadedMainAccountIds },
			actor
		);
		if (!result.ok) {
			return fail(409, {
				values: { ...values, mainAccountIds },
				errors: { [result.field ?? 'form']: result.error }
			});
		}
		notifyFinance();
		redirect(303, '/finanzen/plan/versionen');
	},
	lock: (event) => {
		const actor = requireFinance(event);
		setVersionLock(db, version(event.params.id).id, true, actor);
		notifyFinance();
		return { saved: 'Version gesperrt.' };
	},
	unlock: (event) => {
		const actor = requireFinance(event);
		setVersionLock(db, version(event.params.id).id, false, actor);
		notifyFinance();
		return { saved: 'Version entsperrt.' };
	},
	delete: (event) => {
		const actor = requireFinance(event);
		const result = deleteVersion(db, version(event.params.id).id, actor);
		if (!result.ok) return fail(409, { deleteError: result.error });
		notifyFinance();
		redirect(303, '/finanzen/plan/versionen');
	}
};
