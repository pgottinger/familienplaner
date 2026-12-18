<!--
	Freigabe der Finanzen im Browser (Issue #114, E-3, Review S-K1): meldet Bedienung und
	Seitenwechsel höchstens einmal pro Minute an den Server (`POST /api/finanzen/aktiv`) und
	wechselt nach 30 Minuten ohne Nutzung zur PIN-Abfrage, damit keine Beträge auf dem
	Bildschirm stehen bleiben. Ohne JavaScript läuft die Freigabe nur auf dem Server ab.
-->
<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { FINANCE_TOUCH_MS, FINANCE_UNLOCK_MS } from '#lib/finance/unlock.ts';

	let lastActivity = Date.now();
	let lastTouch = Date.now();
	/** Etwas früher als der Server, damit die Seite nie mit abgelaufener Freigabe stehen bleibt. */
	const LIMIT = FINANCE_UNLOCK_MS - FINANCE_TOUCH_MS;

	function lock() {
		const target = page.url.pathname + page.url.search;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt
		void goto(`${resolve('/(app)/finanzen/freigabe')}?redirectTo=${encodeURIComponent(target)}`, {
			invalidateAll: true
		});
	}

	async function touch() {
		lastActivity = Date.now();
		if (Date.now() - lastTouch < FINANCE_TOUCH_MS) return;
		lastTouch = Date.now();
		try {
			const res = await fetch('/api/finanzen/aktiv', { method: 'POST' });
			if (res.status === 403) lock();
		} catch {
			// offline: nichts zu tun, der Zeitgeber sperrt trotzdem
		}
	}

	afterNavigate(({ type }) => {
		if (type !== 'enter') void touch();
	});

	$effect(() => {
		const onUse = () => void touch();
		window.addEventListener('pointerdown', onUse, { passive: true });
		window.addEventListener('keydown', onUse);
		const timer = setInterval(() => {
			if (Date.now() - lastActivity >= LIMIT) lock();
		}, 15_000);
		return () => {
			window.removeEventListener('pointerdown', onUse);
			window.removeEventListener('keydown', onUse);
			clearInterval(timer);
		};
	});
</script>
