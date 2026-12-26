/**
 * Eingeklappte Seitenleiste (Issue #132): Die Wahl gilt je Gerät und steht in einem Cookie,
 * damit der Server die Leiste gleich in der richtigen Breite ausliefert (kein Springen beim
 * Laden). Das Cookie ist reine Darstellung und enthält nichts Persönliches.
 */
export const SIDEBAR_COOKIE = 'fp_seitenleiste';
const COLLAPSED = 'schmal';

/** Wert des Cookies → eingeklappt? Fehlt es oder ist es unbekannt: ausgeklappt. */
export function isSidebarCollapsed(value: string | undefined): boolean {
	return value === COLLAPSED;
}

/** Wie `isSidebarCollapsed`, aus `document.cookie` gelesen. */
export function sidebarCollapsedFrom(cookies: string): boolean {
	return cookies.split('; ').includes(`${SIDEBAR_COOKIE}=${COLLAPSED}`);
}

/** Zeile für `document.cookie`: ein Jahr merken bzw. beim Ausklappen löschen. */
export function sidebarCookie(collapsed: boolean, secure: boolean): string {
	const maxAge = collapsed ? 60 * 60 * 24 * 365 : 0;
	const value = collapsed ? COLLAPSED : '';
	return `${SIDEBAR_COOKIE}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure ? '; secure' : ''}`;
}
