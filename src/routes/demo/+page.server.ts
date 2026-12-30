import { error, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { requireParent } from '#lib/server/auth/index.ts';
import { db } from '#lib/server/db/index.ts';
import { deleteDemoCookie, demo, DEMO_COOKIE, setDemoCookie } from '#lib/server/demo/index.ts';
import { lockFinance } from '#lib/server/finance/index.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Demo-Modus (Issue #222): starten, neu aufsetzen, beenden. Liegt außerhalb von (app), weil
 * die Seite selbst erscheint, wenn es die Demo zum Cookie nicht mehr gibt – dann gibt es
 * weder Person noch Datenbank (`handleEndedDemo` in hooks.server.ts).
 */
export const load: PageServerLoad = ({ locals, cookies }) => {
	if (locals.demo || cookies.get(DEMO_COOKIE) === undefined) redirect(303, '/');
};

/**
 * Nach jedem Umschalten: gespeicherte Seiten und Einkaufslisten auf dem Gerät löschen, auch
 * ohne JavaScript (wie beim Abmelden) – sonst zeigte der Service Worker Daten der anderen Seite.
 */
const CLEAR_STORAGE = { 'clear-site-data': '"storage"' };

export const actions: Actions = {
	/** Nur Eltern, nicht am Familiengerät (`requireParent`). */
	start: async ({ locals, cookies, setHeaders }) => {
		if (locals.demo) redirect(303, '/');
		requireParent(locals);
		const token = await demo.start();
		// Wer die Demo mit „Beenden“ verlässt, kommt nicht ohne PIN an die echten Finanzen.
		if (locals.sessionId) lockFinance(db, locals.sessionId);
		setDemoCookie(cookies, token, !dev);
		setHeaders(CLEAR_STORAGE);
		redirect(303, '/');
	},

	reset: async ({ locals, setHeaders }) => {
		if (!locals.demo) error(403, 'Nur in der Demo möglich.');
		await demo.reset();
		setHeaders(CLEAR_STORAGE);
		redirect(303, '/');
	},

	/** Auch für eine schon beendete Demo: nur das Cookie entfernen. */
	end: ({ locals, cookies, setHeaders }) => {
		if (locals.demo && locals.sessionId) demo.end(locals.sessionId);
		deleteDemoCookie(cookies, !dev);
		setHeaders(CLEAR_STORAGE);
		redirect(303, '/');
	}
};
