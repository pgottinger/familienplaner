<!-- Unterbereiche der Finanzen (Issue #114, U-1): Übersicht · Plan · Konten · Kredite ·
     Rente (Issue #153). Muster wie EssenTabs. -->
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
</script>

<nav aria-label="Bereich Finanzen" class="flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
	{#each tabs as tab (tab.key)}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href oben mit resolve() gebaut -->
		<a
			href={tab.href}
			aria-current={tab.key === active ? 'page' : undefined}
			class={[
				'flex min-h-11 flex-1 items-center justify-center rounded-lg text-sm font-semibold',
				tab.key === active
					? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-200'
					: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
			]}
		>
			{tab.label}
		</a>
	{/each}
</nav>
