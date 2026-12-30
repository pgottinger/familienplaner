<!-- Freigabe mit PIN (Issue #114, E-3, Bild 12): dieselbe PIN wie beim Anmelden, gilt
     30 Minuten ohne Nutzung. Fehlversuche zählen zur normalen Sperre. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);

	function focusOnMount(el: HTMLElement) {
		el.focus();
	}
</script>

<svelte:head>
	<title>Finanzen entsperren · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-sm space-y-4 pt-4">
	<div class="text-center">
		<Icon name="wallet" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
		<h2 class="mt-2 text-2xl font-bold">Finanzen entsperren</h2>
		<p class="text-slate-600 dark:text-slate-400">PIN von {data.name}</p>
		{#if data.demoPin}
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				In der Demo lautet die PIN <strong>{data.demoPin}</strong>.
			</p>
		{/if}
	</div>
	<form
		action="?/unlock"
		method="POST"
		class="space-y-4 ui-card"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update();
				submitting = false;
			};
		}}
	>
		<input type="hidden" name="redirectTo" value={data.redirectTo} />
		<input
			type="text"
			name="username"
			value={data.name}
			autocomplete="username"
			class="hidden"
			readonly
			tabindex="-1"
			aria-hidden="true"
		/>
		<div>
			<label for="freigabe-pin" class="ui-label">PIN</label>
			<input
				{@attach focusOnMount}
				id="freigabe-pin"
				name="pin"
				type="password"
				inputmode="numeric"
				pattern={'[0-9]{4,8}'}
				maxlength="8"
				required
				autocomplete="current-password"
				aria-invalid={form?.message ? 'true' : undefined}
				aria-describedby={form?.message ? 'freigabe-error' : undefined}
				class="ui-input text-center text-2xl tracking-[0.5em]"
			/>
		</div>
		{#if form?.message}
			<p id="freigabe-error" role="alert" class="ui-alert-error">{form.message}</p>
		{/if}
		<button type="submit" disabled={submitting} class="ui-btn-primary w-full">Entsperren</button>
	</form>
</div>
