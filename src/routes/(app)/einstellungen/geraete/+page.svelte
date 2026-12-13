<!--
	Familiengeräte (Kioskmodus, Issue #12): zentrales Tablet oder Display einrichten
	und eingerichtete Geräte entfernen. Nur für Admins.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const dateTime = new Intl.DateTimeFormat('de-DE', {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: 'Europe/Berlin'
	});
</script>

<svelte:head>
	<title>Familiengeräte · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/einstellungen')}>Einstellungen</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Familiengeräte</h2>
		<p class="mt-2 text-slate-600 dark:text-slate-400">
			Ein Familiengerät ist ein zentrales Tablet oder Display, z. B. in der Küche. Es zeigt die App
			im Kioskmodus: Menü nur als Symbole am unteren Rand, der ganze Platz für den Inhalt. Niemand
			ist darauf angemeldet – wer etwas abhakt oder übernimmt, tippt kurz auf sein Bild.
			Einstellungen sind auf dem Gerät gesperrt.
		</p>
	</div>

	<form method="POST" action="?/setup" class="space-y-4 ui-card" use:enhance>
		<div>
			<h3 class="text-lg font-semibold">Dieses Gerät einrichten</h3>
			<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
				Öffne diese Seite auf dem Tablet selbst. Du wirst dort abgemeldet, danach läuft es dauerhaft
				als Familiengerät.
			</p>
		</div>
		<div>
			<label for="device-name" class="ui-label">Name des Geräts</label>
			<input
				id="device-name"
				name="name"
				type="text"
				required
				maxlength="40"
				autocomplete="off"
				placeholder="z. B. Küche"
				value={form?.setup?.name ?? ''}
				aria-invalid={form?.setup?.error ? 'true' : undefined}
				class="ui-input"
			/>
			{#if form?.setup?.error}<p class="mt-1 ui-field-error">{form.setup.error}</p>{/if}
		</div>
		<button type="submit" class="ui-btn-primary w-full">Als Familiengerät einrichten</button>
	</form>

	<section class="space-y-3" aria-labelledby="geraete-heading">
		<h3 id="geraete-heading" class="text-lg font-semibold">Eingerichtete Geräte</h3>
		{#if form?.removeError}<p role="alert" class="ui-alert-error">{form.removeError}</p>{/if}
		{#if form?.removed}<p role="status" class="ui-alert-success">Gerät entfernt.</p>{/if}
		{#if data.devices.length > 0}
			<ul
				class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			>
				{#each data.devices as d (d.id)}
					<li class="flex items-center gap-3 px-4 py-3">
						<Icon name="tablet" class="size-5 shrink-0 text-teal-700 dark:text-teal-300" />
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium">{d.name}</span>
							<span class="block text-sm text-slate-600 dark:text-slate-400">
								zuletzt aktiv {dateTime.format(d.lastSeenAt)}
							</span>
						</span>
						<form
							method="POST"
							action="?/remove"
							use:enhance={({ cancel }) => {
								if (!confirm(`„${d.name}“ entfernen? Das Gerät ist dann sofort abgemeldet.`))
									cancel();
							}}
						>
							<input type="hidden" name="id" value={d.id} />
							<button
								type="submit"
								class="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400"
								aria-label="„{d.name}“ entfernen"
								title="Entfernen"
							>
								<Icon name="trash" class="size-5" />
							</button>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="ui-hint">Noch kein Familiengerät eingerichtet.</p>
		{/if}
	</section>
</div>
