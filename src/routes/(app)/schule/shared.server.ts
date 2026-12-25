/** Gemeinsames der Seiten unter /schule (Issue #66). */
import { error, type Cookies } from '@sveltejs/kit';
import { dev } from '$app/env';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import {
	DEVICE_BLOCKED_MESSAGE,
	getPlan,
	isUuid,
	listChildren,
	type SchoolChild
} from '#lib/server/school/index.ts';

/** Angemeldete Person (auch das Familiengerät) für `load` und Form Actions. */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Bitte zuerst anmelden.');
	return locals.person;
}

/**
 * Pläne bearbeiten und Noten: alle Angemeldeten (E-1), nicht das Familiengerät (E-5).
 * Änderungen weist schon `hooks.server.ts` ab; das hier sperrt die Seiten selbst.
 */
export function requireEditor(locals: App.Locals): CurrentPerson {
	const me = requirePerson(locals);
	if (locals.device) error(403, DEVICE_BLOCKED_MESSAGE);
	return me;
}

/** Änderung im Bereich Schule an alle offenen Geräte melden. */
export function notify(person: CurrentPerson) {
	publish({ topic: 'school', personId: person.id });
}

/** Plan aus der URL oder 404. */
export function findPlan(planId: string) {
	const plan = isUuid(planId) ? getPlan(db, planId) : undefined;
	if (!plan) error(404, 'Plan nicht gefunden.');
	return plan;
}

/** Kind zum Plan (Pläne gibt es nur für Kinder). */
export function planChild(personId: string): SchoolChild {
	const child = listChildren(db).find((c) => c.id === personId);
	if (!child) error(404, 'Kind nicht gefunden.');
	return child;
}

/** Zuletzt gewähltes Kind (US-2: Eltern sehen beim nächsten Mal dasselbe Kind). */
const CHILD_COOKIE = 'fp_schule_kind';

/**
 * Wählt das Kind für Stundenplan bzw. Noten: aus der Query (`?kind=`, wird gemerkt), sonst
 * das angemeldete Kind selbst, sonst das zuletzt gewählte, sonst das erste.
 */
export function chooseChild(
	children: SchoolChild[],
	url: URL,
	cookies: Cookies,
	locals: App.Locals
): SchoolChild | null {
	const wanted = url.searchParams.get('kind');
	const fromQuery = children.find((c) => c.id === wanted);
	if (fromQuery) {
		cookies.set(CHILD_COOKIE, fromQuery.id, {
			path: '/schule',
			httpOnly: true,
			sameSite: 'lax',
			secure: !dev,
			maxAge: 60 * 60 * 24 * 365
		});
		return fromQuery;
	}
	const self = locals.device ? undefined : children.find((c) => c.id === locals.person?.id);
	const remembered = children.find((c) => c.id === cookies.get(CHILD_COOKIE));
	return self ?? remembered ?? children[0] ?? null;
}

/** Tagesansicht eines Kindes, z. B. nach dem Speichern einer Änderung. */
export function dayHref(personId: string, date: string): string {
	return `/schule?kind=${personId}&tag=${date}`;
}
