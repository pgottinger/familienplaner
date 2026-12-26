<!-- Einnahmen in der Rente (Issue #153): Renten je Person, Vermögen aus den Konten, Abzüge. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { formatEuro } from '#lib/finance/money.ts';
	import { monthShort } from '#lib/finance/months.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');
	type Income = (typeof data.persons)[number]['incomes'][number];
	const whole = (cents: number) => formatEuro(cents, { whole: true });
	/** Vermögen in Jahrzehnten: auf 1.000 € gerundet. */
	const rough = (cents: number) => whole(Math.round(cents / 100_000) * 100_000);
	const failed = $derived(form && 'deductions' in form ? form.deductions : null);
	const deductValues = $derived<Record<string, string>>(failed?.values ?? data.deductions.values);
	const deductErrors = $derived<Record<string, string>>(failed?.errors ?? {});
	const outdated = $derived(
		data.persons.flatMap((p) =>
			p.incomes
				.filter((i) => i.outdated && i.statedOn)
				.map((i) => ({ id: i.id, name: p.name, year: i.statedOn!.slice(0, 4) }))
		)
	);
	const DEDUCTIONS = [
		['statutory', 'Gesetzliche Rente'],
		['company', 'Betriebsrente'],
		['private', 'Private und sonstige'],
		['pension', 'Altersvorsorgekonten'],
		['assets', 'Depots, Sparkonten']
	] as const;

	function detail(i: Income): string {
		const notes: string[] = [];
		if (i.kind === 'statutory' && i.statedOn) {
			notes.push(`Renteninformation ${i.statedOn.slice(5, 7)}/${i.statedOn.slice(0, 4)}`);
		}
		if (i.payout === 'once') notes.push('einmalige Auszahlung');
		if (i.later) notes.push(`ab ${monthShort(i.from)}`);
		if (i.startCents !== null) {
			notes.push(`${whole(i.startCents)} in Euro von ${i.from.slice(0, 4)}`);
		}
		return notes.join(', ');
	}
</script>

