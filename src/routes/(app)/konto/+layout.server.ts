import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/** Am Familiengerät (Kioskmodus) gibt es kein eigenes Konto. */
export const load: LayoutServerLoad = ({ locals }) => {
	if (locals.device) redirect(303, '/');
};
