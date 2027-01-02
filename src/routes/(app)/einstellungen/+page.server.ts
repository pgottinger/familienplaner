import { db } from '#lib/server/db/index.ts';
import { listDevices, listPersons } from '#lib/server/auth/index.ts';
import { getCalendarStatus } from '#lib/server/calendar/index.ts';
import { attachmentUsage, getRetentionDays } from '#lib/server/attachments/index.ts';
import { DATABASE_URL } from '$app/env/private';
import { collectStatus } from '#lib/server/status/index.ts';
import { APP_VERSION } from '#lib/server/about.ts';
import { requireAdmin } from './admin.ts';
import type { PageServerLoad } from './$types';

/** Übersicht der Einstellungen (nur Admins, Issue #57). */
export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	const calendar = getCalendarStatus(db);
	return {
		version: APP_VERSION,
		personCount: listPersons(db).length,
		deviceCount: listDevices(db).length,
		calendar: { configured: calendar.configured, failing: calendar.lastError !== null },
		attachments: { count: attachmentUsage(db).count, retentionDays: getRetentionDays(db) },
		// Der Status betrifft das echte System, nicht die Demo (Issue #222).
		demo: locals.demo ?? false,
		statusWarnings: locals.demo ? 0 : collectStatus({ db, databasePath: DATABASE_URL }).warnings
	};
};
