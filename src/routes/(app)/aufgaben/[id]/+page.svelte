<!--
	Übersicht einer Wochenaufgabe: Titel, Notiz (jede Zeile ein Punkt), das aktuelle Mal
	zum Abhaken oder Übernehmen, die Einteilung und wer die nächsten Male dran ist.
	Bearbeiten und Löschen unter /aufgaben/[id]/bearbeiten.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { actionUrl } from '#lib/chores/links.ts';
	import { noteLines, occurrenceLabel } from '#lib/chores/format.ts';
	import { CHORE_FILTER, keepQuery } from '#lib/keep-query.ts';
	import { reopenLock } from '#lib/score/undo.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('chores');

	/** Woche und Filter der Liste, aus der man kam. */
	const query = $derived(keepQuery(page.url.searchParams, CHORE_FILTER));

	type Occurrence = (typeof data.chore.occurrences)[number];

	const c = $derived(data.chore);
	const now = $derived(c.occurrences[0]);
	/** Von jemand anderem erledigt: nur diese Person und Eltern öffnen wieder (TM-06). */
	const nowLocked = $derived(now.done && reopenLock(now.doneBy, data) !== null);
	const next = $derived(c.occurrences.slice(1));
	const notes = $derived(noteLines(c.note));
	/** Laut Reihe jetzt dran (auch wenn jemand anderes übernommen hat). */
	const plannedNow = $derived(new Set(now.planned.map((p) => p.id)));

	const label = (o: Occurrence) =>
		occurrenceLabel(c.frequency, o.periodStart, o.periodEnd, data.today);
	const names = (persons: { name: string }[]) => persons.map((p) => p.name).join(', ');

	const sectionTitle = 'ui-section-title';
	const listClass = 'ui-list';
</script>

<svelte:head>
	<title>{c.name} · Wochenaufgaben · Familienplaner</title>
</svelte:head>

