/**
 * Push-Nachricht (Issue #234), wie sie der Server schickt und der Service Worker anzeigt.
 * Das Format ist „Declarative Web Push“ (`web_push: 8030`): Safari ab iOS 18.4 kann es auch
 * ohne Service Worker anzeigen, alle anderen Browser zeigt `src/service-worker` an.
 */

export interface PushMessage {
	title: string;
	body: string;
	/** Seite der App, die ein Tipp öffnet, z. B. `/todos`. */
	path: string;
	/** Eine neue Nachricht mit gleichem Kennzeichen ersetzt die alte auf dem Handy. */
	tag?: string;
}

/** Nachricht als JSON für den Versand; `origin` ist die Adresse der App. */
export function encodeMessage(message: PushMessage, origin: string): string {
	return JSON.stringify({
		web_push: 8030,
		notification: {
			title: message.title,
			body: message.body,
			lang: 'de',
			navigate: new URL(message.path, origin).href,
			...(message.tag ? { tag: message.tag } : {})
		}
	});
}

/** Pfad einer Adresse innerhalb der App; alles andere führt auf die Startseite. */
export function appPath(target: unknown, origin: string): string {
	if (typeof target !== 'string') return '/';
	try {
		const url = new URL(target, origin);
		return url.origin === origin ? url.pathname + url.search : '/';
	} catch {
		return '/';
	}
}

/**
 * Liest eine empfangene Nachricht. Wirft nie und liefert immer etwas Anzeigbares: Ein Push
 * ohne sichtbare Nachricht kostet in Safari die Erlaubnis.
 */
export function decodeMessage(text: string | null | undefined, origin: string): PushMessage {
	const fallback: PushMessage = { title: 'Familienplaner', body: '', path: '/' };
	let data: unknown;
	try {
		data = JSON.parse(text ?? '');
	} catch {
		return fallback;
	}
	const raw = (data as { notification?: Record<string, unknown> } | null)?.notification;
	if (!raw || typeof raw.title !== 'string' || !raw.title) return fallback;
	return {
		title: raw.title,
		body: typeof raw.body === 'string' ? raw.body : '',
		path: appPath(raw.navigate, origin),
		...(typeof raw.tag === 'string' ? { tag: raw.tag } : {})
	};
}
