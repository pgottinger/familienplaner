import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import type { RequestHandler } from './$types';

// Für den Docker-Healthcheck und `curl`: prüft, ob die Datenbank antwortet.
export const GET: RequestHandler = () => {
	try {
		db.get(sql`select 1`);
		return json({ status: 'ok' }, { headers: { 'cache-control': 'no-store' } });
	} catch (error) {
		console.error('Healthcheck fehlgeschlagen:', error);
		return json({ status: 'error' }, { status: 503, headers: { 'cache-control': 'no-store' } });
	}
};
