<!-- Unterpunkte im Bereich Essen: Plan und Rezepte. -->
<script lang="ts">
	import { resolve } from '$app/paths';

	interface Props {
		active: 'plan' | 'rezepte';
	}

	let { active }: Props = $props();

	const tabs = [
		{ key: 'plan', label: 'Plan', href: resolve('/(app)/essen') },
		{ key: 'rezepte', label: 'Rezepte', href: resolve('/(app)/essen/rezepte') }
	] as const;
</script>

<nav aria-label="Bereich Essen" class="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
	{#each tabs as tab (tab.key)}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href oben mit resolve() gebaut -->
		<a
			href={tab.href}
			aria-current={tab.key === active ? 'page' : undefined}
			class={[
				'flex min-h-10 flex-1 items-center justify-center rounded-lg text-sm font-semibold',
				tab.key === active
					? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-200'
					: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
			]}
		>
			{tab.label}
		</a>
	{/each}
</nav>
