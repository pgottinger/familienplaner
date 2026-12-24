<!--
	Anhänge eines Todos oder Termins (Issue #67): Vorschaubilder im Format 3:4, Kachel „Foto“
	zum Hochladen und Vollbildansicht mit „Behalten“ und „Löschen“.

	Ohne JavaScript: Die Kachel öffnet die Dateiauswahl, „Hochladen“ schickt das Formular;
	die Vollbildansicht steht in der URL (`?anhang=<id>`), Löschen zeigt die Leiste
	„Rückgängig“ aus dem Ergebnis der Action. Mit JavaScript werden Fotos vorher verkleinert
	(`shrink.ts`) und einzeln mit Fortschrittsbalken hochgeladen; das Vollbild öffnet sich
	per shallow routing (Zurück schließt es).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { deserialize, enhance, type SubmitFunction } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { shrinkImage } from '#lib/attachments/shrink.ts';

	export interface AttachmentItem {
		id: string;
		createdAt: number;
		createdByName: string | null;
		keep: boolean;
		/** Löschtag "YYYY-MM-DD"; null = kein fester Tag. */
		deleteOn: string | null;
	}

	interface Props {
		attachments: AttachmentItem[];
		/** `grid`: eigene Karte (Todo), `strip`: Zeile im Termin-Fenster. */
		variant?: 'grid' | 'strip';
		/** Zusätzliche Felder für den Upload, z. B. `{ eventId }`. */
		fields?: Record<string, string>;
		/** Wird an die Action-URLs gehängt, damit die Ansicht erhalten bleibt (`&termin=…`). */
		actionQuery?: string;
		/** Adresse der Seite mit geöffnetem Foto (null = geschlossen). */
		viewerHref: (id: string | null) => string;
		/** Text, solange kein Löschtag feststeht (offenes Todo). */
		pendingDeletion: string;
		/** Höchstzahl je Todo bzw. Termin; ab da keine Kachel „Foto“. */
		max?: number;
	}

	let {
		attachments,
		variant = 'grid',
		fields = {},
		actionQuery = '',
		viewerHref,
		pendingDeletion,
		max = 10
	}: Props = $props();

	let mounted = $state(false);
	onMount(() => (mounted = true));

	const src = (id: string) => `/api/anhaenge/${id}`;

	// --- Hochladen -------------------------------------------------------------------

	interface Pending {
		key: number;
		url: string;
		progress: number;
	}
	let pending = $state<Pending[]>([]);
	let uploadErrors = $state<string[]>([]);
	let uploadForm: HTMLFormElement | undefined = $state();
	let nextKey = 0;

	const formErrors = $derived(
		(page.form as { attachments?: { errors?: string[] } } | null)?.attachments?.errors ?? []
	);
	const errors = $derived(uploadErrors.length > 0 ? uploadErrors : formErrors);
	const canAdd = $derived(attachments.length + pending.length < max);

	function failure(name: string, reason?: string): string {
		const base = name.replace(/\.[^.]*$/, '') || 'Foto';
		return `Das Foto „${base}“ konnte nicht hochgeladen werden${reason ? `: ${reason}` : '.'}`;
	}

	/** Schickt ein Foto an die Action (XHR wegen des Fortschritts); gibt Fehler zurück. */
	function send(blob: Blob, name: string, item: Pending): Promise<string[]> {
		return new Promise((done) => {
			const body = new FormData();
			for (const [k, v] of Object.entries(fields)) body.append(k, v);
			body.append('file', blob, name);
			const xhr = new XMLHttpRequest();
			xhr.open('POST', uploadForm!.action);
			xhr.setRequestHeader('accept', 'application/json');
			xhr.setRequestHeader('x-sveltekit-action', 'true');
			xhr.upload.onprogress = (e) => {
				if (e.lengthComputable) item.progress = e.loaded / e.total;
			};
			xhr.onload = () => {
				if (xhr.status === 413) return done([failure(name, 'Die Datei ist zu groß.')]);
				try {
					const result = deserialize(xhr.responseText);
					if (result.type === 'success') return done([]);
					if (result.type === 'failure') {
						const data = result.data as { attachments?: { errors?: string[] } } | undefined;
						return done(data?.attachments?.errors ?? [failure(name)]);
					}
					done([failure(name)]);
				} catch {
					done([failure(name, xhr.responseText.slice(0, 200) || undefined)]);
				}
			};
			xhr.onerror = () => done([failure(name, 'Keine Verbindung zum Server.')]);
			xhr.send(body);
		});
	}

	async function onPick(e: Event & { currentTarget: HTMLInputElement }) {
		if (!mounted) return; // ohne JavaScript schickt „Hochladen“ das Formular
		const input = e.currentTarget;
		const files = [...(input.files ?? [])].slice(0, max - attachments.length - pending.length);
		input.value = '';
		if (files.length === 0) return;
		uploadErrors = [];
		const items = files.map(() => {
			const item: Pending = { key: nextKey++, url: '', progress: 0 };
			pending.push(item);
			return pending[pending.length - 1];
		});
		const errs: string[] = [];
		for (const [i, file] of files.entries()) {
			const blob = await shrinkImage(file);
			const name = blob === file ? file.name : file.name.replace(/\.[^.]*$/, '') + '.jpg';
			items[i].url = URL.createObjectURL(blob);
			errs.push(...(await send(blob, name, items[i])));
		}
		// Erst neu laden, dann die Platzhalter entfernen – so springt nichts.
		await invalidateAll();
		for (const item of items) URL.revokeObjectURL(item.url);
		const done = new Set(items.map((i) => i.key));
		pending = pending.filter((p) => !done.has(p.key));
		uploadErrors = errs;
	}

	// --- Vollbild ----------------------------------------------------------------------

	const openId = $derived(page.state.attachment ?? page.url.searchParams.get('anhang'));
	const openIndex = $derived(attachments.findIndex((a) => a.id === openId));
	const current = $derived(openIndex >= 0 ? attachments[openIndex] : null);

	/* eslint-disable svelte/no-navigation-without-resolve -- viewerHref ist bereits aufgelöst */
	function open(e: MouseEvent, id: string) {
		if (!mounted || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		// Shallow routing: Zurück schließt das Foto, ohne die Seite neu zu laden.
		void goto(viewerHref(id), { state: { attachment: id }, shallow: true });
	}

	function show(id: string) {
		if (page.state.attachment) {
			void goto(viewerHref(id), { state: { attachment: id }, shallow: true, replace: true });
		} else {
			// Aus der URL geöffnet (Neuladen, ohne JavaScript): normal navigieren.
			void goto(viewerHref(id), { replace: true, reset: false });
		}
	}

	/** Schließt das Vollbild; das Promise endet, wenn die Navigation durch ist. */
	function close(): Promise<void> {
		if (page.state.attachment) {
			const done = new Promise<void>((resolve) =>
				addEventListener('popstate', () => setTimeout(resolve), { once: true })
			);
			history.back();
			return done;
		}
		return goto(viewerHref(null), { replace: true, reset: false });
	}
	/* eslint-enable svelte/no-navigation-without-resolve */

	function step(delta: number) {
		const next = attachments[openIndex + delta];
		if (next) show(next.id);
	}

	function onKeydown(e: KeyboardEvent) {
		if (!current) return;
		// Vor dem Termin-Fenster: Escape schließt nur das Foto.
		if (e.key === 'Escape') {
			e.stopPropagation();
			void close();
		} else if (e.key === 'ArrowLeft') step(-1);
		else if (e.key === 'ArrowRight') step(1);
	}

	let touchStart: { x: number; y: number } | null = null;
	function onTouchStart(e: TouchEvent) {
		touchStart =
			e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
	}
	function onTouchEnd(e: TouchEvent) {
		if (!touchStart || e.changedTouches.length !== 1) return;
		const dx = e.changedTouches[0].clientX - touchStart.x;
		const dy = e.changedTouches[0].clientY - touchStart.y;
		touchStart = null;
		if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
	}

	let viewer: HTMLElement | undefined = $state();
	$effect(() => {
		if (current) viewer?.focus();
	});

	function formatDate(date: string): string {
		const [y, m, d] = date.split('-');
		return `${d}.${m}.${y}`;
	}
	const uploadedOn = (ms: number) =>
		new Date(ms).toLocaleDateString('de-DE', {
			timeZone: 'Europe/Berlin',
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});
	function deletionText(a: AttachmentItem): string {
		if (a.keep) return 'Behalten – wird nicht automatisch gelöscht';
		return a.deleteOn ? `Wird am ${formatDate(a.deleteOn)} gelöscht` : pendingDeletion;
	}

	// --- Löschen mit Rückgängig ----------------------------------------------------------

	let deletedId = $state<string | null>(null);
	const formDeleted = $derived(
		(page.form as { attachmentDeleted?: string } | null)?.attachmentDeleted ?? null
	);
	const toastId = $derived(deletedId ?? formDeleted);

	const onDelete: SubmitFunction = ({ formData }) => {
		const id = formData.get('attachmentId') as string;
		return async ({ result, update }) => {
			if (result.type === 'success') {
				deletedId = id;
				// Erst schließen, dann neu laden: Eine Navigation während des Neuladens
				// würde dessen Ergebnis verwerfen (das Foto bliebe stehen).
				await close();
				await invalidateAll();
			} else {
				await update();
			}
		};
	};

	const onRestore: SubmitFunction = () => {
		deletedId = null;
		return async ({ update }) => update();
	};

	const tile =
		'relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800';
	const strip = $derived(variant === 'strip');
</script>

<svelte:window onkeydowncapture={onKeydown} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- viewerHref ist bereits aufgelöst -->
<div class={strip ? 'min-w-0 flex-1' : ''}>
	<div class={strip ? 'flex gap-2 overflow-x-auto pb-1' : 'grid grid-cols-3 gap-2.5'}>
		{#each attachments as a, i (a.id)}
			<a
				href={viewerHref(a.id)}
				onclick={(e) => open(e, a.id)}
				data-sveltekit-noscroll
				class={[
					tile,
					strip && 'w-16 shrink-0',
					'block focus-visible:ring-2 focus-visible:ring-teal-600'
				]}
			>
				<img src={src(a.id)} alt={`Foto ${i + 1}`} loading="lazy" class="size-full object-cover" />
				{#if a.keep}
					<span
						class="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-teal-700/90 text-white"
					>
						<Icon name="pin" class="size-3.5" label="Behalten" />
					</span>
				{/if}
			</a>
		{/each}

		{#each pending as p (p.key)}
			<div class={[tile, strip && 'w-16 shrink-0']} aria-busy="true">
				{#if p.url}<img src={p.url} alt="" class="size-full object-cover" />{/if}
				<div class="absolute inset-0 grid place-items-center bg-white/60 dark:bg-slate-900/60">
					<span
						class="size-7 animate-spin rounded-full border-3 border-teal-200 border-t-teal-700"
						role="status"
						aria-label="Wird hochgeladen"
					></span>
				</div>
				<div class="absolute inset-x-2 bottom-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700">
					<div
						class="h-full rounded-full bg-teal-700 transition-[width] dark:bg-teal-500"
						style:width="{Math.round(p.progress * 100)}%"
					></div>
				</div>
			</div>
		{/each}

		{#if canAdd}
			<form
				bind:this={uploadForm}
				method="POST"
				action="?/attachUpload{actionQuery}"
				enctype="multipart/form-data"
				class="contents"
			>
				{#each Object.entries(fields) as [name, value] (name)}
					<input type="hidden" {name} {value} />
				{/each}
				<label
					class={[
						'flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-slate-400 bg-white font-semibold text-teal-700 focus-within:ring-2 focus-within:ring-teal-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-slate-800',
						strip ? 'w-16 shrink-0 text-xs' : 'text-sm',
						pending.length > 0 && 'pointer-events-none opacity-50'
					]}
				>
					<Icon name="camera" class={strip ? 'size-5' : 'size-7'} />
					Foto
					<input
						type="file"
						name="file"
						accept="image/jpeg,image/png,image/webp"
						multiple
						class="sr-only"
						onchange={onPick}
					/>
				</label>
				{#if !mounted}
					<button type="submit" class="col-span-full ui-btn-secondary">Hochladen</button>
				{/if}
			</form>
		{/if}
	</div>

	{#each errors as message (message)}
		<p class="mt-3 ui-alert-error" role="alert">{message}</p>
	{/each}
</div>

{#if current}
	<div
		bind:this={viewer}
		tabindex="-1"
		role="dialog"
		aria-modal="true"
		aria-label="Foto {openIndex + 1} von {attachments.length}"
		class="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white outline-none"
	>
		<div class="flex h-15 shrink-0 items-center justify-between px-4 pt-safe">
			<a
				href={viewerHref(null)}
				onclick={(e) => {
					if (!mounted) return;
					e.preventDefault();
					void close();
				}}
				class="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
			>
				<Icon name="x" class="size-6" label="Schließen" />
			</a>
			<span class="text-sm text-slate-300">{openIndex + 1} / {attachments.length}</span>
			<a
				href={src(current.id)}
				target="_blank"
				rel="noopener"
				class="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"
			>
				<Icon name="externalLink" class="size-5" label="Original öffnen" />
			</a>
		</div>

		<!-- Wischen ist nur Komfort; Pfeile und Tastatur blättern ebenso. -->
		<div
			role="presentation"
			class="relative flex min-h-0 flex-1 items-center justify-center px-2"
			ontouchstart={onTouchStart}
			ontouchend={onTouchEnd}
		>
			<img
				src={src(current.id)}
				alt="Foto {openIndex + 1} von {attachments.length}"
				class="max-h-full max-w-full touch-pinch-zoom object-contain"
			/>
			{#if openIndex > 0}
				<a
					href={viewerHref(attachments[openIndex - 1].id)}
					onclick={(e) => {
						if (!mounted) return;
						e.preventDefault();
						step(-1);
					}}
					class="absolute left-2 grid size-11 place-items-center rounded-full bg-black/40 hover:bg-black/60"
				>
					<Icon name="chevronLeft" class="size-6" label="Vorheriges Foto" />
				</a>
			{/if}
			{#if openIndex < attachments.length - 1}
				<a
					href={viewerHref(attachments[openIndex + 1].id)}
					onclick={(e) => {
						if (!mounted) return;
						e.preventDefault();
						step(1);
					}}
					class="absolute right-2 grid size-11 place-items-center rounded-full bg-black/40 hover:bg-black/60"
				>
					<Icon name="chevronRight" class="size-6" label="Nächstes Foto" />
				</a>
			{/if}
		</div>

		{#if attachments.length > 1}
			<div class="flex justify-center gap-1.5 py-3" aria-hidden="true">
				{#each attachments as a (a.id)}
					<span class={['size-1.5 rounded-full', a.id === current.id ? 'bg-white' : 'bg-slate-600']}
					></span>
				{/each}
			</div>
		{/if}

		<div
			class="space-y-3 border-t border-slate-800 bg-slate-900 px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
		>
			<p class="text-sm text-slate-300">
				{current.createdByName ?? 'Familiengerät'} · {uploadedOn(current.createdAt)}
			</p>
			<p class="text-sm text-slate-400">{deletionText(current)}</p>
			<div class="grid grid-cols-2 gap-2.5">
				<form
					method="POST"
					action="?/attachKeep{actionQuery}&anhang={current.id}"
					use:enhance={() =>
						async ({ update }) =>
							update({ reset: false })}
				>
					<input type="hidden" name="attachmentId" value={current.id} />
					<input type="hidden" name="keep" value={current.keep ? '0' : '1'} />
					<button
						type="submit"
						aria-pressed={current.keep}
						class={[
							'flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border px-4 font-semibold',
							current.keep
								? 'border-teal-600 bg-teal-600 text-white'
								: 'border-slate-600 text-slate-200 hover:bg-white/5'
						]}
					>
						<Icon name="pin" class="size-5" />
						Behalten
					</button>
				</form>
				<form method="POST" action="?/attachDelete{actionQuery}" use:enhance={onDelete}>
					<input type="hidden" name="attachmentId" value={current.id} />
					<button
						type="submit"
						class="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-red-900 px-4 font-semibold text-red-400 hover:bg-red-950/40"
					>
						<Icon name="trash" class="size-5" />
						Löschen
					</button>
				</form>
			</div>
		</div>
	</div>
{/if}
<!-- eslint-enable svelte/no-navigation-without-resolve -->

<Toast
	message={toastId ? 'Foto gelöscht.' : null}
	key={toastId}
	undo={toastId
		? {
				action: `?/attachRestore${actionQuery}`,
				fields: { attachmentId: toastId },
				submit: onRestore
			}
		: undefined}
/>
