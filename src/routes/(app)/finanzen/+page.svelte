<!-- Finanzen · Übersicht (Issue #114, Bild 1): die Kaskade als vier Kennzahlen, Hinweise
     als Status, Export und Protokoll. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { dayLabel, monthLabel, monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	const planHref = resolve('/(app)/finanzen/plan');
	const whole = (cents: number) => formatEuro(cents, { whole: true });
	const dateTime = (d: Date) =>
		new Intl.DateTimeFormat('de-DE', {
			timeZone: 'Europe/Berlin',
			dateStyle: 'short',
			timeStyle: 'short'
		}).format(d);
</script>

<svelte:head>
	<title>Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-5 lg:max-w-3xl">
	<FinanzTabs active="uebersicht" />

	{#if !data.plan}
		<div class="ui-empty">
			<Icon name="wallet" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
			<p class="mt-2 font-medium">Noch kein Plan angelegt</p>
			<p class="mt-1">
				Zuerst die <a class="ui-link" href={resolve('/(app)/finanzen/konten')}>Konten</a> anlegen,
				dann eine
				<a class="ui-link" href={resolve('/(app)/finanzen/plan/versionen/neu')}>
					Version des Plans
				</a>.
			</p>
		</div>
	{:else}
		<section class="space-y-3 ui-card">
			<div class="flex items-baseline justify-between gap-2">
				<h2 class="text-lg font-semibold">Plan {data.plan.name}</h2>
				<span class="text-sm text-slate-600 dark:text-slate-400">
					{monthLabel(data.plan.month)}
				</span>
			</div>
			{#if data.plan.cascade}
				{@const c = data.plan.cascade}
				<dl class="grid grid-cols-2 gap-3">
					<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
						<dt class="text-sm text-slate-600 dark:text-slate-400">Einnahmen</dt>
						<dd class="text-xl font-semibold tabular-nums">{whole(c.income)}</dd>
					</div>
					<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
						<dt class="text-sm text-slate-600 dark:text-slate-400">Nach laufenden Kosten</dt>
						<dd class="text-xl font-semibold tabular-nums">{whole(c.afterRunning)}</dd>
					</div>
					<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
						<dt class="text-sm text-slate-600 dark:text-slate-400">Nach Sparen</dt>
						<dd class="text-xl font-semibold tabular-nums">{whole(c.afterSaving)}</dd>
						<dd class="text-sm text-slate-600 dark:text-slate-400">{whole(c.saving)} gespart</dd>
					</div>
					<div class="rounded-xl bg-teal-50 p-3 dark:bg-teal-950/60">
						<dt class="text-sm text-teal-800 dark:text-teal-200">Frei verfügbar</dt>
						<dd
							class={[
								'text-xl font-semibold tabular-nums',
								c.free < 0 ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-200'
							]}
						>
							{whole(c.free)}
						</dd>
						{#each c.perAccount as a (a.id)}
							<dd
								class={[
									'text-sm tabular-nums',
									a.free < 0 ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-200'
								]}
							>
								{a.name}
								{whole(a.free)}
							</dd>
						{/each}
					</div>
				</dl>
			{:else}
				<p class="ui-alert-warning">
					Kein Hauptkonto festgelegt – die Kaskade braucht mindestens ein Konto mit „Hauptkonto“.
				</p>
			{/if}
			{#if data.plan.short.length || data.plan.liquidity.length || data.plan.uncertain}
				<ul class="space-y-2">
					{#if data.plan.short.length}
						<li>
							<a href="{planHref}?ansicht=konten" class="flex items-center gap-2 ui-alert-warning">
								<span class="flex-1">
									{data.plan.short.length === 1
										? `1 Konto geht nicht auf: ${data.plan.short[0]}`
										: `${data.plan.short.length} Konten gehen nicht auf`}
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						</li>
					{/if}
					{#each data.plan.liquidity as l (l.accountId)}
						<li>
							<a href="{planHref}?ansicht=verlauf" class="flex items-center gap-2 ui-alert-warning">
								<span class="flex-1">
									{l.account} am {dayLabel(l.minDate)} nur {whole(l.min)}
									{#if l.min >= 0}(Puffer {whole(l.buffer)}){/if}
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						</li>
					{/each}
					{#if data.plan.uncertain}
						<li>
							<a
								href="{planHref}?ansicht=kaskade#unsicher"
								class="flex items-center gap-2 ui-alert-warning"
							>
								<span class="flex-1">
									{data.plan.uncertain === 1
										? '1 Posten mit unsicherem Ende'
										: `${data.plan.uncertain} Posten mit unsicherem Ende`}
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						</li>
					{/if}
				</ul>
			{/if}
			<a href={planHref} class="inline-flex min-h-11 items-center gap-1 ui-link">
				Zum Plan <Icon name="chevronRight" class="size-4" />
			</a>
		</section>
	{/if}

	{#if data.savings.latestMonth || data.savings.withPlan}
		{@const s = data.savings}
		<section class="space-y-3 ui-card">
			<div class="flex items-baseline justify-between gap-2">
				<h2 class="text-lg font-semibold">Konten</h2>
				{#if s.latestMonth}
					<span class="text-sm text-slate-600 dark:text-slate-400">
						{s.mixedMonths ? 'letzte Stände' : `Ende ${monthLabel(s.latestMonth)}`}
					</span>
				{/if}
			</div>
			{#if s.latestMonth}
				<div class="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
					<p class="text-sm text-slate-600 dark:text-slate-400">Vermögen</p>
					<p
						class={[
							'text-xl font-semibold tabular-nums',
							s.totalCents < 0 && 'text-red-700 dark:text-red-400'
						]}
					>
						{whole(s.totalCents)}
					</p>
				</div>
			{/if}
			{#if s.missing.length || s.belowTarget.length}
				<ul class="space-y-2">
					{#if s.missing.length}
						<li>
							<a
								href="{resolve('/(app)/finanzen/konten/staende')}?monat={s.month}"
								class="flex items-center gap-2 ui-alert-warning"
							>
								<span class="flex-1">
									Stände für {monthLabel(s.month)} fehlen:
									{s.missing.length <= 2 ? s.missing.join(', ') : `${s.missing.length} Konten`}
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						</li>
					{/if}
					{#if s.belowTarget.length}
						<li>
							<a
								href={resolve('/(app)/finanzen/konten')}
								class="flex items-center gap-2 ui-alert-warning"
							>
								<span class="flex-1">
									Unter Soll: {s.belowTarget.length <= 2
										? s.belowTarget.join(', ')
										: `${s.belowTarget.length} Konten`}
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						</li>
					{/if}
				</ul>
			{/if}
			<a
				href={resolve('/(app)/finanzen/konten/staende')}
				class="inline-flex min-h-11 items-center gap-1 ui-link"
			>
				Stände eintragen <Icon name="chevronRight" class="size-4" />
			</a>
		</section>
	{/if}

	{#if data.loans.length}
		<section class="space-y-3 ui-card">
			<h2 class="text-lg font-semibold">Kredite</h2>
			<ul class="space-y-1">
				{#each data.loans as l (l.id)}
					<li>
						<a
							href={resolve('/(app)/finanzen/kredite/[id]', { id: l.id })}
							class="-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50"
						>
							<span class="min-w-0 flex-1">
								<span class="block font-medium">{l.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{#if !l.ok}
										Tilgungsplan fehlerhaft
									{:else if l.paidThrough}
										Restschuld nach Rate {monthShort(l.paidThrough)}
									{:else}
										vor der ersten Rate
									{/if}
								</span>
							</span>
							{#if l.residual !== null}
								<span class="text-right tabular-nums">
									<span class="block font-semibold">{whole(l.residual)}</span>
									{#if l.debtFree && l.residual > 0}
										<span class="block text-sm text-slate-600 dark:text-slate-400">
											schuldenfrei {monthShort(l.debtFree)}
										</span>
									{/if}
								</span>
							{/if}
							<Icon name="chevronRight" class="size-4 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
			{#if data.loans.some((l) => l.planDiffers)}
				<a
					href={resolve('/(app)/finanzen/kredite')}
					class="flex items-center gap-2 ui-alert-warning"
				>
					<span class="flex-1">Plan und Kredit weichen ab</span>
					<Icon name="chevronRight" class="size-4" />
				</a>
			{/if}
		</section>
	{/if}

	{#if data.pensions.length}
		<section class="space-y-3 ui-card">
			<h2 class="text-lg font-semibold">Altersvorsorge</h2>
			<ul class="space-y-1">
				{#each data.pensions as p (p.id)}
					<li>
						<!-- Kontostand des Depots; der Tipp öffnet die Kontoseite mit Verlauf und Prognose. -->
						<a
							href={resolve('/(app)/finanzen/konten/[id]', { id: p.id })}
							class="-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50"
						>
							<span class="min-w-0 flex-1">
								<span class="block font-medium">{p.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									{p.model ?? 'ohne Fördermodell'} ·
									<span class="whitespace-nowrap">
										{p.balance ? `Stand ${monthShort(p.balance.month)}` : 'noch kein Stand'}
									</span>
								</span>
							</span>
							{#if p.balance}
								<span class="font-semibold tabular-nums">{whole(p.balance.balanceCents)}</span>
							{/if}
							<Icon name="chevronRight" class="size-4 text-slate-400" />
						</a>
						{#if p.open.length}
							<a
								href={resolve('/(app)/finanzen/konten/[id]/vorsorge', { id: p.id })}
								class="mt-1 flex items-center gap-2 ui-alert-warning"
							>
								<span class="flex-1">
									Erhaltene Zulage {p.open.join(', ')} noch nicht eingetragen
								</span>
								<Icon name="chevronRight" class="size-4" />
							</a>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<ul class="ui-list">
		<li>
			<a
				href={resolve('/(app)/finanzen/export')}
				class="flex min-h-14 items-center gap-3 px-4 py-3"
			>
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Als Excel exportieren</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						{data.lastExport
							? `Zuletzt ${dateTime(data.lastExport.at)} von ${data.lastExport.by}`
							: 'Noch nie exportiert'}
					</span>
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>
		</li>
		<li>
			<a
				href={resolve('/(app)/finanzen/protokoll')}
				class="flex min-h-14 items-center gap-3 px-4 py-3"
			>
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Protokoll</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						Wer hat wann was geändert
					</span>
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>
		</li>
		<li>
			<a
				href={resolve('/(app)/finanzen/kategorien')}
				class="flex min-h-14 items-center gap-3 px-4 py-3"
			>
				<span class="min-w-0 flex-1">
					<span class="block font-medium">Kategorien</span>
					<span class="block text-sm text-slate-600 dark:text-slate-400">
						Blöcke des Plans und ihre Stufe in der Kaskade
					</span>
				</span>
				<Icon name="chevronRight" class="size-5 text-slate-400" />
			</a>
		</li>
	</ul>

	<!-- Ohne use:enhance: führt direkt zur Freigabe-Seite. -->
	<form method="POST" action="{resolve('/(app)/finanzen/freigabe')}?/lock">
		<button type="submit" class="ui-btn-secondary w-full"> Finanzen sperren </button>
	</form>
</div>
