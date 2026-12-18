/**
 * Zugriff auf Bereiche, die nur Eltern sehen dürfen (Issue #114, US-2): heute die
 * Finanzen. Durchgesetzt in drei Schichten:
 * 1. `hooks.server.ts` (`isFinanceRoute`): weist alles außer Seitenaufrufen ab, bevor Code
 *    der Route läuft – Schreiben, Endpunkte (nur unter /api/finanzen erlaubt) und
 *    `__data.json` (ohne Anmeldung 401, sonst 403). Für Seitenaufrufe ersetzt er nur die
 *    fertige Antwort, falls sie nicht 403 bzw. eine Umleitung zum Login ist.
 * 2. `finanzen/+layout.server.ts` ruft `requireParent`.
 * 3. Jedes `load` und jede Action unter `finanzen/` ruft `requireParent` als erste Zeile.
 *    Weil SvelteKit Layout- und Seiten-`load` parallel ausführt, schützt erst diese
 *    Schicht vor Seiteneffekten eines `load`. `finance-guard.spec.ts` ruft alle Exporte
 *    als Kind, Familiengerät und ohne Anmeldung auf und erwartet die Abweisung.
 *
 * Am Familiengerät ist der Bereich **immer** gesperrt, auch wenn bei „Wer bist du?“ ein
 * Elternteil gewählt ist (gewählt ist nicht angemeldet, TM-04) und auch, wenn sich ein
 * Elternteil dort persönlich angemeldet hat (gerätegebundene Sitzung).
 */
import { error } from '@sveltejs/kit';
import { PARENT_ONLY_MESSAGE } from '../../roles.ts';

export { PARENT_ONLY_MESSAGE };

export type ParentAccess = 'ok' | 'unauthenticated' | 'forbidden';

/** Darf die Anfrage den Eltern-Bereich sehen? */
export function parentAccess(locals: App.Locals): ParentAccess {
	if (!locals.person) return 'unauthenticated';
	// Familiengerät: Kioskmodus, Auswahl „Wer bist du?“ und auch eine persönliche
	// Anmeldung am Gerät (gerätegebundene Sitzung, #94: nur dann ist
	// `deviceSessionEndsAt` gesetzt) – dort gibt es keine Finanzen (US-2).
	if (locals.device || locals.actor || locals.deviceSessionEndsAt) return 'forbidden';
	return locals.person.role === 'parent' ? 'ok' : 'forbidden';
}

/**
 * Seiten und Endpunkte des Finanzbereichs (über `event.route.id`, nicht über den rohen
 * Pfad – Lehre aus TM-05).
 */
export function isFinanceRoute(routeId: string | null | undefined): boolean {
	if (!routeId) return false;
	return (
		routeId === '/(app)/finanzen' ||
		routeId.startsWith('/(app)/finanzen/') ||
		routeId === '/api/finanzen' ||
		routeId.startsWith('/api/finanzen/')
	);
}

/**
 * Bricht ab, wenn die Anfrage nicht von einem angemeldeten Elternteil kommt: ohne
 * Anmeldung 401, für Kinder und am Familiengerät 403 „Nur für Eltern“.
 */
export function requireParent(locals: App.Locals): CurrentPerson {
	const person = locals.person;
	if (!person) error(401, 'Nicht angemeldet');
	if (parentAccess(locals) !== 'ok') error(403, PARENT_ONLY_MESSAGE);
	return person;
}
