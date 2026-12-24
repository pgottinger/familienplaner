import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getAccount } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';

/** Konto der Art Altersvorsorge oder 404 (nur dort gibt es einen Vertrag). */
export function pensionAccountOr404(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a || a.kind !== 'pension') error(404, 'Altersvorsorgekonto nicht gefunden');
	return a;
}
