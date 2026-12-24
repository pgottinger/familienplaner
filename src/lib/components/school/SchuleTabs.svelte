<!-- Unterpunkte im Bereich Schule: Stundenplan und Noten (am Familiengerät nicht gezeigt). -->
<script lang="ts">
	import { resolve } from '$app/paths';

	interface Props {
		active: 'plan' | 'noten';
	}

	let { active }: Props = $props();

	const tabs = [
		{ key: 'plan', label: 'Stundenplan', href: resolve('/(app)/schule') },
		{ key: 'noten', label: 'Noten', href: resolve('/(app)/schule/noten') }
	] as const;
</script>

<nav aria-label="Bereich Schule" class="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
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
