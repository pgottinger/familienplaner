import { requireParent } from '#lib/server/auth/index.ts';
import type { PageServerLoad } from './$types';

// Stufe 0 (Issue #114): nur der geschützte Bereich, noch ohne Finanzdaten.
export const load: PageServerLoad = ({ locals }) => {
	requireParent(locals);
	return {};
};
