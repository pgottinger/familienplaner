<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { navItems } from '#lib/components/nav.ts';

	interface Props {
		data: { person: CurrentPerson | null };
	}

	let { data }: Props = $props();

	const modules = navItems.filter((item) => item.href !== '/');
</script>

<section class="space-y-6">
	<div>
		<h2 class="text-2xl font-bold">Hallo {data.person?.name ?? ''}!</h2>
		<p class="mt-1 text-slate-600 dark:text-slate-400">
			{new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(
				new Date()
			)}
		</p>
	</div>

	<ul class="grid grid-cols-1 gap-3 sm:grid-cols-2">
		{#each modules as item (item.href)}
			<li>
				<a
					href={resolve(item.route)}
					class="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-300 hover:shadow dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-700"
				>
					<span
						class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
					>
						<Icon name={item.icon} class="size-6" />
					</span>
					<span class="min-w-0 flex-1">
						<span class="block font-semibold">{item.title}</span>
						<span class="block text-sm text-slate-600 dark:text-slate-400">{item.description}</span>
						{#if item.phase !== null}
							<span
								class="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-400"
							>
								Kommt in Phase {item.phase}
							</span>
						{/if}
					</span>
					<Icon name="chevronRight" class="size-5 shrink-0 text-slate-400" />
				</a>
			</li>
		{/each}
	</ul>
</section>
