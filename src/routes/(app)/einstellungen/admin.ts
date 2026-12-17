import { error } from '@sveltejs/kit';

/** Bricht mit 403 ab, wenn die angemeldete Person kein Admin ist. */
export function requireAdmin(locals: App.Locals): CurrentPerson {
	if (!locals.person?.isAdmin) error(403, 'Die Einstellungen sind nur für Admins.');
	return locals.person;
}
