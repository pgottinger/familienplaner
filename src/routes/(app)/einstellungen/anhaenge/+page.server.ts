import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	MAX_RETENTION_DAYS,
	MAX_TOTAL_BYTES,
	MIN_RETENTION_DAYS,
	attachmentUsage,
	getRetentionDays,
	parseRetentionDays,
	setRetentionDays
} from '#lib/server/attachments/index.ts';
import { requireAdmin } from '../admin.ts';
import type { Actions, PageServerLoad } from './$types';

/** Anhänge (Issue #67): Löschfrist und belegter Platz, nur Admins. */
export const load: PageServerLoad = ({ locals }) => {
	requireAdmin(locals);
	return {
		retentionDays: getRetentionDays(db),
		usage: attachmentUsage(db),
		maxBytes: MAX_TOTAL_BYTES
	};
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const me = requireAdmin(locals);
		const value = (await request.formData()).get('retentionDays');
		const days = parseRetentionDays(value);
		if (days === null) {
			return fail(400, {
				value: typeof value === 'string' ? value : '',
				error: `Bitte eine ganze Zahl von ${MIN_RETENTION_DAYS} bis ${MAX_RETENTION_DAYS} eingeben.`
			});
		}
		setRetentionDays(db, days, me.id);
		return { saved: true };
	}
};
