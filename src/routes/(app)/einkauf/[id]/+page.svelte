<script lang="ts">
	import { tick } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import ShoppingCheckRow from '#lib/components/ShoppingCheckRow.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import ShoppingListChips from '#lib/components/ShoppingListChips.svelte';
	import ShoppingSuggestions from '#lib/components/ShoppingSuggestions.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('shopping');

	type Item = (typeof data.items)[number];

	// Optimistisches Abhaken: Der gewünschte Zustand gilt sofort, bis der Server
	// geantwortet und die Daten neu geladen hat. `v` verhindert, dass eine ältere
	// Antwort den Zustand eines späteren Tipps überschreibt.
	let pending = $state<Record<string, { checked: boolean; at: number; v: number }>>({});
	let version = 0;
	let connectionError = $state(false);
	let nameInput: HTMLInputElement | undefined = $state();

	const items = $derived(
		data.items.map((i): Item => {
			const p = pending[i.id];
			if (!p) return i;
			return { ...i, checkedAt: p.checked ? (i.checkedAt ?? p.at) : null };
		})
	);
	const openItems = $derived(items.filter((i) => i.checkedAt === null));
	// Zuletzt abgehakt zuerst – so lässt sich ein Fehltipp schnell zurücknehmen.
	const cartItems = $derived(
		items.filter((i) => i.checkedAt !== null).sort((a, b) => b.checkedAt! - a.checkedAt!)
	);

	function toggle(item: Item): SubmitFunction {
		return () => {
			const v = ++version;
			pending[item.id] = { checked: item.checkedAt === null, at: Date.now(), v };
			return async ({ result, update }) => {
				if (result.type === 'error') {
					// Netz weg o. Ä.: Haken zurücksetzen statt Fehlerseite im Laden.
					connectionError = true;
				} else {
					connectionError = false;
					await update({ reset: false });
				}
				if (pending[item.id]?.v === v) delete pending[item.id];
			};
		};
	}

	const quiet: SubmitFunction = () => {
		return async ({ result, update }) => {
			connectionError = result.type === 'error';
			if (!connectionError) await update({ reset: false });
		};
	};

	const addSubmit: SubmitFunction = () => {
		return async ({ result, update }) => {
			connectionError = result.type === 'error';
			if (connectionError) return;
			await update({ reset: result.type === 'success' });
			// Tastatur offen lassen für den nächsten Artikel.
			await tick();
			nameInput?.focus();
		};
	};

	const finishSubmit: SubmitFunction = ({ cancel }) => {
		if (!confirm(`${cartItems.length} Artikel aus dem Wagen von der Liste nehmen?`)) {
			cancel();
			return;
		}
		return async ({ result, update }) => {
			connectionError = result.type === 'error';
			if (!connectionError) await update({ reset: false });
		};
	};
</script>

<svelte:head>
	<title>{data.list.name} · Familienplaner</title>
</svelte:head>

