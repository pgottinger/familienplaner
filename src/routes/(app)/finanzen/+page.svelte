<!-- Finanzen · Übersicht (Issue #114, neu geordnet mit #184): vier Kennzahlen, wohin das Geld
     geht, Vermögen nach Kontoart und eine Liste mit allem, was zu erledigen ist. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import AccountGroupBar from '#lib/components/finance/AccountGroupBar.svelte';
	import { GROUP_COLORS } from '#lib/components/finance/account-colors.ts';
	import FinanzTabs from '#lib/components/finance/FinanzTabs.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { dayLabel, monthLabel, monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');

	const planHref = resolve('/(app)/finanzen/plan');
	const accountsHref = resolve('/(app)/finanzen/konten');
	const loansHref = resolve('/(app)/finanzen/kredite');
	const whole = (cents: number) => formatEuro(cents, { whole: true });

	const cascade = $derived(data.plan?.cascade ?? null);
	const spending = $derived(data.plan?.spending ?? null);
	const bars = $derived.by(() => {
		if (!spending || !cascade) return [];
		const rest = Math.abs(spending.rest) >= 100 ? spending.rest : 0;
		return [
			...spending.lines.map((l) => ({ ...l, free: false })),
			...(rest
				? [
						{
							id: 'rest',
							name: rest > 0 ? 'Bleibt auf anderen Konten' : 'Fehlt auf anderen Konten',
							cents: rest,
							free: false
						}
					]
				: []),
			{ id: 'frei', name: 'Frei verfügbar', cents: cascade.free, free: true }
		];
	});
	const barMax = $derived(Math.max(1, ...bars.map((b) => Math.abs(b.cents))));

	const loans = $derived(data.loans.filter((l) => l.residual !== null));
	const debt = $derived(loans.reduce((s, l) => s + (l.residual ?? 0), 0));
	/** Letzter Kredit ist abbezahlt; leer, wenn einer ohne Ende dabei ist. */
	const debtFree = $derived(
		loans.every((l) => l.debtFree)
			? (loans
					.map((l) => l.debtFree!)
					.sort()
					.at(-1) ?? null)
			: null
	);

	interface Todo {
		title: string;
		detail: string;
		area: string;
		href: string;
	}
	const list = (names: string[]) =>
		names.length <= 2 ? names.join(', ') : `${names.length} Konten`;
	const todos = $derived.by((): Todo[] => {
		const out: Todo[] = [];
		const s = data.savings;
		if (s.missing.length) {
			out.push({
				title: `Stände für ${monthLabel(s.month)} fehlen`,
				detail: list(s.missing),
				area: 'Konten',
				href: `${resolve('/(app)/finanzen/konten/staende')}?monat=${s.month}`
			});
		}
		for (const a of data.plan?.short ?? []) {
			out.push({
				title: `${a.name} geht nicht auf`,
				detail: `Es fehlen ${formatEuro(a.missingCents)} im Monat`,
				area: 'Plan',
				href: `${planHref}?konto=${a.id}`
			});
		}
		for (const l of data.plan?.liquidity ?? []) {
			out.push({
				title: `${l.account} am ${dayLabel(l.minDate)} nur ${whole(l.min)}`,
				detail: l.min >= 0 ? `Puffer ${whole(l.buffer)}` : 'unter 0 €',
				area: 'Plan',
				href: `${planHref}?ansicht=verlauf&konto=${l.accountId}`
			});
		}
		for (const i of data.plan?.uncertain ?? []) {
			out.push({
				title: `${i.name}: Ende unsicher`,
				detail: i.validTo ? `geplant bis ${monthShort(i.validTo)}` : '',
				area: 'Plan',
				href: resolve('/(app)/finanzen/plan/posten/[id]', { id: i.id })
			});
		}
		for (const a of s.belowTarget) {
			out.push({
				title: `${a.name} unter Soll`,
				detail: `${whole(a.missingCents)} weniger als geplant`,
				area: 'Konten',
				href: resolve('/(app)/finanzen/konten/[id]', { id: a.id })
			});
		}
		for (const l of data.loans.filter((x) => !x.ok || x.planDiffers)) {
			out.push({
				title: l.ok
					? `${l.name}: Plan und Kredit weichen ab`
					: `${l.name}: Tilgungsplan fehlerhaft`,
				detail: '',
				area: 'Kredite',
				href: resolve('/(app)/finanzen/kredite/[id]', { id: l.id })
			});
		}
		for (const p of data.pensions) {
			out.push({
				title: `${p.name}: Zulage ${p.open.join(', ')} fehlt`,
				detail: 'erhaltene Zulage noch nicht eingetragen',
				area: 'Altersvorsorge',
				href: resolve('/(app)/finanzen/konten/[id]/vorsorge', { id: p.id })
			});
		}
		// Ein Eintrag für alle Konten, damit die Liste kurz bleibt; die Kontenliste zeigt, welche.
		const open = s.missingAttorney;
		if (open.length) {
			out.push({
				title: 'Vollmacht fehlt',
				detail: list(open.map((a) => a.name)),
				area: 'Konten',
				href:
					open.length === 1
						? resolve('/(app)/finanzen/konten/[id]/bearbeiten', { id: open[0].id })
						: accountsHref
			});
		}
		return out;
	});
