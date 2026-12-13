<!--
	Familienwertung (Issue #28): Rangliste der laufenden Woche, Wochentitel je Bereich,
	zuletzt Erledigtes, Pokale und Sieger der vergangenen Wochen, Punkteregeln.
	Balken einfarbig teal-600 wie in der Einkaufsstatistik, Werte stehen als Zahl daneben.
-->
<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import StatsColumns from '#lib/components/StatsColumns.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	live('todos', 'shopping', 'meals', 'chores');

	const b = $derived(data.board);

	type Kind = 'chore' | 'todo' | 'shopping' | 'rating';
	const KIND_ORDER: Kind[] = ['chore', 'todo', 'shopping', 'rating'];
	const NOUNS: Record<Kind, [string, string]> = {
		chore: ['Aufgabe', 'Aufgaben'],
		todo: ['Todo', 'Todos'],
		shopping: ['Einkauf', 'Einkäufe'],
		rating: ['Bewertung', 'Bewertungen']
	};
	const count = (n: number, kind: Kind) => `${n} ${NOUNS[kind][n === 1 ? 0 : 1]}`;

	const dayMonth = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'numeric',
		timeZone: 'UTC'
	});
	const longDay = new Intl.DateTimeFormat('de-DE', {
		day: 'numeric',
		month: 'long',
		timeZone: 'UTC'
	});
	const feedTime = new Intl.DateTimeFormat('de-DE', {
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'Europe/Berlin'
	});
	const parse = (day: string) => new Date(`${day}T00:00:00Z`);
	const sunday = (monday: string) => new Date(parse(monday).getTime() + 6 * 864e5);
	const weekRange = (monday: string) =>
		`${dayMonth.format(parse(monday))}–${dayMonth.format(sunday(monday))}`;

	const maxPoints = $derived(Math.max(1, ...b.current.standings.map((s) => s.points)));
	const anyPoints = $derived(b.current.standings.some((s) => s.points > 0));
	const isPrevWinner = (id: string) => b.previous.winners.some((p) => p.id === id);
	/** Vergangene Wochen bis zur ältesten mit Punkten (davor gab es noch keine Daten). */
	const pastWeeks = $derived.by(() => {
		const last = b.history.findLastIndex((w) => w.winners.length > 0);
		return b.history.slice(0, last + 1);
	});
	const pointsOfWinner = (w: (typeof b.history)[number]) => w.standings[0]?.points ?? 0;

	/** „2 Aufgaben (1 übernommen) · 1 Einkauf“ – nur Bereiche mit Erledigungen. */
	function breakdown(s: (typeof b.current.standings)[number]): string {
		return KIND_ORDER.filter((k) => s.counts[k] > 0)
			.map((k) =>
				k === 'chore' && s.takenOver > 0
					? `${count(s.counts[k], k)} (${s.takenOver} übernommen)`
					: count(s.counts[k], k)
			)
			.join(' · ');
	}

	function feedDetail(f: (typeof b.feed)[number]): string {
		switch (f.kind) {
			case 'chore':
				return f.takenOver ? 'Aufgabe, übernommen' : 'Aufgabe';
			case 'todo':
				return 'Todo';
			case 'shopping':
				return `Einkauf, ${f.count ?? 0} Artikel`;
			case 'rating':
				return 'Gericht bewertet';
		}
	}

	const bar = 'rounded-r bg-teal-600';
	const pct = (value: number, max: number) => `${Math.max(2, (value / max) * 100)}%`;
</script>

<svelte:head>
	<title>Statistik · Familienplaner</title>
</svelte:head>

