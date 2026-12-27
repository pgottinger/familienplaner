/**
 * Gemeinsames für die Routen der Finanzen (Issue #114). Jede Route ruft als erste Zeile
 * `requireFinance(event)`: Das prüft die Rolle (`requireParent`, Schicht 3) und danach die
 * Freigabe mit PIN (E-3). Ohne Freigabe leiten Seitenaufrufe auf `/finanzen/freigabe` um,
 * Änderungen bekommen 403.
 */
import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { listPersons, requireParent } from '#lib/server/auth/index.ts';
import { publish } from '#lib/server/events.ts';
import { listAccounts, listCategories, listLoans, type Actor } from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { undoLabel } from '#lib/server/finance/undo.ts';
// Direkt aus unlock.ts, damit der Guard-Test die Freigabe gezielt ersetzen kann.
import { checkFinanceUnlock } from '#lib/server/finance/unlock.ts';

export const UNLOCK_EXPIRED =
	'Die Freigabe ist abgelaufen. Bitte die Seite neu laden und die PIN eingeben.';

/**
 * Rolle und Freigabe prüfen. Verlängert wird die Freigabe nur durch echte Nutzung (wie
 * `isSessionActivity`): Änderungen und Seitenaufrufe, nicht durch `__data.json`, das auch
 * nach Live-Meldungen geladen wird – sonst hielte ein offener Tab sie ewig am Leben. Die
 * Navigation im Browser meldet sich deshalb zusätzlich über `POST /api/finanzen/aktiv`.
 */
export function requireFinance(event: {
	locals: App.Locals;
	url: URL;
	request: Request;
	isDataRequest?: boolean;
}): Actor {
	const person = requireParent(event.locals);
	const sessionId = event.locals.sessionId;
	const read = event.request.method === 'GET' || event.request.method === 'HEAD';
	const activity = !read || !event.isDataRequest;
	if (!sessionId || !checkFinanceUnlock(db, sessionId, new Date(), activity)) {
		if (read) {
			const target = event.url.pathname + event.url.search;
			redirect(303, `/finanzen/freigabe?redirectTo=${encodeURIComponent(target)}`);
		}
		error(403, UNLOCK_EXPIRED);
	}
	return { id: person.id, name: person.name };
}

/** Live-Meldung ohne IDs und Personen (Kommentar 3: nur `{ topic }`). */
export function notifyFinance(): void {
	publish({ topic: 'finance' });
}

/** Text-Wert eines Formularfelds oder null. */
export function formId(form: FormData, key: string): string | null {
	const v = form.get(key);
	return typeof v === 'string' && v ? v : null;
}

/**
 * Leiste „… gelöscht – Rückgängig“ nach dem Löschen: Die Action leitet auf die Liste mit
 * `?geloescht=<Schlüssel>` um, damit Neuladen nichts erneut sendet. Der Schlüssel taugt nur für
 * die Person, die gelöscht hat, und nur für dieses Ziel (`scope`: Konto, Modell, Version).
 */
export function deletedToast(
	event: Parameters<typeof requireFinance>[0],
	kind: string,
	scope: string
): { label: string; token: string } | null {
	const token = event.url.searchParams.get('geloescht');
	if (!token || !isUuid(token)) return null;
	const label = undoLabel(db, kind, scope, token, requireFinance(event).id);
	return label === null ? null : { label, token };
}

/**
 * Auswahl für das Posten-Formular: Kategorien, Konten, auf die gebucht werden darf
 * (nicht archiviert, oder schon im Posten), und Kredite für den Verweis.
 */
export function itemFormOptions(own: string[] = []) {
	const categories = listCategories(db).map((c) => ({ id: c.id, name: c.name, stage: c.stage }));
	const accounts = listAccounts(db)
		.filter((a) => !a.archivedAt || own.includes(a.id))
		.map((a) => ({ id: a.id, name: a.name }));
	// Kredite für den Verweis (E-20).
	const loans = listLoans(db).map((l) => ({ id: l.id, name: l.name }));
	return { categories, accounts, loans };
}

/** Personen als mögliche Inhaber eines Kontos; `isParent` für die Chips der Vollmacht. */
export function ownerOptions() {
	return listPersons(db).map((p) => ({ id: p.id, name: p.name, isParent: p.role === 'parent' }));
}
