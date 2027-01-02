/** Kann dieses Gerät Push-Nachrichten bekommen? (Issue #234) Reine Regeln, ohne Browser-APIs. */

export type PushSupport =
	/** Einschalten möglich (die Erlaubnis fragt das System beim Tipp ab). */
	| 'ready'
	/** iPhone/iPad im Browser: erst zum Home-Bildschirm hinzufügen. */
	| 'install'
	/** Früher abgelehnt: nur in den Einstellungen des Geräts zu ändern. */
	| 'denied'
	| 'unsupported';

export interface DeviceFacts {
	/** Service Worker, Push und Notification vorhanden. */
	hasApi: boolean;
	permission: 'default' | 'granted' | 'denied' | null;
	userAgent: string;
	maxTouchPoints: number;
	/** Vom Home-Bildschirm gestartet. */
	standalone: boolean;
}

/** iPads melden sich als Mac, haben aber einen Touchscreen. */
function isAppleMobile({ userAgent, maxTouchPoints }: DeviceFacts): boolean {
	return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export function pushSupport(facts: DeviceFacts): PushSupport {
	if (facts.hasApi) return facts.permission === 'denied' ? 'denied' : 'ready';
	return isAppleMobile(facts) && !facts.standalone ? 'install' : 'unsupported';
}

/** Öffentlicher Schlüssel (base64url) in der Form, die `subscribe` in allen Browsern nimmt. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
	const base64 = base64url.replaceAll('-', '+').replaceAll('_', '/');
	return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Gehört die Anmeldung im Browser zu diesem Schlüssel des Servers? */
export function sameKey(current: ArrayBuffer | null | undefined, expected: string): boolean {
	if (!current) return false;
	const a = new Uint8Array(current);
	const b = keyBytes(expected);
	return a.length === b.length && a.every((v, i) => v === b[i]);
}
