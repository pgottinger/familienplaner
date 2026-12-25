/**
 * Gemeinsames der Seiten unter /sparen (Kindersparplan, Issue #157). Lesen dürfen alle
 * Angemeldeten und das Familiengerät, alle Konten (Entscheidung im Issue). Ändern dürfen nur
 * Eltern, nicht am Familiengerät (auch nicht nach „Wer bist du?“, TM-04): `requireEditor`
 * steht als erste Zeile in jedem `load` der Eltern-Seiten und in jeder Action.
 */
import { redirect, type Cookies } from '@sveltejs/kit';
import { dev } from '$app/env';
import { publish } from '#lib/server/events.ts';
import { parentAccess, requireParent } from '#lib/server/auth/roles.ts';
import type { PersonRef } from '#lib/server/auth/persons.ts';

export { requirePerson } from '#lib/server/auth/index.ts';

/** Nur Eltern (nicht am Familiengerät) ändern Sparkonten; sonst 401 bzw. 403. */
export function requireEditor(locals: App.Locals): CurrentPerson {
	return requireParent(locals);
}

/** Darf die Anfrage ändern? (Für Knöpfe auf der Seite; geprüft wird in den Actions.) */
export function canEdit(locals: App.Locals): boolean {
	return parentAccess(locals) === 'ok';
}

/** Änderung an alle offenen Geräte melden. */
export function notify(person: CurrentPerson) {
	publish({ topic: 'savings', personId: person.id });
}

const HOLDER_COOKIE = 'fp_sparen_kind';

/**
 * Wählt das Konto: aus der Query (`?kind=`, wird gemerkt), sonst das eigene, sonst das
 * zuletzt gewählte, sonst das erste.
 */
export function chooseHolder<T extends PersonRef>(
	holders: T[],
	url: URL,
	cookies: Cookies,
	locals: App.Locals
): T | null {
	const wanted = url.searchParams.get('kind');
	const fromQuery = holders.find((h) => h.id === wanted);
	if (fromQuery) {
		cookies.set(HOLDER_COOKIE, fromQuery.id, {
			path: '/sparen',
			httpOnly: true,
			sameSite: 'lax',
			secure: !dev,
			maxAge: 60 * 60 * 24 * 365
		});
		return fromQuery;
	}
	const self = locals.device ? undefined : holders.find((h) => h.id === locals.person?.id);
	const remembered = holders.find((h) => h.id === cookies.get(HOLDER_COOKIE));
	return self ?? remembered ?? holders[0] ?? null;
}

/** Person aus `?kind=`; fehlt sie (oder ihr Konto), geht es zurück zur Kontoseite. */
export function holderFromQuery<T extends PersonRef>(holders: T[], url: URL): T {
	const holder = holders.find((h) => h.id === url.searchParams.get('kind'));
	if (!holder) redirect(303, '/sparen');
	return holder;
}

/** Kontoseite eines Kindes. */
export function accountHref(personId: string): string {
	return `/sparen?kind=${personId}`;
}