<div class="space-y-6">
	<p class="ui-hint">
		Familienwertung · Woche vom {longDay.format(parse(b.current.start))} bis {longDay.format(
			sunday(b.current.start)
		)} · wer am Sonntagabend vorne liegt, holt den Pokal.
	</p>

	<StatsColumns>
		<!-- Rangliste der laufenden Woche -->
		<section class="space-y-3" aria-labelledby="rangliste-heading">
			<h3 id="rangliste-heading" class="ui-section-title">Diese Woche</h3>
			<ol class="ui-list">
				{#each b.current.standings as s (s.person.id)}
					<li class="flex items-center gap-3 px-4 py-3">
						<span
							class={[
								'w-6 shrink-0 text-center font-bold tabular-nums',
								anyPoints && s.rank === 1 && s.points > 0
									? 'text-amber-600 dark:text-amber-400'
									: 'text-slate-500 dark:text-slate-400'
							]}
						>
							{anyPoints ? `${s.rank}.` : '–'}
						</span>
						<Avatar person={s.person} size="md" />
						<div class="min-w-0 flex-1">
							<div class="flex items-baseline justify-between gap-3">
								<span class="truncate font-medium">
									{s.person.name}
									{#if isPrevWinner(s.person.id)}
										<Icon
											name="trophy"
											class="ml-0.5 inline size-4 -translate-y-px text-amber-600 dark:text-amber-400"
										/>
										<span class="sr-only">(Sieger der Vorwoche)</span>
									{/if}
								</span>
								<span class="shrink-0 text-lg font-bold tabular-nums">
									{s.points}
									<span class="text-sm font-normal text-slate-500 dark:text-slate-400">Pkt.</span>
								</span>
							</div>
							<div class="mt-1 h-2" aria-hidden="true">
								{#if s.points > 0}
									<div class="h-full {bar}" style:width={pct(s.points, maxPoints)}></div>
								{/if}
							</div>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								{breakdown(s) || 'noch nichts erledigt'}
							</p>
						</div>
					</li>
				{/each}
			</ol>
			{#if !anyPoints}
				<p class="ui-hint">Noch keine Punkte diese Woche – wer hakt als Erstes etwas ab?</p>
			{/if}
		</section>

		<!-- Zuletzt erledigt (laufende Woche) -->
		<section class="space-y-3" aria-labelledby="feed-heading">
			<h3 id="feed-heading" class="ui-section-title">Zuletzt erledigt</h3>
			{#if b.feed.length > 0}
				<ul class="ui-list">
					{#each b.feed as f (f.id)}
						<li class="flex items-center gap-3 px-4 py-2.5">
							{#if f.person}
								<Avatar person={f.person} size="sm" />
							{:else}
								<span class="size-7 shrink-0"></span>
							{/if}
							<span class="min-w-0 flex-1">
								<span class="block truncate font-medium">{f.title || 'Ohne Titel'}</span>
								<span class="block text-xs text-slate-500 dark:text-slate-400">
									{feedDetail(f)} · {feedTime.format(f.at)}
								</span>
							</span>
							<span
								class="shrink-0 text-sm font-semibold text-teal-700 tabular-nums dark:text-teal-300"
							>
								+{f.points}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="ui-empty">Diese Woche wurde noch nichts erledigt.</p>
			{/if}
		</section>

		<!-- Wochentitel: wer in einem Bereich vorne liegt -->
		{#if b.titles.length > 0}
			<section class="space-y-3" aria-labelledby="titel-heading">
				<h3 id="titel-heading" class="ui-section-title">Titel der Woche</h3>
				<ul class="grid grid-cols-2 gap-3">
					{#each b.titles as t (t.kind)}
						<li class="ui-card">
							<p class="font-bold">{t.title}</p>
							<p class="mt-1 flex items-center gap-1.5">
								<span class="flex shrink-0 -space-x-1">
									{#each t.persons as p (p.id)}
										<Avatar person={p} size="sm" class="ring-2 ring-white dark:ring-slate-900" />
									{/each}
								</span>
								<span class="min-w-0 truncate text-sm">
									{t.persons.map((p) => p.name).join(', ')}
								</span>
							</p>
							<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
								{count(t.count, t.kind)}
							</p>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<!-- Vergangene Wochen und Pokale -->
		<section class="space-y-3" aria-labelledby="verlauf-heading">
			<h3 id="verlauf-heading" class="ui-section-title">Vergangene Wochen</h3>
			{#if b.trophies.length > 0}
				<ul class="flex flex-wrap gap-3">
					{#each b.trophies as t (t.person.id)}
						<li class="flex items-center gap-2 ui-card py-2">
							<Avatar person={t.person} size="sm" />
							<span class="font-medium">{t.person.name}</span>
							<span
								class="flex items-center gap-0.5 font-semibold text-amber-600 tabular-nums dark:text-amber-400"
							>
								<Icon name="trophy" class="size-4" />
								{t.count}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if pastWeeks.length > 0}
				<ul class="ui-list">
					{#each pastWeeks as w (w.start)}
						<li class="flex items-center gap-3 px-4 py-2.5">
							<span class="w-24 shrink-0 text-sm text-slate-600 tabular-nums dark:text-slate-400">
								{weekRange(w.start)}
							</span>
							{#if w.winners.length > 0}
								<span class="flex min-w-0 flex-1 items-center gap-2">
									<Icon name="trophy" class="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
									<span class="truncate font-medium">
										{w.winners.map((p) => p.name).join(', ')}
									</span>
								</span>
								<span class="shrink-0 text-sm tabular-nums">{pointsOfWinner(w)} Pkt.</span>
							{:else}
								<span class="flex-1 text-sm text-slate-500 dark:text-slate-400">keine Punkte</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="ui-empty">Die erste Woche läuft noch – am Montag steht hier der erste Pokal.</p>
			{/if}
		</section>

		<!-- Regeln -->
		<details class="ui-card text-sm">
			<summary class="cursor-pointer font-medium">So gibt es Punkte</summary>
			<ul class="mt-2 space-y-1">
				<li class="flex justify-between gap-3">
					<span>Wochenaufgabe erledigt</span><span class="font-semibold tabular-nums">
						{data.points.chore}
					</span>
				</li>
				<li class="flex justify-between gap-3">
					<span>… vorher übernommen (Bonus)</span><span class="font-semibold tabular-nums">
						+{data.points.takenOver}
					</span>
				</li>
				<li class="flex justify-between gap-3">
					<span>Einkauf abgeschlossen</span><span class="font-semibold tabular-nums">
						{data.points.shopping}
					</span>
				</li>
				<li class="flex justify-between gap-3">
					<span>Todo erledigt</span><span class="font-semibold tabular-nums">
						{data.points.todo}
					</span>
				</li>
				<li class="flex justify-between gap-3">
					<span>Gericht bewertet</span><span class="font-semibold tabular-nums">
						{data.points.rating}
					</span>
				</li>
			</ul>
			<p class="mt-2 ui-hint">
				Wer zurücknimmt (Haken weg), verliert die Punkte wieder. Einkauf zählt beim Tipp auf
				„Einkauf abschließen“ für die Person, die ihn abschließt. Bei Gleichstand gibt es mehrere
				Sieger.
			</p>
		</details>
	</StatsColumns>
</div>
