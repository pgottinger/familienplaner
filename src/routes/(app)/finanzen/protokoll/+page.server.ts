import { db } from '#lib/server/db/index.ts';
import { listAudit } from '#lib/server/finance/index.ts';
import { requireFinance } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/** Protokoll (US-20): wer wann was getan hat, ohne Beträge (E-16). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	return {
		entries: listAudit(db, 300).map((e) => ({
			id: e.id,
			at: e.at,
			person: e.personName,
			label: e.label
		}))
	};
};
