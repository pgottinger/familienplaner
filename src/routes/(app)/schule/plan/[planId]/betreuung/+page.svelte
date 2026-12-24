<!-- Betreuung und AGs eines Plans (Issue #66, US-8): Liste nach Wochentag, Formular darüber. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import { BLOCK_KIND_LABELS, WEEKDAY_LABELS, WEEKDAYS } from '#lib/school/day.ts';
	import { toMinutes } from '#lib/school/time.ts';
	import { timeRange } from '#lib/school/view.ts';
	import BlockFields from './BlockFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('school');

	const empty = { weekday: '1', start: '', end: '', title: '', kind: 'care' };
	const add = $derived(form && 'add' in form ? form.add : undefined);
	const deleted = $derived(form && 'deleted' in form ? form.deleted : undefined);
	const days = $derived(
		WEEKDAYS.map((n) => ({
			n,
			blocks: data.blocks
				.filter((b) => b.weekday === n)
				.sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
		})).filter((d) => d.blocks.length > 0)
	);
</script>

<svelte:head>
	<title>Betreuung und AGs · Plan von {data.child.name} · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/schule/plan/[planId]', { planId: data.planId })}>
			Plan von {data.child.name}
		</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Betreuung und AGs</h2>
	</div>

	{#if form && 'deleteError' in form && form.deleteError}
		<p role="alert" class="ui-alert-error">{form.deleteError}</p>
	{/if}

	<details class="ui-card" open={!!add || data.blocks.length === 0}>
		<summary class="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
			<Icon name="plus" class="size-5" /> Neuer Eintrag
		</summary>
		<form method="POST" action="?/add" use:enhance class="mt-3 space-y-4">
			{#if add?.error}<p role="alert" class="ui-alert-error">{add.error}</p>{/if}
			<BlockFields values={add?.values ?? empty} errors={add?.errors} />
			<button type="submit" class="ui-btn-primary w-full">Hinzufügen</button>
		</form>
	</details>

	{#if data.blocks.length === 0}
		<p class="ui-empty">Noch keine Betreuung und keine AGs.</p>
	{/if}

	{#each days as day (day.n)}
		<section class="space-y-2">
			<h3 class="px-1 ui-section-title">{WEEKDAY_LABELS[day.n - 1]}</h3>
			<ul class="ui-list">
				{#each day.blocks as block (block.id)}
					<li>
						<a
							href={resolve('/(app)/schule/plan/[planId]/betreuung/[blockId]', {
								planId: data.planId,
								blockId: block.id
							})}
							class="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
						>
							<span class="w-24 shrink-0 text-sm text-slate-600 tabular-nums dark:text-slate-400">
								{timeRange(block.start, block.end)}
							</span>
							<span class="min-w-0 flex-1">
								<span class="block font-medium break-words">{block.title}</span>
								<span class="text-sm text-slate-600 dark:text-slate-400">
									{BLOCK_KIND_LABELS[block.kind]}
								</span>
							</span>
							<Icon name="chevronRight" class="size-5 text-slate-400" />
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<Toast
	message={deleted ? `„${deleted.title}“ gelöscht` : null}
	undo={{
		action: '?/restore',
		fields: {
			weekday: deleted?.weekday,
			start: deleted?.start,
			end: deleted?.end,
			title: deleted?.title,
			kind: deleted?.kind
		}
	}}
/>
