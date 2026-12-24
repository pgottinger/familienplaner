<!--
	Fotos gleich beim Anlegen eines Todos oder Termins auswählen (Issue #67): Vorschaubilder
	mit „Entfernen“ und die Kacheln „Kamera“ und „Hochladen“ (PhotoAddButtons).

	Ohne JavaScript gehen die Dateien als Feld `file` mit dem Formular (multipart), der Server
	hängt sie an das neue Ziel. Mit JavaScript bleiben sie hier liegen; nach dem Anlegen ruft
	die Seite `upload()` auf – die Fotos werden verkleinert und einzeln mit Fortschritt an die
	Action `attachUpload` des neuen Ziels geschickt (gleicher Weg wie Attachments.svelte).
	Das Formular meldet dem Server dann nur die Anzahl (`photoCount`).
-->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PhotoAddButtons from '#lib/components/PhotoAddButtons.svelte';
	import { preparePhoto, sendPhoto } from '#lib/attachments/upload.ts';

	interface Props {
		/** Höchstzahl je Todo bzw. Termin. */
		max?: number;
		/** Kennung für Beschriftung und `aria`. */
		id: string;
	}

	let { max = 10, id }: Props = $props();

	interface Picked {
		key: number;
		file: File;
		url: string;
		progress: number;
		busy: boolean;
	}

	let mounted = $state(false);
	onMount(() => (mounted = true));

	let items = $state<Picked[]>([]);
	let uploading = $state(false);
	let nextKey = 0;

	const canAdd = $derived(items.length < max);

	function onPick(files: File[]) {
		for (const file of files.slice(0, max - items.length)) {
			items.push({
				key: nextKey++,
				file,
				url: URL.createObjectURL(file),
				progress: 0,
				busy: false
			});
		}
	}

	function remove(key: number) {
		const item = items.find((i) => i.key === key);
		if (item) URL.revokeObjectURL(item.url);
		items = items.filter((i) => i.key !== key);
	}

	/** Anzahl der ausgewählten Fotos. */
	export function count(): number {
		return items.length;
	}

	/** Alle Fotos entfernen (z. B. nach dem Anlegen ohne Ziel). */
	export function clear(): void {
		for (const item of items) URL.revokeObjectURL(item.url);
		items = [];
	}

	/**
	 * Lädt alle ausgewählten Fotos an die Action (z. B. `…?/attachUpload`) hoch und leert die
	 * Auswahl. Gibt die Fehlermeldungen zurück (leer = alle gespeichert).
	 */
	export async function upload(
		action: string,
		fields: Record<string, string> = {}
	): Promise<string[]> {
		uploading = true;
		const errors: string[] = [];
		for (const item of items) item.busy = true;
		for (const item of items) {
			const { blob, name } = await preparePhoto(item.file);
			errors.push(...(await sendPhoto(action, fields, blob, name, (p) => (item.progress = p))));
		}
		clear();
		uploading = false;
		return errors;
	}

	onDestroy(clear);

	const tile =
		'relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800';
</script>

<div role="group" aria-labelledby="{id}-label">
	<span id="{id}-label" class="ui-label">
		Fotos <span class="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
	</span>
	{#if mounted}<input type="hidden" name="photoCount" value={items.length} />{/if}
	<div class="mt-1 grid grid-cols-4 gap-2">
		{#each items as item, i (item.key)}
			<div class={tile} aria-busy={item.busy ? 'true' : undefined}>
				<img src={item.url} alt="Ausgewähltes Foto {i + 1}" class="size-full object-cover" />
				{#if item.busy}
					<div class="absolute inset-0 grid place-items-center bg-white/60 dark:bg-slate-900/60">
						<span
							class="size-6 animate-spin rounded-full border-3 border-teal-200 border-t-teal-700"
							role="status"
							aria-label="Wird hochgeladen"
						></span>
					</div>
					<div
						class="absolute inset-x-1.5 bottom-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700"
					>
						<div
							class="h-full rounded-full bg-teal-700 transition-[width] dark:bg-teal-500"
							style:width="{Math.round(item.progress * 100)}%"
						></div>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => remove(item.key)}
						class="absolute top-1 right-1 grid size-8 place-items-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900"
					>
						<Icon name="x" class="size-4" label="Foto {i + 1} entfernen" />
					</button>
				{/if}
			</div>
		{/each}
		{#if canAdd}
			<PhotoAddButtons name={mounted ? undefined : 'file'} disabled={uploading} onpick={onPick} />
		{/if}
	</div>
</div>
