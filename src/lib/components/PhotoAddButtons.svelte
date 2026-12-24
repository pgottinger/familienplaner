<!--
	Kacheln zum Hinzufügen von Fotos (Issue #67): „Kamera“ nimmt direkt mit der Kamera des
	Handys/Tablets auf (`capture`), „Hochladen“ öffnet Fotomediathek bzw. Dateiauswahl.
	„Kamera“ erscheint nur bei Touch-Bedienung; am Rechner öffnet `capture` ohnehin nur
	die Dateiauswahl.

	Ohne JavaScript tragen die Felder `name` und gehen mit dem Formular mit; mit JavaScript
	reicht `onpick` die Auswahl weiter (das Feld wird danach geleert).
-->
<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	interface Props {
		onpick: (files: File[]) => void;
		/** Feldname für das Formular ohne JavaScript; ohne = Dateien gehen nicht mit. */
		name?: string;
		/** Kleine Kacheln in einer Zeile (Termin-Fenster). */
		strip?: boolean;
		disabled?: boolean;
	}

	let { onpick, name, strip = false, disabled = false }: Props = $props();

	function onchange(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		const files = [...(input.files ?? [])];
		if (!name) input.value = '';
		if (files.length > 0) onpick(files);
	}

	const tile = $derived([
		'flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-slate-400 bg-white font-semibold text-teal-700 focus-within:ring-2 focus-within:ring-teal-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-slate-800',
		strip ? 'w-16 shrink-0 text-[11px]' : 'text-sm',
		disabled && 'pointer-events-none opacity-50'
	]);
	const icon = $derived(strip ? 'size-5' : 'size-7');
</script>

<label class={[tile, 'pointer-fine:hidden']}>
	<Icon name="camera" class={icon} />
	Kamera
	<input
		type="file"
		{name}
		accept="image/*"
		capture="environment"
		class="sr-only"
		{disabled}
		{onchange}
	/>
</label>
<label class={tile}>
	<Icon name="image" class={icon} />
	Hochladen
	<input
		type="file"
		{name}
		accept="image/jpeg,image/png,image/webp"
		multiple
		class="sr-only"
		{disabled}
		{onchange}
	/>
</label>
