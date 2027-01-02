<!--
	„Mein Konto“ → Benachrichtigungen (Issue #234): Push auf diesem Gerät ein- und ausschalten
	(nur mit JavaScript) und wählen, was die Person bekommt (gilt für alle ihre Geräte).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { deviceSupport, disablePush, enablePush } from '#lib/push/client.ts';
	import type { PushSupport } from '#lib/push/device.ts';
	import { DEMO_BLOCKED_MESSAGE } from '#lib/demo.ts';

	interface Props {
		/** null = hier nicht möglich (Demo, Familiengerät, Adresse der App fehlt). */
		push: {
			publicKey: string;
			enabled: boolean;
			settings: {
				todoAssigned: boolean;
				todoDue: boolean;
				statusWarnings: boolean;
				remindAt: string;
			};
		} | null;
		demo: boolean;
		isAdmin: boolean;
		error?: string;
	}
	let { push, demo, isAdmin, error }: Props = $props();

	let support = $state<PushSupport | null>(null);
	let busy = $state(false);
	let deviceError = $state<string | null>(null);
	onMount(() => (support = deviceSupport()));

	const enabled = $derived(!!push?.enabled && support === 'ready');

	async function toggle() {
		if (!push) return;
		busy = true;
		deviceError = null;
		try {
			if (enabled) await disablePush();
			else {
				const result = await enablePush(push.publicKey);
				if (result === 'dismissed')
					deviceError = 'Ohne Erlaubnis kommen keine Benachrichtigungen an.';
			}
			await invalidateAll();
		} catch {
			deviceError = 'Das hat nicht geklappt. Bitte mit Verbindung noch einmal versuchen.';
		} finally {
			support = deviceSupport();
			busy = false;
		}
	}
</script>

<section class="ui-card" aria-labelledby="push-title">
	<h2 id="push-title" class="text-lg font-semibold">Benachrichtigungen</h2>
	{#if !push}
		<p class="mt-2 ui-hint">{demo ? DEMO_BLOCKED_MESSAGE : 'Auf diesem Gerät nicht verfügbar'}</p>
	{:else}
		<div class="mt-2 flex min-h-11 items-center justify-between gap-3">
			<span id="push-device" class="font-medium">Auf diesem Gerät</span>
			{#if support === 'ready'}
				<button
					type="button"
					role="switch"
					aria-checked={enabled}
					aria-labelledby="push-device"
					disabled={busy}
					onclick={toggle}
					class="-mr-1 flex min-h-11 items-center px-1 disabled:opacity-60"
				>
					<span
						class={[
							'flex h-7 w-12 items-center rounded-full p-1 transition-colors',
							enabled ? 'justify-end bg-teal-700' : 'bg-slate-400 dark:bg-slate-600'
						]}
					>
						<span class="size-5 rounded-full bg-white shadow-sm"></span>
					</span>
				</button>
			{/if}
		</div>
		{#if support === 'install'}
			<p class="ui-hint">
				Auf iPhone und iPad zuerst die App über „Teilen“ zum Home-Bildschirm hinzufügen und von dort
				öffnen.
			</p>
		{:else if support === 'denied'}
			<p class="ui-hint">
				Benachrichtigungen sind für die App gesperrt. Bitte in den Einstellungen des Geräts
				erlauben.
			</p>
		{:else if support === 'unsupported'}
			<p class="ui-hint">Dieser Browser unterstützt keine Benachrichtigungen.</p>
		{/if}
		<noscript><p class="ui-hint">Zum Einschalten ist JavaScript nötig.</p></noscript>
		{#if busy}<p class="ui-hint" role="status">Einen Moment …</p>{/if}
		{#if deviceError}<p class="ui-field-error" role="alert">{deviceError}</p>{/if}

		{#if enabled}
			<form method="POST" action="?/testPush" class="mt-2" use:enhance>
				<button type="submit" class="ui-btn-secondary w-full">Testnachricht senden</button>
			</form>
		{/if}

		<form
			method="POST"
			action="?/savePush"
			class="mt-4 space-y-5 border-t border-slate-200 pt-4 dark:border-slate-800"
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
		>
			<!-- Gruppen heißen wie der Bereich im Menü, aus dem die Nachricht kommt. -->
			<fieldset>
				<legend class="ui-section-title">Todos</legend>
				<label class="mt-1 flex min-h-11 items-center gap-3">
					<input
						type="checkbox"
						name="todoAssigned"
						checked={push.settings.todoAssigned}
						class="ui-checkbox"
					/>
					Neue Todos für mich
				</label>
				<label class="flex min-h-11 items-center gap-3">
					<input
						type="checkbox"
						name="todoDue"
						checked={push.settings.todoDue}
						class="ui-checkbox"
					/>
					Heute fällige Todos
				</label>
				<label for="remind-at" class="mt-1 ui-label">Uhrzeit der Erinnerung</label>
				<input
					id="remind-at"
					name="remindAt"
					type="time"
					required
					value={push.settings.remindAt}
					class="ui-input"
				/>
			</fieldset>
			{#if isAdmin}
				<fieldset>
					<legend class="ui-section-title">Einstellungen</legend>
					<label class="mt-1 flex min-h-11 items-center gap-3">
						<input
							type="checkbox"
							name="statusWarnings"
							checked={push.settings.statusWarnings}
							class="ui-checkbox"
						/>
						Betriebswarnungen
					</label>
				</fieldset>
			{/if}
			{#if error}<p class="ui-field-error">{error}</p>{/if}
			<button type="submit" class="ui-btn-primary w-full">Speichern</button>
		</form>
	{/if}
</section>
