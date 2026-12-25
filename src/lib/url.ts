/**
 * Prüfung von Links aus Daten (Rezept-Quelle, Google-Termin), bevor sie als
 * `href` ausgegeben werden: nur `http:`/`https:` (kein `javascript:`, `data:` …).
 * Rein, ohne Abhängigkeiten – auf Client und Server nutzbar.
 */

/** Ist `value` eine http(s)-Adresse? */
export function isWebUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === 'http:' || url.protocol === 'https:';
	} catch {
		return false;
	}
}

/** `value`, wenn es eine http(s)-Adresse ist, sonst null. */
export function webUrlOrNull(value: string | null | undefined): string | null {
	return value && isWebUrl(value) ? value : null;
}
