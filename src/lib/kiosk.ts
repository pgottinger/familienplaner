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
 * Schlüssel: Route-ID (`event.route.id`), Werte: Namen der Form Actions. Der Server
 * (`hooks.server.ts`) entscheidet über die Route-ID, die SvelteKit aus dem dekodierten
 * Pfad bestimmt, und lehnt diese Änderungen ohne Auswahl mit 409 ab – kodierte Pfade
 * (`/to%64os/…`) oder ein Schrägstrich am Ende ändern daran nichts (TM-05, Issue #97).
 * Im Browser fragt `KioskShell` vor dem Absenden (`needsActor`, nur Bedienung).
 * Nur einfache Parameter (`[id]`) – optionale oder Rest-Parameter kann `needsActor`
 * nicht abbilden (Test in kiosk.spec.ts).
 */
const ACTOR_ACTIONS: Readonly<Record<string, readonly string[]>> = {
	'/(app)': ['toggle', 'choreDone'],
	'/(app)/todos': ['toggle'],
	'/(app)/todos/[id]': ['toggle'],
	'/(app)/todos/[id]/[itemId]': ['toggle'],
	'/(app)/aufgaben': ['done', 'take'],
	'/(app)/aufgaben/[id]': ['done', 'take'],
	'/(app)/einkauf/[id]': ['finish'],
	'/(app)/essen': ['rate'],
	'/(app)/essen/rezepte/[id]': ['rate']
};

/** Name der Form Action aus der URL (`?/toggle` → "toggle", ohne → "default"). */
export function formActionName(url: URL): string {
	for (const key of url.searchParams.keys()) {
		if (key.startsWith('/')) return key.slice(1);
	}
	return 'default';
}

/**
 * Braucht diese Action am Familiengerät die Auswahl „Wer bist du?“? Für den Server:
 * `routeId` ist `event.route.id` (null, wenn keine Route passt).
 */
export function routeNeedsActor(routeId: string | null, action: string): boolean {
	if (routeId === null || !Object.hasOwn(ACTOR_ACTIONS, routeId)) return false;
	return ACTOR_ACTIONS[routeId].includes(action);
}

/** Pfad (ohne Gruppen) einer Route-ID als Muster: `/(app)/todos/[id]` → `/todos/<eins>`. */
function routePattern(routeId: string): RegExp {
	const parts = routeId
		.split('/')
		.filter((p) => p !== '' && !/^\(.+\)$/.test(p))
		.map((p) => (/^\[[a-zA-Z]+\]$/.test(p) ? '[^/]+' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
	return new RegExp(`^/${parts.join('/')}$`);
}

const ACTOR_PATTERNS = Object.entries(ACTOR_ACTIONS).map(
	([routeId, actions]) => [routePattern(routeId), actions] as const
);

/**
 * Für den Browser (`KioskShell`): Braucht das Absenden an diese URL die Auswahl? Bildet
 * die Route-IDs auf den dekodierten Pfad ab (ohne Schrägstrich am Ende). Nur Bedienung –
 * maßgeblich ist `routeNeedsActor` im Hook.
 */
export function needsActor(url: URL): boolean {
	let path: string;
	try {
		path = decodeURIComponent(url.pathname);
	} catch {
		return false;
	}
	if (path.length > 1) path = path.replace(/\/+$/, '');
	const action = formActionName(url);
	return ACTOR_PATTERNS.some(([re, actions]) => re.test(path) && actions.includes(action));
}

/** Für Tests: alle Route-IDs mit ihren Actions. */
export const ACTOR_ACTION_LIST: readonly (readonly [string, readonly string[]])[] =
	Object.entries(ACTOR_ACTIONS);
