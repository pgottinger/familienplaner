<!-- Früher in Rente (Issue #153, Stufe 3): Rentenalter im Vergleich und „früher aufhören, Rente
     erst später“. Alles steht in der Adresse, gespeichert wird nichts. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { ageLabel, saldoShort } from '#lib/finance/retirement.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('finance');
	const euro = (cents: number) => formatEuro(cents, { whole: true });
	const pct = (share: number) =>
		(Math.abs(share) * 100).toLocaleString('de-DE', {
			minimumFractionDigits: 1,
			maximumFractionDigits: 1
		});
	const base = resolve('/(app)/finanzen/rente/frueher');
	const chips = $derived([
		{ id: null, label: data.working.length === 2 ? 'beide' : 'alle' },
		...data.working.map((p) => ({ id: p.id, label: `nur ${p.name}` }))
	]);

	type Row = (typeof data.rows)[number];
	const adjustment = (value: number) =>
		Math.abs(value) < 0.0005
			? 'ohne Abschlag'
			: `${value < 0 ? 'Abschlag' : 'Zuschlag'} ${pct(value)} %`;
	/** Für alle gleich: einmal nennen, sonst je Person. */
	const adjustments = (row: Row) => {
		const texts = row.adjustments.map((a) => adjustment(a.value));
		return new Set(texts).size === 1
			? texts[0]
			: row.adjustments.map((a, i) => `${a.name}: ${texts[i]}`).join(', ');
	};
	/** Gilt für alle dasselbe, reicht eine Zeile ohne Namen. */
	const tooEarly = (row: Row) => {
		const texts = row.tooEarly.map(
			(t) => `${t.draft ? 'nach dem Reformentwurf ' : ''}erst mit ${t.earliestYears} möglich`
		);
		const same = texts.length === row.adjustments.length && new Set(texts).size === 1;
		return same ? [texts[0]] : row.tooEarly.map((t, i) => `${t.name}: ${texts[i]}`);
	};
	const list = (texts: string[]) => texts.join(' bzw. ');
</script>

<svelte:head>
	<title>Früher in Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet line(label: string, cents: number)}
	<div class="flex justify-between gap-3">
		<dt>{label}</dt>
		<dd class="whitespace-nowrap tabular-nums">{euro(cents)}</dd>
	</div>
{/snippet}

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente')}>Rente</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Früher in Rente</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			im Monat, nach Abzügen, in heutiger Kaufkraft
		</p>
	</div>

	{#if !data.working.length}
		<p class="ui-empty">Ihr seid schon in Rente, hier gibt es nichts zu vergleichen.</p>
	{:else}
		{#if data.working.length > 1}
			<nav aria-label="Wer geht früher?" class="flex flex-wrap gap-2">
				{#each chips as c (c.id)}
					<a
						href="{resolve('/(app)/finanzen/rente/frueher')}{c.id ? `?wer=${c.id}` : ''}"
						data-sveltekit-reset="false"
						aria-current={c.id === data.personId ? 'true' : undefined}
						class={['ui-chip', c.id === data.personId ? 'ui-chip-on' : 'ui-chip-off']}
					>
						{c.label}
					</a>
				{/each}
			</nav>
		{/if}

		<div class="grid items-start gap-4 lg:grid-cols-2">
			<div class="min-w-0 space-y-4">
				<ul class="ui-list" aria-label="Rentenalter im Vergleich">
					{#each data.rows as row (row.age)}
						<li class={['px-4 py-3', row.planned && 'bg-teal-50 dark:bg-teal-950']}>
							<div class="flex items-baseline justify-between gap-3">
								<p class="font-semibold">
									{row.age === null ? 'wie geplant' : `mit ${row.age}`}
									{#if row.planned && row.age !== null}
										<span class="ml-1 text-sm font-medium text-teal-800 dark:text-teal-300">
											euer Plan
										</span>
									{/if}
								</p>
								<p
									class={[
										'font-semibold whitespace-nowrap tabular-nums',
										row.middle.tone === 'short'
											? 'text-red-700 dark:text-red-400'
											: 'text-teal-800 dark:text-teal-300'
									]}
								>
									{saldoShort(row.middle)}
								</p>
							</div>
							<div
								class="flex items-baseline justify-between gap-3 text-sm text-slate-600 dark:text-slate-400"
							>
								<p>{adjustments(row)}</p>
								<p class="text-right tabular-nums">vorsichtig: {saldoShort(row.cautious)}</p>
							</div>
							{#each tooEarly(row) as text (text)}
								<p class="mt-1 text-sm text-amber-800 dark:text-amber-300">{text}</p>
							{/each}
						</li>
					{/each}
				</ul>

				<p class="text-sm text-slate-600 dark:text-slate-400">
					Der Abschlag von {list(data.cuts.map(pct))} % je Monat gilt für immer. Dazu fehlen Beitragsjahre,
					und das Vermögen muss länger reichen. Vor {list(data.standardMonths.map(ageLabel))} braucht
					es 35 Versicherungsjahre.
				</p>
			</div>
			{#if data.stop !== null && data.pension !== null}
				<section class="space-y-3 ui-card" aria-labelledby="frueher-aufhoeren">
					<h3 id="frueher-aufhoeren" class="text-lg font-semibold">
						Früher aufhören, Rente erst später
					</h3>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- base nutzt resolve() -->
					<form method="GET" action={base} class="space-y-3" data-sveltekit-reset="false">
						{#if data.personId}<input type="hidden" name="wer" value={data.personId} />{/if}
						<div class="grid grid-cols-2 gap-3">
							<div>
								<label for="aufhoeren" class="ui-label">Aufhören mit</label>
								<select id="aufhoeren" name="aufhoeren" class="ui-input">
									{#each data.stopAges as age (age)}
										<option value={age} selected={age === data.stop}>{age}</option>
									{/each}
								</select>
							</div>
							<div>
								<label for="rente" class="ui-label">Rente mit</label>
								<select id="rente" name="rente" class="ui-input">
									{#each data.pensionAges as age (age)}
										<option value={age} selected={age === data.pension}>{age}</option>
									{/each}
								</select>
							</div>
						</div>
						<button type="submit" class="ui-btn-secondary w-full">Ausrechnen</button>
					</form>

					{#if data.gap}
						{@const g = data.gap}
						<dl class="space-y-2">
							{@render line(
								`Bedarf, ${g.months} ${g.months === 1 ? 'Monat' : 'Monate'}`,
								g.needCents
							)}
							{@render line('Krankenversicherung selbst gezahlt', g.healthCents)}
							{#if g.savingCents > 0}{@render line('Laufende Sparraten', g.savingCents)}{/if}
							{#if g.incomeCents > 0}
								{@render line('Gehalt und Renten in der Zeit', -g.incomeCents)}
							{/if}
							<div
								class="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold dark:border-slate-800"
							>
								<dt>Aus dem Vermögen nötig</dt>
								<dd class="whitespace-nowrap tabular-nums">{euro(g.totalCents)}</dd>
							</div>
						</dl>
						{#if g.salaryMissing.length}
							<p class="ui-alert-warning">
								Ohne Gehalt von {g.salaryMissing.join(' und ')} gerechnet. Eintragen unter
								<a href={resolve('/(app)/finanzen/rente/einstellungen')} class="ui-link">
									Einstellungen
								</a>.
							</p>
						{/if}
						{#if g.uncoveredCents > 0}
							<p class="ui-alert-error">
								Dafür reicht das Vermögen nicht, es fehlen etwa {euro(g.uncoveredCents)}.
								Altersvorsorge und Notgroschen sind nicht angetastet.
							</p>
						{:else}
							<p class={g.saldo.tone === 'short' ? 'ui-alert-warning' : 'ui-alert-success'}>
								{#if g.saldo.roundedCents < 0}
									Danach fehlen etwa {euro(-g.saldo.roundedCents)} im Monat.
								{:else if g.saldo.roundedCents > 0}
									Danach sind etwa {euro(g.saldo.roundedCents)} im Monat übrig.
								{:else}
									Danach geht es genau auf.
								{/if}
							</p>
						{/if}
					{:else}
						<p class="ui-alert-warning">Zum Rechnen muss das Aufhören vor der Rente liegen.</p>
					{/if}
				</section>
			{/if}
		</div>

		<p class="text-sm text-slate-600 dark:text-slate-400">
			Grobe Schätzung mit den Regeln von {data.rulesYear}{data.reform
				? ' und dem Entwurf der Rentenreform'
				: ''}. Gespeichert wird hier nichts.
		</p>
	{/if}
</div>
