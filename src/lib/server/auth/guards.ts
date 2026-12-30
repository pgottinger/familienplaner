import { error } from '@sveltejs/kit';
import { DEMO_BLOCKED_MESSAGE } from '../../demo.ts';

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

/**
 * Seiten, die Betriebsdaten oder Zugänge des echten Systems zeigen, gibt es im Demo-Modus
 * nicht (Issue #222, Liste in `#lib/demo.ts`). Als erste Zeile in jedem `load` dort; alles
 * andere weist schon der Hook ab.
 */
export function requireRealData(locals: App.Locals): void {
	if (locals.demo) error(403, DEMO_BLOCKED_MESSAGE);
}
