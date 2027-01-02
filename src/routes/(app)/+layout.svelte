<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import DemoNotice from '#lib/components/DemoNotice.svelte';
	import DemoStartForm from '#lib/components/DemoStartForm.svelte';
	import DeviceSessionNotice from '#lib/components/DeviceSessionNotice.svelte';
	import KioskShell from '#lib/components/KioskShell.svelte';
	import NavDrawer from '#lib/components/NavDrawer.svelte';
	import NavList from '#lib/components/NavList.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import UserMenu from '#lib/components/UserMenu.svelte';
	import HelpButton from '#lib/help/HelpButton.svelte';
	import { titleFor, visibleNavItems } from '#lib/components/nav.ts';
	import { sidebarCollapsedFrom, sidebarCookie } from '#lib/sidebar.ts';
	import { THEME_COLOR_DARK, themeColorMedia } from '#lib/theme.ts';
	import { prepareLogout } from '#lib/shopping/offline.svelte.ts';
	import { restorePush } from '#lib/push/client.ts';
	import { watchConnection } from '#lib/connection.svelte.ts';

	// Typisiert über CurrentPerson statt über ./$types, damit die Hülle unabhängig
	// vom genauen Rückgabetyp von +layout.server.ts bleibt.
	interface Props {
		data: {
			person: CurrentPerson | null;
			/** Persönlich am Familiengerät angemeldet: spätestes Ende der Sitzung, sonst null. */
			deviceSessionEndsAt: number | null;
			/** Familiengerät (Kioskmodus), sonst null. */
			device: { id: string; name: string; theme: CurrentPerson['theme'] } | null;
			/** Seitenleiste auf diesem Gerät eingeklappt (Cookie). */
			sidebarCollapsed: boolean;
			/** Demo-Modus: erfundene Daten. */
			demo: boolean;
			/** Push ist auf diesem Gerät eingeschaltet: Schlüssel des Servers, sonst null. */
			pushKey: string | null;
			canStartDemo: boolean;
			actorChoices: { id: string; name: string; kuerzel: string; farbe: string }[];
		};
		children: Snippet;
	}

	let { data, children }: Props = $props();

	const title = $derived(titleFor(page.url.pathname));
	/** Finanzen nutzen auch sehr breite Bildschirme ganz (Issue #184). */
	const wide = $derived(page.route.id?.startsWith('/(app)/finanzen') ?? false);

	// Einstellungen nur für Admins, Finanzen nur für Eltern (Issue #57, #114). Am
	// Familiengerät gilt die Kiosk-Leiste; persönlich am Gerät angemeldet (#94) gibt es
	// keine Finanzen.
	const items = $derived(
		visibleNavItems(data.device ? null : data.person, !!data.deviceSessionEndsAt)
	);

	// Seitenleiste einklappen (Issue #132): je Gerät im Cookie. Der Startwert kommt vom
	// Server; danach zählt der Stand hier, nicht ein später nachgeladener.
	let collapsed = $state(untrack(() => data.sidebarCollapsed));
	onMount(() => {
		// Offline kann die Seite aus dem Cache kommen – mit einem älteren Stand.
		collapsed = sidebarCollapsedFrom(document.cookie);
		if (data.pushKey) void restorePush(data.pushKey);
	});
	/** Knöpfe ganz unten in der Seitenleiste. */
	const sidebarButton = $derived(
		`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 ${collapsed ? 'justify-center' : ''}`
	);
	function toggleSidebar() {
		collapsed = !collapsed;
		document.cookie = sidebarCookie(collapsed, location.protocol === 'https:');
	}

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

	// Demo-Modus und echte Daten teilen sich die Cookies aller Tabs (Issue #222). Nach dem
	// Umschalten lädt jeder andere Tab neu – sonst speicherte dort ein altes Formular auf der
	// falschen Seite. Seiten aus dem Zurück-Speicher des Browsers ebenso.
	$effect(() => {
		const demo = data.demo;
		const channel = new BroadcastChannel('familienplaner-demo');
		channel.onmessage = (event) => {
			if (event.data !== demo) location.assign('/');
		};
		channel.postMessage(demo);
		const onPageShow = (event: PageTransitionEvent) => {
			if (event.persisted) location.reload();
		};
		window.addEventListener('pageshow', onPageShow);
		return () => {
			channel.close();
			window.removeEventListener('pageshow', onPageShow);
		};
	});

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
	<!-- `--sidebar`: Breite der Seitenleiste, auch für Festes daneben (Toast).
	     `--app-header`: Höhe der Kopfzeile (mit Hinweis auf Demo oder Anmeldung am Familiengerät),
	     für alles, was darunter stehen bleibt. -->
	<div
		class={[
			data.demo || (data.person && data.deviceSessionEndsAt)
				? '[--app-header:calc(5.5rem+env(safe-area-inset-top))]'
				: '[--app-header:calc(3.5rem+env(safe-area-inset-top))]',
			'md:flex md:min-h-dvh print:block short:md:[--sidebar:calc(5rem+env(safe-area-inset-left))]',
			collapsed
				? 'md:[--sidebar:calc(5rem+env(safe-area-inset-left))]'
				: 'md:[--sidebar:calc(15rem+env(safe-area-inset-left))]'
		]}
	>
		<!-- Seitenleiste ab md; auf niedrigen Bildschirmen immer schmal -->
		<nav
			aria-label="Hauptnavigation"
			class="hidden shrink-0 border-r border-slate-200 bg-white pl-safe md:sticky md:top-0 md:flex md:h-dvh md:w-(--sidebar) md:flex-col dark:border-slate-800 dark:bg-slate-900 print:hidden"
		>
			<div
				class={[
					'flex h-14 shrink-0 items-center gap-2 font-semibold text-teal-700 dark:text-teal-300 short:justify-center short:px-0',
					collapsed ? 'justify-center' : 'px-5'
				]}
			>
				<img src={asset('icons/icon.svg')} alt="" class="size-7 shrink-0" />
				<span class={collapsed ? 'sr-only' : 'short:sr-only'}>Familienplaner</span>
			</div>
			<NavList
				{items}
				{collapsed}
				class="min-h-0 flex-1 gap-1 overflow-y-auto p-3 short:gap-0.5 short:p-2"
			/>
			<div class="shrink-0 border-t border-slate-200 p-3 dark:border-slate-800 short:hidden">
				{#if data.canStartDemo}
					<DemoStartForm class={sidebarButton} iconOnly={collapsed} />
				{/if}
				<!-- Komfort mit JavaScript; ohne bleibt die Leiste, wie sie ist. -->
				<button
					type="button"
					onclick={toggleSidebar}
					aria-label={collapsed ? 'Menü ausklappen' : 'Menü einklappen'}
					title={collapsed ? 'Menü ausklappen' : undefined}
					class="{sidebarButton} noscript:hidden"
				>
					<Icon name={collapsed ? 'sidebarOpen' : 'sidebarClose'} class="size-5 shrink-0" />
					{#if !collapsed}<span>Menü einklappen</span>{/if}
				</button>
			</div>
		</nav>

		<div class="min-w-0 flex-1">
			<PageHeader {title}>
				{#snippet leading()}
					<NavDrawer
						{items}
						person={data.person}
						demo={data.demo}
						canStartDemo={data.canStartDemo}
					/>
				{/snippet}
				{#snippet actions()}
					<HelpButton
						class="-mr-1 flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800"
					/>
					{#if data.person}
						<UserMenu person={data.person} demo={data.demo} canStartDemo={data.canStartDemo} />
					{/if}
				{/snippet}
				{#snippet notice()}
					{#if data.demo}
						<DemoNotice />
					{:else if data.person && data.deviceSessionEndsAt}
						<DeviceSessionNotice person={data.person} endsAt={data.deviceSessionEndsAt} />
					{/if}
				{/snippet}
			</PageHeader>

			<main
				class={[
					'pt-4 px-safe pb-[calc(2rem+env(safe-area-inset-bottom))]',
					!wide && 'mx-auto max-w-[100rem]'
				]}
			>
				{@render children()}
			</main>
		</div>
	</div>
{/if}
