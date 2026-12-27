<!-- Fördermodell (Issue #114, US-16, Bild 9): Fassungen „ab Jahr“ als Chips, Parameter der
     gewählten Fassung nach Grundzulage, Kinderzulage und Bedingungen, Quelle und Prüfdatum. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const base = $derived(resolve('/(app)/finanzen/foerdermodelle/[id]', { id: data.model.id }));
	const groups = $derived(
		[...new Set(data.rule?.lines.map((l) => l.group) ?? [])].map((g) => ({
			name: g,
			lines: data.rule!.lines.filter((l) => l.group === g)
		}))
	);
	const errors = $derived<Record<string, string>>(
		form && 'errors' in form && form.errors ? form.errors : {}
	);
	const values = $derived(form && 'values' in form && form.values ? form.values : data.model);
	// Nach dem Löschen leitet die Action mit ?geloescht=<Schlüssel> hierher.
	const toast = $derived(
		form && 'restored' in form && form.restored
			? { message: 'Fassung wiederhergestellt.', undo: undefined }
			: form && 'saved' in form && form.saved
				? { message: 'Gespeichert.', undo: undefined }
				: data.deleted
					? {
							message: `${data.deleted.label} gelöscht`,
							undo: { action: '?/restoreRule', fields: { token: data.deleted.token } }
						}
					: null
	);
	const date = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
	const isLink = (s: string) => /^https:\/\/[^\s]+$/.test(s);
	const sourceParts = (s: string) => s.split(/(https:\/\/[^\s)]+)/);
</script>

<svelte:head>
	<title>{data.model.name} · Finanzen · Familienplaner</title>
</svelte:head>

