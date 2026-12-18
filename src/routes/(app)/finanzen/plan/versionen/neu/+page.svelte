<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form?.values ?? data.values);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
</script>

<svelte:head>
	<title>Neue Version · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/plan/versionen')}>Versionen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Version</h2>
	</div>
	<form method="POST" class="space-y-4 ui-card" use:enhance>
		<div>
			<label for="v-name" class="ui-label">Name</label>
			<input
				id="v-name"
				name="name"
				value={values.name}
				maxlength="40"
				required
				class="ui-input"
				aria-describedby={errors.name ? 'v-name-error' : undefined}
			/>
			{#if errors.name}<p id="v-name-error" class="mt-1 ui-field-error">{errors.name}</p>{/if}
		</div>
		<div>
			<label for="v-from" class="ui-label">Gilt ab</label>
			<input
				id="v-from"
				name="validFrom"
				type="month"
				value={values.validFrom}
				required
				placeholder="JJJJ-MM"
				class="ui-input"
				aria-describedby={errors.validFrom ? 'v-from-error' : undefined}
			/>
			{#if errors.validFrom}<p id="v-from-error" class="mt-1 ui-field-error">
					{errors.validFrom}
				</p>{/if}
		</div>
		<div>
			<label for="v-copy" class="ui-label">Kopie von</label>
			<select id="v-copy" name="copyFrom" class="ui-input">
				<option value="">leer beginnen</option>
				{#each data.versions as v (v.id)}
					<option value={v.id} selected={v.id === values.copyFrom}>Version {v.name}</option>
				{/each}
			</select>
			{#if errors.copyFrom}<p class="mt-1 ui-field-error">{errors.copyFrom}</p>{/if}
		</div>
		{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
		<button type="submit" class="ui-btn-primary w-full">Anlegen</button>
	</form>
</div>
