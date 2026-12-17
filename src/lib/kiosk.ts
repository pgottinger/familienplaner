/**
 * Kioskmodus (Familiengerät): Gemeinsames für Server und Client.
 *
 * Am Familiengerät steht im Cookie `ACTOR_COOKIE` die Person, die gerade etwas tut
 * („Wer bist du?“) – nur für die eine Änderung, die direkt danach abgeschickt wird.
 * Der Server löscht es sofort; die kurze Laufzeit ist nur die Absicherung, falls die
 * Anfrage nie ankommt.
 */
export const ACTOR_COOKIE = 'fp_actor';
export const ACTOR_TTL_SECONDS = 15;

/** Actor-Cookie für die gleich abgeschickte Änderung setzen. */
export function writeActorCookie(personId: string): void {
	const secure = location.protocol === 'https:' ? '; secure' : '';
	document.cookie = `${ACTOR_COOKIE}=${encodeURIComponent(personId)}; path=/; max-age=${ACTOR_TTL_SECONDS}; samesite=lax${secure}`;
}

/**
 * Liest die gerade gewählte Person und löscht das Cookie – für Änderungen, die nicht
 * direkt an den Server gehen, sondern über die Offline-Warteschlange (Einkauf
 * abschließen, Issue #62). Null, wenn niemand gewählt ist (z. B. kein Familiengerät).
 */
export function takeActorCookie(): string | null {
	const prefix = `${ACTOR_COOKIE}=`;
	const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix));
	if (!entry) return null;
	const secure = location.protocol === 'https:' ? '; secure' : '';
	document.cookie = `${ACTOR_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
	return decodeURIComponent(entry.slice(prefix.length)) || null;
}

/**
 * Änderungen, für die am Familiengerät gefragt wird, wer handelt (Issue #65): nur dort,
 * wo die Person zählt – Punkte und Wertung (Todo abhaken, Aufgabe erledigt, Einkauf
 * abschließen), Zuständigkeit (Aufgabe übernehmen) und Bewertung je Person. Alles andere
 * speichert das Gerät ohne Person („angelegt von“ bleibt leer), ebenso den Offline-
 * Einkaufsabgleich (auch Abhaken).
 *
 * Gilt im Browser (`KioskShell` fragt nur hier) und auf dem Server (`hooks.server.ts`
 * lehnt diese Änderungen ohne Auswahl mit 409 ab). Schlüssel: Pfad der Seite, Werte:
 * Namen der Form Actions.
 */
const ACTOR_ACTIONS: readonly (readonly [RegExp, readonly string[]])[] = [
	[/^\/$/, ['toggle', 'choreDone']],
	[/^\/todos(\/[^/]+){0,2}$/, ['toggle']],
	[/^\/aufgaben(\/[^/]+)?$/, ['done', 'take']],
	[/^\/einkauf\/[^/]+$/, ['finish']],
	[/^\/essen$/, ['rate']],
	[/^\/essen\/rezepte\/[^/]+$/, ['rate']]
];

/** Name der Form Action aus der URL (`?/toggle` → "toggle", ohne → "default"). */
export function formActionName(url: URL): string {
	for (const key of url.searchParams.keys()) {
		if (key.startsWith('/')) return key.slice(1);
	}
	return 'default';
}

/** Braucht diese Änderung am Familiengerät die Auswahl „Wer bist du?“? */
export function needsActor(url: URL): boolean {
	const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname;
	const action = formActionName(url);
	return ACTOR_ACTIONS.some(([re, actions]) => re.test(path) && actions.includes(action));
}

/** Für Tests: alle Paare aus Pfadmuster und Action. */
export const ACTOR_ACTION_LIST = ACTOR_ACTIONS;
