<!--
	Noten eines Kindes (Issue #66, Nachtrag), zusammengefasst je Fach (Issue #230), ohne
	Gewichtung und Schnitt. Zugeklappt zeigt ein Fach alle seine Noten, aufgeklappt auch Datum
	und Notiz; Tipp auf eine Note öffnet sie. Formular über der Übersicht.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import ChildChips from '#lib/components/school/ChildChips.svelte';
	import SchuleTabs from '#lib/components/school/SchuleTabs.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { shortDate } from '#lib/calendar/format.ts';
	import GradeFields from './GradeFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('school');

	const gradeClass =
		'flex shrink-0 items-center justify-center rounded-lg bg-slate-100 px-2 font-bold whitespace-nowrap tabular-nums dark:bg-slate-800';
	const base = resolve('/(app)/schule/noten');
	const add = $derived(form && 'add' in form ? form.add : undefined);
	const deleted = $derived(form && 'deleted' in form ? form.deleted : undefined);
	const empty = $derived({ date: data.today, subject: '', grade: '', note: '' });
</script>

<svelte:head>
	<title>Noten · Schule · Familienplaner</title>
</svelte:head>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade aus resolve(), nur Query ergänzt -->
<div class="mx-auto max-w-xl space-y-5">
	<SchuleTabs active="noten" child={data.child?.id} />

	{#if !data.child}
		<div class="space-y-2 ui-empty">
			<p class="font-medium">Noch keine Kinder.</p>
			<p class="ui-hint">Noten gibt es für Personen mit der Rolle „Kind“.</p>
		</div>
	{:else}
		{@const child = data.child}
		<ChildChips
			options={data.children}
			selected={child.id}
			href={(id: string) => `${base}?kind=${id}`}
		/>

		{#if form && 'deleteError' in form && form.deleteError}
			<p role="alert" class="ui-alert-error">{form.deleteError}</p>
		{/if}

		<form
			method="POST"
			action="?/add&kind={child.id}"
			use:enhance
			class="space-y-3 ui-card"
			aria-label="Note für {child.name} eintragen"
		>
			{#if add?.error}<p role="alert" class="ui-alert-error">{add.error}</p>{/if}
			<input type="hidden" name="person" value={child.id} />
			{#key child.id}
				<GradeFields values={add?.values ?? empty} errors={add?.errors} subjects={data.subjects} />
			{/key}
			<button type="submit" class="ui-btn-primary w-full">Hinzufügen</button>
		</form>

		{#if data.overview.length === 0}
			<p class="ui-empty">Noch keine Noten für {child.name}.</p>
		{:else}
			<!-- <details> geht ohne JS, und der Zustand bleibt beim Live-Neuladen erhalten. -->
			<ul class="ui-list" aria-label="Noten von {child.name} je Fach">
				{#each data.overview as s (`${child.id}/${s.name}`)}
					<li>
						<details class="group">
							<summary
								class="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 [&::-webkit-details-marker]:hidden"
							>
								<SubjectBadge subject={s} />
								<span class="min-w-0 flex-1">
									<span class="block font-medium break-words">{s.name}</span>
									<span class="mt-1 flex flex-wrap gap-1.5 group-open:hidden">
										{#each s.grades as g (g.id)}
											<span class={['h-8 min-w-9 text-base', gradeClass]}>{g.grade}</span>
										{/each}
									</span>
								</span>
								<Icon
									name="chevronDown"
									class="size-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
								/>
							</summary>
							<ul
								class="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800"
								aria-label="Noten in {s.name}"
							>
								{#each s.grades as g (g.id)}
									<li>
										<a
											href={resolve('/(app)/schule/noten/[id]', { id: g.id })}
											class="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
										>
											<span class={['h-10 min-w-12 text-lg', gradeClass]}>{g.grade}</span>
											<span class="min-w-0 flex-1">
												<span class="block">
													{shortDate(g.date, g.date.slice(0, 4) !== data.today.slice(0, 4))}
												</span>
												{#if g.note}
													<span
														class="block text-sm break-words text-slate-600 dark:text-slate-400"
													>
														{g.note}
													</span>
												{/if}
											</span>
											<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
										</a>
									</li>
								{/each}
							</ul>
						</details>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<Toast
	message={deleted ? `Note ${deleted.grade} in ${deleted.subject} gelöscht` : null}
	undo={{
		action: `?/restore${deleted ? `&kind=${deleted.personId}` : ''}`,
		fields: {
			person: deleted?.personId,
			date: deleted?.date,
			subject: deleted?.subject,
			grade: deleted?.grade,
			note: deleted?.note,
			createdBy: deleted?.createdBy,
			createdAt: deleted?.createdAt
		}
	}}
/>
