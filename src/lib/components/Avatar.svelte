<script lang="ts">
	interface Props {
		/** Person (mindestens Name, Kürzel, Farbe). */
		person: Pick<CurrentPerson, 'name' | 'kuerzel' | 'farbe'>;
		/** Größe: sm 28 px, md 36 px, lg 48 px, xl 64 px, 2xl 80 px. */
		size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
		class?: string;
	}

	let { person, size = 'md', class: className = '' }: Props = $props();

	const sizes = {
		sm: 'size-7 text-[0.7rem]',
		md: 'size-9 text-sm',
		lg: 'size-12 text-base',
		xl: 'size-16 text-xl',
		'2xl': 'size-20 text-2xl'
	};

	// Schriftfarbe je nach Helligkeit der Hintergrundfarbe (YIQ), damit das Kürzel lesbar bleibt.
	function textColor(hex: string): string {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
		if (!m) return '#ffffff';
		const n = parseInt(m[1], 16);
		const r = (n >> 16) & 255;
		const g = (n >> 8) & 255;
		const b = n & 255;
		return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#ffffff';
	}
</script>

<span
	class="inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none {sizes[
		size
	]} {className}"
	style:background-color={person.farbe}
	style:color={textColor(person.farbe)}
	title={person.name}
	aria-hidden="true"
>
	{person.kuerzel}
</span>
