<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import { dateLabel, isMonthEnd, monthLabel, monthShort } from '#lib/finance/months.ts';
	import { targetOn } from '#lib/finance/savings.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const values = $derived(form?.values ?? data.values);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	// Stichtag: eigene Eingabe, sonst Formular (nach einem Fehler), sonst Server.
	let picked = $state<string | null>(null);
	const date = $derived(picked ?? form?.date ?? data.date);
	const sollDate = $derived(date.startsWith(data.month) ? date : data.date);
	const soll = $derived(data.target && targetOn([data.target], sollDate));
	const id = $derived(data.account.id);
	const accountHref = $derived(resolve('/(app)/finanzen/konten/[id]', { id: data.account.id }));
	const dateTime = (d: Date) =>
		new Intl.DateTimeFormat('de-DE', {
			timeZone: 'Europe/Berlin',
			dateStyle: 'short',
			timeStyle: 'short'
		}).format(d);
</script>

<svelte:head>
	<title>{monthLabel(data.month)} · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={accountHref}>{data.account.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			Stand {monthShort(data.month)}
			{data.exists ? 'bearbeiten' : 'eintragen'}
		</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{[
				data.previous !== null ? `Vormonat ${formatEuro(data.previous)}` : 'Vormonat –',
				soll !== null
					? `Soll ${isMonthEnd(sollDate) ? '' : `am ${dateLabel(sollDate)} `}${formatEuro(soll)}`
					: ''
			]
				.filter(Boolean)
				.join(' · ')}
		</p>
	</div>

	<form method="POST" class="space-y-4" use:enhance>
		<input type="hidden" name="account" value={id} />
		<input type="hidden" name="loaded" value={values.loaded} />
		{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
		<div class="space-y-4 ui-card">
			<div>
				<label for="b-date" class="ui-label">Stichtag</label>
				<input
					id="b-date"
					name="date"
					type="date"
					required
					min="{data.month}-01"
					max={data.lastDate}
					value={date}
					oninput={(e) => (picked = e.currentTarget.value)}
					class="ui-input"
					aria-describedby={errors.date ? 'b-date-error' : undefined}
				/>
				{#if errors.date}<p id="b-date-error" class="mt-1 ui-field-error">{errors.date}</p>{/if}
			</div>
			<div class="grid grid-cols-2 gap-3">
				<div>
					<label for="b-balance" class="ui-label">Stand</label>
					<input
						id="b-balance"
						name="balance"
						value={values.balance}
						inputmode="decimal"
						autocomplete="off"
						class="ui-input text-right tabular-nums"
						aria-describedby={errors[`balance-${id}`] ? 'b-balance-error' : undefined}
					/>
					{#if errors[`balance-${id}`]}
						<p id="b-balance-error" class="mt-1 ui-field-error">{errors[`balance-${id}`]}</p>
					{/if}
				</div>
				<div>
					<label for="b-contribution" class="ui-label">davon eingezahlt</label>
					<input
						id="b-contribution"
						name="contribution"
						value={values.contribution}
						inputmode="decimal"
						autocomplete="off"
						class="ui-input text-right tabular-nums"
						aria-describedby={errors[`contribution-${id}`] ? 'b-contribution-error' : undefined}
					/>
					{#if errors[`contribution-${id}`]}
						<p id="b-contribution-error" class="mt-1 ui-field-error">
							{errors[`contribution-${id}`]}
						</p>
					{/if}
				</div>
			</div>
			<div>
				<label for="b-comment" class="ui-label">Kommentar</label>
				<textarea
					id="b-comment"
					name="comment"
					rows="3"
					maxlength="500"
					class="ui-input"
					aria-describedby={errors[`comment-${id}`] ? 'b-comment-error' : undefined}
					>{values.comment}</textarea
				>
				{#if errors[`comment-${id}`]}
					<p id="b-comment-error" class="mt-1 ui-field-error">{errors[`comment-${id}`]}</p>
				{/if}
			</div>
			{#if data.updated}
				<p class="ui-hint">
					Zuletzt geändert {data.updated.by ? `von ${data.updated.by} ` : ''}am {dateTime(
						data.updated.at
					)}
				</p>
			{/if}
		</div>
		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	{#if data.exists}
		<!-- Ohne use:enhance: Die Seite wechselt zum Konto, dort steht „Rückgängig“ (UX-Richtlinien). -->
		<form
			method="POST"
			action="{accountHref}?/deleteBalance"
			class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		>
			<input type="hidden" name="month" value={data.month} />
			<input type="hidden" name="loaded" value={data.values.loaded} />
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht den Stand dieses Monats mit Einzahlung und Kommentar.
			</p>
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Stand löschen
			</button>
		</form>
	{/if}
</div>
