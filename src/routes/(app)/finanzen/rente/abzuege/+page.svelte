<!-- Abzüge in der Rente (Issue #153, Stufe 3): Summe, dann jede Einnahme Zeile für Zeile. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const whole = (cents: number) => formatEuro(cents, { whole: true });
	const sums = $derived(
		[
			{
				label: 'Kranken- und Pflegeversicherung',
				cents: data.total.healthCents + data.total.careCents
			},
			{
				label: data.joint ? 'Einkommensteuer (gemeinsam)' : 'Einkommensteuer',
				cents: data.total.taxCents
			},
			{ label: 'Abgeltungsteuer', cents: data.total.capitalTaxCents }
		].filter((s) => s.cents > 0)
	);
	const percent = $derived(
		data.grossCents > 0 ? Math.round((1 - data.netCents / data.grossCents) * 100) : 0
	);
</script>

<svelte:head>
	<title>Abzüge · Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet line(label: string, cents: number, note = '')}
	<div class="flex items-start justify-between gap-3">
		<dt>
			{label}
			{#if note}
				<span class="block text-sm text-slate-600 dark:text-slate-400">{note}</span>
			{/if}
		</dt>
		<dd class="whitespace-nowrap tabular-nums">{whole(cents)}</dd>
	</div>
{/snippet}

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente')}>Rente</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Abzüge</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			im Monat ab {monthShort(data.from)}, in heutiger Kaufkraft, mittleres Szenario
		</p>
	</div>

	{#if data.incomes.length}
		<div class="ui-columns">
			<section class="space-y-3 ui-card" aria-label="Zusammen">
				<dl class="space-y-2">
					{@render line('Einnahmen vor Abzügen', data.grossCents)}
					{#each sums as s (s.label)}{@render line(s.label, -s.cents)}{/each}
					<div
						class="flex justify-between gap-3 border-t border-slate-200 pt-2 text-lg font-semibold dark:border-slate-800"
					>
						<dt>Bleibt</dt>
						<dd class="whitespace-nowrap tabular-nums">{whole(data.netCents)}</dd>
					</div>
				</dl>
				<p class="text-sm text-slate-600 dark:text-slate-400">Zusammen gehen {percent} % ab.</p>
			</section>

			{#each data.incomes as i (i.id)}
				<section class="space-y-2 ui-card" aria-labelledby="abzug-{i.id}">
					<div class="flex items-baseline justify-between gap-3">
						<h3 id="abzug-{i.id}" class="min-w-0 font-semibold break-words">{i.label}</h3>
						<span class="font-semibold whitespace-nowrap tabular-nums">{whole(i.netCents)}</span>
					</div>
					<p class="text-sm text-slate-600 dark:text-slate-400">{i.hint}</p>
					<dl class="space-y-2">
						{@render line(
							i.group === 'assets' || i.group === 'pension_account' ? 'Entnahme' : 'Vor Abzügen',
							i.grossCents
						)}
						{#each i.lines as l (l.label)}{@render line(l.label, -l.cents, l.note)}{/each}
					</dl>
				</section>
			{/each}
		</div>
	{:else}
		<p class="ui-empty">
			Noch keine Einnahmen. Eintragen unter
			<a href={resolve('/(app)/finanzen/rente/einnahmen')} class="ui-link">Einnahmen</a>.
		</p>
	{/if}

	<p class="text-sm text-slate-600 dark:text-slate-400">
		Gerechnet mit den
		<a href={resolve('/(app)/finanzen/rente/regelwerte')} class="ui-link-tap">
			Regeln von {data.rulesYear}
		</a>{data.reform ? ' und dem Entwurf der Rentenreform' : ''}. Vereinfachte Rechnung, keine
		Steuerberatung.
	</p>
</div>
