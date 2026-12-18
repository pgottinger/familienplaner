<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { ROLES, ROLE_LABELS, type Role } from '#lib/roles.ts';

	// Rolle (Eltern/Kind) und Admin-Recht einer Person (Issue #114, E-1): Admin geht nur
	// mit der Rolle Eltern. Ohne JavaScript prüft das der Server.
	interface Props {
		role: Role;
		isAdmin: boolean;
		idPrefix: string;
		/** Eigene Rechte: nur ansehen (ändern kann sie nur ein anderer Admin). */
		locked?: boolean;
	}

	let { role: initialRole, isAdmin: initialAdmin, idPrefix, locked = false }: Props = $props();

	// Startwerte aus dem Formular übernehmen; danach bestimmt die Auswahl.
	// svelte-ignore state_referenced_locally
	let role = $state(initialRole);
	// svelte-ignore state_referenced_locally
	let isAdmin = $state(initialAdmin);
	const adminAllowed = $derived(role === 'parent' && !locked);
</script>

<!-- Nur wenn die Felder änderbar sind, wertet der Server sie aus (sonst bleiben die
     bisherigen Rechte; deaktivierte Felder schickt der Browser nicht mit). -->
{#if !locked}<input type="hidden" name="rights" value="1" />{/if}

<fieldset disabled={locked}>
	<legend class="ui-label flex items-center gap-1">
		Rolle
		{#if locked}
			<button
				type="button"
				popovertarget="{idPrefix}-rights-info"
				aria-label="Warum gesperrt?"
				title="Warum gesperrt?"
				class="-my-2 inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
			>
				<Icon name="help" class="size-5" />
			</button>
		{/if}
	</legend>
	<div class="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
		{#each ROLES as r (r)}
			<label
				for="{idPrefix}-role-{r}"
				class={[
					locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
					'rounded-lg px-3 py-2 text-center text-sm font-medium transition-colors',
					'has-checked:bg-white has-checked:text-teal-800 has-checked:shadow-sm',
					'dark:has-checked:bg-slate-950 dark:has-checked:text-teal-300',
					'text-slate-600 has-focus-visible:ring-2 has-focus-visible:ring-teal-600 dark:text-slate-300'
				]}
			>
				<input
					id="{idPrefix}-role-{r}"
					type="radio"
					name="role"
					value={r}
					bind:group={role}
					onchange={() => {
						if (r !== 'parent') isAdmin = false;
					}}
					class="sr-only"
				/>
				{ROLE_LABELS[r]}
			</label>
		{/each}
	</div>
</fieldset>

<label
	class={[
		'flex items-center gap-2 text-sm',
		adminAllowed ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'
	]}
>
	<input
		type="checkbox"
		name="isAdmin"
		bind:checked={isAdmin}
		disabled={!adminAllowed}
		class="ui-checkbox"
	/>
	Admin (darf die App verwalten, nur mit Rolle Eltern)
</label>

{#if locked}
	<div
		id="{idPrefix}-rights-info"
		popover="auto"
		class="fixed inset-0 m-auto h-fit w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-xl backdrop:bg-slate-900/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
	>
		Deine eigene Rolle und dein eigenes Admin-Recht kann nur ein anderer Admin ändern – so kann sich
		niemand versehentlich selbst aussperren.
	</div>
{/if}
