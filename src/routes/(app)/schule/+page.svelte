<!--
	Stundenplan eines Kindes (Issue #66): der gemeinte Tag (bis 15 Uhr heute, danach der
	nächste Schultag) mit „aus um“, Mitnehmen, Stunden und Betreuung, umschaltbar auf die
	Woche. Ferien, Feiertage und Änderungen sind schon eingerechnet. Aktualisiert sich live.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import ChildChips from '#lib/components/school/ChildChips.svelte';
	import SchuleTabs from '#lib/components/school/SchuleTabs.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { relativeDay, shortDate } from '#lib/calendar/format.ts';
	import { isoWeek } from '#lib/calendar/month-view.ts';
	import { addDays } from '#lib/chores/periods.ts';
	import {
		BLOCK_KIND_LABELS,
		CHANGE_KIND_LABELS,
		CHANGE_SOURCE,
		planWeekday,
		type SchoolDay
	} from '#lib/school/day.ts';
	import { toMinutes } from '#lib/school/time.ts';
	import { dayMonthShort, dayNotice, shortTime, stepWeekday, timeRange } from '#lib/school/view.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	live('school');

	const base = resolve('/(app)/schule');
	/** Link auf diese Seite; nicht genannte Teile bleiben wie gerade gezeigt. */
	function href(opts: { kind?: string; tag?: string; woche?: boolean }): string {
		const kind = opts.kind ?? data.child?.id;
		const tag = opts.tag ?? data.date;
		const query = [
			kind ? `kind=${kind}` : '',
			tag !== data.focus ? `tag=${tag}` : '',
			(opts.woche ?? data.week) ? 'ansicht=woche' : ''
		].filter(Boolean);
		return query.length ? `${base}?${query.join('&')}` : base;
	}

	const day = $derived(data.days[0] as SchoolDay | undefined);
	const monday = $derived(data.days[0]?.date ?? data.date);
	const friday = $derived(data.days.at(-1)?.date ?? data.date);
	const editHref = $derived(
		`${resolve('/(app)/schule/plaene')}${data.child ? `?kind=${data.child.id}` : ''}`
	);

	const dayTitle = (date: string) => {
		const rel = relativeDay(date, data.today);
		return rel === 'Heute' || rel === 'Morgen' ? `${rel}, ${shortDate(date)}` : shortDate(date);
	};

	/** Hinweis zur Änderung des Tages, z. B. „Schluss früher: um 11:30“. */
	function changeText(d: SchoolDay): string | null {
		const c = d.change;
		if (!c || d.status !== 'school') return null;
		const detail =
			c.kind === 'cancel'
				? `${c.periods.map((p) => `${p}.`).join(', ')} Stunde`
				: c.kind === 'end_early' && c.endTime
					? `um ${shortTime(c.endTime)}`
					: '';
		return [CHANGE_KIND_LABELS[c.kind] + (detail ? `: ${detail}` : ''), c.note]
			.filter(Boolean)
			.join(' · ');
	}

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
	{#if !data.device}
		<SchuleTabs active="plan" />
	{/if}

	{#if data.children.length === 0}
		<div class="space-y-2 ui-empty">
			{#if data.anyChild}
				<p class="font-medium">Noch kein Stundenplan.</p>
				{#if !data.device}
					<p><a href={resolve('/(app)/schule/neu')} class="ui-link">Plan anlegen</a></p>
				{/if}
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
			{#if !data.device}
				<a href={editHref} class="flex min-h-9 shrink-0 items-center text-sm ui-link">
					Bearbeiten
				</a>
			{/if}
		</div>

		<div class="flex items-center gap-2">
			<nav aria-label="Ansicht" class="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
				{#each [{ week: false, label: 'Tag' }, { week: true, label: 'Woche' }] as v (v.label)}
					<a
						href={href({ woche: v.week })}
						aria-current={v.week === data.week ? 'page' : undefined}
						class={[
							'flex min-h-9 items-center rounded-lg px-4 text-sm font-semibold',
							v.week === data.week
								? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-200'
								: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
						]}
					>
						{v.label}
					</a>
				{/each}
			</nav>
			{#if data.date !== data.focus}
				<a href={href({ tag: data.focus })} class="ml-auto text-sm ui-link">
					{data.week ? 'Diese Woche' : 'Zum aktuellen Tag'}
				</a>
			{/if}
		</div>

		<div class="flex items-center justify-between gap-2">
			<a
				href={href({ tag: data.week ? addDays(monday, -7) : stepWeekday(data.date, -1) })}
				class={arrowClass}
				aria-label={data.week ? 'Vorige Woche' : 'Voriger Schultag'}
			>
				<Icon name="chevronLeft" class="size-6" />
			</a>
			<h2 class="text-center text-xl font-bold">
				{#if data.week}
					KW {isoWeek(monday)}
					<span class="block text-sm font-normal text-slate-600 dark:text-slate-400">
						{dayMonthShort(monday)} – {dayMonthShort(friday)}
					</span>
				{:else}
					{dayTitle(data.date)}
				{/if}
			</h2>
			<a
				href={href({ tag: data.week ? addDays(monday, 7) : stepWeekday(data.date, 1) })}
				class={arrowClass}
				aria-label={data.week ? 'Nächste Woche' : 'Nächster Schultag'}
			>
				<Icon name="chevronRight" class="size-6" />
			</a>
		</div>

		{#if !data.week && day}
			{#if day.status === 'school'}
				{@const change = changeText(day)}
				<section class="space-y-3 ui-card" aria-label="Überblick">
					<div class="flex items-baseline justify-between gap-3">
						<p class="text-lg">
							{#if day.endsAt}
								Aus um <strong class="text-2xl">{shortTime(day.endsAt)}</strong>
							{:else}
								<strong>Kein Unterricht</strong>
							{/if}
						</p>
						{#if day.lessonsEndAt && day.endsAt !== day.lessonsEndAt}
							<p class="text-sm text-slate-600 dark:text-slate-400">
								Unterricht bis {shortTime(day.lessonsEndAt)}
							</p>
						{/if}
					</div>
					{#if change}
						<p class="ui-alert-warning">{change}</p>
					{/if}
					{#if day.bring.length > 0}
						<div>
							<h3 class="ui-section-title">Mitnehmen</h3>
							<ul class="mt-2 flex flex-wrap gap-2">
								{#each day.bring as item (item.label)}
									<li
										class="rounded-lg bg-teal-50 px-3 py-1.5 text-sm text-teal-900 dark:bg-teal-950 dark:text-teal-100"
									>
										<span class="font-medium">{item.label}</span>
										<span class="text-teal-800/80 dark:text-teal-200/80">
											({item.from.map((f) => (f === CHANGE_SOURCE ? 'Änderung' : f)).join(', ')})
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}
				</section>

				{#if day.lessons.length === 0 && day.blocks.length === 0}
					<div class="space-y-2 ui-empty">
						<p>An diesem Tag sind keine Stunden eingetragen.</p>
						{#if !data.device && day.planId}
							<p>
								<a
									href={`${resolve('/(app)/schule/plan/[planId]', { planId: day.planId })}?tag=${planWeekday(day.date)}`}
									class="ui-link"
								>
									Stunden eintragen
								</a>
							</p>
						{/if}
					</div>
				{/if}

				{#if day.lessons.length > 0}
					<ol class="ui-list" aria-label="Stunden">
						{#each day.lessons as lesson (lesson.period)}
							<li class="flex min-h-14 items-center gap-3 px-3 py-2">
								<div class="w-20 shrink-0 text-sm text-slate-600 tabular-nums dark:text-slate-400">
									<span class="font-semibold text-slate-900 dark:text-slate-100">
										{lesson.period}.
									</span>
									<span class="block text-xs">{timeRange(lesson.start, lesson.end)}</span>
								</div>
								<SubjectBadge subject={lesson.subject} faded={lesson.cancelled} />
								<div class="min-w-0 flex-1">
									<span
										class={[
											'block font-medium break-words',
											lesson.cancelled && 'text-slate-500 line-through dark:text-slate-400'
										]}
									>
										{lesson.subject.name}
									</span>
									{#if lesson.cancelled}
										<span class="text-sm text-amber-700 dark:text-amber-400">fällt aus</span>
									{/if}
								</div>
							</li>
						{/each}
					</ol>
				{/if}

				{#if day.blocks.length > 0}
					<ul class="ui-list" aria-label="Betreuung und AGs">
						{#each day.blocks as block (block.id)}
							<li
								class="flex min-h-14 items-center gap-3 bg-[repeating-linear-gradient(135deg,transparent_0_8px,rgb(148_163_184/0.12)_8px_16px)] px-3 py-2"
							>
								<div class="w-20 shrink-0 text-xs text-slate-600 tabular-nums dark:text-slate-400">
									{timeRange(block.start, block.end)}
								</div>
								<div class="min-w-0 flex-1">
									<span class="block font-medium break-words">{block.title}</span>
									<span class="text-sm text-slate-600 dark:text-slate-400">
										{BLOCK_KIND_LABELS[block.kind]}
									</span>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			{:else if day.status === 'no_plan'}
				<div class="space-y-2 ui-empty">
					<p>Für diesen Tag gibt es keinen Plan.</p>
					{#if !data.device}
						<p><a href={editHref} class="ui-link">Pläne ansehen</a></p>
					{/if}
				</div>
			{:else if day.status === 'weekend'}
				<p class="ui-empty">Wochenende</p>
			{:else}
				<div class="ui-alert-warning text-base">
					<p class="font-medium">{dayNotice(day)}</p>
					{#if day.status === 'school_holiday' && day.holidayUntil}
						<p class="text-sm">
							Wieder Schule ab {shortDate(stepWeekday(day.holidayUntil, 1))}
						</p>
					{/if}
				</div>
			{/if}
		{/if}

		{#if data.week}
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
										<a href={href({ tag: d.date, woche: false })} class="block hover:underline">
											{shortDate(d.date).slice(0, 2)}
											<span class="block text-xs font-normal text-slate-500 dark:text-slate-400">
												{dayMonthShort(d.date)}
											</span>
										</a>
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
												<a
													href={href({ tag: d.date, woche: false })}
													class="flex items-center justify-center gap-2 rounded-lg lg:justify-start"
												>
													<SubjectBadge
														subject={lesson.subject}
														size="sm"
														faded={lesson.cancelled}
													/>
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
												</a>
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
		{/if}
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
