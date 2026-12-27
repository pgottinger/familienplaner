<!-- Einnahme in der Rente bearbeiten (Issue #153), darunter das Ergebnis der Rechnung. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RetirementIncomeForm from '#lib/components/finance/RetirementIncomeForm.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const failed = $derived(form && 'values' in form && form.values ? form : null);
	const pct = (n: number) => `${String(Math.abs(n)).replace('.', ',')} %`;
</script>

<svelte:head>
	<title>{data.title} · Rente · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente/einnahmen')}>Einnahmen</BackLink>
		<h2 class="mt-1 text-2xl font-bold break-words">{data.title} bearbeiten</h2>
	</div>

	{#if data.result}
		<section class="space-y-1.5 ui-card text-sm">
			<h3 class="text-base font-semibold">So rechnet die App</h3>
			<p class="flex justify-between gap-3">
				<span>
					{#if data.result.statutory}
						Rente mit {data.result.age}, ab {monthShort(
							data.result.from
						)}{#if data.result.adjustmentPct < 0},
							{pct(data.result.adjustmentPct)} Abschlag und weniger Beiträge{:else if data.result.adjustmentPct > 0},
							{pct(data.result.adjustmentPct)} Zuschlag und mehr Beiträge{/if}
					{:else}
						{data.result.once ? 'Auszahlung' : 'Zahlung ab'} {monthShort(data.result.from)}
					{/if}
				</span>
				<span class="font-semibold whitespace-nowrap tabular-nums">
					{formatEuro(data.result.grossCents, { whole: true })}
				</span>
			</p>
			{#if data.result.statutory && data.result.adjustmentPct < 0}
				<p>Ohne Abschlag ab {monthShort(data.result.standardMonth)}.</p>
			{/if}
			<p class="text-slate-600 dark:text-slate-400">
				{data.result.once ? 'einmalig' : 'im Monat'} vor Abzügen, in heutiger Kaufkraft
			</p>
		</section>
	{/if}

	<RetirementIncomeForm
		values={failed?.values ?? data.values}
		errors={failed?.errors ?? {}}
		persons={data.persons}
		loaded={failed?.loaded ?? data.loaded}
	/>

	<form
		method="POST"
		action="?/delete"
		use:enhance
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		{#if form && 'deleteError' in form}
			<p role="alert" class="ui-alert-error">{form.deleteError}</p>
		{/if}
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht die Einnahme aus der Rentenrechnung.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Einnahme löschen
		</button>
	</form>
</div>
