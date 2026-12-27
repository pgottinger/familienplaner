<!-- Kredite (Issue #114, Stufe 3, US-12/US-13): je Kredit eine Karte mit Fortschritt, Restschuld
     nach der letzten Rate, Rate, Zinsbindung und „schuldenfrei“ (Issue #184). Kredite sind keine
     Konten und keine Spalten des Plans (E-23c). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	type Loan = (typeof data.loans)[number];

	const whole = (cents: number) => formatEuro(cents, { whole: true });
	const known = $derived(data.loans.filter((l) => l.residual !== null));
	const total = $derived(known.reduce((s, l) => s + (l.residual ?? 0), 0));

	const figures = (l: Loan): [string, string][] => [
		['Restschuld', whole(l.residual ?? 0)],
		['Rate im Monat', l.residual === 0 ? '–' : formatEuro(l.payment)],
		['Zinsbindung bis', l.fixedUntil ? monthShort(l.fixedUntil) : 'offen'],
		['Schuldenfrei', l.residual === 0 ? 'abbezahlt' : l.debtFree ? monthShort(l.debtFree) : 'offen']
	];
</script>

<svelte:head>
	<title>Kredite · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<FinanzTabs active="kredite" />
	<div class="flex flex-wrap items-end justify-between gap-3">
		{#if known.length}
			<div>
				<h2 class="text-sm text-slate-600 dark:text-slate-400">
					{data.loans.length === 1 ? 'Restschuld' : 'Restschuld gesamt'}
				</h2>
				<p class="text-3xl font-bold tabular-nums">{whole(total)}</p>
			</div>
		{:else}
			<h2 class="text-xl font-bold">Kredite</h2>
		{/if}
		<a href={resolve('/(app)/finanzen/kredite/neu')} class="ui-btn-primary py-2">
			<Icon name="plus" class="size-5" /> Kredit
		</a>
	</div>

	{#if data.loans.length === 0}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Kredite</p>
			<p class="mt-1">Mit den Eckdaten aus dem Vertrag der Bank anlegen.</p>
		</div>
	{:else}
		<!-- Ein Kredit nutzt die ganze Breite, mehrere stehen auf großen Bildschirmen zu zweit. -->
		<ul class={['grid gap-4', data.loans.length > 1 && '2xl:grid-cols-2']}>
			{#each data.loans as l (l.id)}
				<li>
					<a
						href={resolve('/(app)/finanzen/kredite/[id]', { id: l.id })}
						class="block space-y-3 ui-card hover:border-slate-300 dark:hover:border-slate-700"
					>
						<div class="flex items-center gap-3">
							<div class="min-w-0 flex-1">
								<h3 class="text-lg font-semibold">{l.name}</h3>
								<p class="text-sm text-slate-600 dark:text-slate-400">{l.subtitle}</p>
								{#if l.error}
									<p class="text-sm font-medium text-red-700 dark:text-red-400">{l.error}</p>
								{:else if l.planDiffers}
									<p class="text-sm font-medium text-amber-800 dark:text-amber-300">
										Plan und Kredit weichen ab
									</p>
								{/if}
							</div>
							<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
						</div>
						{#if l.residual !== null}
							{@const paid = l.principal - l.residual}
							{@const percent = l.principal > 0 ? (paid / l.principal) * 100 : 0}
							<div>
								<div class="flex justify-between gap-3 text-sm tabular-nums">
									<span>{whole(paid)} getilgt ({Math.floor(percent)} %)</span>
									<span class="text-slate-600 dark:text-slate-400">von {whole(l.principal)}</span>
								</div>
								<div
									class="mt-1 h-3 rounded-full bg-slate-100 dark:bg-slate-800"
									aria-hidden="true"
								>
									<div
										class="h-3 rounded-full bg-teal-600 dark:bg-teal-500"
										style="width: {Math.min(100, Math.max(0, percent))}%"
									></div>
								</div>
							</div>
							<dl class="grid grid-cols-2 gap-3 md:grid-cols-4">
								{#each figures(l) as [label, value] (label)}
									<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
										<dt class="text-sm text-slate-600 dark:text-slate-400">{label}</dt>
										<dd class="text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
										{#if label === 'Restschuld' && l.paidThrough}
											<dd class="text-sm text-slate-600 dark:text-slate-400">
												nach Rate {monthShort(l.paidThrough)}
											</dd>
										{/if}
									</div>
								{/each}
							</dl>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
