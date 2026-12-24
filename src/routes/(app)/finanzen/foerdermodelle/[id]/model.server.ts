import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getSubsidyModel } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';

/** Fördermodell der Route oder 404. */
export function modelOr404(id: string) {
	const m = isUuid(id) ? getSubsidyModel(db, id) : null;
	if (!m) error(404, 'Fördermodell nicht gefunden');
	return m;
}
