import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import { error } from '@sveltejs/kit';
import { exportAllowed, exportFinance, XLSX_TYPE } from '#lib/server/finance/index.ts';
import { requireFinance } from '../../../(app)/finanzen/shared.server.ts';
import type { RequestHandler } from './$types';

/**
 * Excel-Export der Finanzen (US-8): nur Eltern mit Freigabe; die Datei entsteht im
 * Speicher und wird nicht gespeichert. Der Export steht im Protokoll.
 */
export const GET: RequestHandler = (event) => {
	const actor = requireFinance(event);
	if (!exportAllowed(event.request.headers)) error(403, 'Export nur aus der App');
	const persons = new Map(listPersons(db).map((p) => [p.id, p.name]));
	const { filename, data } = exportFinance(db, actor, persons);
	return new Response(new Uint8Array(data), {
		headers: {
			'content-type': XLSX_TYPE,
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'private, no-store',
			'content-length': String(data.length)
		}
	});
};
