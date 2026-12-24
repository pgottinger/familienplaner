<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const value = $derived(form?.value ?? String(data.retentionDays));
	const error = $derived(form?.error);

	function size(bytes: number): string {
		if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`;
		if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
		return `${Math.ceil(bytes / 1024)} KB`;
	}
	const photos = $derived(data.usage.count === 1 ? '1 Foto' : `${data.usage.count} Fotos`);
</script>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Anhänge</h2>
	</div>

	<p class="ui-hint">{photos}, belegt {size(data.usage.bytes)} von {size(data.maxBytes)}.</p>

	<form
		method="POST"
		action="?/save"
		class="space-y-4 ui-card"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<div>
			<label for="retention" class="ui-label">Löschen nach (Tage)</label>
			<input
				id="retention"
				name="retentionDays"
				type="number"
				inputmode="numeric"
				min="1"
				max="365"
				required
				{value}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby="retention-hint"
				class="ui-input"
			/>
			<p id="retention-hint" class="mt-1 ui-hint">Nach dem Erledigen bzw. dem Ende des Termins.</p>
			{#if error}<p class="mt-1 ui-field-error">{error}</p>{/if}
		</div>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>
</div>

<Toast message={form?.saved ? 'Gespeichert.' : null} />
