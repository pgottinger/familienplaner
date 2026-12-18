<script lang="ts">
	import {
		DEVICE_SESSION_IDLE_MS,
		DEVICE_SESSION_TOUCH_MS,
		deviceSessionEnd
	} from '#lib/device-session.ts';
	import Icon from './Icon.svelte';

	/**
	 * Hinweis in der Kopfzeile bei persönlicher Anmeldung am Familiengerät (Issue #94).
	 * Steht fest, solange die Sitzung läuft (kein Countdown, nichts springt).
	 *
	 * Bedienung (Tippen, Tasten) meldet der Hinweis höchstens einmal pro Minute an den
	 * Server (`POST /api/sitzung`), weil Datenabrufe dort nicht als Aktivität zählen. Nach
	 * 15 Minuten ohne Bedienung bzw. nach der Höchstdauer meldet er selbst ab. Ohne
	 * JavaScript läuft die Sitzung auf dem Server ab (Seitenaufrufe und Formulare zählen).
	 */
	interface Props {
		person: CurrentPerson;
		/** Spätestes Ende der Sitzung (ms seit 1970). */
		endsAt: number;
	}

	let { person, endsAt }: Props = $props();

	let form: HTMLFormElement | undefined = $state();

	$effect(() => {
		// Der Server rechnet ab der zuletzt gezählten Anfrage (Seitenaufruf beim Laden bzw.
		// Touch) und schreibt das Ende höchstens einmal pro Minute. Ab `lastTouch` minus
		// dieser Minute gerechnet meldet der Browser nie später ab als der Server.
		let lastTouch = Date.now();
		let retryAt = 0;

		const touch = async () => {
			try {
				const res = await fetch('/api/sitzung', { method: 'POST' });
				// Sitzung auf dem Server schon beendet: zurück in den Kioskmodus.
				if (res.status === 401 || res.status === 409) location.assign('/');
			} catch {
				// Offline: nichts zu tun, der Zeitgeber meldet notfalls ab.
			}
		};
		const onActivity = () => {
			const now = Date.now();
			if (now - lastTouch >= DEVICE_SESSION_TOUCH_MS) {
				lastTouch = now;
				void touch();
			}
		};
		const check = () => {
			const now = Date.now();
			if (
				!form ||
				now < retryAt ||
				now < deviceSessionEnd(lastTouch - DEVICE_SESSION_TOUCH_MS, endsAt)
			)
				return;
			// Über das Formular, damit das Layout offline gespeicherte Daten vorher überträgt.
			// Bricht jemand dort ab (Rückfrage), in 15 Minuten erneut versuchen.
			retryAt = now + DEVICE_SESSION_IDLE_MS;
			form.requestSubmit();
		};
		const events = ['pointerdown', 'keydown'] as const;
		for (const e of events) window.addEventListener(e, onActivity, { passive: true });
		document.addEventListener('visibilitychange', check);
		const timer = setInterval(check, 15_000);
		return () => {
			for (const e of events) window.removeEventListener(e, onActivity);
			document.removeEventListener('visibilitychange', check);
			clearInterval(timer);
		};
	});
</script>

<div
	class="flex items-center gap-2 border-t border-amber-200 bg-amber-50 py-1.5 px-safe text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
>
	<Icon name="tablet" class="size-4 shrink-0" />
	<p class="min-w-0 flex-1 truncate">
		Am Familiengerät persönlich angemeldet als <strong>{person.name}</strong>
	</p>
	<form bind:this={form} method="POST" action="/logout">
		<button
			type="submit"
			class="-my-3 min-h-11 rounded-lg px-3 font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600"
		>
			Abmelden
		</button>
	</form>
</div>
