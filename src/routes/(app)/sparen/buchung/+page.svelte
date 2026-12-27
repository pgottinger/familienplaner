<!-- Neue Buchung für ein Sparkonto (Issue #157, nur Eltern). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import {
		ENTRY_KIND_DESCRIPTIONS,
		ENTRY_KIND_LABELS,
		MAX_NOTE_LENGTH
	} from '#lib/savings/format.ts';
	import { ENTRY_KINDS, type EntryKind } from '#lib/savings/ledger.ts';
	import { balanceAfter } from '#lib/savings/plan.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const initial = $derived(form?.values ?? data.values);
	let kind = $state<EntryKind>('deposit');
	let amount = $state('');
	$effect.pre(() => {
		kind = initial.kind as EntryKind;
		amount = initial.amount;
	});
	const after = $derived(balanceAfter(data.balance, kind, amount));
	const back = $derived(`${resolve('/(app)/sparen')}?kind=${data.holder.id}`);
	const errors = $derived(form?.errors ?? {});
</script>

<svelte:head>
	<title>Neue Buchung · Sparen · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
		<BackLink href={back}>Sparen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Neue Buchung für {data.holder.name}</h2>
	</div>

	{#if form?.error}<p role="alert" class="ui-alert-error">{form.error}</p>{/if}

	<form method="POST" use:enhance class="space-y-4 ui-card">
		<fieldset>
			<legend class="ui-label">Art</legend>
			<div class="mt-1 space-y-2">
				{#each ENTRY_KINDS as k (k)}
					<label
						class="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 has-checked:border-teal-600 has-checked:bg-teal-50 dark:border-slate-700 dark:has-checked:border-teal-400 dark:has-checked:bg-teal-950"
					>
						<input
							type="radio"
							name="kind"
							value={k}
							bind:group={kind}
							class="mt-1 size-5 accent-teal-700"
						/>
						<span>
							<span class="block font-medium">{ENTRY_KIND_LABELS[k]}</span>
							<span class="text-sm text-slate-600 dark:text-slate-400">
								{ENTRY_KIND_DESCRIPTIONS[k]}
							</span>
						</span>
					</label>
				{/each}
			</div>
			{#if errors.kind}<p class="mt-1 ui-field-error">{errors.kind}</p>{/if}
		</fieldset>

		<div class="grid grid-cols-2 gap-3">
			<label class="block" class:hidden={kind === 'skip'}>
				<span class="ui-label">Betrag</span>
				<span class="relative block">
					<input
						name="amount"
						class="ui-input pr-8"
						inputmode="decimal"
						autocomplete="off"
						bind:value={amount}
						aria-invalid={errors.amount ? 'true' : undefined}
					/>
					<span
						class="absolute top-1/2 right-3 -translate-y-1/3 text-slate-500 dark:text-slate-400"
					>
						€
					</span>
				</span>
				{#if errors.amount}<span class="mt-1 block ui-field-error">{errors.amount}</span>{/if}
			</label>
			<label class="block" class:col-span-2={kind === 'skip'}>
				<span class="ui-label">Datum</span>
				<input
					name="date"
					type="date"
					class="ui-input"
					value={initial.date}
					aria-invalid={errors.date ? 'true' : undefined}
				/>
				{#if errors.date}<span class="mt-1 block ui-field-error">{errors.date}</span>{/if}
			</label>
		</div>

		<label class="block" class:hidden={kind === 'skip'}>
			<span class="ui-label">Wofür</span>
			<input
				name="note"
				class="ui-input"
				maxlength={MAX_NOTE_LENGTH}
				value={initial.note}
				placeholder="z. B. Geburtstagsgeld von Oma"
			/>
			<span class="mt-1 block ui-hint">{data.holder.name} sieht den Text im Kontoauszug.</span>
			{#if errors.note}<span class="mt-1 block ui-field-error">{errors.note}</span>{/if}
		</label>

		{#if after !== null}
			<p class="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-950">
				Kontostand danach: <b class="tabular-nums">{formatEuro(after)}</b>
			</p>
		{/if}

		<button type="submit" class="ui-btn-primary w-full">Hinzufügen</button>
	</form>
</div>
