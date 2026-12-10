import { invalidate } from '$app/navigation';
import type { LiveTopic } from './live-topics.ts';

/**
 * Live-Aktualisierung für eine Seite: hört auf Server-Sent Events und lädt die
 * Daten neu, die mit `depends('live:<topic>')` markiert sind.
 *
 * Verwendung in einer Komponente (im <script>-Block, nicht in einem Effekt):
 *
 *   live('shopping');
 *
 * und im zugehörigen `load`: `depends('live:shopping')`.
 */
export function live(...topics: LiveTopic[]): void {
	$effect(() => {
		const query = topics.map((t) => `topic=${encodeURIComponent(t)}`).join('&');
		const source = new EventSource(`/api/events?${query}`);
		let pending: ReturnType<typeof setTimeout> | undefined;

		source.onmessage = (message) => {
			const event = JSON.parse(String(message.data)) as { topic: LiveTopic };
			// Mehrere schnelle Änderungen zu einem Neuladen zusammenfassen.
			clearTimeout(pending);
			pending = setTimeout(() => void invalidate(`live:${event.topic}`), 150);
		};

		// Nach Rückkehr aus dem Hintergrund (Handy entsperrt) sofort aktualisieren,
		// weil Ereignisse in der Zwischenzeit verpasst sein können.
		const onVisible = () => {
			// Ohne Netz nicht neu laden (sonst zeigt SvelteKit eine Fehlerseite).
			if (document.visibilityState === 'visible' && navigator.onLine) {
				for (const t of topics) void invalidate(`live:${t}`);
			}
		};
		document.addEventListener('visibilitychange', onVisible);

		return () => {
			clearTimeout(pending);
			source.close();
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
}
