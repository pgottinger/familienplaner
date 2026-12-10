import { error } from '@sveltejs/kit';

/** Bricht mit 403 ab, wenn die angemeldete Person kein Admin ist. */
export function requireAdmin(locals: App.Locals): CurrentPerson {
	if (!locals.person?.isAdmin) error(403, 'Nur Admins dürfen Personen verwalten.');
	return locals.person;
}
