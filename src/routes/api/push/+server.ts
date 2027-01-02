import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	PUSH_ORIGIN,
	deleteSubscription,
	parseSubscription,
	saveSubscription
} from '#lib/server/push/index.ts';
import type { RequestHandler } from './$types';

/**
 * Push auf diesem Gerät ein- und ausschalten (Issue #234). Die Anmeldung gehört zur Sitzung der
 * Anfrage. Ohne Anmeldung antwortet schon der Hook mit 401, in der Demo mit 403.
 */
const MAX_BODY = 4096;

/** Persönliche Sitzung auf einem eigenen Gerät; am Familiengerät gibt es kein Push. */
function ownSession(locals: App.Locals) {
	if (locals.device || locals.deviceSessionEndsAt) error(403, 'Am Familiengerät nicht möglich');
	if (!locals.person || !locals.sessionId) error(401, 'Nicht angemeldet');
	return { sessionId: locals.sessionId, personId: locals.person.id };
}

export const POST: RequestHandler = async ({ request, locals }) => {
	const owner = ownSession(locals);
	if (!PUSH_ORIGIN) error(503, 'Benachrichtigungen sind nicht eingerichtet (ORIGIN fehlt)');
	const text = await request.text();
	if (text.length > MAX_BODY) error(413, 'Anfrage zu groß');
	let data: unknown = null;
	try {
		data = JSON.parse(text);
	} catch {
		// unten als ungültig abgewiesen
	}
	const device = parseSubscription(data);
	if (!device) error(400, 'Ungültige Anmeldung');
	saveSubscription(db, owner, device, PUSH_ORIGIN);
	return new Response(null, { status: 204 });
};

export const DELETE: RequestHandler = ({ locals }) => {
	deleteSubscription(db, ownSession(locals).sessionId);
	return new Response(null, { status: 204 });
};
