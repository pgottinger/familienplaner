<script lang="ts">
	interface Props {
		id: string;
		lists: { id: string; name: string }[];
		/** Gewählte Liste; '' oder null = alle Listen. */
		value: string | null;
		error?: string;
	}

	let { id, lists, value, error }: Props = $props();
</script>

<div>
	<label for={id} class="ui-label">Geschäft</label>
	<select {id} name="listId" class="ui-input">
		<option value="" selected={!value}>Alle Listen</option>
		{#each lists as list (list.id)}
			<option value={list.id} selected={list.id === value}>{list.name}</option>
		{/each}
	</select>
	{#if error}
		<p class="mt-1 ui-field-error">{error}</p>
	{:else}
		<p class="mt-1 ui-hint">Vorschläge erscheinen nur auf dieser Liste.</p>
	{/if}
</div>
