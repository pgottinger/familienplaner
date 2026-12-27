<!--
	Karte „Schule heute/morgen“ (Issue #66, US-3/US-4) für Startseite und Familiengerät:
	je Kind „aus um“, Unterrichtsende bzw. Betreuung, Änderung oder Ferien und Mitnehmen.
	Den Tag wählt der Browser (bis 15 Uhr heute, danach der nächste Schultag); ein
	Minuten-Timer bestimmt ihn neu, ohne Anfrage an den Server. Nichts, wenn kein Kind einen
	Plan für den Tag hat.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import SubjectBadge from './SubjectBadge.svelte';
	import { cardDetail, schoolCard, type CardEntry } from '#lib/school/card.ts';
	import { CHANGE_SOURCE } from '#lib/school/day.ts';
	import { changeSummary, dayNotice, shortTime } from '#lib/school/view.ts';

	interface Props {
		entries: CardEntry[];
		/** Angemeldete Person; ist sie ein Kind mit Plan, steht nur ihre Zeile da. */
		selfId?: string | null;
		/** Familiengerät: größere Schrift, aus zwei Metern lesbar. */
		large?: boolean;
		/** Id der Überschrift (für `aria-labelledby`). */
		headingId?: string;
		class?: string;
	}

	let {
		entries,
		selfId = null,
		large = false,
		headingId = 'schule-heading',
		class: className = ''
	}: Props = $props();

	let now = $state(new Date());
	$effect(() => {
		const timer = setInterval(() => (now = new Date()), 60_000);
		return () => clearInterval(timer);
	});

	const card = $derived(schoolCard(entries, now, selfId));
	const own = $derived(card?.rows.length === 1 && card.rows[0].child.id === selfId);
	const base = resolve('/(app)/schule');
</script>

{#if card}
	<section class={['space-y-3', className]} aria-labelledby={headingId}>
		<div class="flex items-baseline justify-between gap-3">
			<h3 id={headingId} class="text-lg font-bold">{card.title}</h3>
			<a href={base} class="ui-link-tap text-sm">Stundenplan</a>
		</div>
		<ul class="ui-list">
			{#each card.rows as { child, day } (child.id)}
				{@const notice = dayNotice(day)}
				{@const details = cardDetail(day)}
				<li>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad aus resolve(), nur Query ergänzt -->
					<a
						href="{base}?kind={child.id}&tag={day.date}"
						class="block space-y-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
					>
						<span class="flex items-center gap-3">
							<Avatar person={child} size={large ? 'lg' : 'md'} class="shrink-0" />
							<span class="min-w-0 flex-1">
								<span class={['block font-semibold', large && 'text-lg']}>{child.name}</span>
								{#if details.length > 0}
									<span class="block text-sm text-slate-600 dark:text-slate-400">
										{details.join(' · ')}
									</span>
								{/if}
							</span>
							{#if day.status === 'school' && day.endsAt}
								<span class="shrink-0 text-right">
									<span class="block text-xs text-slate-600 dark:text-slate-400">aus</span>
									<span class={['font-bold tabular-nums', large ? 'text-3xl' : 'text-2xl']}>
										{shortTime(day.endsAt)}
									</span>
								</span>
							{/if}
						</span>
						{#if notice}
							<span class="block text-sm font-medium text-amber-700 dark:text-amber-400">
								{notice}
							</span>
						{:else if day.change && (day.change.kind !== 'info' || day.change.note)}
							<!-- „Nur Hinweis“ ohne Notiz: das Mitnehmen unten sagt schon alles. -->
							<span class="block text-sm font-medium text-amber-700 dark:text-amber-400">
								{changeSummary(day.change)}
							</span>
						{/if}
						{#if own && day.lessons.length > 0}
							<span class="flex flex-wrap gap-1" aria-label="Stunden">
								{#each day.lessons as lesson (lesson.period)}
									<SubjectBadge subject={lesson.subject} size="sm" faded={lesson.cancelled} />
									<span class="sr-only">
										{lesson.subject.name}{lesson.cancelled ? ' fällt aus' : ''}
									</span>
								{/each}
							</span>
						{/if}
						{#if day.bring.length > 0}
							<span class="flex flex-wrap gap-2">
								<span class="sr-only">Mitnehmen:</span>
								{#each day.bring as item (item.label)}
									<span
										class={[
											'rounded-lg bg-teal-50 px-2.5 py-1 font-medium text-teal-900 dark:bg-teal-950 dark:text-teal-100',
											large ? 'text-base' : 'text-sm'
										]}
										title={item.from.map((f) => (f === CHANGE_SOURCE ? 'Änderung' : f)).join(', ')}
									>
										{item.label}
									</span>
								{/each}
							</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
