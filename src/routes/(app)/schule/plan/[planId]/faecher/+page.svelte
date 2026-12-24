<!-- Fächer eines Plans (Issue #66, Bild 5): Eingabezeile über der Liste, Tipp öffnet das Fach. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SubjectBadge from '#lib/components/school/SubjectBadge.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { SUBJECT_NAME_MAX } from '#lib/school/limits.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('school');

	let input: HTMLInputElement | undefined = $state();
</script>

<svelte:head>
	<title>Fächer · Plan von {data.child.name} · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div>
		<BackLink href={resolve('/(app)/schule/plan/[planId]', { planId: data.planId })}>
			Plan von {data.child.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Fächer</h2>
	</div>

	<form
		method="POST"
		action="?/add"
		use:enhance={() =>
			async ({ update }) => {
				await update();
				input?.focus();
			}}
	>
		<div class="flex gap-2">
			<label for="name" class="sr-only">Neues Fach</label>
			<input
				bind:this={input}
				id="name"
				name="name"
				required
				maxlength={SUBJECT_NAME_MAX}
				placeholder="Neues Fach, z. B. Mathe"
				autocomplete="off"
				class="ui-input mt-0"
				value={form?.values?.name ?? ''}
				aria-invalid={form?.errors?.name ? true : undefined}
			/>
			<button type="submit" class="ui-btn-primary shrink-0 px-3" aria-label="Hinzufügen">
				<Icon name="plus" class="size-6" />
			</button>
		</div>
		{#if form?.errors?.name}<p class="mt-1 ui-field-error">{form.errors.name}</p>{/if}
	</form>

	{#if data.subjects.length === 0}
		<p class="ui-empty">Noch keine Fächer.</p>
	{:else}
		<ul class="ui-list">
			{#each data.subjects as subject (subject.id)}
				<li>
					<a
						href={resolve('/(app)/schule/plan/[planId]/faecher/[subjectId]', {
							planId: data.planId,
							subjectId: subject.id
						})}
						class="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
					>
						<SubjectBadge {subject} />
						<span class="min-w-0 flex-1">
							<span class="block font-medium break-words">{subject.name}</span>
							{#if subject.bring}
								<span class="block text-sm text-slate-600 dark:text-slate-400">
									Mitnehmen: {subject.bring}
								</span>
							{/if}
						</span>
						<span class="text-sm text-slate-500 tabular-nums dark:text-slate-400">
							{subject.lessons}×
						</span>
						<Icon name="chevronRight" class="size-5 text-slate-400" />
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
