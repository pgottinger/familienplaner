<!--
	Stundenplan eines Kindes (Issue #66) als Woche Mo–Fr mit Betreuung und den Änderungen der
	Woche. Ferien, Feiertage und Änderungen sind schon eingerechnet. „Aus um“ und Mitnehmen
	für den gemeinten Tag stehen auf der Startseite (SchoolCard). Aktualisiert sich live.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import ChildChips from '#lib/components/school/ChildChips.svelte';
	import SchuleTabs from '#lib/components/school/SchuleTabs.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { shortDate } from '#lib/calendar/format.ts';
	import { isoWeek } from '#lib/calendar/month-view.ts';
	import { addDays } from '#lib/dates.ts';
	import { BLOCK_KIND_LABELS } from '#lib/school/day.ts';
	import { toMinutes } from '#lib/school/time.ts';
	import { changeSummary, dayMonthShort, dayNotice, timeRange } from '#lib/school/view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('school');

	const base = resolve('/(app)/schule');
	/** Link auf diese Seite; nicht genannte Teile bleiben wie gerade gezeigt. */
	function href(opts: { kind?: string; tag?: string }): string {
		const kind = opts.kind ?? data.child?.id;
		const tag = opts.tag ?? data.date;
		const query = [kind ? `kind=${kind}` : '', tag !== data.focus ? `tag=${tag}` : ''].filter(
			Boolean
		);
		return query.length ? `${base}?${query.join('&')}` : base;
	}

	const monday = $derived(data.days[0]?.date ?? data.date);
	const friday = $derived(data.days.at(-1)?.date ?? data.date);
	const editHref = $derived(
		`${resolve('/(app)/schule/plaene')}${data.child ? `?kind=${data.child.id}` : ''}`
	);

	/** Änderung öffnen (Bearbeiten bzw. Löschen). */
	const changeHref = (id: string) => resolve('/(app)/schule/aenderung/[id]', { id });
	/** „＋ Änderung“ für den gemeinten Tag bzw. den Tag aus dem Link; vorhandene öffnet sich dort. */
	const newChangeHref = $derived(
		`${resolve('/(app)/schule/aenderung/neu')}?kind=${data.child?.id ?? ''}&tag=${data.date}`
	);
	const weekChanges = $derived(
		data.days.flatMap((d) => (d.change ? [{ date: d.date, change: d.change }] : []))
	);

	const deleted = $derived(form && 'deletedChange' in form ? form.deletedChange : undefined);
	/** „Rückgängig“ an diese Seite mit Kind und Tag, damit derselbe Tag stehen bleibt. */
	const restoreAction = $derived(`${href({})}${href({}).includes('?') ? '&' : '?'}/restoreChange`);

	/** Lücke im Zeitraster ab 30 Minuten (Mittagspause) als Abstand in der Wochentabelle. */
	const breakBefore = (i: number) =>
		i > 0 && toMinutes(data.periods[i].start) - toMinutes(data.periods[i - 1].end) >= 30;

	const weekBlocks = $derived(
		data.days.flatMap((d) =>
			d.status === 'school' ? d.blocks.map((b) => ({ date: d.date, block: b })) : []
		)
	);

	const arrowClass =
		'flex size-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
</script>

<svelte:head>
	<title>Schule · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-5 lg:max-w-4xl">
	<SchuleTabs active="plan" child={data.child?.id} />

	{#if data.children.length === 0}
		<div class="space-y-2 ui-empty">
			{#if data.anyChild}
				<p class="font-medium">Noch kein Stundenplan.</p>
				<p><a href={resolve('/(app)/schule/neu')} class="ui-link">Plan anlegen</a></p>
			{:else}
				<p class="font-medium">Noch keine Kinder.</p>
				<p class="ui-hint">Stundenpläne gibt es für Personen mit der Rolle „Kind“.</p>
			{/if}
		</div>
	{:else}
		<div class="flex items-start gap-3">
			<div class="min-w-0 flex-1">
				<ChildChips
					options={data.children}
					selected={data.child?.id ?? null}
					href={(id: string) => href({ kind: id })}
				/>
			</div>
			<a href={editHref} class="ui-btn-secondary shrink-0 px-3 py-2 text-sm">
				<Icon name="pencil" class="size-4" /> Bearbeiten
			</a>
		</div>

		<div class="flex items-center justify-end gap-2">
			<a href={newChangeHref} class="ui-btn-primary py-2 text-sm">
				<Icon name="plus" class="size-5" /> Änderung
			</a>
		</div>

		{#if form && 'changeError' in form && form.changeError}
			<p role="alert" class="ui-alert-error">{form.changeError}</p>
		{/if}

		<div class="flex items-center justify-between gap-2">
			<a href={href({ tag: addDays(monday, -7) })} class={arrowClass} aria-label="Vorige Woche">
				<Icon name="chevronLeft" class="size-6" />
			</a>
			<h2 class="text-center text-xl font-bold">
				KW {isoWeek(monday)}
				<span class="block text-sm font-normal text-slate-600 dark:text-slate-400">
					{dayMonthShort(monday)} – {dayMonthShort(friday)}
				</span>
				{#if !data.thisWeek}
					<a
						href={href({ tag: data.focus })}
						class="flex min-h-11 items-center justify-center text-sm ui-link font-normal"
					>
						Diese Woche
					</a>
				{/if}
			</h2>
			<a href={href({ tag: addDays(monday, 7) })} class={arrowClass} aria-label="Nächste Woche">
				<Icon name="chevronRight" class="size-6" />
			</a>
		</div>

		{#if data.periods.length === 0}
			<p class="ui-empty">Für diese Woche gibt es keinen Plan.</p>
		{:else}
			<div class="overflow-x-auto ui-card p-2">
				<table class="w-full table-fixed border-separate border-spacing-1 text-center">
					<caption class="sr-only">
						Stundenplan von {data.child?.name}, KW {isoWeek(monday)}
					</caption>
					<thead>
						<tr>
							<th scope="col" class="w-10 lg:w-24"><span class="sr-only">Stunde</span></th>
							{#each data.days as d (d.date)}
								<th
									scope="col"
									class={[
										'rounded-lg py-1 text-sm',
										d.date === data.today && 'ring-2 ring-teal-600 dark:ring-teal-400'
									]}
								>
									{shortDate(d.date).slice(0, 2)}
									<span class="block text-xs font-normal text-slate-500 dark:text-slate-400">
										{dayMonthShort(d.date)}
									</span>
									{#if d.status !== 'school'}
										<span
											class="block truncate text-xs font-normal text-amber-700 dark:text-amber-400"
										>
											{dayNotice(d)}
										</span>
									{/if}
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each data.periods as p, i (p.number)}
							<tr>
								<th
									scope="row"
									class={['text-sm font-semibold tabular-nums', breakBefore(i) && 'pt-4']}
								>
									{p.number}.
									<span
										class="hidden text-xs font-normal text-slate-500 lg:block dark:text-slate-400"
									>
										{timeRange(p.start, p.end)}
									</span>
								</th>
								{#each data.days as d (d.date)}
									{@const lesson = d.lessons.find((l) => l.period === p.number)}
									<td class={['h-10', breakBefore(i) && 'pt-4']}>
										{#if d.status === 'school' && lesson}
											<span class="flex items-center justify-center gap-2 lg:justify-start">
												<SubjectBadge subject={lesson.subject} size="sm" faded={lesson.cancelled} />
												<span
													class={[
														'truncate text-left text-sm max-lg:sr-only',
														lesson.cancelled && 'line-through'
													]}
												>
													{lesson.subject.name}{#if lesson.cancelled}<span class="sr-only">
															, fällt aus
														</span>{/if}
												</span>
											</span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if weekBlocks.length > 0}
				<section class="space-y-2">
					<h3 class="px-1 ui-section-title">Betreuung und AGs</h3>
					<ul class="ui-list">
						{#each weekBlocks as { date, block } (block.id + date)}
							<li class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
								<span class="w-8 font-semibold">{shortDate(date).slice(0, 2)}</span>
								<span class="w-24 text-slate-600 tabular-nums dark:text-slate-400">
									{timeRange(block.start, block.end)}
								</span>
								<span class="min-w-0 flex-1 font-medium">{block.title}</span>
								<span class="text-slate-600 dark:text-slate-400">
									{BLOCK_KIND_LABELS[block.kind]}
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
		{#if weekChanges.length > 0}
			<section class="space-y-2">
				<h3 class="px-1 ui-section-title">Änderungen</h3>
				<ul class="ui-list">
					{#each weekChanges as { date, change } (change.id)}
						<li>
							<a
								href={changeHref(change.id)}
								class="flex min-h-12 items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60"
							>
								<span class="w-8 font-semibold">{shortDate(date).slice(0, 2)}</span>
								<span class="min-w-0 flex-1">{changeSummary(change)}</span>
								<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<Toast
	message={deleted ? 'Änderung gelöscht' : null}
	undo={{
		action: restoreAction,
		fields: {
			person: deleted?.personId,
			date: deleted?.date,
			kind: deleted?.kind,
			periods: deleted?.periods ?? [],
			endTime: deleted?.endTime,
			reason: deleted?.reason,
			bring: deleted?.bring,
			note: deleted?.note,
			createdBy: deleted?.createdBy,
			createdAt: deleted?.createdAt
		}
	}}
/>
