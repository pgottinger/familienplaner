<!--
	Tags eingeben (Issue #9): Ohne JavaScript ein Textfeld mit kommagetrennten Tags.
	Mit JavaScript Chips: Tippen schlägt vorhandene Tags mit gleichem Anfang vor,
	Enter oder Komma übernimmt – ein neuer Name legt einen neuen Tag an.
	Abgeschickt wird immer ein Feld `name` mit kommagetrennten Tags.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import { splitTags, suggestTags } from '#lib/meals/tags.ts';

	interface Props {
		id: string;
		name: string;
		/** Kommagetrennte Tags. */
		value: string;
		/** Alle vorhandenen Tags (für Vorschläge). */
		allTags: string[];
		error?: string;
	}

	let { id, name, value, allTags, error }: Props = $props();

	// Startwert aus der Eigenschaft; danach gehört der Zustand dem Feld.
	// svelte-ignore state_referenced_locally
	let chips = $state(splitTags(value));
	let text = $state('');
	let focused = $state(false);
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	let input: HTMLInputElement | undefined = $state();

	const suggestions = $derived(suggestTags(allTags, text, chips).slice(0, text ? 8 : 12));
	const isNew = $derived(
		!!text.trim() &&
			!allTags.some((t) => t.toLocaleLowerCase('de-DE') === text.trim().toLocaleLowerCase('de-DE'))
	);
	const submitted = $derived(splitTags([...chips, text].join(',')).join(', '));

	function add(tag: string) {
		chips = splitTags([...chips, tag].join(','));
		text = '';
		input?.focus();
	}

	function remove(tag: string) {
		chips = chips.filter((c) => c !== tag);
		input?.focus();
	}

	function onkeydown(event: KeyboardEvent) {
		if ((event.key === 'Enter' || event.key === ',') && text.trim()) {
			event.preventDefault();
			add(text);
		} else if (event.key === 'Enter') {
			// Leeres Feld: Enter soll nicht das ganze Formular abschicken.
			event.preventDefault();
		} else if (event.key === 'Backspace' && !text && chips.length) {
			chips = chips.slice(0, -1);
		}
	}

	function oninput() {
		// Eingefügter Text mit Kommas („scharf, schnell“) wird direkt aufgeteilt.
		if (text.includes(',')) {
			const parts = text.split(',');
			text = parts.pop() ?? '';
			chips = splitTags([...chips, ...parts].join(','));
		}
	}
</script>

<div>
	<label for={id} class="ui-label">Tags</label>
	{#if mounted}
		<input type="hidden" {name} value={submitted} />
		<div
			class={[
				'mt-1 flex flex-wrap items-center gap-1.5 rounded-lg border bg-white p-1.5 shadow-sm dark:bg-slate-950',
				focused
					? 'border-teal-600 ring-1 ring-teal-600 dark:border-teal-400 dark:ring-teal-400'
					: 'border-slate-300 dark:border-slate-700'
			]}
		>
			{#each chips as chip (chip)}
				<span
					class="inline-flex items-center gap-1 rounded-full bg-teal-50 py-1 pr-1 pl-3 text-sm font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
				>
					{chip}
					<button
						type="button"
						onclick={() => remove(chip)}
						aria-label="Tag {chip} entfernen"
						class="flex size-6 items-center justify-center rounded-full hover:bg-teal-100 dark:hover:bg-teal-900"
					>
						<Icon name="x" class="size-3.5" strokeWidth={2.5} />
					</button>
				</span>
			{/each}
			<input
				{id}
				bind:this={input}
				bind:value={text}
				{onkeydown}
				{oninput}
				onfocus={() => (focused = true)}
				onblur={() => (focused = false)}
				placeholder={chips.length ? 'weiterer Tag' : 'z. B. vegetarisch'}
				maxlength="30"
				autocomplete="off"
				enterkeyhint="done"
				class="min-w-32 flex-1 border-0 bg-transparent px-1.5 py-1.5 text-base focus:ring-0"
			/>
		</div>
		{#if suggestions.length || isNew}
			<div class="mt-2 flex flex-wrap gap-1.5" aria-label="Vorschläge">
				{#if isNew}
					<button
						type="button"
						onclick={() => add(text)}
						class="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-teal-600 px-3 text-sm font-medium text-teal-800 dark:border-teal-400 dark:text-teal-200"
					>
						<Icon name="plus" class="size-4" />
						„{text.trim()}“ neu
					</button>
				{/if}
				{#each suggestions as s (s)}
					<button
						type="button"
						onclick={() => add(s)}
						class="inline-flex min-h-9 items-center rounded-full border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
					>
						{s}
					</button>
				{/each}
			</div>
		{/if}
	{:else}
		<input
			{id}
			{name}
			{value}
			list="{id}-list"
			placeholder="z. B. vegetarisch, schnell"
			autocomplete="off"
			class="ui-input"
		/>
		<datalist id="{id}-list">
			{#each allTags as t (t)}<option value={t}></option>{/each}
		</datalist>
		<p class="mt-1 ui-hint">Mehrere Tags mit Komma trennen.</p>
	{/if}
	{#if error}<p class="mt-1 ui-field-error">{error}</p>{/if}
</div>
