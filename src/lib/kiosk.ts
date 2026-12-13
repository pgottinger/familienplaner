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