<div class="max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/foerdermodelle')}>Fördermodelle</BackLink>
		<div class="mt-1 flex flex-wrap items-center justify-between gap-2">
			<h2 class="min-w-0 text-2xl font-bold break-words">{data.model.name}</h2>
			<a
				href={resolve('/(app)/finanzen/foerdermodelle/[id]/fassung/neu', { id: data.model.id })}
				class="ui-btn-primary py-2"
			>
				<Icon name="plus" class="size-5" /> Fassung
			</a>
		</div>
		{#if data.model.description}
			<p class="text-sm text-slate-600 dark:text-slate-400">{data.model.description}</p>
		{/if}
	</div>

	<nav aria-label="Fassungen" class="flex flex-wrap gap-2">
		{#each data.rules as r (r.id)}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- base mit resolve() gebaut -->
			<a
				href="{base}?fassung={r.id}"
				aria-current={r.id === data.rule?.id ? 'page' : undefined}
				class={['ui-chip', r.id === data.rule?.id ? 'ui-chip-on' : 'ui-chip-off']}
			>
				ab {r.fromYear}
			</a>
		{/each}
	</nav>
	{#if form && 'ruleError' in form && form.ruleError}
		<p role="alert" class="ui-alert-error">{form.ruleError}</p>
	{/if}

	{#if data.rule}
		<section class="space-y-3 ui-card">
			<div class="flex items-start justify-between gap-2">
				<h3 class="text-lg font-semibold">
					Fassung ab {data.rule.fromYear}{data.rule.validTo ? ` bis ${data.rule.validTo - 1}` : ''}
				</h3>
				<a
					href={resolve('/(app)/finanzen/foerdermodelle/[id]/fassung/[rid]', {
						id: data.model.id,
						rid: data.rule.id
					})}
					class="ui-btn-secondary py-2"
				>
					<Icon name="pencil" class="size-4" /> Bearbeiten
				</a>
			</div>
			{#if data.rule.paramsError}
				<p role="alert" class="ui-alert-error">
					Die gespeicherten Werte sind ungültig ({data.rule.paramsError}). Bitte bearbeiten.
				</p>
			{:else if groups.length === 0}
				<p class="text-slate-600 dark:text-slate-400">
					Noch keine Regeln – diese Fassung ergibt keine Zulage.
				</p>
			{/if}
			{#each groups as g (g.name)}
				<div>
					<h4 class="ui-section-title">{g.name}</h4>
					<dl class="divide-y divide-slate-100 dark:divide-slate-800">
						{#each g.lines as l, i (i)}
							<div class="flex items-baseline justify-between gap-3 py-2">
								<dt>{l.label}</dt>
								<dd class="text-right tabular-nums">{l.value}</dd>
							</div>
						{/each}
					</dl>
				</div>
			{/each}
			{#if data.rule.note}
				<p class="text-sm whitespace-pre-line text-slate-700 dark:text-slate-300">
					{data.rule.note}
				</p>
			{/if}
			<p class="text-sm break-words text-slate-600 dark:text-slate-400">
				Quelle:
				{#each sourceParts(data.rule.source) as part, i (i)}
					{#if isLink(part)}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- externe Quelle -->
						<a href={part} class="ui-link" rel="noopener noreferrer external" target="_blank">
							{part}
						</a>
					{:else}{part}{/if}
				{/each}
				{#if data.rule.checkedOn}· geprüft am {date(data.rule.checkedOn)}{/if}
			</p>
		</section>
	{:else}
		<div class="ui-empty">
			<p class="font-medium">Noch keine Fassung</p>
			<p class="text-sm">Mit „＋ Fassung“ die Regeln ab einem Beitragsjahr festlegen.</p>
		</div>
	{/if}

	<details class="group ui-card">
		<summary
			class="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden"
		>
			<Icon
				name="chevronRight"
				class="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90"
			/>
			Name und Beschreibung
		</summary>
		<form method="POST" action="?/save" class="mt-3 space-y-3" use:enhance>
			<input type="hidden" name="loaded" value={data.model.loaded} />
			{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
			<div>
				<label for="model-name" class="ui-label">Name</label>
				<input
					id="model-name"
					name="name"
					value={values.name}
					maxlength="60"
					required
					class="ui-input"
					aria-describedby={errors.name ? 'model-name-error' : undefined}
				/>
				{#if errors.name}<p id="model-name-error" class="mt-1 ui-field-error">{errors.name}</p>{/if}
			</div>
			<div>
				<label for="model-description" class="ui-label">Beschreibung</label>
				<textarea
					id="model-description"
					name="description"
					rows="2"
					maxlength="1000"
					class="ui-input"
					aria-describedby={errors.description ? 'model-description-error' : undefined}
					>{values.description}</textarea
				>
				{#if errors.description}
					<p id="model-description-error" class="mt-1 ui-field-error">{errors.description}</p>
				{/if}
			</div>
			<button type="submit" class="ui-btn-primary w-full">Speichern</button>
		</form>
	</details>

	{#if data.contracts > 0}
		<p
			class="border-t border-slate-200 pt-6 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400"
		>
			Das Modell gehört zu {data.contracts === 1 ? 'einem Vertrag' : `${data.contracts} Verträgen`}
			und lässt sich deshalb nicht löschen.
		</p>
	{:else}
		<form
			method="POST"
			action="?/delete"
			class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
			use:enhance={({ cancel }) => {
				const n = data.rules.length;
				const what = n ? ` mit ${n === 1 ? '1 Fassung' : `${n} Fassungen`}` : '';
				if (!confirm(`Fördermodell „${data.model.name}“${what} löschen?`)) cancel();
			}}
		>
			<p class="text-sm text-slate-600 dark:text-slate-400">
				Löscht das Modell mit allen Fassungen.
			</p>
			{#if form && 'deleteError' in form}
				<p role="alert" class="ui-alert-error">{form.deleteError}</p>
			{/if}
			<button type="submit" class="ui-btn-danger w-full">
				<Icon name="trash" class="size-5" /> Fördermodell löschen
			</button>
		</form>
	{/if}
</div>

<Toast message={toast?.message ?? null} undo={toast?.undo} />
