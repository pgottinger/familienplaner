<!--
	Fester Streifen unter der Kopfzeile im Demo-Modus (Issue #222): auf jeder Seite zu sehen,
	damit niemand erfundene für echte Daten hält. „Beenden“ verwirft alles aus der Demo, auch
	Einkaufsänderungen, die noch auf dem Gerät warten.
-->
<script lang="ts">
	import { clearOfflineData } from '#lib/shopping/offline.svelte.ts';
	import Icon from './Icon.svelte';

	let busy = $state<'reset' | 'end' | null>(null);

	async function submit(
		event: SubmitEvent & { currentTarget: HTMLFormElement },
		action: 'reset' | 'end'
	) {
		event.preventDefault();
		const form = event.currentTarget;
		if (busy) return;
		busy = action;
		await clearOfflineData();
		form.submit();
	}

	const button =
		'-my-3 min-h-11 rounded-lg px-1 sm:px-2 font-medium whitespace-nowrap underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600';
</script>

<svelte:window onpageshow={() => (busy = null)} />

<div
	class="flex items-center gap-0.5 border-t border-violet-200 bg-violet-50 py-1.5 px-safe text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-100"
>
	<Icon name="demo" class="mr-1 size-4 shrink-0 max-sm:hidden" />
	<p class="min-w-0 flex-1 truncate">
		<strong>Demo</strong> – erfundene Daten
	</p>
	<form method="POST" action="/demo?/reset" onsubmit={(e) => submit(e, 'reset')}>
		<button type="submit" disabled={busy !== null} class={button}>
			{busy === 'reset' ? 'Moment …' : 'Neu aufsetzen'}
		</button>
	</form>
	<form method="POST" action="/demo?/end" onsubmit={(e) => submit(e, 'end')}>
		<button type="submit" disabled={busy !== null} class={button}>Beenden</button>
	</form>
</div>