<datalist id="article-names">
	{#each data.articleNames as name (name)}
		<option value={name}></option>
	{/each}
</datalist>

<div class="mx-auto max-w-xl space-y-4">
	<BackLink href={resolve('/(app)/einkauf')}>Alle Listen</BackLink>
	<div class="flex items-center justify-between gap-3">
		<h2 class="min-w-0 truncate text-2xl font-bold">{data.list.name}</h2>
		<a
			href={data.editing
				? resolve('/(app)/einkauf/[id]', { id: data.list.id })
				: resolve('/(app)/einkauf/[id]?bearbeiten', { id: data.list.id })}
			class={[
				'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold',
				data.editing
					? 'bg-teal-700 text-white dark:bg-teal-600'
					: 'text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950'
			]}
		>
			{data.editing ? 'Fertig' : 'Bearbeiten'}
		</a>
	</div>

	<ShoppingListChips lists={data.lists} activeId={data.list.id} creating={data.creatingList} />

	{#if data.creatingList}
		<form
			method="POST"
			action="?neu&/createList"
			class="space-y-2 ui-card"
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
		>
			<label for="new-list" class="ui-label">Neue Liste</label>
			<input
				{@attach (el: HTMLInputElement) => el.focus()}
				id="new-list"
				name="name"
				placeholder="z. B. Rewe, dm, Wochenmarkt"
				value={form?.createList?.values.name ?? ''}
				required
				maxlength="50"
				autocomplete="off"
				enterkeyhint="done"
				class="ui-input"
			/>
			{#if form?.createList?.errors.name}
				<p class="ui-field-error">{form.createList.errors.name}</p>
			{/if}
			<div class="flex gap-2 pt-1">
				<a
					href={resolve('/(app)/einkauf/[id]', { id: data.list.id })}
					class="ui-btn-secondary flex-1"
				>
					Abbrechen
				</a>
				<button type="submit" class="ui-btn-primary flex-1">Anlegen</button>
			</div>
		</form>
	{/if}

	{#if connectionError}
		<p role="alert" class="ui-alert-warning">
			Keine Verbindung zum Server – die letzte Änderung wurde nicht gespeichert.
		</p>
	{/if}

	{#if !data.editing && data.suggestions.length > 0}
		<ShoppingSuggestions
			id="vorschlaege"
			title="Vorschläge"
			items={data.suggestions}
			submit={quiet}
		>
			{#snippet footer()}
				Bald fällige <a href={resolve('/(app)/einkauf/stammartikel')} class="ui-link">
					Stammartikel
				</a>. Antippen setzt sie ans Ende der Liste.
			{/snippet}
		</ShoppingSuggestions>
	{/if}
	{#if !data.editing && data.otherRecurring.length > 0}
		<ShoppingSuggestions
			id="weitere-stammartikel"
			title="Weitere Stammartikel"
			items={data.otherRecurring}
			submit={quiet}
		/>
	{/if}

	<section aria-label="Noch zu kaufen">
		{#if openItems.length > 0}
			<ul
				class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			>
				{#each openItems as item, i (item.id)}
					<li>
						{#if data.editing}
							<div class="flex min-h-14 items-center gap-1 pr-1">
								<a
									href={resolve('/(app)/einkauf/[id]/eintrag/[itemId]', {
										id: data.list.id,
										itemId: item.id
									})}
									class="flex min-w-0 flex-1 items-center gap-2 self-stretch py-2 pl-4"
								>
									<Icon name="pencil" class="size-4 shrink-0 text-slate-400" />
									<span class="min-w-0 flex-1 truncate">{item.name}</span>
									{#if item.quantity}
										<span class="shrink-0 text-sm text-slate-500 dark:text-slate-400">
											{item.quantity}
										</span>
									{/if}
								</a>
								<form method="POST" action="?bearbeiten&/move" use:enhance={quiet}>
									<input type="hidden" name="id" value={item.id} />
									<input type="hidden" name="dir" value="up" />
									<button
										type="submit"
										disabled={i === 0}
										class="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
										aria-label="{item.name} nach oben"
									>
										<Icon name="chevronUp" class="size-6" />
									</button>
								</form>
								<form method="POST" action="?bearbeiten&/move" use:enhance={quiet}>
									<input type="hidden" name="id" value={item.id} />
									<input type="hidden" name="dir" value="down" />
									<button
										type="submit"
										disabled={i === openItems.length - 1}
										class="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
										aria-label="{item.name} nach unten"
									>
										<Icon name="chevronDown" class="size-6" />
									</button>
								</form>
								<form method="POST" action="?bearbeiten&/delete" use:enhance={quiet}>
									<input type="hidden" name="id" value={item.id} />
									<button
										type="submit"
										class="flex size-11 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
										aria-label="{item.name} löschen"
									>
										<Icon name="trash" class="size-5" />
									</button>
								</form>
							</div>
						{:else}
							<form method="POST" action="?/check" use:enhance={toggle(item)}>
								<input type="hidden" name="id" value={item.id} />
								<input type="hidden" name="checked" value="1" />
								<ShoppingCheckRow name={item.name} quantity={item.quantity} checked={false} />
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p
				class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400"
			>
				{cartItems.length > 0 ? 'Alles im Wagen.' : 'Die Liste ist leer.'}
			</p>
		{/if}
	</section>

	<form
		id="neu"
		method="POST"
		action={data.editing ? '?bearbeiten&/add' : '?/add'}
		class="flex items-start gap-2"
		use:enhance={addSubmit}
	>
		<div class="min-w-0 flex-1">
			<label for="add-name" class="sr-only">Artikel</label>
			<input
				bind:this={nameInput}
				id="add-name"
				name="name"
				list="article-names"
				placeholder="Artikel hinzufügen"
				value={form?.add?.values.name ?? ''}
				required
				maxlength="100"
				autocomplete="off"
				autocapitalize="sentences"
				enterkeyhint="done"
				class="ui-input mt-0"
			/>
		</div>
		<div class="w-20 shrink-0">
			<label for="add-quantity" class="sr-only">Menge (optional)</label>
			<input
				id="add-quantity"
				name="quantity"
				placeholder="Menge"
				value={form?.add?.values.quantity ?? ''}
				maxlength="30"
				autocomplete="off"
				enterkeyhint="done"
				class="ui-input mt-0"
			/>
		</div>
		<button
			type="submit"
			class="ui-btn-primary size-[2.875rem] shrink-0 p-0"
			aria-label="Hinzufügen"
		>
			<Icon name="plus" class="size-6" strokeWidth={2.5} />
		</button>
	</form>
	{#if form?.add?.errors}
		{#each Object.values(form.add.errors) as message (message)}
			<p class="ui-field-error">{message}</p>
		{/each}
	{/if}
	{#if form?.added?.duplicate}
		<p role="status" class="ui-hint">„{form.added.name}“ steht schon auf der Liste.</p>
	{/if}

	{#if cartItems.length > 0}
		<section aria-labelledby="cart-heading" class="space-y-2 pt-2">
			<h3
				id="cart-heading"
				class="px-1 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
			>
				Im Wagen ({cartItems.length})
			</h3>
			<ul
				class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50"
			>
				{#each cartItems as item (item.id)}
					<li>
						<form method="POST" action="?/check" use:enhance={toggle(item)}>
							<input type="hidden" name="id" value={item.id} />
							<input type="hidden" name="checked" value="0" />
							<ShoppingCheckRow name={item.name} quantity={item.quantity} checked={true} />
						</form>
					</li>
				{/each}
			</ul>
			<form method="POST" action="?/finish" use:enhance={finishSubmit}>
				<button type="submit" class="ui-btn-secondary w-full">
					<Icon name="check" class="size-5" />
					Einkauf abschließen
				</button>
			</form>
			<p class="px-1 ui-hint">Nimmt alles im Wagen von der Liste.</p>
		</section>
	{/if}

	{#if data.editing}
		<p class="ui-hint">Name oder Menge ändern: Eintrag antippen.</p>
	{/if}

	<p class="flex flex-wrap gap-x-4 gap-y-2 pt-2 text-sm">
		<a href={resolve('/(app)/einkauf/stammartikel')} class="ui-link">Stammartikel</a>
		<a href={resolve('/(app)/einkauf?bearbeiten')} class="ui-link">Listen verwalten</a>
	</p>
</div>
