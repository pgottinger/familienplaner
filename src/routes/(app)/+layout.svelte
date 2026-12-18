<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import DeviceSessionNotice from '#lib/components/DeviceSessionNotice.svelte';
	import KioskShell from '#lib/components/KioskShell.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TabBarMore from '#lib/components/TabBarMore.svelte';
	import UserMenu from '#lib/components/UserMenu.svelte';
	import HelpButton from '#lib/help/HelpButton.svelte';
	import { isActive, splitTabs, titleFor, visibleNavItems } from '#lib/components/nav.ts';
	import { THEME_COLOR_DARK, themeColorMedia } from '#lib/theme.ts';
	import { prepareLogout } from '#lib/shopping/offline.svelte.ts';
	import { OFFLINE_OFF, connection, watchConnection } from '#lib/connection.svelte.ts';

	// Typisiert über CurrentPerson statt über ./$types, damit die Hülle unabhängig
	// vom genauen Rückgabetyp von +layout.server.ts bleibt.
	interface Props {
		data: {
			person: CurrentPerson | null;
			/** Persönlich am Familiengerät angemeldet: spätestes Ende der Sitzung, sonst null. */
			deviceSessionEndsAt: number | null;
			/** Familiengerät (Kioskmodus), sonst null. */
			device: { id: string; name: string; theme: CurrentPerson['theme'] } | null;
			actorChoices: { id: string; name: string; kuerzel: string; farbe: string }[];
		};
		children: Snippet;
	}

	let { data, children }: Props = $props();

	const title = $derived(titleFor(page.url.pathname));

	// Einstellungen nur für Admins, Finanzen nur für Eltern; am Handy höchstens 6 Tabs,
	// der Rest unter „Mehr“ (Issue #57, #114). Am Familiengerät gilt die Kiosk-Leiste;
	// persönlich am Gerät angemeldet (#94) gibt es keine Finanzen.
	const items = $derived(
		visibleNavItems(data.device ? null : data.person, !!data.deviceSessionEndsAt)
	);
	const tabBar = $derived(splitTabs(items));

	// Darstellung ohne Neuladen übernehmen (z. B. nach dem Umschalten in den Einstellungen).
	// Beim ersten Laden setzt hooks.server.ts das Attribut bereits serverseitig.
	$effect(() => {
		const theme = data.device?.theme ?? data.person?.theme ?? 'system';
		document.documentElement.dataset.theme = theme;
		const media = themeColorMedia(theme);
		for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
			meta.media = meta.content === THEME_COLOR_DARK ? media.dark : media.light;
		}
	});

	// Verbindung beobachten: offline werden Menüpunkte ausgegraut, die nur mit
	// Verbindung gehen (Issue #32). Gilt auch für die Kiosk-Hülle.
	$effect(() => watchConnection());

	// Abmelden (alle Formulare mit action="/logout"): vorher offline gespeicherte
	// Einkaufsdaten übertragen bzw. warnen und danach auf dem Gerät löschen.
	let loggingOut = false;
	function onSubmitCapture(event: SubmitEvent) {
		const form = event.target;
		if (!(form instanceof HTMLFormElement) || loggingOut) return;
		if (new URL(form.action, location.href).pathname !== '/logout') return;
		// Weder Browser noch `use:enhance` sollen das Formular jetzt absenden.
		event.preventDefault();
		event.stopImmediatePropagation();
		loggingOut = true;
		void prepareLogout()
			.then((ok) => {
				if (ok) HTMLFormElement.prototype.submit.call(form);
			})
			.finally(() => (loggingOut = false));
	}

	$effect(() => {
		document.addEventListener('submit', onSubmitCapture, true);
		return () => document.removeEventListener('submit', onSubmitCapture, true);
	});
</script>

<svelte:head>
	<title>{title === 'Familienplaner' ? title : `${title} · Familienplaner`}</title>
</svelte:head>

{#if data.device}
	<KioskShell device={data.device} persons={data.actorChoices}>
		{@render children()}
	</KioskShell>
{:else}
	<div class="md:flex md:min-h-dvh">
		<!-- Seitenleiste ab md -->
		<nav
			aria-label="Hauptnavigation"
			class="hidden shrink-0 border-r border-slate-200 bg-white pl-safe md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:flex-col dark:border-slate-800 dark:bg-slate-900 short:md:w-20"
		>
			<div
				class="flex h-14 items-center gap-2 px-5 font-semibold text-teal-700 dark:text-teal-300 short:justify-center short:px-0"
			>
				<Icon name="home" class="size-6" strokeWidth={2.25} />
				<span class="short:sr-only">Familienplaner</span>
			</div>
			<ul class="flex flex-col gap-1 p-3 short:gap-0.5 short:p-2">
				{#each items as item (item.href)}
					{@const active = isActive(item.href, page.url.pathname)}
					{@const off = !connection.reachable && !item.offline}
					<li
						class={[off && OFFLINE_OFF]}
						inert={off}
						title={off ? 'Offline nicht verfügbar' : undefined}
					>
						<a
							href={resolve(item.route)}
							aria-current={active ? 'page' : undefined}
							class={[
								'flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium short:justify-center short:py-2',
								active
									? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200'
									: 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
							]}
						>
							<Icon name={item.icon} class="size-5" strokeWidth={active ? 2.5 : 2} />
							<span class="short:sr-only">{item.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="min-w-0 flex-1">
			<PageHeader {title}>
				{#snippet actions()}
					<HelpButton
						class="-mr-1 flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800"
					/>
					{#if data.person}
						<UserMenu person={data.person} />
					{/if}
				{/snippet}
				{#snippet notice()}
					{#if data.person && data.deviceSessionEndsAt}
						<DeviceSessionNotice person={data.person} endsAt={data.deviceSessionEndsAt} />
					{/if}
				{/snippet}
			</PageHeader>

			<!-- Unten Platz für die Tab-Leiste (4rem + Home-Indikator) -->
			<main
				class="mx-auto max-w-[100rem] pt-4 px-safe pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8"
			>
				{@render children()}
			</main>
		</div>

		<!-- Tab-Leiste mobil -->
		<nav
			aria-label="Hauptnavigation"
			class="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95"
		>
			<ul
				class="grid h-16 short:h-12"
				style:grid-template-columns="repeat({tabBar.tabs.length + (tabBar.more.length > 0 ? 1 : 0)},
				minmax(0, 1fr))"
			>
				{#each tabBar.tabs as item (item.href)}
					{@const active = isActive(item.href, page.url.pathname)}
					{@const off = !connection.reachable && !item.offline}
					<li
						class={[off && OFFLINE_OFF]}
						inert={off}
						title={off ? 'Offline nicht verfügbar' : undefined}
					>
						<a
							href={resolve(item.route)}
							aria-current={active ? 'page' : undefined}
							class={[
								'flex h-full flex-col items-center justify-center gap-0.5 text-[0.65rem] font-medium',
								active ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'
							]}
						>
							<span
								class={[
									'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
									active && 'bg-teal-50 dark:bg-teal-950'
								]}
							>
								<Icon name={item.icon} class="size-6" strokeWidth={active ? 2.5 : 2} />
							</span>
							<span class="short:sr-only">{item.label}</span>
						</a>
					</li>
				{/each}
				{#if tabBar.more.length > 0}
					<li><TabBarMore items={tabBar.more} /></li>
				{/if}
			</ul>
		</nav>
	</div>
{/if}
