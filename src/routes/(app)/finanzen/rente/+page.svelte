<!-- Rente (Issue #153, Stufe 1): Reicht das Geld? Saldo, Bedarf gegen Einnahmen, Zeitplan. -->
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
	const r = $derived(data.result);
	const euro = (cents: number) => formatEuro(cents, { whole: true });

	const COLORS: Record<string, string[]> = {
		statutory: ['bg-teal-800 dark:bg-teal-600', 'bg-teal-500 dark:bg-teal-400'],
		company: ['bg-sky-600 dark:bg-sky-400'],
		private: ['bg-indigo-600 dark:bg-indigo-400'],
		other: ['bg-slate-500 dark:bg-slate-400'],
		pension_account: ['bg-violet-600 dark:bg-violet-400', 'bg-violet-400 dark:bg-violet-600'],
		assets: [
			'bg-amber-500 dark:bg-amber-400',
			'bg-amber-700 dark:bg-amber-600',
			'bg-yellow-400 dark:bg-yellow-200'
		]
	};
	const parts = $derived(
		(r?.incomes ?? []).map((i, k, all) => {
			const colors = COLORS[i.group];
			const nth = all.slice(0, k).filter((x) => x.group === i.group).length;
			return { ...i, color: colors[nth % colors.length] };
		})
	);
	const scale = $derived(r ? Math.max(r.needCents, r.incomeCents, 1) : 1);
	const all = $derived(r && r.persons.length === 2 ? 'beide' : 'alle');
	const and = (names: string[]) => names.join(' und ');

	type PhaseRow = NonNullable<typeof data.result>['phases'][number];
	function describe(p: PhaseRow, i: number): string {
		if (p.kind === 'transition') {
			const saves = p.savingCents > 0 ? `, Sparrate ${euro(p.savingCents)}` : '';
			return `${and(p.retired)} in Rente, ${and(p.working)} arbeitet noch${saves}`;
		}
		const notes: string[] = [];
		if (r?.phases[i - 1]?.kind !== 'retired') {
			notes.push(r?.persons.length === 1 ? `${r.persons[0]} in Rente` : `${all} in Rente`);
		} else if (p.added.length) notes.push(`dazu ${and(p.added)}`);
		if (p.ended.length) notes.push(`${and(p.ended)} aufgebraucht`);
		if (p.kind === 'retired' && p.needBefore !== null && p.needBefore - p.needCents >= 1000) {
			notes.push(`Bedarf sinkt auf ${euro(p.needCents)}`);
		}
		return notes.join(' · ') || `Bedarf ${euro(p.needCents)}`;
	}
</script>

<svelte:head>
	<title>Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet amount(s: { tone: string; roundedCents: number } | null)}
	{#if s === null}
		<span class="text-right text-sm text-slate-600 dark:text-slate-400">Gehalt fehlt</span>
	{:else}
		<span
			class={[
				'text-right font-semibold whitespace-nowrap tabular-nums',
				s.tone === 'short' ? 'text-red-700 dark:text-red-400' : 'text-teal-800 dark:text-teal-200'
			]}
		>
			{formatEuro(s.roundedCents, { whole: true, plus: true })}
		</span>
	{/if}
{/snippet}

{#snippet row(href: string, title: string, sub: string, value: string)}
	<li>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href beim Aufruf mit resolve() gebaut -->
		<a {href} class="flex min-h-14 items-center gap-3 px-4 py-2.5">
			<span class="min-w-0 flex-1">
				<span class="block font-medium">{title}</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">{sub}</span>
			</span>
			<span class="font-semibold whitespace-nowrap tabular-nums">{value}</span>
			<Icon name="chevronRight" class="size-4 text-slate-400" />
		</a>
	</li>
{/snippet}

<div class="mx-auto max-w-xl space-y-4">
	<FinanzTabs active="rente" />
	<h2 class="text-2xl font-bold">Rente</h2>

	{#if !r}
		<div class="ui-empty">
			<p class="font-medium">Reicht das Geld in der Rente?</p>
			<p class="text-sm">
				Die App vergleicht euren Bedarf aus dem Jahresplan mit Renten und Erspartem. Zuerst braucht
				sie Geburtsdaten und ein paar Annahmen.
			</p>
			<a href={resolve('/(app)/finanzen/rente/einstellungen')} class="mt-3 ui-btn-primary">
				Einrichten
			</a>
		</div>
	{:else}
		{#if r.open}
			<a href={resolve('/(app)/finanzen/rente/bedarf')} class="block ui-alert-warning">
				{r.open === 1 ? '1 Posten im Plan ist' : `${r.open} Posten im Plan sind`} noch nicht zugeordnet
				und {r.open === 1 ? 'zählt' : 'zählen'} nicht mit.
			</a>
		{/if}

		<section class="space-y-4 ui-card" aria-labelledby="rente-saldo">
			<div>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					Wenn {r.persons.length === 1
						? `${r.persons[0]} in Rente ist`
						: `ihr ${all} in Rente seid`}, ab {monthShort(r.from)}
				</p>
				<h3
					id="rente-saldo"
					class={[
						'text-2xl font-bold',
						r.saldo.tone === 'short'
							? 'text-red-700 dark:text-red-400'
							: 'text-teal-800 dark:text-teal-200'
					]}
				>
					{#if r.saldo.roundedCents < 0}
						Es fehlen etwa {euro(-r.saldo.roundedCents)}
					{:else if r.saldo.roundedCents > 0}
						Etwa {euro(r.saldo.roundedCents)} übrig
					{:else}
						Es geht genau auf
					{/if}
				</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					im Monat, {r.nominal ? `in Euro von ${r.from.slice(0, 4)}` : 'in heutiger Kaufkraft'}
				</p>
			</div>
			<nav class="flex flex-wrap gap-2" aria-label="Preise">
				<a
					href={resolve('/(app)/finanzen/rente')}
					data-sveltekit-noscroll
					aria-current={r.nominal ? undefined : 'true'}
					class={['ui-chip', r.nominal ? 'ui-chip-off' : 'ui-chip-on']}
				>
					heutige Kaufkraft
				</a>
				<a
					href="{resolve('/(app)/finanzen/rente')}?preise=jahr"
					data-sveltekit-noscroll
					aria-current={r.nominal ? 'true' : undefined}
					class={['ui-chip', r.nominal ? 'ui-chip-on' : 'ui-chip-off']}
				>
					Euro von {r.from.slice(0, 4)}
				</a>
			</nav>
			<div class="space-y-3">
				<div>
					<div class="flex justify-between gap-3 text-sm">
						<span class="font-medium">Bedarf</span>
						<span class="font-semibold tabular-nums">{euro(r.needCents)}</span>
					</div>
					<div
						class="mt-1 h-5 rounded bg-slate-400 dark:bg-slate-500"
						style="width: {(r.needCents / scale) * 100}%"
						aria-hidden="true"
					></div>
				</div>
				<div>
					<div class="flex justify-between gap-3 text-sm">
						<span class="font-medium">Einnahmen nach Abzügen</span>
						<span class="font-semibold tabular-nums">{euro(r.incomeCents)}</span>
					</div>
					<div
						class="mt-1 flex h-5 gap-0.5 overflow-hidden rounded"
						style="width: {(r.incomeCents / scale) * 100}%"
						aria-hidden="true"
					>
						{#each parts as p (p.id)}
							<div class={p.color} style="flex: {p.netCents} 1 0%"></div>
						{/each}
					</div>
				</div>
				{#if parts.length}
					<ul class="space-y-1 text-sm">
						{#each parts as p (p.id)}
							<li class="flex items-center gap-2">
								<span class={['size-3 shrink-0 rounded-sm', p.color]} aria-hidden="true"></span>
								<span class="min-w-0 flex-1 break-words">{p.label}</span>
								<span class="tabular-nums">{euro(p.netCents)}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm">
						<a href={resolve('/(app)/finanzen/rente/einnahmen')} class="ui-link">
							Renten und andere Einnahmen eintragen
						</a>
					</p>
				{/if}
			</div>
			<p class="ui-alert-warning">
				Grobe Schätzung mit pauschalen Abzügen.
				{#if r.effect < 0}
					Schon 1 % weniger Rendite im Jahr macht im Monat etwa {euro(-r.effect)} weniger.
				{/if}
			</p>
		</section>

		<section class="space-y-2 ui-card" aria-labelledby="rente-zeitplan">
			<div>
				<h3 id="rente-zeitplan" class="text-lg font-semibold">Zeitplan</h3>
				<p class="text-sm text-slate-600 dark:text-slate-400">im Monat, in heutiger Kaufkraft</p>
			</div>
			<ol class="divide-y divide-slate-200 dark:divide-slate-800">
				{#if r.before}
					<li class="flex justify-between gap-3 py-2.5">
						<span>
							<span class="font-medium">bis {monthShort(r.before)}</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{r.persons.length === 1 ? `${r.persons[0]} arbeitet` : `${all} arbeiten`}
							</span>
						</span>
						<a href={resolve('/(app)/finanzen/plan')} class="self-center text-sm ui-link">Plan</a>
					</li>
				{/if}
				{#each r.phases as p, i (p.from)}
					<li class="flex items-center justify-between gap-3 py-2.5">
						<span class="min-w-0">
							<span class="font-medium">
								{p.to
									? `${monthShort(p.from)} bis ${monthShort(p.to)}`
									: `ab ${monthShort(p.from)}`}
							</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">{describe(p, i)}</span>
						</span>
						{@render amount(p.saldo)}
					</li>
				{/each}
			</ol>
		</section>

		<ul class="ui-list">
			{@render row(
				resolve('/(app)/finanzen/rente/bedarf'),
				'Bedarf',
				`${r.kept} aus dem Plan, ${r.added} zusätzlich`,
				euro(r.needCents)
			)}
			{@render row(
				resolve('/(app)/finanzen/rente/einnahmen'),
				'Einnahmen',
				`${r.pensions} ${r.pensions === 1 ? 'Rente' : 'Renten'}, ${r.accounts} ${r.accounts === 1 ? 'Konto' : 'Konten'}`,
				euro(r.incomeCents)
			)}
			{@render row(
				resolve('/(app)/finanzen/rente/einstellungen'),
				'Einstellungen',
				'Rentenbeginn, Vermögen, Wohnen, Annahmen',
				''
			)}
		</ul>
	{/if}
</div>
