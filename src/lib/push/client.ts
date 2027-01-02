/** Push auf diesem Gerät ein- und ausschalten (Browser, Issue #234). Regeln in `device.ts`. */
import { keyBytes, pushSupport, sameKey, type PushSupport } from './device.ts';

/** Zuletzt an den Server gemeldete Adresse; verschwindet mit `Clear-Site-Data`. */
const REPORTED_KEY = 'push-endpoint';

const hasApi = () =>
	'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function deviceSupport(): PushSupport {
	return pushSupport({
		hasApi: hasApi(),
		permission: 'Notification' in window ? Notification.permission : null,
		userAgent: navigator.userAgent,
		maxTouchPoints: navigator.maxTouchPoints,
		standalone: matchMedia('(display-mode: standalone)').matches
	});
}

async function report(subscription: PushSubscription): Promise<void> {
	const res = await fetch('/api/push', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(subscription.toJSON())
	});
	if (!res.ok) throw new Error(`Status ${res.status}`);
	localStorage.setItem(REPORTED_KEY, subscription.endpoint);
}

/** Vorhandene Anmeldung mit passendem Schlüssel oder eine neue. */
async function subscription(publicKey: string): Promise<PushSubscription> {
	const { pushManager } = await navigator.serviceWorker.ready;
	const current = await pushManager.getSubscription();
	if (current && sameKey(current.options.applicationServerKey, publicKey)) return current;
	await current?.unsubscribe();
	return pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: keyBytes(publicKey)
	});
}

/** Nur direkt aus einem Tipp aufrufen: fragt nach der Erlaubnis. */
export async function enablePush(publicKey: string): Promise<'ok' | 'denied' | 'dismissed'> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed';
	await report(await subscription(publicKey));
	return 'ok';
}

/** Erst den Server abmelden: Ab dann kommt nichts mehr, auch wenn der Browser nicht mitspielt. */
export async function disablePush(): Promise<void> {
	const res = await fetch('/api/push', { method: 'DELETE' });
	if (!res.ok) throw new Error(`Status ${res.status}`);
	localStorage.removeItem(REPORTED_KEY);
	const registration = await navigator.serviceWorker.getRegistration();
	await (await registration?.pushManager.getSubscription())?.unsubscribe();
}

/**
 * Beim Öffnen der App, wenn das Gerät laut Server angemeldet ist: Die Demo löscht mit dem
 * Speicher auch den Service Worker und damit die Push-Anmeldung, und Browser vergeben
 * gelegentlich neue Adressen. Dann hier still neu anmelden. Die Erlaubnis bleibt dabei bestehen;
 * ohne sie passiert nichts (gefragt wird nur nach einem Tipp).
 */
export async function restorePush(publicKey: string): Promise<void> {
	if (deviceSupport() !== 'ready' || Notification.permission !== 'granted') return;
	try {
		const current = await subscription(publicKey);
		if (localStorage.getItem(REPORTED_KEY) !== current.endpoint) await report(current);
	} catch {
		// Offline oder vom Browser abgelehnt: beim nächsten Öffnen erneut.
	}
}
