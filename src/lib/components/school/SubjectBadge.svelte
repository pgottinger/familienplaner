<!-- Kürzel eines Fachs in seiner Fachfarbe (Issue #66). Die Farbe kommt nur aus der festen Palette. -->
<script lang="ts">
	import { subjectColor } from '#lib/school/colors.ts';

	interface Props {
		subject: { kuerzel: string; farbe: string };
		/** sm: in der Wochentabelle, md: in Listen. */
		size?: 'sm' | 'md';
		/** Blass (z. B. ausgefallene Stunde). */
		faded?: boolean;
		class?: string;
	}

	let { subject, size = 'md', faded = false, class: className = '' }: Props = $props();
	const color = $derived(subjectColor(subject.farbe));
</script>

<span
	aria-hidden="true"
	class={[
		'inline-flex shrink-0 items-center justify-center rounded-lg font-bold',
		'bg-(--bg) text-(--fg) dark:bg-(--bg-d) dark:text-(--fg-d)',
		size === 'md' ? 'size-10 text-sm' : 'h-9 min-w-9 px-1 text-xs',
		faded && 'line-through opacity-50',
		className
	]}
	style:--bg={color.bg}
	style:--fg={color.text}
	style:--bg-d={color.bgDark}
	style:--fg-d={color.textDark}
>
	{subject.kuerzel}
</span>