</script>

<svelte:head>
	<title>Finanzen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
{#snippet kpi(k: {
	label: string;
	cents: number;
	detail: string;
	href: string;
	main?: boolean;
	plus?: boolean;
	extra?: string[];
})}
	<a
		href={k.href}
		class={[
			'rounded-2xl border p-4 shadow-sm',
			k.main
				? 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100/70 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
				: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
		]}
	>
		<span class="flex items-center justify-between text-sm">
			{k.label}<Icon name="chevronRight" class="size-4 opacity-60" />
		</span>
		<span
			class={[
				'mt-1 block text-xl font-semibold whitespace-nowrap tabular-nums lg:text-3xl',
				k.cents < 0
					? 'text-red-700 dark:text-red-400'
					: !k.main && 'text-slate-900 dark:text-slate-100'
			]}
		>
			{formatEuro(k.cents, { whole: true, plus: k.plus })}
		</span>
		<span class="mt-0.5 block text-sm">{k.detail}</span>
		{#each k.extra ?? [] as line (line)}<span class="block text-sm tabular-nums">
				{line}
			</span>{/each}
	</a>
{/snippet}

{#snippet head(title: string, link: string, href: string)}
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-lg font-semibold">{title}</h2>
		<a {href} class="min-h-11 content-center text-sm ui-link">{link}</a>
	</div>
{/snippet}

<div class="space-y-4">
	<FinanzTabs active="uebersicht" />

	{#if !data.plan}
		<div class="ui-empty">
			<Icon name="wallet" class="mx-auto size-10 text-teal-700 dark:text-teal-300" />
			<p class="mt-2 font-medium">Noch kein Plan angelegt</p>
			<p class="mt-1">
				Zuerst die <a class="ui-link" href={accountsHref}>Konten</a> anlegen, dann eine
				<a class="ui-link" href={resolve('/(app)/finanzen/plan/versionen/neu')}>
					Version des Plans
				</a>.
			</p>
		</div>
	{:else if !cascade}
		<p class="ui-alert-warning">
			Kein Hauptkonto festgelegt – die Kaskade braucht mindestens ein Konto mit „Hauptkonto“.
		</p>
	{/if}

	<div
		class="grid grid-cols-2 gap-3 empty:hidden lg:gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
	>
		{#if cascade}
			{@render kpi({
				label: 'Frei im Monat',
				cents: cascade.free,
				detail: `von ${whole(cascade.income)} Einnahmen`,
				href: planHref,
				main: true,
				extra: cascade.perAccount.map((a) => `${a.name} ${whole(a.free)}`)
			})}
		{/if}
		{#if data.savings.latestMonth}
			{@render kpi({
				label: 'Vermögen',
				cents: data.savings.totalCents,
				detail: data.savings.mixedMonths
					? 'letzte Stände'
					: `Ende ${monthLabel(data.savings.latestMonth)}`,
				href: accountsHref
			})}
		{/if}
		{#if loans.length}
			{@render kpi({
				label: 'Restschuld',
				cents: debt,
				detail: !debt
					? 'abbezahlt'
					: debtFree
						? `schuldenfrei ${monthShort(debtFree)}`
						: `${loans.length} Kredite`,
				href:
					data.loans.length === 1
						? resolve('/(app)/finanzen/kredite/[id]', { id: data.loans[0].id })
						: loansHref
			})}
		{/if}
		{#if data.retirement}
			{@const r = data.retirement}
			{@render kpi({
				label: 'Rente',
				cents: r.roundedCents,
				plus: true,
				detail: `im Monat ${r.roundedCents < 0 ? 'zu wenig' : 'übrig'}, ab ${monthShort(r.from)}`,
				href: resolve('/(app)/finanzen/rente')
			})}
		{/if}
	</div>

	<!-- Im Quelltext steht „Zu erledigen“ zuerst (Handy), am Desktop ganz rechts. -->
	<div
		class="grid items-start gap-4 lg:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
	>
		{#if todos.length}
			<section class="space-y-1 ui-card xl:order-3" aria-labelledby="erledigen-titel">
				<h2 id="erledigen-titel" class="text-lg font-semibold">
					Zu erledigen
					<span
						class="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300"
					>
						{todos.length}
					</span>
				</h2>
				<ul class="divide-y divide-slate-200 dark:divide-slate-800">
					{#each todos as t, i (i)}
						<li>
							<a
								href={t.href}
								class="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50"
							>
								<Icon name="alert" class="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
								<span class="min-w-0 flex-1">
									<span class="block font-medium">{t.title}</span>
									{#if t.detail}
										<span class="block text-sm text-slate-600 dark:text-slate-400">{t.detail}</span>
									{/if}
								</span>
								<span class="text-sm text-slate-600 max-sm:hidden dark:text-slate-400">
									{t.area}
								</span>
								<Icon name="chevronRight" class="size-4 shrink-0 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if data.plan && cascade}
			<section class="space-y-3 ui-card lg:row-span-2 xl:order-1 xl:row-span-1">
				{@render head('Wohin das Geld geht', `Plan ${data.plan.name}`, planHref)}
				<ul class="space-y-2.5">
					{#each bars as b (b.id)}
						<li>
							<div class="flex justify-between gap-3 text-sm">
								<span class={[b.free && 'font-semibold text-teal-800 dark:text-teal-200']}>
									{b.name}
								</span>
								<span class="shrink-0 tabular-nums">
									<span class={['font-semibold', b.cents < 0 && 'text-red-700 dark:text-red-400']}>
										{whole(b.cents)}
									</span>
									<span
										class="ml-1 inline-block w-11 text-right text-slate-600 dark:text-slate-400"
									>
										{cascade.income > 0 ? `${Math.round((b.cents / cascade.income) * 100)} %` : ''}
									</span>
								</span>
							</div>
							<div class="mt-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
								<div
									class={[
										'h-2 rounded-full',
										b.cents < 0
											? 'bg-red-600'
											: b.free
												? 'bg-teal-600 dark:bg-teal-400'
												: 'bg-slate-400 dark:bg-slate-500'
									]}
									style="width: {Math.max(0.5, (Math.abs(b.cents) / barMax) * 100)}%"
								></div>
							</div>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if data.groups.length}
			<section class="space-y-3 ui-card xl:order-2">
				{@render head('Vermögen', 'Konten', accountsHref)}
				<AccountGroupBar groups={data.groups} />
				<ul class="divide-y divide-slate-200 dark:divide-slate-800">
					{#each data.groups as g (g.key)}
						<li class="flex min-h-12 items-center gap-3 py-1.5">
							<span class={['size-3 shrink-0 rounded-sm', GROUP_COLORS[g.key]]} aria-hidden="true"
							></span>
							<span class="flex-1">
								{g.label}
								<span class="ml-1 text-sm text-slate-600 dark:text-slate-400">
									{g.accounts === 1 ? '1 Konto' : `${g.accounts} Konten`}
								</span>
							</span>
							{#if g.sumCents === null}
								<span class="text-sm text-slate-600 dark:text-slate-400">kein Stand</span>
							{:else}
								<span class="font-semibold tabular-nums">{whole(g.sumCents)}</span>
							{/if}
						</li>
					{/each}
				</ul>
				<a href={resolve('/(app)/finanzen/konten/staende')} class="ui-btn-secondary w-full py-2">
					Stände eintragen
				</a>
			</section>
		{/if}
	</div>
</div>
