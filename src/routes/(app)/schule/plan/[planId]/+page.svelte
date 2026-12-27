<!--
	Plan bearbeiten (Issue #66, Bild 4): „gilt ab“, Verweise auf Zeitraster, Fächer und
	Betreuung, darunter das Wochenraster für einen Wochentag. Mit JavaScript klappt ein Tipp
	auf eine Stunde die Fächer als Chips auf, ein Tipp auf ein Fach speichert. Ohne
	JavaScript ist jede Stunde ein Auswahlfeld mit „Speichern“ (Grundsatz 4).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { WEEKDAY_LABELS, WEEKDAY_SHORT, WEEKDAYS } from '#lib/school/day.ts';
	import { timeRange, validityLabel } from '#lib/school/view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('school');

	let mounted = $state(false);
	onMount(() => (mounted = true));
	/** Aufgeklappte Stunde (nur mit JavaScript). */
	let open = $state<number | null>(null);

	const planId = $derived(data.plan.id);
	const subjects = $derived(new Map(data.plan.subjects.map((s) => [s.id, s])));
	const link = (path: 'zeitraster' | 'faecher' | 'betreuung') =>
		({
			zeitraster: resolve('/(app)/schule/plan/[planId]/zeitraster', { planId }),
			faecher: resolve('/(app)/schule/plan/[planId]/faecher', { planId }),
			betreuung: resolve('/(app)/schule/plan/[planId]/betreuung', { planId })
		})[path];
	const lessonCount = $derived(data.plan.lessons.length);
	// Der Wochentag steht auch in den Action-URLs, damit die Seite nach dem Speichern auf ihm bleibt.
	const weekdayHref = (n: number) => `?tag=${n}`;
</script>

<svelte:head>
	<title>Plan von {data.child.name} · Schule · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={`${resolve('/(app)/schule/plaene')}?kind=${data.child.id}`}>
			Stundenpläne
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Plan von {data.child.name}</h2>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			{validityLabel(data.plan.validFrom, data.validTo)}
		</p>
	</div>

	<form method="POST" action="?tag={data.weekday}&/validFrom" use:enhance class="space-y-2 ui-card">
		<label for="validFrom" class="ui-label">Gilt ab</label>
		<div class="flex gap-2">
			<input
				id="validFrom"
				name="validFrom"
				type="date"
				required
				class="ui-input mt-0"
				value={form?.validFrom ?? data.plan.validFrom}
				aria-invalid={form?.validFromError ? true : undefined}
			/>
			<button type="submit" class="ui-btn-secondary shrink-0 py-2">Speichern</button>
		</div>
		{#if form?.validFromError}<p class="ui-field-error">{form.validFromError}</p>{/if}
	</form>

	<ul class="ui-list">
		{#each [{ path: 'zeitraster', label: 'Zeitraster', info: `${data.plan.periods.length} Stunden` }, { path: 'faecher', label: 'Fächer', info: `${data.plan.subjects.length}` }, { path: 'betreuung', label: 'Betreuung und AGs', info: `${data.plan.blocks.length}` }] as const as row (row.path)}
			<li>
				<a
					href={link(row.path)}
					class="flex min-h-13 items-center gap-3 px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
				>
					<span class="min-w-0 flex-1 font-medium">{row.label}</span>
					<span class="text-sm text-slate-500 dark:text-slate-400">{row.info}</span>
					<Icon name="chevronRight" class="size-5 text-slate-400" />
				</a>
			</li>
		{/each}
	</ul>

	<section class="space-y-3" aria-labelledby="raster">
		<h3 id="raster" class="px-1 ui-section-title">Wochenraster · {lessonCount} Stunden</h3>
		<nav aria-label="Wochentag" class="flex gap-2">
			{#each WEEKDAYS as n (n)}
				<a
					href={weekdayHref(n)}
					class={[
						'ui-chip flex-1 justify-center',
						n === data.weekday ? 'ui-chip-on' : 'ui-chip-off'
					]}
					aria-current={n === data.weekday ? 'page' : undefined}
					aria-label={WEEKDAY_LABELS[n - 1]}
				>
					{WEEKDAY_SHORT[n - 1]}
				</a>
			{/each}
		</nav>

		{#if form?.lessonError}
			<p role="alert" class="ui-alert-error">{form.lessonError}</p>
		{/if}

		{#if data.plan.subjects.length === 0}
			<div class="space-y-2 ui-empty">
				<p>Noch keine Fächer.</p>
				<p><a href={link('faecher')} class="ui-link">Fächer anlegen</a></p>
			</div>
		{:else if data.plan.periods.length === 0}
			<div class="space-y-2 ui-empty">
				<p>Das Zeitraster ist leer.</p>
				<p><a href={link('zeitraster')} class="ui-link">Stunden eintragen</a></p>
			</div>
		{:else}
			<ol class="ui-list" aria-label="Stunden am {WEEKDAY_LABELS[data.weekday - 1]}">
				{#each data.plan.periods as period (period.number)}
					{@const current = subjects.get(data.lessons[period.number] ?? '')}
					<li class="px-3 py-2">
						<form
							method="POST"
							action="?tag={data.weekday}&/lesson"
							use:enhance={() =>
								async ({ update }) => {
									await update({ reset: false });
									open = null;
								}}
						>
							<input type="hidden" name="weekday" value={data.weekday} />
							<input type="hidden" name="period" value={period.number} />
							<div class="flex min-h-12 items-center gap-3">
								<div class="w-20 shrink-0 text-sm text-slate-600 tabular-nums dark:text-slate-400">
									<span class="font-semibold text-slate-900 dark:text-slate-100">
										{period.number}.
									</span>
									<span class="block text-xs">{timeRange(period.start, period.end)}</span>
								</div>
								{#if mounted}
									<button
										type="button"
										class="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
										aria-expanded={open === period.number}
										onclick={() => (open = open === period.number ? null : period.number)}
									>
										{#if current}
											<SubjectBadge subject={current} />
											<span class="min-w-0 flex-1 truncate font-medium">{current.name}</span>
										{:else}
											<span
												class="size-10 shrink-0 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600"
											></span>
											<span class="min-w-0 flex-1 text-slate-500 dark:text-slate-400">frei</span>
										{/if}
										<Icon
											name="chevronDown"
											class={`size-5 text-slate-400 ${open === period.number ? 'rotate-180' : ''}`}
										/>
									</button>
								{:else}
									<label class="sr-only" for="subject-{period.number}">
										Fach in der {period.number}. Stunde
									</label>
									<select
										id="subject-{period.number}"
										name="subject"
										class="ui-input mt-0 min-w-0 flex-1"
										value={current?.id ?? ''}
									>
										<option value="">frei</option>
										{#each data.plan.subjects as s (s.id)}
											<option value={s.id}>{s.name}</option>
										{/each}
									</select>
									<button type="submit" class="ui-btn-secondary shrink-0 py-2 text-sm">
										Speichern
									</button>
								{/if}
							</div>
							{#if mounted && open === period.number}
								<div class="mt-2 flex flex-wrap gap-2 pb-1">
									{#each data.plan.subjects as s (s.id)}
										<button
											type="submit"
											name="subject"
											value={s.id}
											class={['ui-chip', s.id === current?.id ? 'ui-chip-on' : 'ui-chip-off']}
											aria-pressed={s.id === current?.id}
										>
											{s.name}
										</button>
									{/each}
									{#if current}
										<button type="submit" name="subject" value="" class="ui-chip ui-chip-off">
											<Icon name="x" class="size-4" /> frei
										</button>
									{/if}
								</div>
							{/if}
						</form>
					</li>
				{/each}
			</ol>
		{/if}
	</section>

	<a
		href={`${resolve('/(app)/schule/neu')}?kind=${data.child.id}&kopie=${planId}`}
		class="ui-btn-secondary w-full"
	>
		<Icon name="plus" class="size-5" /> Als neuen Plan kopieren
	</a>

	<form
		method="POST"
		action="?/delete"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
		use:enhance={({ cancel }) => {
			if (
				!confirm(
					`Plan von ${data.child.name} (${validityLabel(data.plan.validFrom, data.validTo)}) löschen?`
				)
			)
				cancel();
		}}
	>
		<p class="text-sm text-slate-600 dark:text-slate-400">
			Löscht den Plan mit Zeitraster, Fächern, Stunden und Betreuung. Noten bleiben erhalten.
		</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Plan löschen
		</button>
	</form>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
