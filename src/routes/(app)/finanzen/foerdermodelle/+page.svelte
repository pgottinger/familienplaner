<!-- Fördermodelle (Issue #114, US-16): Die Förderregeln stehen als Fassungen „ab Jahr“ in der
     Datenbank. Vorlagen bringen die Werte aus den Quellen mit; Eltern prüfen und ändern sie. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('finance');

	const errors = $derived<Record<string, string>>(
		form && 'errors' in form && form.errors ? form.errors : {}
	);
	const values = $derived(
		form && 'values' in form && form.values ? form.values : { name: '', description: '' }
	);
	const contracts = (n: number) =>
		n === 0 ? 'kein Vertrag' : n === 1 ? '1 Vertrag' : `${n} Verträge`;
</script>

<svelte:head>
	<title>Fördermodelle · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/konten')}>Konten</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Fördermodelle</h2>
	</div>

	<div class="grid items-start gap-4 lg:grid-cols-2">
		<div class="min-w-0 space-y-4">
			{#if data.models.length === 0}
				<div class="ui-empty">
					<p class="font-medium">Noch kein Fördermodell</p>
					<p class="text-sm">Eine Vorlage übernehmen oder ein eigenes Modell anlegen.</p>
				</div>
			{:else}
				<ul class="ui-list">
					{#each data.models as m (m.id)}
						<li>
							<a
								href={resolve('/(app)/finanzen/foerdermodelle/[id]', { id: m.id })}
								class="flex min-h-14 items-center gap-3 px-4 py-3"
							>
								<span class="min-w-0 flex-1">
									<span class="block font-medium">{m.name}</span>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{m.rules.length ? `Fassungen ab ${m.rules.join(', ')}` : 'noch keine Fassung'} · {contracts(
											m.contracts
										)}
									</span>
								</span>
								<Icon name="chevronRight" class="size-5 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.templates.length}
				<section class="space-y-2">
					<h3 class="ui-section-title">Vorlagen</h3>
					{#if form && 'templateError' in form}
						<p role="alert" class="ui-alert-error">{form.templateError}</p>
					{/if}
					<ul class="ui-list">
						{#each data.templates as t (t.key)}
							<li class="flex items-center gap-3 px-4 py-3">
								<span class="min-w-0 flex-1">
									<span class="block font-medium">{t.name}</span>
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										ab {t.fromYear} · {t.description}
									</span>
								</span>
								<form method="POST" action="?/template">
									<input type="hidden" name="key" value={t.key} />
									<button type="submit" class="ui-btn-secondary py-2">Übernehmen</button>
								</form>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
		<form method="POST" action="?/create" class="space-y-3 ui-card" use:enhance>
			<h3 class="font-semibold">Eigenes Fördermodell</h3>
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
				<label for="model-description" class="ui-label">Beschreibung (optional)</label>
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
			{#if errors.form}<p role="alert" class="ui-alert-error">{errors.form}</p>{/if}
			<button type="submit" class="ui-btn-primary w-full">
				<Icon name="plus" class="size-5" /> Anlegen
			</button>
		</form>
	</div>
</div>
