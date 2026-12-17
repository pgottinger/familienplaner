import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { publish } from '#lib/server/events.ts';
import { applySyncOps, MAX_SYNC_OPS, needsLegacyRetry } from '#lib/server/shopping/index.ts';
import type { RequestHandler } from './$types';

/**
 * Abgleich der Offline-Warteschlange: `{ ops: SyncOp[], version?: number }` →
 * `{ results: SyncResult[] }` (ein Ergebnis je Operation mit brauchbarer ID, in
 * derselben Reihenfolge). Doppelt gesendete Operationen sind harmlos (siehe applySyncOps).
 * Geräte ohne `version` ≥ 2 bekommen bei `error`/`blocked` 503 (siehe needsLegacyRetry).
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	// hooks.server.ts lässt /api ohne Anmeldung gar nicht erst durch; doppelt hält besser.
	if (!locals.person) error(401, 'Nicht angemeldet');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Ungültiges JSON');
	}
	const { ops, version } = (body ?? {}) as { ops?: unknown; version?: unknown };
	if (!Array.isArray(ops)) error(400, '`ops` fehlt');
	if (ops.length > MAX_SYNC_OPS) error(413, `Höchstens ${MAX_SYNC_OPS} Operationen je Abgleich`);

	// Am Familiengerät ohne Auswahl „Wer bist du?“ ohne Person speichern. Einkauf
	// abschließen trägt dort die gewählte Person in der Operation (offline kein Cookie).
	const personId = actingPersonId(locals);
	const { results, listIds } = applySyncOps(db, personId, ops, new Date(), {
		device: !!locals.device
	});
	for (const listId of listIds) {
		publish({ topic: 'shopping', listId, personId: personId ?? undefined });
	}
	const status = needsLegacyRetry(results, version) ? 503 : 200;
	return json({ results }, { status, headers: { 'cache-control': 'no-store' } });
};
