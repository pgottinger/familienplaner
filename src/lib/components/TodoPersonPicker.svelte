<!--
	Mehrfachauswahl von Personen als Avatar-Chips (Checkboxen, Feldname `assignee`).
	Funktioniert ohne JavaScript; `form.reset()` stellt die Vorauswahl wieder her.
-->
<script lang="ts">
	import Avatar from './Avatar.svelte';

	type PersonRef = { id: string; name: string; kuerzel: string; farbe: string };

	interface Props {
		persons: PersonRef[];
		/** Vorausgewählte Personen-IDs. */
		selected?: string[];
		name?: string;
		legend?: string;
		error?: string;
	}

	let { persons, selected = [], name = 'assignee', legend = 'Zuständig', error }: Props = $props();
</script>

<fieldset>
	<legend class="ui-label">{legend}</legend>
	<div class="mt-2 flex flex-wrap gap-2">
		{#each persons as p (p.id)}
			<label class="cursor-pointer">
				<input
					type="checkbox"
					{name}
					value={p.id}
					checked={selected.includes(p.id)}
					class="peer sr-only"
				/>
				<span
					class="flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white py-1 pr-4 pl-1 text-sm font-medium text-slate-700 transition-colors peer-checked:border-teal-600 peer-checked:bg-teal-50 peer-checked:text-teal-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:peer-checked:border-teal-400 dark:peer-checked:bg-teal-950 dark:peer-checked:text-teal-100"
				>
					<Avatar person={p} size="sm" />
					{p.name}
				</span>
			</label>
		{/each}
	</div>
	{#if error}<p class="mt-1 ui-field-error">{error}</p>{/if}
</fieldset>
