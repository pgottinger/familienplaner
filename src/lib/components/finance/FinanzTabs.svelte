<!-- Unterbereiche der Finanzen (Issue #114, U-1): Übersicht · Plan · Konten · Kredite ·
     Rente (Issue #153). Muster wie EssenTabs. Daneben, was selten gebraucht wird: Export,
     Protokoll, Kategorien und Sperren – am Handy und Tablet hinter ⋮ (Issue #184). -->
<script lang="ts">
	import { resolve } from '$app/paths';

	interface Props {
		active: 'uebersicht' | 'plan' | 'konten' | 'kredite' | 'rente';
	}

	let { active }: Props = $props();

	const tabs = [
		{ key: 'uebersicht', label: 'Übersicht', href: resolve('/(app)/finanzen') },
		{ key: 'plan', label: 'Plan', href: resolve('/(app)/finanzen/plan') },
		{ key: 'konten', label: 'Konten', href: resolve('/(app)/finanzen/konten') },
		{ key: 'kredite', label: 'Kredite', href: resolve('/(app)/finanzen/kredite') },
		{ key: 'rente', label: 'Rente', href: resolve('/(app)/finanzen/rente') }
	] as const;
	const more = [
		{ label: 'Export', href: resolve('/(app)/finanzen/export') },
		{ label: 'Protokoll', href: resolve('/(app)/finanzen/protokoll') },
		{ label: 'Kategorien', href: resolve('/(app)/finanzen/kategorien') }
	];
	const lockAction = `${resolve('/(app)/finanzen/freigabe')}?/lock`;

	// Wie UserMenu: <details> geht ohne JavaScript, mit JavaScript schließt ein Klick
	// daneben oder Escape. Beim Seitenwechsel wird die Komponente neu aufgebaut.
	let open = $state(false);
	let menu: HTMLDetailsElement | undefined = $state();
	function onWindowClick(event: MouseEvent) {
		if (open && menu && !menu.contains(event.target as Node)) open = false;
	}
	function onKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKeydown} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- Pfade oben mit resolve() gebaut -->
<div class="flex items-center gap-1 sm:gap-2">
	<nav
		aria-label="Bereich Finanzen"
		class="flex min-w-0 flex-1 rounded-xl bg-slate-200/70 p-1 md:max-w-2xl dark:bg-slate-800"
	>
		{#each tabs as tab (tab.key)}
			<a
				href={tab.href}
				aria-current={tab.key === active ? 'page' : undefined}
				class={[
					// Am Handy je nach Wortlänge breit, damit „Übersicht“ nicht anstößt.
					'flex min-h-11 flex-auto items-center justify-center rounded-lg px-1 text-[0.8125rem] font-semibold sm:flex-1 sm:text-sm',
					tab.key === active
						? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-200'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
				]}
			>
				{tab.label}
			</a>
		{/each}
	</nav>

	<div class="ml-auto hidden items-center gap-1 xl:flex">
		{#each more as link (link.label)}
			<a
				href={link.href}
				class="flex min-h-11 items-center rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
			>
				{link.label}
			</a>
		{/each}
		<!-- Ohne use:enhance: führt direkt zur Freigabe-Seite. -->
		<form method="POST" action={lockAction}>
			<button type="submit" class="ui-btn-secondary px-3 py-2 text-sm" title="Finanzen sperren">
				Sperren
			</button>
		</form>
	</div>

	<details bind:this={menu} bind:open class="relative ml-auto shrink-0 xl:hidden">
		<summary
			class="flex size-11 cursor-pointer list-none items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden"
			aria-label="Mehr: Export, Protokoll, Kategorien, Sperren"
		>
			<svg viewBox="0 0 24 24" class="size-6" fill="currentColor" aria-hidden="true">
				<circle cx="12" cy="5" r="1.75" />
				<circle cx="12" cy="12" r="1.75" />
				<circle cx="12" cy="19" r="1.75" />
			</svg>
		</summary>
		<div
			class="absolute right-0 z-10 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
		>
			{#each more as link (link.label)}
				<a
					href={link.href}
					class="flex min-h-12 items-center px-4 hover:bg-slate-100 dark:hover:bg-slate-700"
				>
					{link.label}
				</a>
			{/each}
			<form
				method="POST"
				action={lockAction}
				class="border-t border-slate-200 dark:border-slate-700"
			>
				<button
					type="submit"
					class="flex min-h-12 w-full items-center px-4 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
				>
					Finanzen sperren
				</button>
			</form>
		</div>
	</details>
</div>
