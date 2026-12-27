<!--
	Sparplan eines Kindes (Issue #157, nur Eltern): Versionen ab Monat wie bei den Sparkonten
	der Finanzen, darunter eine neue Version mit Vorschau. Ohne Konto legt „Anlegen“ es an;
	das Kind wählt man dann im Formular (nur Kinder ohne Sparkonto).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import MonthInput from '#lib/components/MonthInput.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro, parseEuro } from '#lib/finance/money.ts';
	import { isMonth, monthLabel, monthShort } from '#lib/finance/months.ts';
	import {
		formatPercent,
		INTERVAL_LABELS,
		intervalDescription,
		parsePercent
	} from '#lib/savings/format.ts';
	import { INTERVALS, type InterestInterval } from '#lib/savings/ledger.ts';
	import { rulePreview, ruleStatus } from '#lib/savings/plan.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const initial = $derived(form?.values ?? data.values);
	let person = $state('');
	let fromMonth = $state('');
	let rate = $state('');
	let interest = $state('');
	let interval = $state<InterestInterval>('quarterly');
	$effect.pre(() => {
		person = 'person' in initial ? initial.person : '';
		fromMonth = initial.fromMonth;
		rate = initial.rate;
		interest = initial.interest;
		interval = (initial.interval || 'quarterly') as InterestInterval;
	});

	const back = $derived(
		data.holder ? `${resolve('/(app)/sparen')}?kind=${data.holder.id}` : resolve('/(app)/sparen')
	);
	/** Name des Kindes für die Vorschau: fest oder aus der Auswahl. */
	const holderName = $derived(
		data.holder?.name ?? data.choices.find((c) => c.id === person)?.name ?? null
	);
	const errors: Partial<Record<'person' | 'fromMonth' | 'rate' | 'interest' | 'interval', string>> =
		$derived((form && 'errors' in form ? form.errors : undefined) ?? {});
	const parsedRate = $derived(parseEuro(rate));
	const parsedInterest = $derived(parsePercent(interest));
	const bp = $derived(parsedInterest.ok ? parsedInterest.bp : null);
	const preview = $derived(
		rulePreview(
			data.rules,
			data.entries,
			data.today,
			isMonth(fromMonth) && parsedRate.ok && parsedRate.cents >= 0 && bp !== null
				? { fromMonth, rateCents: parsedRate.cents, interestBp: bp, interval }
				: null
		)
	);
	const todayMonth = $derived(data.today.slice(0, 7));
	/** „ (bisher 201 €)“, wenn die Änderung etwas ändert. */
	const before = $derived(
		data.hasAccount && preview && preview.before !== preview.after
			? ` (bisher ${formatEuro(preview.before, { whole: true })})`
			: ''
	);
	const STATUS = { current: 'gilt jetzt', future: 'künftig', past: 'abgelöst' } as const;
</script>

<svelte:head>
	<title>Sparplan · Sparen · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={back}>Sparen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			{data.holder ? `Sparplan von ${data.holder.name}` : 'Neues Sparkonto'}
		</h2>
	</div>

	{#if form && 'ruleError' in form && form.ruleError}
		<p role="alert" class="ui-alert-error">{form.ruleError}</p>
	{/if}

	{#if data.holder && data.rules.length}
		<section class="space-y-2">
			<h3 class="ui-section-title">Bisher</h3>
			<ul class="ui-list">
				{#each data.rules as r (r.id)}
					{@const status = ruleStatus(data.rules, r, todayMonth)}
					<li class="flex min-h-14 items-center gap-3 px-4 py-3">
						<span class="min-w-0 flex-1">
							<span class="flex flex-wrap items-center gap-2 font-medium">
								ab {monthShort(r.fromMonth)}
								<span
									class={[
										'rounded-full px-2 py-0.5 text-xs font-semibold',
										status === 'current'
											? 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
											: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
									]}
								>
									{STATUS[status]}
								</span>
							</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								{formatEuro(r.rateCents)} im Monat · {formatPercent(r.interestBp)} Zinsen · {INTERVAL_LABELS[
									r.interval
								]}
							</span>
						</span>
						{#if data.rules.length > 1}
							<form
								method="POST"
								action="?kind={data.holder?.id}&/deleteRule"
								use:enhance={({ cancel }) => {
									if (!confirm(`Version ab ${monthShort(r.fromMonth)} löschen?`)) cancel();
								}}
							>
								<input type="hidden" name="id" value={r.id} />
								<button
									type="submit"
									class="flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-red-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
									aria-label="Version ab {monthShort(r.fromMonth)} löschen"
									title="Löschen"
								>
									<Icon name="trash" class="size-5" />
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if form && 'error' in form && form.error}<p role="alert" class="ui-alert-error">
			{form.error}
		</p>{/if}

	<form
		method="POST"
		action={data.holder ? `?kind=${data.holder.id}&/save` : '?/save'}
		use:enhance
		class="space-y-4 ui-card"
	>
		{#if !data.holder}
			<label class="block">
				<span class="ui-label">Kind</span>
				<select name="person" class="ui-input" bind:value={person} required>
					{#if data.choices.length > 1}
						<option value="" disabled>Bitte wählen</option>
					{/if}
					{#each data.choices as c (c.id)}
						<option value={c.id}>{c.name}</option>
					{/each}
				</select>
				{#if errors.person}<span class="mt-1 block ui-field-error">{errors.person}</span>{/if}
			</label>
		{/if}
		<h3 class="text-lg font-semibold">{data.hasAccount ? 'Änderung' : 'Sparplan'}</h3>
		<div>
			<label for="plan-from" class="ui-label">{data.hasAccount ? 'Gilt ab' : 'Beginn'}</label>
			<MonthInput id="plan-from" name="fromMonth" bind:value={fromMonth} />
			{#if data.hasAccount}
				<span class="mt-1 block ui-hint">
					Frühere Monate bleiben, wie sie waren. Gleicher Monat = Version ersetzen.
				</span>
			{/if}
			{#if errors.fromMonth}<span class="mt-1 block ui-field-error">{errors.fromMonth}</span>{/if}
		</div>
		<div class="grid grid-cols-2 gap-3">
			<label class="block">
				<span class="ui-label">Sparrate im Monat</span>
				<span class="relative block">
					<input
						name="rate"
						class="ui-input pr-8"
						inputmode="decimal"
						autocomplete="off"
						bind:value={rate}
					/>
					<span
						class="absolute top-1/2 right-3 -translate-y-1/3 text-slate-500 dark:text-slate-400"
					>
						€
					</span>
				</span>
				{#if errors.rate}<span class="mt-1 block ui-field-error">{errors.rate}</span>{/if}
			</label>
			<label class="block">
				<span class="ui-label">Zinssatz im Jahr</span>
				<span class="relative block">
					<input
						name="interest"
						class="ui-input pr-8"
						inputmode="decimal"
						autocomplete="off"
						bind:value={interest}
					/>
					<span
						class="absolute top-1/2 right-3 -translate-y-1/3 text-slate-500 dark:text-slate-400"
					>
						%
					</span>
				</span>
				{#if errors.interest}<span class="mt-1 block ui-field-error">{errors.interest}</span>{/if}
			</label>
		</div>
		<p class="-mt-2 ui-hint">Die Sparrate kommt am 1. jedes Monats aufs Konto.</p>

		<fieldset>
			<legend class="ui-label">Zinsen gutschreiben</legend>
			<div class="mt-1 space-y-2">
				{#each INTERVALS as k (k)}
					<label
						class="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 has-checked:border-teal-600 has-checked:bg-teal-50 dark:border-slate-700 dark:has-checked:border-teal-400 dark:has-checked:bg-teal-950"
					>
						<input
							type="radio"
							name="interval"
							value={k}
							bind:group={interval}
							class="mt-1 size-5 accent-teal-700"
						/>
						<span>
							<span class="block font-medium">{INTERVAL_LABELS[k]}</span>
							{#if bp !== null}
								<span class="text-sm text-slate-600 dark:text-slate-400">
									{intervalDescription(k, bp)}
								</span>
							{/if}
						</span>
					</label>
				{/each}
			</div>
			{#if errors.interval}<p class="mt-1 ui-field-error">{errors.interval}</p>{/if}
		</fieldset>

		{#if preview && parsedRate.ok}
			<p class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-950">
				Mit {formatEuro(parsedRate.cents)} im Monat hat {holderName ?? 'das Kind'} im {monthLabel(
					preview.month
				)}
				etwa
				<b>
					{formatEuro(preview.after, { whole: true })}
				</b>{before}.
			</p>
		{/if}

		<button type="submit" class="ui-btn-primary w-full">
			{data.hasAccount ? 'Speichern' : 'Anlegen'}
		</button>
	</form>

	{#if data.holder}
		<form
			method="POST"
			action="?kind={data.holder.id}&/deleteAccount"
			class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
			use:enhance={({ cancel }) => {
				if (!confirm(`Sparkonto von ${data.holder?.name} mit allen Buchungen löschen?`)) cancel();
			}}
		>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht den Sparplan und alle Buchungen von {data.holder.name}. Das lässt sich nicht
				rückgängig machen.
			</p>
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Sparkonto löschen
			</button>
		</form>
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
