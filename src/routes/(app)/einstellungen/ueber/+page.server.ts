import { APP_REVISION } from '$app/env/private';
import { APP_VERSION, versionLabel } from '#lib/server/about.ts';
import { requireAdmin } from '../admin.ts';
import type { PageServerLoad } from './$types';

/** Über die App (nur Admins wie alle Einstellungen). */
export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	return { version: versionLabel(APP_VERSION, APP_REVISION) };
};
