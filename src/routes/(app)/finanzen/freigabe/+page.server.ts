import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { formString, requireParent, safeRedirectTarget } from '#lib/server/auth/index.ts';
import { checkFinanceUnlock, lockFinance, unlockFinance } from '#lib/server/finance/index.ts';
import { DEMO_PARENT_PIN } from '#lib/demo.ts';
import type { Actions, PageServerLoad } from './$types';

/** Ziel nach der Freigabe: nur Seiten der Finanzen (kein Open Redirect). */
function target(value: string | null): string {
	const t = safeRedirectTarget(value);
	return t === '/finanzen' || t.startsWith('/finanzen/') || t.startsWith('/finanzen?')
		? t
		: '/finanzen';
}

/**
 * Freigabe mit der eigenen PIN (Issue #114, E-3, Bild 12). Nur die Rolle wird geprüft
 * (`requireParent`), die Freigabe selbst entsteht hier.
 */
export const load: PageServerLoad = ({ locals, url }) => {
	const person = requireParent(locals);
	const redirectTo = target(url.searchParams.get('redirectTo'));
	if (locals.sessionId && checkFinanceUnlock(db, locals.sessionId, new Date(), false)) {
		redirect(303, redirectTo);
	}
	return { name: person.name, redirectTo, demoPin: locals.demo ? DEMO_PARENT_PIN : null };
};

export const actions: Actions = {
	unlock: async ({ locals, request }) => {
		const person = requireParent(locals);
		const form = await request.formData();
		const redirectTo = target(formString(form, 'redirectTo'));
		if (!locals.sessionId) return fail(400, { message: 'Bitte neu anmelden.' });
		const result = await unlockFinance(
			db,
			{ id: person.id, name: person.name },
			locals.sessionId,
			formString(form, 'pin')
		);
		if (!result.ok) return fail(result.locked ? 429 : 400, { message: result.message });
		redirect(303, redirectTo);
	},

	/** Finanzen sofort wieder sperren (z. B. bevor jemand anderes das Handy nimmt). */
	lock: ({ locals }) => {
		requireParent(locals);
		if (locals.sessionId) lockFinance(db, locals.sessionId);
		redirect(303, '/finanzen/freigabe');
	}
};
