<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ShoppingListSelect from '#lib/components/ShoppingListSelect.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('shopping');

	const values = $derived(form?.create?.values);
	const errors = $derived(form?.create?.errors);

	function lastBought(days: number | null): string {
		if (days === null) return 'noch nie gekauft';
		if (days === 0) return 'heute gekauft';
		if (days === 1) return 'gestern gekauft';
		return `zuletzt vor ${days} Tagen`;
	}

	function every(days: number | null): string {
		if (days === 1) return 'täglich';
		if (days === 7) return 'wöchentlich';
		return `alle ${days} Tage`;
	}

	const listNames = $derived(new Map(data.lists.map((l) => [l.id, l.name])));
	const shop = (listId: string | null) => (listId && listNames.get(listId)) || 'alle Listen';

	const articleHref = (id: string) =>
		resolve('/(app)/einkauf/artikel/[articleId]', { articleId: id });
	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
</script>

<svelte:head>
	<title>Stammartikel · Familienplaner</title>
</svelte:head>

<datalist id="catalog-names">
	{#each data.others as a (a.id)}
		<option value={a.name}></option>
	{/each}
</datalist>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einkauf')}>Einkauf</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Stammartikel</h2>
		<p class="mt-1 ui-hint">
			Was regelmäßig gebraucht wird. Fällige Stammartikel erscheinen oben auf der Einkaufsliste als
			Vorschlag.
		</p>
	</div>

	<form method="POST" action="?/create" class="space-y-4 ui-card" use:enhance>
		<h3 class="text-lg font-semibold">Stammartikel hinzufügen</h3>
		<div>
			<label for="new-name" class="ui-label">Artikel</label>
			<input
				id="new-name"
				name="name"
				list="catalog-names"
				value={values?.name ?? ''}
				placeholder="z. B. Milch"
				required
				maxlength="100"
				autocomplete="off"
				class="ui-input"
			/>
			{#if errors?.name}<p class="mt-1 ui-field-error">{errors.name}</p>{/if}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label for="new-interval" class="ui-label">Alle … Tage</label>
				<input
					id="new-interval"
					name="intervalDays"
					type="number"
					inputmode="numeric"
					min="1"
					max="365"
					step="1"
					value={values?.intervalDays ?? '7'}
					required
					class="ui-input"
				/>
			</div>
			<div>
				<label for="new-quantity" class="ui-label">Übliche Menge</label>
				<input
					id="new-quantity"
					name="defaultQuantity"
					value={values?.defaultQuantity ?? ''}
					placeholder="z. B. 2 l"
					maxlength="30"
					autocomplete="off"
					class="ui-input"
				/>
			</div>
		</div>
		{#if errors?.intervalDays}<p class="ui-field-error">{errors.intervalDays}</p>{/if}
		{#if errors?.defaultQuantity}<p class="ui-field-error">{errors.defaultQuantity}</p>{/if}
		<ShoppingListSelect
			id="new-list"
			lists={data.lists}
			value={values ? values.listId : data.defaultListId}
			error={errors?.listId}
		/>
		{#if form?.created}
			<p role="status" class="ui-alert-success">„{form.created}“ ist jetzt Stammartikel.</p>
		{/if}
		<button type="submit" class="ui-btn-primary w-full">Hinzufügen</button>
	</form>

	{#if data.recurring.length > 0}
		<ul class={listClass}>
			{#each data.recurring as a (a.id)}
				<li>
					<a
						href={articleHref(a.id)}
						class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
					>
						<span class="min-w-0 flex-1">
							<span class="flex items-center gap-2">
								<span class="truncate font-medium">{a.name}</span>
								{#if a.defaultQuantity}
									<span class="shrink-0 text-sm text-slate-500 dark:text-slate-400">
										{a.defaultQuantity}
									</span>
								{/if}
							</span>
							<span class="block ui-hint">{every(a.intervalDays)} · {shop(a.listId)}</span>
							<span class="block ui-hint">
								<span
									class={a.status.startsWith('fällig seit') || a.status === 'heute fällig'
										? 'font-medium text-amber-700 dark:text-amber-400'
										: ''}
								>
									{a.status}
								</span>{#if a.daysSince !== null}{` · ${lastBought(a.daysSince)}`}{/if}
							</span>
						</span>
						{#if a.onList}
							<span
								class="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
							>
								auf der Liste
							</span>
						{:else if a.suggested}
							<span
								class="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300"
							>
								Vorschlag
							</span>
						{/if}
						<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p
			class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400"
		>
			Noch keine Stammartikel.
		</p>
	{/if}

	{#if data.others.length > 0}
		<section class="space-y-2">
			<h3
				class="px-1 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
			>
				Weitere Artikel im Katalog ({data.others.length})
			</h3>
			<p class="px-1 ui-hint">
				Alles, was je auf einer Liste stand. Antippen, um es zum Stammartikel zu machen oder zu
				löschen.
			</p>
			<ul class={listClass}>
				{#each data.others as a (a.id)}
					<li>
						<a
							href={articleHref(a.id)}
							class="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"
						>
							<span class="min-w-0 flex-1 truncate">{a.name}</span>
							<span class="shrink-0 text-xs text-slate-500 dark:text-slate-400">
								{lastBought(a.daysSince)}
							</span>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
