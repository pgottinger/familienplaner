import { error, type Cookies } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import { getList, LAST_LIST_COOKIE } from '#lib/server/shopping/index.ts';

/** Liste laden oder 404. */
export function requireList(id: string) {
	const list = getList(db, id);
	if (!list) error(404, 'Liste nicht gefunden.');
	return list;
}

/**
 * Angemeldete Person für Form Actions. Actions laufen ohne das `load` des
 * (app)-Layouts, deshalb hier selbst prüfen.
 */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Bitte zuerst anmelden.');
	return locals.person;
}

/** Änderung im Bereich Einkauf an alle offenen Geräte melden. */
export function notify(person: CurrentPerson, listId?: string) {
	publish({ topic: 'shopping', listId, personId: person.id });
}

/** Merkt sich auf diesem Gerät die zuletzt benutzte Liste (für `/einkauf`). */
export function rememberList(cookies: Cookies, listId: string) {
	if (cookies.get(LAST_LIST_COOKIE) === listId) return;
	cookies.set(LAST_LIST_COOKIE, listId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
}

export function lastListId(cookies: Cookies): string | undefined {
	return cookies.get(LAST_LIST_COOKIE);
}

/** Listen-Auswahl für `<select>` (Stammgeschäft) inkl. Prüfung der gewählten ID. */
export function checkListChoice(listId: string | null): string | undefined {
	if (listId && !getList(db, listId)) return 'Diese Liste gibt es nicht mehr.';
	return undefined;
}
