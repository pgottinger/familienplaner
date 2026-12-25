import { error } from '@sveltejs/kit';

/**
 * Angemeldete Person einer Form Action oder eines `load` – sonst 401. Die zentrale
 * Prüfung in `hooks.server.ts` lässt solche Anfragen gar nicht erst durch; das hier
 * macht den Typ eindeutig und schützt, falls eine Route doch ohne sie erreichbar wäre.
 * Eltern-Bereiche nutzen stattdessen `requireParent` (`roles.ts`).
 */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Bitte zuerst anmelden.');
	return locals.person;
}
