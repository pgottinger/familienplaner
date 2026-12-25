import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import { getItemRow, getList, setDone } from '#lib/server/todos/index.ts';
import { REOPEN_FORBIDDEN } from '#lib/score/undo.ts';

/** Angemeldete Person oder 401 (Actions laufen ohne das Layout-`load`). */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Nicht angemeldet.');
	return locals.person;
}

/** Liste laden oder 404. */
export function findList(id: string) {
	const list = getList(db, id);
	if (!list) error(404, 'Liste nicht gefunden.');
	return list;
}

/** Eintrag laden oder 404 (optional: muss zur Liste gehören). */
export function findItem(id: string, listId?: string) {
	const item = getItemRow(db, id);
	if (!item || (listId !== undefined && item.listId !== listId)) {
		error(404, 'Eintrag nicht gefunden.');
	}
	return item;
}

/**
 * Form Action „Abhaken / wieder öffnen“: Felder `id` und `done` ("1" oder "0").
 * Wird von Übersicht, Liste und Bearbeiten-Seite gemeinsam genutzt.
 */
export async function toggleAction({ request, locals }: RequestEvent) {
	const me = requirePerson(locals);
	const form = await request.formData();
	const id = form.get('id');
	const done = form.get('done');
	if (typeof id !== 'string' || (done !== '1' && done !== '0')) {
		return fail(400, { toggleError: 'Ungültige Anfrage.' });
	}
	const item = findItem(id);
	const result = setDone(db, item.id, done === '1', me);
	if (result === 'forbidden') return fail(403, { toggleError: REOPEN_FORBIDDEN });
	if (result === 'not-found') error(404, 'Eintrag nicht gefunden.');
	publish({ topic: 'todos', listId: item.listId, personId: me.id });
	return { toggled: item.id };
}