<svelte:head>
	<title>Einnahmen · Rente · Finanzen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente')}>Rente</BackLink>
		<div class="mt-1 flex items-center justify-between gap-2">
			<h2 class="text-2xl font-bold">Einnahmen</h2>
			<a href={resolve('/(app)/finanzen/rente/einnahmen/neu')} class="ui-btn-primary py-2">
				<Icon name="plus" class="size-5" /> Einnahme
			</a>
		</div>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			im Monat vor Abzügen, in heutiger Kaufkraft
		</p>
	</div>

	{#if form && 'listError' in form}<p role="alert" class="ui-alert-error">{form.listError}</p>{/if}

	<section class="flex items-baseline justify-between gap-3 ui-card" aria-label="Summe">
		<span class="text-lg font-semibold">Zusammen ab {monthShort(data.last)}</span>
		<span class="text-xl font-semibold whitespace-nowrap tabular-nums">
			{whole(data.grossCents)}
		</span>
	</section>

	{#each outdated as o (o.id)}
		<p class="ui-alert-warning">
			Die Renteninformation von {o.name} ist von {o.year}. Es gibt jedes Jahr eine neue.
		</p>
	{/each}

	{#each data.persons as p (p.id)}
		<section class="space-y-2">
			<h3 class="ui-section-title">{p.name} · ab {monthShort(p.start)}</h3>
			<ul class="ui-list">
				{#each p.incomes as i (i.id)}
					<li>
						<a
							href={resolve('/(app)/finanzen/rente/einnahmen/[id]', { id: i.id })}
							class="flex min-h-14 items-center gap-3 px-4 py-2.5"
						>
							<span class="min-w-0 flex-1">
								<span class="block font-medium break-words">{i.name}</span>
								<span class="block text-sm text-slate-600 dark:text-slate-400">{detail(i)}</span>
							</span>
							<span class="font-semibold whitespace-nowrap tabular-nums">
								{whole(i.grossCents)}
							</span>
							<Icon name="chevronRight" class="size-4 shrink-0 text-slate-400" />
						</a>
					</li>
				{/each}
				{#if !p.incomes.some((i) => i.kind === 'statutory')}
					<li>
						<a
							href="{resolve('/(app)/finanzen/rente/einnahmen/neu')}?art=statutory&person={p.id}"
							class="flex min-h-14 items-center gap-1 px-4 ui-link"
						>
							<Icon name="plus" class="size-4" /> Gesetzliche Rente eintragen
						</a>
					</li>
				{/if}
			</ul>
		</section>
	{/each}

	<section class="space-y-2">
		<h3 class="ui-section-title">Aus euren Konten</h3>
		{#if data.assets.length}
			<ul class="ui-list">
				{#each data.assets as a (a.id)}
					<li class="flex min-h-14 items-center gap-2 py-1.5 pr-4 pl-2">
						<form method="POST" action="?/account" use:enhance>
							<input type="hidden" name="id" value={a.id} />
							<input type="hidden" name="included" value={a.included ? 'no' : 'yes'} />
							<button
								type="submit"
								aria-pressed={a.included}
								aria-label="{a.name} zählt mit"
								class="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
							>
								<span
									class={[
										'flex size-6 items-center justify-center rounded border',
										a.included
											? 'border-teal-700 bg-teal-700 text-white'
											: 'border-slate-400 dark:border-slate-500'
									]}
								>
									{#if a.included}<Icon name="check" class="size-4" />{/if}
								</span>
							</button>
						</form>
						<span class="min-w-0 flex-1">
							<span class="block font-medium break-words">{a.name}</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{#if a.included}
									{a.rateCents ? `${whole(a.rateCents)} im Monat · ` : ''}{data.last.slice(0, 4)} etwa
									{rough(a.capitalCents)}
								{:else}
									zählt nicht mit{a.ownerName ? `, gehört ${a.ownerName}` : ''}
								{/if}
							</span>
						</span>
						{#if a.included && a.drawCents !== null}
							<span class="font-semibold whitespace-nowrap tabular-nums">{whole(a.drawCents)}</span>
						{/if}
					</li>
				{/each}
				<li class="flex min-h-14 items-center gap-3 px-4 py-2">
					<span class="min-w-0 flex-1">
						<span class="block font-medium">Entnahme aus Depots und Sparkonten</span>
						<span class="block text-sm text-slate-600 dark:text-slate-400">
							aus {rough(data.free.cents)}{data.free.reserveCents
								? ` nach ${whole(data.free.reserveCents)} Notgroschen`
								: ''}, {data.free.consume
								? `reicht bis ${monthShort(data.free.until)}`
								: 'nur Erträge über der Inflation'}
						</span>
					</span>
					<span class="font-semibold whitespace-nowrap tabular-nums">
						{whole(data.free.drawCents)}
					</span>
				</li>
			</ul>
		{:else}
			<p class="ui-empty">
				Noch kein Depot oder Sparkonto. Anlegen unter
				<a href={resolve('/(app)/finanzen/konten')} class="ui-link">Konten</a>.
			</p>
		{/if}
	</section>

	<form
		method="POST"
		action="?/deductions"
		class="space-y-3 ui-card"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<h3 class="font-semibold">Pauschale Abzüge</h3>
		<p class="ui-hint">Für Steuern, Kranken- und Pflegeversicherung.</p>
		<input type="hidden" name="loaded" value={failed?.loaded ?? data.deductions.loaded} />
		{#if deductErrors.form}<p role="alert" class="ui-alert-error">{deductErrors.form}</p>{/if}
		<div class="grid grid-cols-2 items-end gap-3">
			{#each DEDUCTIONS as [key, label] (key)}
				<div>
					<label for="deduct-{key}" class="ui-label">{label} (%)</label>
					<input
						id="deduct-{key}"
						name={key}
						value={deductValues[key]}
						inputmode="decimal"
						autocomplete="off"
						class="ui-input text-right tabular-nums"
						aria-describedby={deductErrors[key] ? `deduct-${key}-error` : undefined}
					/>
					{#if deductErrors[key]}
						<p id="deduct-{key}-error" class="mt-1 ui-field-error">{deductErrors[key]}</p>
					{/if}
				</div>
			{/each}
		</div>
		<button type="submit" class="ui-btn-secondary">Abzüge speichern</button>
	</form>
</div>

{#if form && 'saved' in form}
	<Toast message={form.saved ?? null} />
{:else if data.deleted}
	<Toast
		message="„{data.deleted.label}“ gelöscht"
		undo={{ action: '?/restore', fields: { token: data.deleted.token } }}
		key={data.deleted.token}
	/>
{/if}
