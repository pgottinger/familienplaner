<!-- Regelwerte der Rente (Issue #153, Stufe 3): Fassung je Jahr mit Quelle und Prüfdatum, dazu
     der Entwurf der Rentenreform zum probeweisen Mitrechnen. -->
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
	const v = $derived(data.version);
	const date = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
	const edit = (year: number) =>
		resolve('/(app)/finanzen/rente/regelwerte/[jahr]', { jahr: String(year) });
</script>

<svelte:head>
	<title>Regelwerte · Rente · Finanzen · Familienplaner</title>
</svelte:head>

<div class="space-y-4">
	<div>
		<BackLink href={resolve('/(app)/finanzen/rente/abzuege')}>Abzüge</BackLink>
		<div class="mt-1 flex flex-wrap items-center justify-between gap-2">
			<h2 class="text-2xl font-bold">Regelwerte</h2>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- edit() nutzt resolve() -->
			<a href={edit(data.nextYear)} class="ui-btn-primary py-2">
				<Icon name="plus" class="size-5" /> Fassung
			</a>
		</div>
	</div>

	<nav aria-label="Fassungen" class="flex flex-wrap gap-2">
		{#each data.years as year (year)}
			<a
				href="{resolve('/(app)/finanzen/rente/regelwerte')}?jahr={year}"
				data-sveltekit-reset="false"
				aria-current={year === v.fromYear ? 'true' : undefined}
				class={['ui-chip', year === v.fromYear ? 'ui-chip-on' : 'ui-chip-off']}
			>
				{year}{year === data.currentYear ? ' · gilt jetzt' : ''}
			</a>
		{/each}
	</nav>

	{#if form && 'error' in form && form.error}
		<p role="alert" class="ui-alert-error">{form.error}</p>
	{/if}
	{#if v.broken}
		<p role="alert" class="ui-alert-error">
			Die gespeicherten Werte sind ungültig. Gerechnet wird mit den mitgelieferten.
		</p>
	{/if}

	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="flex items-center gap-2 text-sm">
			{#if v.checkedOn}
				<Icon name="check" class="size-4 text-teal-700 dark:text-teal-300" />
				Geprüft am {date(v.checkedOn)}{v.checkedBy ? ` von ${v.checkedBy}` : ''}
			{:else}
				{v.own ? 'Eigene Fassung, noch nicht geprüft' : 'Mitgeliefert, von euch noch nicht geprüft'}
			{/if}
		</p>
		<div class="flex gap-2">
			<form method="POST" action="?/checked&jahr={v.fromYear}" use:enhance>
				<input type="hidden" name="year" value={v.fromYear} />
				<input type="hidden" name="loaded" value={v.loaded} />
				<button type="submit" class="ui-btn-secondary py-2">Heute geprüft</button>
			</form>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- edit() nutzt resolve() -->
			<a href={edit(v.fromYear)} class="ui-btn-secondary py-2">
				<Icon name="pencil" class="size-4" /> Bearbeiten
			</a>
		</div>
	</div>

	<div class="ui-columns">
		{#each v.groups as g (g.key)}
			<section class="space-y-2" aria-labelledby="regeln-{g.key}">
				<h3 id="regeln-{g.key}" class="ui-section-title">{g.label}</h3>
				<div class="ui-list">
					<dl class="divide-y divide-slate-200 dark:divide-slate-800">
						{#each g.lines as l (l.key)}
							<div class="flex items-baseline justify-between gap-3 px-4 py-2.5">
								<dt>{l.label}</dt>
								<dd class="font-semibold whitespace-nowrap tabular-nums">{l.value}</dd>
							</div>
						{/each}
					</dl>
					{#if g.source.startsWith('https://')}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- externe Quelle -->
						<a
							href={g.source}
							target="_blank"
							rel="noopener noreferrer external"
							aria-label="Quelle öffnen: {g.label}"
							class="flex min-h-11 items-center border-t border-slate-200 px-4 ui-link dark:border-slate-800"
						>
							Quelle öffnen
						</a>
					{/if}
				</div>
			</section>
		{/each}
		{#if v.note}
			<p class="text-sm whitespace-pre-line text-slate-600 dark:text-slate-400">{v.note}</p>
		{/if}

		<section class="space-y-3 ui-alert-warning" aria-labelledby="regeln-reform">
			<h3 id="regeln-reform" class="font-semibold">Geplant, noch nicht beschlossen</h3>
			<p>
				Rentenreform, Entwurf vom {date(data.draft.date)}: Ab Jahrgang 1968 steigt die
				Regelaltersgrenze mit der Lebenserwartung (Schätzung: gut ein halber Monat je Jahrgang),
				frühester Beginn mit 64. Der Abschlag steigt auf 0,4 % je Monat für alle, die ab Juli 1965
				geboren sind. Stand {date(data.draft.checkedOn)}.
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- externe Quelle -->
				<a
					href={data.draft.source}
					target="_blank"
					rel="noopener noreferrer external"
					class="ui-link-tap"
				>
					Quelle öffnen
				</a>
			</p>
			<form method="POST" action="?/reform&jahr={v.fromYear}" use:enhance>
				<input type="hidden" name="reform" value={data.reform ? 'no' : 'yes'} />
				<button type="submit" class="ui-btn-secondary" aria-pressed={data.reform}>
					{#if data.reform}<Icon name="check" class="size-4" />{/if}
					Entwurf probeweise mitrechnen
				</button>
			</form>
		</section>
	</div>
	{#if v.own}
		<form method="POST" action="?/delete" use:enhance>
			<input type="hidden" name="year" value={v.fromYear} />
			<button type="submit" class="ui-btn-danger w-full sm:w-auto">
				<Icon name="trash" class="size-5" />
				{v.builtIn ? 'Mitgelieferte Werte wiederherstellen' : `Fassung ${v.fromYear} löschen`}
			</button>
		</form>
	{/if}
</div>

{#if form && 'deleted' in form && form.deleted}
	<Toast
		message="{form.deleted.label} gelöscht"
		undo={{ action: '?/restore', fields: { token: form.deleted.token } }}
		key={form.deleted.token}
	/>
{:else if form && 'saved' in form}
	<Toast message={form.saved ?? null} />
{/if}
