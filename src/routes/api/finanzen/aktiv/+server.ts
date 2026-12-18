import { requireFinance } from '../../../(app)/finanzen/shared.server.ts';
import type { RequestHandler } from './$types';

/**
 * Nutzung des Finanzbereichs melden (Freigabe E-3): Der Browser schickt das bei Bedienung
 * höchstens einmal pro Minute (`FinanceActivity.svelte`). Verlängert die Freigabe; ist
 * sie abgelaufen, 403 – dann wechselt die Seite zur PIN-Abfrage.
 */
export const POST: RequestHandler = (event) => {
	requireFinance(event);
	return new Response(null, { status: 204 });
};
