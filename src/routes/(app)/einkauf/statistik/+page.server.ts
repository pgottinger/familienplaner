import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

/** Frühere Adresse der Einkaufsstatistik – jetzt unter dem Menüpunkt „Statistik“. */
export const load: PageServerLoad = ({ url }) => {
	redirect(308, `${resolve('/(app)/statistik/einkauf')}${url.search}`);
};
