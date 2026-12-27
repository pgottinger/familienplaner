<!-- Rente (Issue #153): Reicht das Geld? Saldo, Bedarf gegen Einnahmen, Szenarien, Ausprobieren,
     Vermögensverlauf und Zeitplan. Am Desktop zwei Spalten, am Handy ordnet `order` sie ineinander. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import WealthChart from '#lib/components/finance/WealthChart.svelte';
	import { WEALTH_LINES } from '#lib/components/finance/wealth-lines.ts';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import { EXTRA_SAVINGS, saldoShort, SCENARIO_LABELS } from '#lib/finance/retirement.ts';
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

	type Verdict = { tone: string; roundedCents: number };
	/** „es fehlen etwa 70 €“, „etwa 550 € übrig“. */
	const inWords = (s: Verdict) =>
		s.roundedCents < 0
			? `es fehlen etwa ${euro(-s.roundedCents)}`
			: s.roundedCents > 0
				? `etwa ${euro(s.roundedCents)} übrig`
				: 'es geht genau auf';
	const pct = (milli: number) => String(milli / 1000).replace('.', ',');

	type Result = NonNullable<typeof data.result>;
	type ScenarioRow = Result['scenarios'][number];
	function assumptions(s: ScenarioRow): string {
		const [lo, hi] = s.returnRange;
		const before = lo === hi ? pct(lo) : `${pct(lo)} bis ${pct(hi)}`;
		return `Rendite ${before} %, in der Rente ${pct(s.returnAfter)} % · Inflation ${pct(s.inflation)} % · Renten +${pct(s.pensionGrowth)} % im Jahr`;
	}
	const widest = $derived(
		Math.max(1, ...(r?.scenarios ?? []).map((s) => Math.abs(s.saldo.roundedCents)))
	);

	// Ausprobieren: Jede Auswahl ist ein Link, die übrigen Einstellungen bleiben in der Adresse.
	const trying = $derived(!!r && (r.tryOut.ageYears !== null || r.tryOut.extraEuro > 0));
	function query(change: { nominal?: boolean; age?: number | null; extra?: number }): string {
		if (!r) return '';
		const nominal = change.nominal ?? r.nominal;
		const age = change.age === undefined ? r.tryOut.ageYears : change.age;
		const extra = change.extra ?? r.tryOut.extraEuro;
		const parts = [
			...(nominal ? ['preise=jahr'] : []),
			...(age === null ? [] : [`alter=${age}`]),
			...(extra ? [`sparen=${extra}`] : [])
		];
		return parts.length ? `?${parts.join('&')}` : '';
	}
	const tried = $derived(
		r
			? [
					...(r.tryOut.ageYears === null ? [] : [`mit ${r.tryOut.ageYears} in Rente`]),
					...(r.tryOut.extraEuro ? [`${r.tryOut.extraEuro} € mehr sparen im Monat`] : [])
				].join(' und ')
			: ''
	);
	const goes = $derived.by(() => {
		const names = r?.tryOut.names ?? [];
		if (names.length === 1) return `${names[0]} geht in Rente mit`;
		return names.length === 2 ? 'Beide gehen in Rente mit' : 'Alle gehen in Rente mit';
	});

	/** Wie das Vermögen verbraucht wird; getrennt genannt, wenn die Einstellungen verschieden sind. */
	function usage(w: NonNullable<Result['wealth']>): string {
		const one = (p: { age: number; year: string } | null) =>
			p ? `Verzehr, bis ${w.youngest} ${p.age} ist (${p.year})` : 'kein Verzehr, nur die Erträge';
		const [a, p] = [one(w.assets), one(w.pension)];
		if (!w.hasPension || (w.hasAssets && a === p)) return a;
		return w.hasAssets ? `Depots und Sparkonten: ${a}. Altersvorsorge: ${p}` : p;
	}
	const wealthLabel = $derived(
		r?.wealth
			? `Vermögensverlauf in heutiger Kaufkraft, ${r.wealth.started ? 'heute' : `bei Rentenbeginn ${monthShort(r.wealth.from)}`}: ${r.wealth.atStart
					.map((a) => `${SCENARIO_LABELS[a.key]} ${euro(a.cents)}`)
					.join(', ')}`
			: ''
	);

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

{#snippet chip(change: Parameters<typeof query>[0], on: boolean, text: string)}
	<a
		href="{resolve('/(app)/finanzen/rente')}{query(change)}"
		data-sveltekit-noscroll
		data-sveltekit-keepfocus
		data-sveltekit-replacestate
		aria-current={on ? 'true' : undefined}
		class={['ui-chip', on ? 'ui-chip-on' : 'ui-chip-off']}
	>
		{text}
	</a>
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

<div class="space-y-4">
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

		<div class="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
			<div
				class={[
					'contents lg:block lg:space-y-4',
					// Auf großen Bildschirmen Ergebnis und Vermögen nebeneinander (Issue #184).
					r.wealth && '2xl:grid 2xl:grid-cols-2 2xl:items-start 2xl:gap-4 2xl:space-y-0'
				]}
			>
				<section class="order-1 space-y-4 ui-card" aria-labelledby="rente-saldo">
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
							im Monat, {r.nominal ? `in Euro von ${r.from.slice(0, 4)}` : 'in heutiger Kaufkraft'},
							mittleres Szenario
						</p>
						<p class="mt-1 flex flex-wrap gap-x-4 text-sm">
							{#each r.scenarios.filter((s) => s.key !== 'middle') as s (s.key)}
								<span class="whitespace-nowrap">
									{SCENARIO_LABELS[s.key]}: <span class="font-semibold">{saldoShort(s.saldo)}</span>
								</span>
							{/each}
						</p>
						{#if trying}
							<p class="mt-2 rounded-xl bg-teal-50 px-3 py-2 text-sm dark:bg-teal-950/60">
								Ausprobiert: {tried}.
								<a
									href="{resolve('/(app)/finanzen/rente')}{query({ age: null, extra: 0 })}"
									data-sveltekit-noscroll
									class="ui-link"
								>
									Zurück zum Plan
								</a>
							</p>
						{/if}
					</div>
					<nav class="flex flex-wrap gap-2" aria-label="Preise">
						{@render chip({ nominal: false }, !r.nominal, 'heutige Kaufkraft')}
						{@render chip({ nominal: true }, r.nominal, `Euro von ${r.from.slice(0, 4)}`)}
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
						Grobe Schätzung mit den Regeln von {r.rulesYear}{r.reform
							? ' und dem Entwurf der Rentenreform'
							: ''}.
					</p>
				</section>

				{#if r.wealth}
					{@const w = r.wealth}
					<section class="order-4 space-y-3 ui-card" aria-labelledby="rente-vermoegen">
						<div>
							<h3 id="rente-vermoegen" class="text-lg font-semibold">Euer Vermögen</h3>
							<p class="text-sm text-slate-600 dark:text-slate-400">
								Geplant: {usage(w)}.
								{#if w.reserveCents > 0}{euro(w.reserveCents)} bleiben als Notgroschen.{/if}
								Der Verlauf steht in heutiger Kaufkraft.
							</p>
						</div>
						<WealthChart rows={w.rows} marks={w.marks} label={wealthLabel} />
						<table class="w-full text-sm">
							<caption class="sr-only">Vermögen je Szenario</caption>
							<thead class="text-slate-600 dark:text-slate-400">
								<tr>
									<th scope="col" class="py-1 text-left font-normal">
										{w.started ? 'heute' : `bei Rentenbeginn ${monthShort(w.from)}`}
									</th>
									<th scope="col" class="py-1 pl-2 text-right font-normal">heutige Kaufkraft</th>
									{#if !w.started}
										<th scope="col" class="py-1 pl-2 text-right font-normal">
											Euro von {w.from.slice(0, 4)}
										</th>
									{/if}
								</tr>
							</thead>
							<tbody>
								{#each WEALTH_LINES as l (l.key)}
									{@const a = w.atStart.find((x) => x.key === l.key)!}
									<tr>
										<th scope="row" class="py-1 text-left font-normal">
											<span class="flex items-center gap-2">
												<svg viewBox="0 0 20 4" class="h-1 w-5 shrink-0" aria-hidden="true">
													<line
														x1="0"
														x2="20"
														y1="2"
														y2="2"
														class={l.cls}
														stroke-width="2"
														stroke-dasharray={l.dash}
													/>
												</svg>
												{l.name}
											</span>
										</th>
										<td class="py-1 pl-2 text-right whitespace-nowrap tabular-nums">
											{euro(a.cents)}
										</td>
										{#if !w.started}
											<td class="py-1 pl-2 text-right whitespace-nowrap tabular-nums">
												{euro(a.nominalCents)}
											</td>
										{/if}
									</tr>
								{/each}
							</tbody>
						</table>
					</section>
				{/if}

				<section class="order-5 space-y-2 ui-card 2xl:col-span-2" aria-labelledby="rente-zeitplan">
					<div>
						<h3 id="rente-zeitplan" class="text-lg font-semibold">Zeitplan</h3>
						<p class="text-sm text-slate-600 dark:text-slate-400">
							im Monat, in heutiger Kaufkraft
						</p>
					</div>
					<ol
						class="divide-y divide-slate-200 2xl:grid 2xl:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] 2xl:gap-x-8 2xl:divide-y-0 dark:divide-slate-800"
					>
						{#if r.before}
							<li class="flex justify-between gap-3 py-2.5">
								<span>
									<span class="font-medium">bis {monthShort(r.before)}</span>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{r.persons.length === 1 ? `${r.persons[0]} arbeitet` : `${all} arbeiten`}
									</span>
								</span>
								<a href={resolve('/(app)/finanzen/plan')} class="self-center text-sm ui-link">
									Plan
								</a>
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
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{describe(p, i)}
									</span>
								</span>
								{@render amount(p.saldo)}
							</li>
						{/each}
					</ol>
				</section>
			</div>
			<div class="contents lg:block lg:space-y-4">
				<section class="order-2 space-y-3 ui-card" aria-labelledby="rente-szenarien">
					<h3 id="rente-szenarien" class="text-lg font-semibold">Wie sicher ist das?</h3>
					<ul class="space-y-3">
						{#each r.scenarios as s (s.key)}
							{@const width = (Math.abs(s.saldo.roundedCents) / widest) * 50}
							{@const missing = s.saldo.roundedCents < 0}
							<li>
								<div class="flex justify-between gap-3">
									<span>{SCENARIO_LABELS[s.key]}</span>
									<span
										class={[
											'font-semibold whitespace-nowrap tabular-nums',
											missing
												? 'text-red-700 dark:text-red-400'
												: 'text-teal-800 dark:text-teal-200'
										]}
									>
										{saldoShort(s.saldo)}
									</span>
								</div>
								<div
									class="relative my-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800"
									aria-hidden="true"
								>
									<div
										class={[
											'absolute inset-y-0',
											missing
												? 'rounded-l-full bg-red-600 dark:bg-red-400'
												: 'rounded-r-full bg-teal-600 dark:bg-teal-400'
										]}
										style="left: {missing ? 50 - width : 50}%; width: {width}%"
									></div>
									<div
										class="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 bg-slate-500 dark:bg-slate-400"
									></div>
								</div>
								<p class="text-xs text-slate-600 dark:text-slate-400">{assumptions(s)}</p>
							</li>
						{/each}
					</ul>
				</section>

				{#if r.tryOut.names.length}
					{@const t = r.tryOut}
					<section class="order-3 space-y-3 ui-card" aria-labelledby="rente-ausprobieren">
						<h3 id="rente-ausprobieren" class="text-lg font-semibold">Was wäre, wenn …?</h3>
						{#if t.ages.length}
							<nav class="space-y-2" aria-labelledby="rente-alter">
								<p id="rente-alter" class="text-sm font-medium">{goes}</p>
								<div class="flex flex-wrap gap-2">
									{#if t.planned === null}
										{@render chip({ age: null }, t.ageYears === null, 'wie geplant')}
									{/if}
									{#each t.ages as a (a)}
										{@render chip(
											{ age: a === t.planned ? null : a },
											a === (t.ageYears ?? t.planned),
											String(a)
										)}
									{/each}
								</div>
							</nav>
						{/if}
						<nav class="space-y-2" aria-labelledby="rente-sparen">
							<p id="rente-sparen" class="text-sm font-medium">Mehr sparen im Monat</p>
							<div class="flex flex-wrap gap-2">
								{@render chip({ extra: 0 }, t.extraEuro === 0, 'wie bisher')}
								{#each EXTRA_SAVINGS as e (e)}
									{@render chip({ extra: e }, t.extraEuro === e, `+${e} €`)}
								{/each}
							</div>
						</nav>
						<div aria-live="polite">
							{#if trying}
								<p class="rounded-xl bg-teal-50 p-3 text-sm dark:bg-teal-950/60">
									Ausprobiert: <strong>{inWords(t.saldo)}</strong>. Bisher geplant:
									{inWords(t.plannedSaldo)}{r.nominal ? ' (beides in heutiger Kaufkraft)' : ''}.
								</p>
							{/if}
						</div>
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Nur zum Ausprobieren, ändert nichts an euren Plänen.
						</p>
					</section>
				{/if}

				<ul class="order-6 ui-list">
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
						resolve('/(app)/finanzen/rente/abzuege'),
						'Abzüge',
						'Krankenversicherung, Pflege, Steuern',
						euro(-r.deductedCents)
					)}
					{@render row(
						resolve('/(app)/finanzen/rente/frueher'),
						'Früher in Rente',
						'Rentenalter vergleichen, früher aufhören',
						''
					)}
					{@render row(
						resolve('/(app)/finanzen/rente/einstellungen'),
						'Einstellungen',
						'Rentenbeginn, Vermögen, Wohnen, Annahmen',
						''
					)}
				</ul>
			</div>
		</div>
	{/if}
</div>
