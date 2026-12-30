<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from './Avatar.svelte';
	import DemoStartForm from './DemoStartForm.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		person: CurrentPerson;
		/** Demo-Modus: kein Abmelden, das beendet der Streifen unter der Kopfzeile. */
		demo?: boolean;
		canStartDemo?: boolean;
	}

	let { person, demo = false, canStartDemo = false }: Props = $props();

	// <details> funktioniert auch ohne JavaScript; mit JS schließen wir das Menü
	// bei Navigation, Klick außerhalb und Escape.
	let open = $state(false);
	let menu: HTMLDetailsElement | undefined = $state();

	$effect(() => {
		void page.url.pathname;
		open = false;
	});

	function onWindowClick(event: MouseEvent) {
		if (open && menu && !menu.contains(event.target as Node)) open = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKeydown} />

<details bind:this={menu} bind:open class="relative">
	<summary
		class="flex cursor-pointer list-none items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 [&::-webkit-details-marker]:hidden"
		aria-label="Menü für {person.name}"
	>
		<Avatar {person} />
	</summary>
	<div
		class="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
	>
		<div class="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
			<p class="text-xs text-slate-500 dark:text-slate-400">Angemeldet als</p>
			<p class="truncate font-medium">{person.name}</p>
		</div>
		<a
			href={resolve('/(app)/konto')}
			class="flex items-center gap-3 px-4 py-3 hover:bg-slate-100 dark:hover:bg-slate-700"
		>
			<Icon name="user" class="size-5 text-slate-500 dark:text-slate-400" />
			Mein Konto
		</a>
		{#if canStartDemo}
			<DemoStartForm
				class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
				iconClass="text-slate-500 dark:text-slate-400"
			/>
		{/if}
		{#if !demo}
			<form method="POST" action="/logout">
				<button
					type="submit"
					class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
				>
					<Icon name="logout" class="size-5 text-slate-500 dark:text-slate-400" />
					Abmelden
				</button>
			</form>
		{/if}
	</div>
</details>
