import { invalidate, invalidateAll } from '$app/navigation';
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
 *
 * Personenänderungen (Topic `persons`) hört jede Seite mit: Namen, Kürzel und Farben stehen
 * fast überall (auch in der Kopfzeile), deshalb lädt dann die ganze Seite neu.
 */
export function live(...topics: LiveTopic[]): void {
	$effect(() => {
		const all: LiveTopic[] = topics.includes('persons') ? topics : [...topics, 'persons'];
		const query = all.map((t) => `topic=${encodeURIComponent(t)}`).join('&');
		const source = new EventSource(`/api/events?${query}`);
		let pending: ReturnType<typeof setTimeout> | undefined;
		// Gesammelte Topics bis zum Neuladen (kein reaktiver Zustand, daher ein einfaches Array).
		let changed: LiveTopic[] = [];

		source.onmessage = (message) => {
			const event = JSON.parse(String(message.data)) as { topic: LiveTopic };
			if (!changed.includes(event.topic)) changed.push(event.topic);
			// Mehrere schnelle Änderungen zu einem Neuladen zusammenfassen.
			clearTimeout(pending);
			pending = setTimeout(() => {
				const reload = changed;
				changed = [];
				if (reload.includes('persons')) void invalidateAll();
				else for (const t of reload) void invalidate(`live:${t}`);
			}, 150);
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
