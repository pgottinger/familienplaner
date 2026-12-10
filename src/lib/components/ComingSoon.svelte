<script lang="ts">
	import Icon from './Icon.svelte';
	import type { IconName } from './icons.ts';

	interface Props {
		icon: IconName;
		phase: number;
		/** Was das Modul können wird. */
		text: string;
	}

	let { icon, phase, text }: Props = $props();
</script>

<div
	class="mx-auto mt-8 flex max-w-md flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700"
>
	<span
		class="flex size-14 items-center justify-center rounded-full bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
	>
		<Icon name={icon} class="size-7" />
	</span>
	<p class="text-lg font-semibold">Kommt in Phase {phase}</p>
	<p class="text-slate-600 dark:text-slate-400">{text}</p>
</div>
