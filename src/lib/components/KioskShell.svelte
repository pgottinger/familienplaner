<!--
	Kioskmodus (Familiengerät, Issue #12): Hülle ohne Seitenleiste und Kopfzeile. Das
	Hauptmenü steht nur als Symbole am unteren Rand (Hoch- und Querformat), der Inhalt
	bekommt den ganzen Platz.

	„Wer bist du?“: Am Gerät ist niemand angemeldet. Vor jedem Absenden eines Formulars
	(Abhaken, Übernehmen, Anlegen …) fragt die Hülle nach der Person und schickt das
	Formular dann ab. Die Auswahl gilt nur für diese eine Änderung und wird bewusst nicht
	gemerkt – sonst stünde nach dem Weggehen die falsche Person am Gerät.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import HelpButton from '#lib/help/HelpButton.svelte';
	import { isActive, visibleNavItems } from './nav.ts';
	import { enhance } from '$app/forms';
	import { needsActor, writeActorCookie } from '#lib/kiosk.ts';
	import { OFFLINE_OFF, connection } from '#lib/connection.svelte.ts';
	import { THEMES, THEME_LABELS, type Theme } from '#lib/theme.ts';

	type PersonRef = { id: string; name: string; kuerzel: string; farbe: string };

	interface Props {
		device: { name: string; theme: Theme };
		persons: PersonRef[];
		children: Snippet;
	}

	let { device, persons, children }: Props = $props();

	// Formular, das auf die Auswahl wartet, und das gleich freigegebene.
	let pending: { form: HTMLFormElement; submitter: HTMLElement | null } | null = null;
	let released: HTMLFormElement | null = null;
	let dialog: HTMLDialogElement | undefined = $state();

	function onSubmitCapture(event: SubmitEvent) {
		const form = event.target;
		if (!(form instanceof HTMLFormElement) || form.method.toLowerCase() !== 'post') return;
		// Nur fragen, wo die Person zählt (Punkte, Zuständigkeit, Bewertung – Liste in
		// #lib/kiosk.ts, Issue #65); alles andere speichert das Gerät ohne Person.
		const target = event.submitter?.getAttribute('formaction') ?? form.getAttribute('action') ?? '';
		if (!needsActor(new URL(target, location.href))) return;
		// Direkt nach der Auswahl abgeschickt: durchlassen (genau einmal).
		if (form === released) {
			released = null;
			return;
		}
		// Sonst fragen, wer das ist; weder Browser noch `use:enhance` senden jetzt ab.
		event.preventDefault();
		event.stopImmediatePropagation();
		pending = { form, submitter: event.submitter };
		dialog?.showModal();
	}

	$effect(() => {
		document.addEventListener('submit', onSubmitCapture, true);
		return () => document.removeEventListener('submit', onSubmitCapture, true);
	});

	function choose(personId: string) {
		const job = pending;
		pending = null;
		dialog?.close();
		if (!job?.form.isConnected) return;
		// Gilt nur für diese eine Änderung – der Server löscht die Auswahl sofort.
		writeActorCookie(personId);
		released = job.form;
		job.form.requestSubmit(job.submitter instanceof HTMLButtonElement ? job.submitter : null);
	}

	function cancel() {
		pending = null;
		dialog?.close();
	}

	let menuOpen = $state(false);
	$effect(() => {
		void page.url.pathname;
		menuOpen = false;
	});

	const barButton =
		'flex h-full min-w-10 items-center justify-center rounded-xl px-1.5 transition-colors';
</script>

<div class="min-h-dvh">
	<!-- Unten Platz für die Leiste (3.5rem + Home-Indikator) -->
	<main class="mx-auto max-w-[100rem] pt-4 px-safe pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
		{@render children()}
	</main>

	<nav
		aria-label="Hauptnavigation"
		class="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
	>
		<div class="mx-auto flex h-14 max-w-3xl items-stretch gap-0.5 px-1 py-1 sm:gap-1 sm:px-2">
			<ul class="flex min-w-0 flex-1 items-stretch justify-around">
				{#each visibleNavItems(false) as item (item.href)}
					{@const active = isActive(item.href, page.url.pathname)}
					{@const off = !connection.reachable && !item.offline}
					<li
						class={['flex max-w-16 min-w-0 flex-1', off && OFFLINE_OFF]}
						inert={off}
						title={off ? 'Offline nicht verfügbar' : undefined}
					>
						<a
							href={resolve(item.route)}
							aria-current={active ? 'page' : undefined}
							aria-label={item.label}
							title={item.label}
							class={[
								barButton,
								'w-full',
								active
									? 'bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300'
									: 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
							]}
						>
							<Icon name={item.icon} class="size-6" strokeWidth={active ? 2.5 : 2} />
						</a>
					</li>
				{/each}
			</ul>

			<span class="my-2 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true"></span>

			<HelpButton
				kiosk
				class="{barButton} text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
			/>

			<!-- Gerätemenü -->
			<div class="relative flex">
				<button
					type="button"
					onclick={() => (menuOpen = !menuOpen)}
					aria-expanded={menuOpen}
					aria-label="Menü für {device.name}"
					title={device.name}
					class={[
						barButton,
						'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
					]}
				>
					<Icon name="tablet" class="size-6" />
				</button>
				{#if menuOpen}
					<div
						class="absolute right-0 bottom-full z-30 mb-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
					>
						<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
							<p class="text-xs text-slate-500 dark:text-slate-400">Familiengerät</p>
							<p class="truncate font-medium">{device.name}</p>
						</div>
						<form
							method="POST"
							action="/geraet?/theme"
							class="border-b border-slate-200 px-3 py-3 dark:border-slate-700"
							use:enhance={() =>
								({ update }) =>
									update({ reset: false })}
						>
							<div
								role="group"
								aria-label="Darstellung"
								class="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900"
							>
								{#each THEMES as theme (theme)}
									{@const active = device.theme === theme}
									<button
										type="submit"
										name="theme"
										value={theme}
										aria-pressed={active}
										class={[
											'rounded-lg px-2 py-1.5 text-sm font-medium transition-colors',
											active
												? 'bg-white text-teal-800 shadow-sm dark:bg-slate-700 dark:text-teal-200'
												: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
										]}
									>
										{THEME_LABELS[theme]}
									</button>
								{/each}
							</div>
						</form>
						<a
							href={resolve('/login')}
							class="flex items-center gap-3 px-4 py-3 hover:bg-slate-100 dark:hover:bg-slate-700"
						>
							<Icon name="user" class="size-5 text-slate-500 dark:text-slate-400" />
							Persönlich anmelden
						</a>
						<form method="POST" action="/logout">
							<input type="hidden" name="scope" value="device" />
							<!-- Rückfrage beim Klick: das Absenden fängt das Layout ab (prepareLogout). -->
							<button
								type="submit"
								onclick={(e) => {
									if (!confirm(`„${device.name}“ als Familiengerät abmelden?`)) e.preventDefault();
								}}
								class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
							>
								<Icon name="logout" class="size-5 text-slate-500 dark:text-slate-400" />
								Gerät abmelden
							</button>
						</form>
					</div>
				{/if}
			</div>
		</div>
	</nav>
</div>

<!-- „Wer bist du?“ -->
<dialog
	bind:this={dialog}
	onclose={() => (pending = null)}
	aria-labelledby="actor-heading"
	class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
>
	<div class="space-y-5 p-5">
		<h2 id="actor-heading" class="text-center text-xl font-bold">Wer bist du?</h2>
		<ul class="grid grid-cols-2 gap-3 sm:grid-cols-3">
			{#each persons as p (p.id)}
				<li>
					<button
						type="button"
						onclick={() => choose(p.id)}
						class="flex w-full flex-col items-center gap-2 rounded-xl border border-slate-200 p-4 hover:border-teal-600 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-600 dark:border-slate-700 dark:hover:border-teal-400 dark:hover:bg-teal-950"
					>
						<Avatar person={p} size="xl" />
						<span class="font-medium">{p.name}</span>
					</button>
				</li>
			{/each}
		</ul>
		<button type="button" onclick={cancel} class="ui-btn-secondary w-full">Abbrechen</button>
	</div>
</dialog>
