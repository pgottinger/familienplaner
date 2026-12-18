import { error } from '@sveltejs/kit';
import { subscribe, type LiveEvent, type LiveTopic } from '#lib/server/events.ts';
import { LIVE_TOPICS, PARENT_ONLY_TOPICS } from '#lib/live-topics.ts';
import { parentAccess } from '#lib/server/auth/index.ts';
import type { RequestHandler } from './$types';

/**
 * Server-Sent Events: meldet Änderungen an Listen live an alle offenen Geräte.
 * `?topic=shopping` (mehrfach erlaubt) filtert die Bereiche. Meldungen der Finanzen
 * (`finance`) bekommen nur Eltern, nie Kinder oder das Familiengerät (Issue #114).
 */
export const GET: RequestHandler = ({ locals, url, request }) => {
	if (!locals.person) error(401, 'Nicht angemeldet');

	const wanted = url.searchParams
		.getAll('topic')
		.filter((t): t is LiveTopic => (LIVE_TOPICS as readonly string[]).includes(t));
	const allowed = (t: LiveTopic) =>
		!PARENT_ONLY_TOPICS.includes(t) || parentAccess(locals) === 'ok';
	const topics = new Set<LiveTopic>((wanted.length ? wanted : LIVE_TOPICS).filter(allowed));

	const encoder = new TextEncoder();
	let cleanup = () => {};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (chunk: string) => {
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					cleanup();
				}
			};

			// Hinweis an den Browser: nach Verbindungsabbruch nach 3 s neu verbinden.
			send('retry: 3000\n\n');

			const unsubscribe = subscribe((event: LiveEvent) => {
				if (topics.has(event.topic)) send(`data: ${JSON.stringify(event)}\n\n`);
			});
			// Kommentarzeile alle 25 s hält die Verbindung durch Proxys hindurch offen.
			const heartbeat = setInterval(() => send(': ping\n\n'), 25_000);

			cleanup = () => {
				clearInterval(heartbeat);
				unsubscribe();
			};
			request.signal.addEventListener('abort', () => {
				cleanup();
				try {
					controller.close();
				} catch {
					// bereits geschlossen
				}
			});
		},
		cancel() {
			cleanup();
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store',
			connection: 'keep-alive',
			'x-accel-buffering': 'no'
		}
	});
};
