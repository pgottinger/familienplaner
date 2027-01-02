import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { listPersonRefs, parentAccess } from '#lib/server/auth/index.ts';
import { SIDEBAR_COOKIE, isSidebarCollapsed } from '#lib/sidebar.ts';
import { PUSH_ORIGIN, hasSubscription, vapidKey, vapidPublicKey } from '#lib/server/push/index.ts';
import type { LayoutServerLoad } from './$types';

/** Ist Push auf diesem Gerät an, der Schlüssel zum erneuten Anmelden (Issue #234), sonst null. */
function pushKey({ demo, device, sessionId }: App.Locals): string | null {
	if (demo || device || !sessionId || !hasSubscription(db, sessionId, PUSH_ORIGIN)) return null;
	return vapidPublicKey(vapidKey(db));
}

export const load: LayoutServerLoad = ({ locals, url, cookies }) => {
	if (!locals.person) {
		redirect(303, `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
	}
	return {
		person: locals.person,
		// Persönlich am Familiengerät angemeldet (Issue #94): spätestes Ende der Sitzung.
		deviceSessionEndsAt: locals.deviceSessionEndsAt?.getTime() ?? null,
		// Seitenleiste eingeklappt (je Gerät, Issue #132).
		sidebarCollapsed: isSidebarCollapsed(cookies.get(SIDEBAR_COOKIE)),
		// Familiengerät (Kioskmodus): Gerät und Personen für „Wer bist du?“.
		// `person` ist dort ein Platzhalter (nichts ist „meins“).
		device: locals.device,
		// Demo-Modus (Issue #222): starten dürfen ihn Eltern, nicht am Familiengerät.
		demo: locals.demo ?? false,
		pushKey: pushKey(locals),
		canStartDemo: !locals.demo && parentAccess(locals) === 'ok',
		actorChoices: locals.device ? listPersonRefs(db) : []
	};
};
