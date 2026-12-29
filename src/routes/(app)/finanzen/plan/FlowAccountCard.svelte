<!-- Das gewählte Konto im Geldfluss: Beschreibung, Eingang, Ausgang und was bleibt. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ClassValue } from 'svelte/elements';
	import type { AccountFlows } from '#lib/finance/flow-graph.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import FlowState from './FlowState.svelte';

	interface Props {
		account: { id: string; name: string; description: string; bank: string; isMain: boolean };
		flows: AccountFlows;
		net: number;
		style?: string;
		class?: ClassValue;
	}

	let { account: a, flows, net, style, class: className }: Props = $props();
</script>

<div
	{style}
	class={[
		'flex flex-col justify-center rounded-xl border-2 px-4 py-3 shadow-sm',
		a.isMain
			? 'border-teal-700 bg-teal-50 dark:border-teal-500 dark:bg-teal-950'
			: 'border-sky-600 bg-white dark:border-sky-500 dark:bg-slate-900',
		className
	]}
>
	<a href={resolve('/(app)/finanzen/konten/[id]', { id: a.id })} class="ui-link-tap font-semibold">
		{a.name}
	</a>
	{#if a.description}
		<p class="mt-1 line-clamp-4 text-[0.8125rem] leading-4 text-slate-600 dark:text-slate-400">
			{a.description}
		</p>
	{/if}
	{#if a.bank}
		<p class="mt-1 truncate text-[0.8125rem] text-slate-600 dark:text-slate-400">{a.bank}</p>
	{/if}
	<dl class="mt-2 grid grid-cols-[1fr_auto] text-sm tabular-nums">
		<dt>Eingang</dt>
		<dd class="text-right">{formatEuro(flows.inCents, { symbol: false })}</dd>
		<dt>Ausgang</dt>
		<dd class="text-right">{formatEuro(-flows.outCents, { symbol: false })}</dd>
	</dl>
	<div class="mt-1.5"><FlowState {net} isMain={a.isMain} /></div>
</div>
