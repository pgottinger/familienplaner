import { db } from '#lib/server/db/index.ts';
import { listAudit } from '#lib/server/finance/index.ts';
import { requireFinance } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/** Export (US-8, Bild 13): Inhalt der Datei und die letzten Exporte. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	return {
		exports: listAudit(db, 1000)
			.filter((e) => e.action === 'export')
			.slice(0, 5)
			.map((e) => ({ id: e.id, at: e.at, person: e.personName }))
	};
};
