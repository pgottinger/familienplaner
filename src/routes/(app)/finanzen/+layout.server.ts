import { requireParent } from '#lib/server/auth/index.ts';
import type { LayoutServerLoad } from './$types';

/**
 * Finanzen sind nur für Eltern (Issue #114, US-2): Schicht 2 von 3 nach dem Hook.
 * Kinder und das Familiengerät (auch nach „Wer bist du?“) bekommen 403 „Nur für Eltern“.
 * Jede Seite und Action darunter prüft zusätzlich selbst (`finance-guard.spec.ts`).
 */
export const load: LayoutServerLoad = ({ locals }) => {
	requireParent(locals);
};
