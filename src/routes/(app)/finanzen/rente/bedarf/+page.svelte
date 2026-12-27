<!-- Bedarf in der Rente (Issue #153): Was vom Plan bleibt, was dazukommt, was entfällt. Ein Tipp
     auf einen Posten klappt die Zuordnung auf (ohne JavaScript über `details`). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { euroInput, formatEuro } from '#lib/finance/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');
	type Line = (typeof data.open)[number];
	type Extra = (typeof data.extras)[number];
	const assignError = $derived(form && 'assign' in form ? form.assign : null);
	const extraError = $derived(form && 'extra' in form ? form.extra : null);
	const deleted = $derived(form && 'deleted' in form ? form.deleted : null);
	const whole = (cents: number) => formatEuro(cents, { whole: true });
</script>

<svelte:head>
	<title>Bedarf · Rente · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet assign(l: Line)}
	{@const failed = assignError?.key === l.key ? assignError : null}
	<form method="POST" action="?/assign" class="space-y-2 pt-1 pb-3" use:enhance>
		<input type="hidden" name="key" value={l.key} />
		<div class="flex items-end gap-2">
			<label class="ui-label min-w-0 flex-1">
				Betrag (€ im Monat)
				<input
					name="amount"
					inputmode="decimal"
					autocomplete="off"
					value={failed?.amount ?? euroInput(l.cents || l.todayCents)}
					class="ui-input text-right tabular-nums"
				/>
			</label>
			<button type="submit" name="mode" value="amount" class="ui-btn-secondary">
				Übernehmen
			</button>
		</div>
		{#if failed}<p role="alert" class="ui-field-error">{failed.error}</p>{/if}
		<div class="flex flex-wrap gap-2">
			{#each [['keep', 'bleibt'], ['drop', 'entfällt'], ['auto', `Vorschlag: ${l.suggestion}`]] as [mode, label] (mode)}
				<button
					type="submit"
					name="mode"
					value={mode}
					aria-pressed={l.mode === mode}
					class={['ui-chip', l.mode === mode ? 'ui-chip-on' : 'ui-chip-off']}
				>
					{label}
				</button>
			{/each}
		</div>
	</form>
{/snippet}

{#snippet line(l: Line)}
	<li>
		<details open={assignError?.key === l.key}>
			<summary class="flex min-h-11 cursor-pointer list-none items-center gap-2 py-1.5">
				<span class="min-w-0 flex-1 break-words">
					{l.name}
					{#if l.reason || l.mode === 'amount'}
						<span class="block text-sm text-slate-600 dark:text-slate-400">
							{l.reason}{l.mode === 'amount' ? `, heute ${formatEuro(l.todayCents)}` : ''}
						</span>
					{/if}
				</span>
				<span
					class={[
						'whitespace-nowrap tabular-nums',
						l.state === 'drop' && 'text-slate-600 line-through dark:text-slate-400'
					]}
				>
					{formatEuro(l.state === 'keep' ? l.cents : l.todayCents)}
				</span>
				<Icon name="pencil" class="size-4 shrink-0 text-slate-400" />
			</summary>
			{@render assign(l)}
		</details>
	</li>
{/snippet}

{#snippet extraForm(e: Extra | null)}
	{@const failed = extraError && extraError.id === (e?.id ?? null) ? extraError : null}
	{@const id = e?.id ?? 'neu'}
	<form
		method="POST"
		action="?/saveExtra"
		class="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-2 pb-3"
		use:enhance
	>
		{#if e}<input type="hidden" name="id" value={e.id} />{/if}
		<div>
			<label for="extra-name-{id}" class="ui-label">Name</label>
			<input
				id="extra-name-{id}"
				name="name"
				maxlength="60"
				value={failed?.values.name ?? e?.name ?? ''}
				placeholder="z. B. Reisen"
				class="ui-input"
			/>
			{#if failed?.errors.name}<p class="mt-1 ui-field-error">{failed.errors.name}</p>{/if}
		</div>
		<div>
			<label for="extra-amount-{id}" class="ui-label">€ im Monat</label>
			<input
				id="extra-amount-{id}"
				name="amount"
				inputmode="decimal"
				autocomplete="off"
				value={failed?.values.amount ?? (e ? euroInput(e.amountCents) : '')}
				class="ui-input text-right tabular-nums"
			/>
			{#if failed?.errors.amount}<p class="mt-1 ui-field-error">{failed.errors.amount}</p>{/if}
		</div>
		<div class="col-span-2 flex flex-wrap gap-2">
			<button type="submit" class="ui-btn-primary py-2">{e ? 'Speichern' : 'Hinzufügen'}</button>
			{#if e}
				<button type="submit" formaction="?/deleteExtra" class="ui-btn-danger py-2">
					<Icon name="trash" class="size-5" /> Löschen
				</button>
			{/if}
		</div>
	</form>
{/snippet}

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente')}>Rente</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Bedarf in der Rente</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{data.planName ? `Grundlage: Plan ${data.planName}, je` : 'Je'} Monat in heutigen Preisen
		</p>
	</div>

	{#if form && 'listError' in form}<p role="alert" class="ui-alert-error">{form.listError}</p>{/if}

	<div class="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
		<div class="min-w-0 space-y-4">
			<section class="ui-card" aria-label="Summe">
				<dl class="space-y-1.5">
					<div class="flex justify-between gap-3">
						<dt>Bleibt aus dem Plan</dt>
						<dd class="tabular-nums">{formatEuro(data.planCents)}</dd>
					</div>
					<div class="flex justify-between gap-3">
						<dt>Kommt dazu</dt>
						<dd class="tabular-nums">{formatEuro(data.extraCents)}</dd>
					</div>
					<div
						class="flex justify-between gap-3 border-t border-slate-200 pt-1.5 text-lg font-semibold dark:border-slate-700"
					>
						<dt>Bedarf</dt>
						<dd class="tabular-nums">{formatEuro(data.needCents)}</dd>
					</div>
				</dl>
				<p class="mt-2 text-sm text-slate-600 dark:text-slate-400">
					Bei {String(data.inflationPct).replace('.', ',')} % Inflation sind das {data.month.slice(
						0,
						4
					)}
					etwa {whole(Math.round(data.nominalCents / 1000) * 1000)}.
				</p>
			</section>

			{#if data.open.length}
				<section
					class="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950"
				>
					<h3 class="font-semibold text-amber-900 dark:text-amber-200">
						{data.open.length} Posten noch nicht zugeordnet
					</h3>
					<p class="text-sm text-amber-900 dark:text-amber-200">
						Neu im Plan, zählt noch nicht mit.
					</p>
					<ul class="divide-y divide-amber-200 dark:divide-amber-900">
						{#each data.open as l (l.key)}{@render line(l)}{/each}
					</ul>
					<form method="POST" action="?/assignOpen" use:enhance>
						<button type="submit" class="ui-btn-secondary">Vorschläge übernehmen</button>
					</form>
				</section>
			{/if}

			<section class="space-y-2">
				<h3 class="ui-section-title">Bleibt</h3>
				{#if data.groups.length}
					<ul class="ui-list">
						{#each data.groups as g (g.name)}
							<li class="px-4 py-2.5">
								<p class="flex justify-between gap-3 font-semibold">
									<span>{g.name}</span><span class="tabular-nums">{formatEuro(g.cents)}</span>
								</p>
								<ul>
									{#each g.lines as l (l.key)}{@render line(l)}{/each}
								</ul>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="ui-empty">Aus dem Plan bleibt nichts.</p>
				{/if}
			</section>
		</div>
		<div class="min-w-0 space-y-4 2xl:contents">
			<section class="space-y-2">
				<h3 class="ui-section-title">Kommt dazu</h3>
				<ul class="ui-list">
					{#each data.settingCosts as c (c.id)}
						<li>
							<a
								href={resolve('/(app)/finanzen/rente/einstellungen')}
								class="flex min-h-12 items-center gap-2 px-4 py-1.5"
							>
								<span class="min-w-0 flex-1">
									{c.name}
									<span class="block text-sm text-slate-600 dark:text-slate-400">{c.hint}</span>
								</span>
								<span class="whitespace-nowrap tabular-nums">{formatEuro(c.cents)}</span>
								<Icon name="chevronRight" class="size-4 shrink-0 text-slate-400" />
							</a>
						</li>
					{/each}
					{#each data.extras as e (e.id)}
						<li class="px-4">
							<details open={extraError?.id === e.id}>
								<summary class="flex min-h-12 cursor-pointer list-none items-center gap-2">
									<span class="min-w-0 flex-1 break-words">{e.name}</span>
									<span class="whitespace-nowrap tabular-nums">{formatEuro(e.amountCents)}</span>
									<Icon name="pencil" class="size-4 shrink-0 text-slate-400" />
								</summary>
								{@render extraForm(e)}
							</details>
						</li>
					{/each}
					<li class="px-4">
						<details open={!!extraError && extraError.id === null}>
							<summary
								class="inline-flex min-h-12 cursor-pointer list-none items-center gap-1 ui-link"
							>
								<Icon name="plus" class="size-4" /> Posten hinzufügen
							</summary>
							{@render extraForm(null)}
						</details>
					</li>
				</ul>
			</section>

			{#if data.dropped.length}
				<section class="space-y-2">
					<h3 class="ui-section-title">Entfällt</h3>
					<ul class="ui-list">
						{#each data.dropped as l (l.key)}
							<li class="px-4"><ul>{@render line(l)}</ul></li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</div>
</div>

{#if deleted}
	<Toast
		message="„{deleted.label}“ gelöscht"
		undo={{ action: '?/restoreExtra', fields: { token: deleted.token } }}
		key={deleted.token}
	/>
{:else}
	<Toast message={form && 'saved' in form ? (form.saved ?? null) : null} />
{/if}
