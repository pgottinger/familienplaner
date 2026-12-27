<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		name: string;
		quantity: string | null;
		/** Liegt im Wagen (abgehakt). */
		checked: boolean;
		/** Lokale Änderung, noch nicht übertragen (offline). */
		pending?: boolean;
		/** Schmale Ränder, wenn links ein Griff und rechts Knöpfe stehen. */
		tight?: boolean;
	}

	let { name, quantity, checked, pending = false, tight = false }: Props = $props();
</script>

<!--
	Ganze Zeile als Submit-Button des umgebenden Formulars: große Tippfläche,
	funktioniert ohne JavaScript.
-->
<button
	type="submit"
	aria-pressed={checked}
	class={[
		'flex min-h-14 w-full items-center gap-3 py-3 text-left transition-colors select-none',
		tight ? 'px-1.5' : 'px-4',
		checked
			? 'active:bg-slate-200 dark:active:bg-slate-800'
			: 'hover:bg-slate-50 active:bg-teal-50 dark:hover:bg-slate-800/60 dark:active:bg-teal-950'
	]}
>
	<span
		class={[
			'flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
			checked
				? 'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
				: 'border-slate-300 dark:border-slate-600'
		]}
	>
		{#if checked}<Icon name="check" class="size-4" strokeWidth={3} />{/if}
	</span>
	<!-- Passen Name und Menge nicht nebeneinander, rutscht die Menge unter den Namen. -->
	<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
		<span
			class={[
				'max-w-full flex-auto text-lg leading-snug break-words hyphens-auto',
				checked && 'text-slate-500 line-through decoration-slate-400 dark:text-slate-500'
			]}
		>
			{name}
		</span>
		{#if quantity}
			<span
				class={[
					'max-w-full truncate text-base font-medium',
					checked
						? 'text-slate-400 line-through dark:text-slate-600'
						: 'text-slate-600 dark:text-slate-300'
				]}
			>
				{quantity}
			</span>
		{/if}
	</span>
	{#if pending}
		<span class="shrink-0 text-slate-400 dark:text-slate-500" title="Noch nicht übertragen">
			<Icon name="offline" class="size-4" label="noch nicht übertragen" />
		</span>
	{/if}
</button>
