import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { listActorChoices } from '#lib/server/auth/index.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => {
	if (!locals.person) {
		redirect(303, `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
	}
	return {
		person: locals.person,
		// Persönlich am Familiengerät angemeldet (Issue #94): spätestes Ende der Sitzung.
		deviceSessionEndsAt: locals.deviceSessionEndsAt?.getTime() ?? null,
		// Familiengerät (Kioskmodus): Gerät und Personen für „Wer bist du?“.
		// `person` ist dort ein Platzhalter (nichts ist „meins“).
		device: locals.device,
		actorChoices: locals.device ? listActorChoices(db) : []
	};
};
