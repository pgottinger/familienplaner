import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	return { persons: listPersons(db) };
};
