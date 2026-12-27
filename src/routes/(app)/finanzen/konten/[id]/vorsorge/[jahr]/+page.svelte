<!-- Beitragsjahr eines Vorsorgevertrags (Issue #114, US-17): Eigenbeitrag (leer = laut Plan),
     erhaltene Zulage nach der Gutschrift, Steuervorteil laut Bescheid und Kommentar. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatEuro } from '#lib/finance/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const values = $derived(form?.values ?? data.values);
	const errors = $derived<Record<string, string>>(form?.errors ?? {});
	const err = (key: string) => (errors[key] ? `year-${key}-error` : undefined);
	const back = $derived(resolve('/(app)/finanzen/konten/[id]/vorsorge', { id: data.account.id }));
</script>

<svelte:head>
	<title>Beitragsjahr {data.year} · {data.account.name} · Finanzen · Familienplaner</title>
</svelte:head>

{#snippet fieldError(key: string)}
	{#if errors[key]}<p id="year-{key}-error" class="mt-1 ui-field-error">{errors[key]}</p>{/if}
{/snippet}

{#snippet euroField(
	id: string,
	name: string,
	label: string,
	value: string,
	hint = '',
	placeholder = ''
)}
	<div>
		<label for="year-{id}" class="ui-label">{label}</label>
		<input
			id="year-{id}"
			{name}
			{value}
			{placeholder}
			inputmode="decimal"
			autocomplete="off"
			class="ui-input text-right tabular-nums"
			aria-describedby={err(name) ?? (hint ? `year-${id}-hint` : undefined)}
		/>
		{#if hint}<p id="year-{id}-hint" class="mt-1 ui-hint">{hint}</p>{/if}
		{@render fieldError(name)}
	</div>
{/snippet}

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={back}>Altersvorsorge</BackLink>
		<h2 class="mt-1 text-2xl font-bold">
			Beitragsjahr {data.year}
			{data.exists ? 'bearbeiten' : 'eintragen'}
		</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">{data.account.name}</p>
		{#if data.expectedCents !== null}
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Erwartet: {formatEuro(data.expectedCents)}
			</p>
		{/if}
	</div>

	{#key values.loaded}
		<form
			method="POST"
			action="?/save"
			class="space-y-4"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<input type="hidden" name="loaded" value={values.loaded} />
			<div class="space-y-4 ui-card">
				{@render euroField(
					'own',
					'own',
					'Eigenbeitrag im Jahr',
					values.own,
					data.planned !== null
						? `leer = laut ${data.plannedSource} (${formatEuro(data.planned)})`
						: 'leer = laut Plan',
					data.planned !== null ? formatEuro(data.planned, { symbol: false }) : ''
				)}
				{#if data.askMinOwn}
					{@render euroField(
						'min',
						'minOwn',
						'Mindesteigenbeitrag laut Anbieter',
						values.minOwn,
						'aus der Bescheinigung des Anbieters'
					)}
				{/if}
			</div>
			<div class="space-y-4 ui-card">
				<div class="grid grid-cols-2 gap-3">
					{@render euroField('received', 'received', 'Erhaltene Zulage', values.received)}
					<div>
						<label for="year-received-on" class="ui-label">am</label>
						<input
							id="year-received-on"
							name="receivedOn"
							type="date"
							value={values.receivedOn}
							class="ui-input"
							aria-describedby={err('receivedOn')}
						/>
						{@render fieldError('receivedOn')}
					</div>
				</div>
				{@render euroField(
					'tax',
					'taxBenefit',
					'Steuervorteil laut Bescheid',
					values.taxBenefit,
					'nur zur Dokumentation, die App rechnet keine Steuer'
				)}
				<div>
					<label for="year-comment" class="ui-label">Kommentar</label>
					<textarea
						id="year-comment"
						name="comment"
						rows="3"
						maxlength="500"
						class="ui-input"
						aria-describedby={err('comment')}>{values.comment}</textarea
					>
					{@render fieldError('comment')}
				</div>
			</div>
			{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
			<button type="submit" class="ui-btn-primary w-full">Speichern</button>
		</form>
	{/key}

	{#if data.exists}
		<!-- Ohne use:enhance: Die Seite wechselt zur Altersvorsorge, dort steht „Rückgängig“. -->
		<form
			method="POST"
			action="{back}?/deleteYear"
			class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		>
			<input type="hidden" name="year" value={data.year} />
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht, was von Hand eingetragen ist. Danach gilt wieder der Plan.
			</p>
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Angaben {data.year} löschen
			</button>
		</form>
	{/if}
</div>
