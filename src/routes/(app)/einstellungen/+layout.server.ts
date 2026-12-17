import { redirect } from '@sveltejs/kit';
import { requireAdmin } from './admin.ts';
import type { LayoutServerLoad } from './$types';

/**
 * Einstellungen sind nur für Admins (Issue #57); jede Seite und Action prüft das
 * zusätzlich selbst. Am Familiengerät (Kioskmodus) sind sie gesperrt.
 */
export const load: LayoutServerLoad = ({ locals }) => {
	if (locals.device) redirect(303, '/');
	requireAdmin(locals);
};
