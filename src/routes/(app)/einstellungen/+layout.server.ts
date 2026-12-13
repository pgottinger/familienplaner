import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/** Am Familiengerät (Kioskmodus) sind die Einstellungen gesperrt. */
export const load: LayoutServerLoad = ({ locals }) => {
	if (locals.device) redirect(303, '/');
};
