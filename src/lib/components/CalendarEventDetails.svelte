<!--
	Detailansicht eines Termins als Overlay (unten auf dem Handy, mittig ab sm).
	Geöffnet über `?termin=<id>` – funktioniert damit auch ohne JavaScript;
	Schließen ist ein normaler Link zurück auf die Seite ohne `termin`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { FAMILY_COLOR, colorsFor, stripe, type CalendarPerson } from '#lib/calendar/colors.ts';
	import { whenLabel } from '#lib/calendar/format.ts';
	import { isWebUrl } from '#lib/url.ts';
	import type { CalendarEvent } from '#lib/calendar/types.ts';

	interface Props {
		event: CalendarEvent;
		persons: CalendarPerson[];
		closeHref: string;
		/** Links zum Bearbeiten (ganze Serie mit `series`) und Löschen; ohne = keine Knöpfe. */
		editHref?: (id: string, series: boolean) => string;
		deleteHref?: (id: string) => string;
		/** Zeile „Anhänge“ (Fotos, Issue #67); ohne = keine Zeile. */
		attachments?: Snippet;
	}

	let { event, persons, closeHref, editHref, deleteHref, attachments }: Props = $props();
	const isSeries = $derived(event.recurringEventId !== null);

	const assigned = $derived(persons.filter((p) => event.personIds.includes(p.id)));
	const colors = $derived(colorsFor(event.personIds, persons));

	let panel: HTMLElement | undefined = $state();
	$effect(() => {
		panel?.focus();
	});

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') close();
	}

	function close() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- closeHref ist bereits aufgelöst
		void goto(closeHref, { reset: false });
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- closeHref ist bereits aufgelöst, htmlLink extern -->
<svelte:window onkeydown={onKeydown} />

<div class="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4">
	<a
		href={closeHref}
		data-sveltekit-reset="false"
		class="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px] dark:bg-black/60"
		aria-label="Schließen"
		tabindex="-1"
	></a>
	<div
		bind:this={panel}
		tabindex="-1"
		role="dialog"
		aria-modal="true"
		aria-labelledby="termin-titel"
		class="relative max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white pb-safe shadow-xl outline-none sm:max-w-md sm:rounded-2xl sm:pb-0 dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="h-1.5 w-full rounded-t-2xl"
			style:background={colors.length ? stripe(colors, 'to right') : FAMILY_COLOR}
		></div>
		<div class="space-y-4 p-5">
			<div class="flex items-start gap-3">
				<h2 id="termin-titel" class="min-w-0 flex-1 text-xl font-bold break-words">
					{event.title}
				</h2>
				<a
					href={closeHref}
					data-sveltekit-reset="false"
					class="-m-2 rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
				>
					<Icon name="x" class="size-5" label="Schließen" />
				</a>
			</div>

			<dl class="space-y-3 text-sm">
				<div class="flex gap-3">
					<dt><Icon name="clock" class="size-5 text-slate-500" label="Wann" /></dt>
					<dd>{whenLabel(event)}</dd>
				</div>
				{#if event.location}
					<div class="flex gap-3">
						<dt><Icon name="mapPin" class="size-5 text-slate-500" label="Ort" /></dt>
						<dd class="min-w-0 break-words">{event.location}</dd>
					</div>
				{/if}
				<div class="flex gap-3">
					<dt><Icon name="users" class="size-5 text-slate-500" label="Wer" /></dt>
					<dd class="flex flex-wrap items-center gap-x-3 gap-y-1">
						{#each assigned as p (p.id)}
							<span class="inline-flex items-center gap-1.5">
								<Avatar person={p} size="sm" />
								{p.name}
							</span>
						{:else}
							Familie
						{/each}
					</dd>
				</div>
				{#if attachments}
					<div class="flex gap-3">
						<dt><Icon name="paperclip" class="size-5 text-slate-500" label="Anhänge" /></dt>
						<dd class="min-w-0 flex-1">{@render attachments()}</dd>
					</div>
				{/if}
			</dl>

			{#if event.description}
				<p
					class="rounded-lg bg-slate-50 p-3 text-sm break-words whitespace-pre-line text-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
				>
					{event.description}
				</p>
			{/if}

			{#if event.rawTitle !== event.title}
				<p class="ui-hint">In Google Kalender: „{event.rawTitle}“</p>
			{/if}

			{#if editHref && deleteHref}
				<div class="space-y-2">
					{#if isSeries}
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Dieser Termin gehört zu einer Serie.
						</p>
						<div class="grid grid-cols-2 gap-2">
							<a href={editHref(event.id, false)} class="ui-btn-primary px-3 text-sm">
								<Icon name="pencil" class="size-4" />
								Nur diesen
							</a>
							<a href={editHref(event.id, true)} class="ui-btn-secondary px-3 text-sm">
								<Icon name="pencil" class="size-4" />
								Ganze Serie
							</a>
						</div>
					{:else}
						<a href={editHref(event.id, false)} class="ui-btn-primary w-full">
							<Icon name="pencil" class="size-5" />
							Bearbeiten
						</a>
					{/if}
					<a href={deleteHref(event.id)} class="ui-btn-danger w-full">
						<Icon name="trash" class="size-5" />
						Löschen …
					</a>
				</div>
			{/if}

			{#if event.htmlLink && isWebUrl(event.htmlLink)}
				<a
					href={event.htmlLink}
					target="_blank"
					rel="noopener noreferrer"
					class="flex min-h-11 items-center justify-center gap-1.5 text-sm ui-link"
				>
					<Icon name="externalLink" class="size-4" />
					In Google Kalender öffnen
				</a>
			{/if}
		</div>
	</div>
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
