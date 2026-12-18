import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * „Touch“ der Sitzung (Issue #94): Der Hinweis bei persönlicher Anmeldung am
 * Familiengerät (`DeviceSessionNotice.svelte`) schickt ihn bei Bedienung höchstens einmal
 * pro Minute. Die Verlängerung selbst macht hooks.server.ts (POST zählt als Aktivität).
 * Ohne Personen-Sitzung antwortet der Hook schon vorher mit 401 bzw. am Gerät mit 409.
 */
export const POST: RequestHandler = ({ locals }) => {
	if (!locals.sessionId) error(401, 'Nicht angemeldet');
	return new Response(null, { status: 204 });
};
