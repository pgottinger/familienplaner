<!-- Runde Abhak-Markierung (rein optisch; die Bedienung übernimmt der umgebende Button). -->
<script lang="ts">
	import Icon from './Icon.svelte';

	let { checked }: { checked: boolean } = $props();
</script>

<span
	class={[
		'flex size-7 items-center justify-center rounded-full border-2 transition-colors',
		checked
			? 'border-teal-700 bg-teal-700 text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
			: 'border-slate-400 text-transparent group-hover:border-teal-600 dark:border-slate-500 dark:group-hover:border-teal-400'
	]}
	aria-hidden="true"
>
	<Icon name="check" class="size-4" strokeWidth={3} />
</span>
