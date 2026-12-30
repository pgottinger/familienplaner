<!--
	Menü am Handy (Issue #132, Variante B): ☰ links in der Kopfzeile öffnet eine Schublade
	mit allen Bereichen. Natives Popover wie die Hilfe: Öffnen, Schließen per ✕, Escape und
	Tipp daneben funktionieren auch ohne JavaScript. Mit JavaScript schließt es zusätzlich
	nach jeder Navigation – auch beim Tipp auf den Bereich, der schon offen ist.
	Ab `md` übernimmt die Seitenleiste.
-->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Avatar from './Avatar.svelte';
	import DemoStartForm from './DemoStartForm.svelte';
	import Icon from './Icon.svelte';
	import NavList from './NavList.svelte';
	import type { NavItem } from './nav.ts';

	interface Props {
		items: NavItem[];
		person: CurrentPerson | null;
		/** Demo-Modus: kein Abmelden, das beendet der Streifen unter der Kopfzeile. */
		demo?: boolean;
		canStartDemo?: boolean;
	}

	let { items, person, demo = false, canStartDemo = false }: Props = $props();

	let panel: HTMLElement | undefined = $state();

	afterNavigate(() => {
		if (panel?.matches(':popover-open')) panel.hidePopover();
	});

	const iconButton =
		'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:hover:bg-slate-800';
</script>

<button
	type="button"
	popovertarget="menue"
	aria-label="Menü öffnen"
	class="{iconButton} -ml-2.5 text-slate-700 md:hidden dark:text-slate-300"
>
	<Icon name="menu" class="size-6" />
</button>

<!-- Keine display-Klasse am Popover selbst: sonst bliebe es auch geschlossen sichtbar. -->
<div
	bind:this={panel}
	id="menue"
	popover="auto"
	class="fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-[min(20rem,calc(100vw-3.5rem))] border-0 bg-white p-0 text-slate-900 shadow-xl transition-transform duration-200 backdrop:bg-slate-900/50 motion-reduce:transition-none md:hidden dark:bg-slate-900 dark:text-slate-100 starting:open:-translate-x-full"
>
	<nav aria-label="Hauptnavigation" class="flex h-full flex-col pt-safe pb-safe pl-safe">
		<div class="flex h-14 shrink-0 items-center gap-2 pr-2 pl-5">
			<Icon name="home" class="size-6 text-teal-700 dark:text-teal-300" strokeWidth={2.25} />
			<span class="min-w-0 flex-1 truncate font-semibold text-teal-700 dark:text-teal-300">
				Familienplaner
			</span>
			<button
				type="button"
				popovertarget="menue"
				popovertargetaction="hide"
				aria-label="Menü schließen"
				class="{iconButton} text-slate-500 dark:text-slate-400"
			>
				<Icon name="x" class="size-5" />
			</button>
		</div>
		<NavList {items} class="min-h-0 flex-1 gap-1 overflow-y-auto overscroll-contain p-3" />
		{#if canStartDemo}
			<div class="shrink-0 border-t border-slate-200 px-3 py-1 dark:border-slate-800">
				<DemoStartForm
					class="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-300 dark:hover:bg-slate-800"
				/>
			</div>
		{/if}
		{#if person}
			<div
				class="flex shrink-0 items-center gap-1 border-t border-slate-200 p-2 dark:border-slate-800"
			>
				<a
					href={resolve('/(app)/konto')}
					aria-label="Mein Konto ({person.name})"
					class="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-1.5 font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600 dark:hover:bg-slate-800"
				>
					<Avatar {person} />
					<span class="truncate">{person.name}</span>
				</a>
				{#if !demo}
					<form method="POST" action="/logout">
						<button
							type="submit"
							aria-label="Abmelden"
							title="Abmelden"
							class="{iconButton} text-slate-500 dark:text-slate-400"
						>
							<Icon name="logout" class="size-5" />
						</button>
					</form>
				{/if}
			</div>
		{/if}
	</nav>
</div>
