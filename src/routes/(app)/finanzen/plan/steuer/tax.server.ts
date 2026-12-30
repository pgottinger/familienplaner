import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { loadTaxView } from '#lib/server/finance/index.ts';

/** Übersicht zu `?version=` und `?jahr=`; ohne Plan zurück zum Plan, unbekannte Version → 404. */
export function taxView(url: URL) {
	const id = url.searchParams.get('version');
	const view = loadTaxView(db, id, url.searchParams.get('jahr'));
	if (view) return view;
	if (id === null) redirect(303, '/finanzen/plan');
	error(404, 'Version nicht gefunden');
}