{#snippet who(o: Occurrence)}
	{#if o.done}
		<span class="flex items-center gap-1.5 text-teal-800 dark:text-teal-200">
			<Icon name="check" class="size-4" strokeWidth={3} />
			erledigt{o.doneBy ? ` von ${o.doneBy.name}` : ''}
		</span>
	{:else if o.assignees.length > 0}
		<span class="flex items-center gap-2">
			<span class="flex -space-x-1">
				{#each o.assignees as p (p.id)}
					<Avatar person={p} size="sm" class="ring-2 ring-white dark:ring-slate-900" />
				{/each}
			</span>
			<span>{names(o.assignees)}{o.taken ? ' (übernommen)' : ''}</span>
		</span>
	{:else}
		<span class="font-medium text-amber-700 dark:text-amber-400">offen</span>
	{/if}
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href="{resolve('/(app)/aufgaben')}{query}">Wochenaufgaben</BackLink>
		<div class="mt-1 flex items-start gap-3">
			<div class="min-w-0 flex-1">
				<h2 class="text-2xl font-bold break-words">{c.name}</h2>
				<p class="mt-1 text-slate-600 dark:text-slate-400">
					{c.frequencyLabel} · {c.modeLabel} · {c.points}&nbsp;{c.points === 1 ? 'Punkt' : 'Punkte'}
				</p>
			</div>
			<a
				href="{resolve('/(app)/aufgaben/[id]/bearbeiten', { id: c.id })}{query}"
				class="ui-btn-secondary shrink-0 px-3 py-2 text-sm"
			>
				<Icon name="pencil" class="size-4" /> Bearbeiten
			</a>
		</div>
	</div>

	{#if notes.length > 0}
		<section class="space-y-2" aria-labelledby="notiz-heading">
			<h3 id="notiz-heading" class={sectionTitle}>Notiz</h3>
			{#if notes.length > 1}
				<ul class="space-y-2">
					{#each notes as line, n (n)}
						<li class="flex gap-3">
							<span
								class="mt-2 size-2 shrink-0 rounded-full bg-teal-600 dark:bg-teal-400"
								aria-hidden="true"
							></span>
							<span class="leading-relaxed">{line}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="leading-relaxed">{notes[0]}</p>
			{/if}
		</section>
	{/if}

	{#if form?.choreError}
		<p role="alert" class="ui-alert-error">{form.choreError}</p>
	{/if}

	<!-- Das aktuelle Mal -->
	<section class="space-y-3 ui-card" aria-labelledby="jetzt-heading">
		<div class="flex items-baseline justify-between gap-3">
			<h3 id="jetzt-heading" class="text-lg font-bold">
				{c.frequency.unit === 'day' ? 'Heute' : 'Aktuell'}
			</h3>
			{#if c.frequency.unit !== 'day'}
				<span class="text-sm text-slate-600 dark:text-slate-400">{label(now)}</span>
			{/if}
		</div>
		<div class="text-slate-700 dark:text-slate-300">{@render who(now)}</div>
		<div class="flex flex-wrap gap-2">
			{#if !nowLocked}
				<form method="POST" action={actionUrl(query, 'done')} use:enhance class="flex-1">
					<input type="hidden" name="chore" value={c.id} />
					<input type="hidden" name="start" value={now.periodStart} />
					<input type="hidden" name="done" value={now.done ? '0' : '1'} />
					<button
						type="submit"
						class={[now.done ? 'ui-btn-secondary' : 'ui-btn-primary', 'w-full whitespace-nowrap']}
					>
						{#if now.done}
							Wieder öffnen
						{:else}
							<Icon name="check" class="size-5" strokeWidth={2.5} /> Erledigt
						{/if}
					</button>
				</form>
			{/if}
			{#if !now.done && (!now.mine || now.taken)}
				<form method="POST" action={actionUrl(query, 'take')} use:enhance class="flex-1">
					<input type="hidden" name="chore" value={c.id} />
					<input type="hidden" name="start" value={now.periodStart} />
					<input type="hidden" name="take" value={now.mine ? '0' : '1'} />
					<button type="submit" class="ui-btn-secondary w-full whitespace-nowrap">
						{now.mine ? 'Abgeben' : 'Übernehmen'}
					</button>
				</form>
			{/if}
		</div>
	</section>

	<!-- Einteilung -->
	<section class="space-y-2" aria-labelledby="einteilung-heading">
		<h3 id="einteilung-heading" class={sectionTitle}>Wer macht es?</h3>
		{#if c.mode === 'rotation'}
			<ol class={listClass}>
				{#each c.persons as p, i (p.id)}
					<li class="flex items-center gap-3 px-4 py-2.5">
						<span class="w-5 text-right text-sm text-slate-500 tabular-nums dark:text-slate-400">
							{i + 1}.
						</span>
						<Avatar person={p} size="sm" />
						<span class="min-w-0 flex-1 truncate">{p.name}</span>
						{#if plannedNow.has(p.id)}
							<span
								class="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-200"
							>
								jetzt dran
							</span>
						{/if}
					</li>
				{/each}
			</ol>
			<p class="ui-hint">Reihum, {c.modeLabel.replace('reihum, ', '')}.</p>
		{:else if c.mode === 'fixed'}
			<ul class={listClass}>
				{#each c.persons as p (p.id)}
					<li class="flex items-center gap-3 px-4 py-2.5">
						<Avatar person={p} size="sm" />
						<span class="min-w-0 flex-1 truncate">{p.name}</span>
					</li>
				{/each}
			</ul>
			<p class="ui-hint">Fest eingeteilt, jedes Mal.</p>
		{:else}
			<p class="ui-hint">
				Niemand ist fest eingeteilt – wer Zeit hat, übernimmt oder hakt einfach ab.
			</p>
		{/if}
	</section>

	<!-- Die nächsten Male -->
	{#if next.length > 0}
		<section class="space-y-2" aria-labelledby="naechste-heading">
			<h3 id="naechste-heading" class={sectionTitle}>Als Nächstes</h3>
			<ul class={listClass}>
				{#each next as o (o.periodStart)}
					<li class="flex items-center gap-3 px-4 py-2.5 text-sm">
						<span class="w-32 shrink-0 text-slate-600 dark:text-slate-400">{label(o)}</span>
						<span class="min-w-0 flex-1">{@render who(o)}</span>
						{#if !o.done && (!o.mine || o.taken)}
							<form method="POST" action={actionUrl(query, 'take')} use:enhance>
								<input type="hidden" name="chore" value={c.id} />
								<input type="hidden" name="start" value={o.periodStart} />
								<input type="hidden" name="take" value={o.mine ? '0' : '1'} />
								<button
									type="submit"
									class={[
										'flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
										o.mine
											? 'text-slate-600 dark:text-slate-300'
											: 'text-teal-700 dark:text-teal-300'
									]}
									aria-label="{label(o)} {o.mine ? 'abgeben' : 'übernehmen'}"
									title={o.mine ? 'Abgeben' : 'Übernehmen'}
								>
									<Icon name={o.mine ? 'userMinus' : 'userPlus'} class="size-5" />
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
