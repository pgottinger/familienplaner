<script lang="ts">
	import type { Snippet } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import Icon from './Icon.svelte';

	interface Props {
		id: string;
		/** Überschrift, z. B. „Vorschläge“; die Anzahl wird angehängt. */
		title: string;
		items: { id: string; name: string; quantity: string | null; status: string }[];
		/** Für das Hinzufügen (Action `?/suggest`). */
		submit: SubmitFunction;
		footer?: Snippet;
	}

	let { id, title, items, submit, footer }: Props = $props();

	// <details> funktioniert ohne JS; der Zustand bleibt beim Live-Neuladen erhalten.
	let open = $state(false);
</script>

<details
	{id}
	bind:open
	class="rounded-2xl border border-dashed border-slate-300 bg-white/60 dark:border-slate-700 dark:bg-slate-900/60"
>
	<summary
		class="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden"
	>
		<span class="shrink-0 font-semibold text-slate-700 dark:text-slate-200">
			{title} ({items.length})
		</span>
		<span class="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">
			{#if !open}{items.map((s) => s.name).join(', ')}{/if}
		</span>
		<Icon
			name="chevronDown"
			class="size-5 shrink-0 text-slate-400 transition-transform {open ? 'rotate-180' : ''}"
		/>
	</summary>
	<ul class="border-t border-slate-200 dark:border-slate-800">
		{#each items as s (s.id)}
			<li>
				<form method="POST" action="?/suggest" use:enhance={submit}>
					<input type="hidden" name="articleId" value={s.id} />
					<button
						type="submit"
						class="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
					>
						<Icon name="plus" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium">{s.name}</span>
							<span
								class={[
									'block text-xs',
									s.status.startsWith('fällig seit') || s.status === 'heute fällig'
										? 'font-medium text-amber-700 dark:text-amber-400'
										: 'text-slate-500 dark:text-slate-400'
								]}
							>
								{s.status}
							</span>
						</span>
						{#if s.quantity}<span class="shrink-0 ui-hint">{s.quantity}</span>{/if}
					</button>
				</form>
			</li>
		{/each}
	</ul>
	{#if footer}
		<div class="px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">{@render footer()}</div>
	{/if}
</details>
