import { db } from '#lib/server/db/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { listChildren, listPlans } from '#lib/server/school/index.ts';
import { requireEditor } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/** Alle Kinder mit ihren Plänen: Einstieg zum Bearbeiten und Anlegen (U-3). */
export const load: PageServerLoad = ({ locals, url, depends }) => {
	depends('live:school');
	requireEditor(locals);
	return {
		today: todayInBerlin(),
		selected: url.searchParams.get('kind'),
		children: listChildren(db).map((child) => ({ child, plans: listPlans(db, child.id) }))
	};
};
