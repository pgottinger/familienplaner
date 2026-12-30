import { DATABASE_URL } from '$app/env/private';
import { requireRealData } from '#lib/server/auth/index.ts';
import { db } from '#lib/server/db/index.ts';
import { collectStatus } from '#lib/server/status/index.ts';
import { requireAdmin } from '../admin.ts';
import type { PageServerLoad } from './$types';

/** Betriebsstatus wie `scripts/status.sh` (nur Admins, Issue #125). */
export const load: PageServerLoad = ({ locals }) => {
	requireRealData(locals);
	requireAdmin(locals);
	return { status: collectStatus({ db, databasePath: DATABASE_URL }) };
};
