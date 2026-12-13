<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form?.values ?? data.item);
	const backHref = $derived(resolve('/(app)/einkauf/[id]', { id: data.list.id }));
</script>

<svelte:head>
	<title>{data.item.name} bearbeiten · Familienplaner</title>
</svelte:head>

<datalist id="article-names">
	{#each data.articleNames as name (name)}
		<option value={name}></option>
	{/each}
</datalist>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={backHref}>{data.list.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold break-words">Eintrag bearbeiten</h2>
	</div>

	<form method="POST" action="?/update" class="space-y-4 ui-card" use:enhance>
		<div>
			<label for="item-name" class="ui-label">Artikel</label>
			<input
				id="item-name"
				name="name"
				list="article-names"
				value={values.name}
				required
				maxlength="100"
				autocomplete="off"
				class="ui-input"
			/>
			{#if form?.errors.name}<p class="mt-1 ui-field-error">{form.errors.name}</p>{/if}
		</div>
		<div>
			<label for="item-quantity" class="ui-label">
				Menge <span class="font-normal">(optional)</span>
			</label>
			<input
				id="item-quantity"
				name="quantity"
				value={values.quantity ?? ''}
				placeholder="z. B. 2 kg"
				maxlength="30"
				autocomplete="off"
				class="ui-input"
			/>
			{#if form?.errors.quantity}<p class="mt-1 ui-field-error">{form.errors.quantity}</p>{/if}
		</div>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	{#if data.article}
		<a
			href={resolve('/(app)/einkauf/artikel/[articleId]', { articleId: data.article.id })}
			class="flex items-center justify-between gap-3 ui-card hover:bg-slate-50 dark:hover:bg-slate-800"
		>
			<span>
				<span class="block font-medium">
					{data.article.recurring ? 'Stammartikel bearbeiten' : 'Als Stammartikel merken'}
				</span>
				<span class="block ui-hint">
					{data.article.recurring
						? `Wird alle ${data.article.intervalDays} Tage vorgeschlagen`
						: 'Regelmäßig vorschlagen lassen'}
				</span>
			</span>
			<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
		</a>
	{/if}

	<!-- Löscht über die Liste: Dort erscheint „Rückgängig“ (bewusst ohne use:enhance). -->
	<form method="POST" action="{backHref}?/delete">
		<input type="hidden" name="id" value={data.item.id} />
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" />
			Von der Liste löschen
		</button>
	</form>
</div>
