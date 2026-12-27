<!-- Zeitraum-Auswahl der Statistikseiten (30 Tage / 3 Monate / 1 Jahr / Gesamt). -->
<script lang="ts">
	interface Props {
		periods: { key: string; label: string }[];
		current: string;
		/** Bereits aufgelöster Pfad der Statistikseite, z. B. `resolve('/(app)/todos/statistik')`. */
		href: string;
	}

	let { periods, current, href }: Props = $props();
</script>

<nav
	aria-label="Zeitraum"
	class="flex gap-1 rounded-xl bg-slate-100 p-1 lg:max-w-2xl dark:bg-slate-800"
>
	{#each periods as p (p.key)}
		{@const active = p.key === current}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- href kommt bereits aufgelöst -->
		<a
			href="{href}?zeitraum={p.key}"
			aria-current={active ? 'page' : undefined}
			data-sveltekit-reset="false"
			class={[
				'flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium',
				active
					? 'bg-white text-teal-800 shadow-sm dark:bg-slate-900 dark:text-teal-200'
					: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
			]}
		>
			{p.label}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/each}
</nav>
