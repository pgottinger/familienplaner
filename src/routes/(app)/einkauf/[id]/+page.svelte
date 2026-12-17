<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { applyAction, deserialize, enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import ShoppingCheckRow from '#lib/components/ShoppingCheckRow.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import DragHandle from '#lib/components/DragHandle.svelte';
	import { DRAGGING_CLASS, Sortable } from '#lib/sortable.svelte.ts';
	import ShoppingListChips from '#lib/components/ShoppingListChips.svelte';
	import ShoppingSuggestions from '#lib/components/ShoppingSuggestions.svelte';
	import ShoppingSyncStatus from '#lib/components/ShoppingSyncStatus.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import {
		metaSet,
		PAGES_CACHE,
		snapshotGet,
		snapshotPut,
		type ListSnapshot
	} from '#lib/shopping/offline-db.ts';
	import { enqueue, offline, startOfflineSync, syncNow } from '#lib/shopping/offline.svelte.ts';
	import { applyOutbox, newId, type SyncOp, type ViewItem } from '#lib/shopping/ops.ts';
	import { parseAmount } from '#lib/shopping/amount.ts';
	import { takeActorCookie, writeActorCookie } from '#lib/kiosk.ts';
	import { cleanText, LIMITS, nameKey, splitQuantity } from '#lib/shopping/text.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	live('shopping');

	// --- Offline-Stand ---------------------------------------------------------
	// Grundlage ist der Server-Stand (`data`). Offline – z. B. beim Kaltstart aus dem
	// Seiten-Cache des Service Workers – kann der in IndexedDB gespeicherte Stand
	// neuer sein; dann gilt er. Darüber liegen die noch nicht übertragenen Änderungen.
	type ListState = Pick<
		typeof data,
		'list' | 'items' | 'suggestions' | 'otherRecurring' | 'articleNames' | 'lists'
	>;
	const serverState: ListState = $derived({
		list: data.list,
		items: data.items,
		suggestions: data.suggestions,
		otherRecurring: data.otherRecurring,
		articleNames: data.articleNames,
		lists: data.lists
	});
	let stored = $state<ListSnapshot<ListState> | null>(null);
	const base = $derived(
		stored && stored.listId === data.list.id && stored.loadedAt > data.loadedAt
			? stored.state
			: serverState
	);

	$effect(() => startOfflineSync());

	// Je Liste: gespeicherten Stand laden, als „zuletzt benutzt“ merken und die Seite
	// für den Kaltstart offline im Service Worker speichern lassen.
	$effect(() => {
		const id = data.list.id;
		stored = null;
		snapshotGet<ListState>(id)
			.then((s) => {
				if (s && data.list.id === id) stored = s;
			})
			.catch(() => {});
		metaSet('lastListId', id).catch(() => {});
		if (navigator.onLine && 'serviceWorker' in navigator) {
			const path = location.pathname;
			void caches
				.match(path, { cacheName: PAGES_CACHE })
				.then(async (hit) => {
					if (hit) return;
					const reg = await navigator.serviceWorker.ready;
					reg.active?.postMessage({ type: 'cache-list-page', path });
				})
				.catch(() => {});
		}
	});

	// Jeden neuen Server-Stand für offline speichern (älterer wird ignoriert).
	$effect(() => {
		const snapshot: ListSnapshot<ListState> = {
			listId: data.list.id,
			name: data.list.name,
			loadedAt: data.loadedAt,
			state: JSON.parse(JSON.stringify(serverState)) as ListState
		};
		snapshotPut(snapshot).catch(() => {});
	});

	const listOps = $derived(offline.ops.filter((o) => o.listId === data.list.id));
	const items: ViewItem[] = $derived(applyOutbox(base.items, listOps, data.list.id));
	const openItems = $derived(items.filter((i) => i.checkedAt === null));
	// Zuletzt abgehakt zuerst – so lässt sich ein Fehltipp schnell zurücknehmen.
	const cartItems = $derived(
		items.filter((i) => i.checkedAt !== null).sort((a, b) => b.checkedAt! - a.checkedAt!)
	);

	// Vorschläge ohne Artikel, die gerade (lokal) auf die Liste gekommen sind.
	const openKeys = $derived(new Set(openItems.map((i) => nameKey(i.name))));
	const pendingArticles = $derived(
		new Set(listOps.flatMap((o) => (o.type === 'suggest' ? [o.articleId] : [])))
	);
	const visible = (s: { id: string; name: string }) =>
		!pendingArticles.has(s.id) && !openKeys.has(nameKey(s.name));
	const suggestions = $derived(base.suggestions.filter(visible));
	const otherRecurring = $derived(base.otherRecurring.filter(visible));

	/** Katalognamen nach Schlüssel – für Mengen-Erkennung und Schreibweise wie online. */
	const articleByKey = $derived(new Map(base.articleNames.map((n) => [nameKey(n), n])));

	/** Bearbeiten, Sortieren und Löschen brauchen den Server. */
	const canEdit = $derived(offline.online);
	const useOutbox = $derived(!offline.storageUnavailable);
	/** Abschließen geht offline über die Warteschlange (Issue #62). */
	const canFinish = $derived(canEdit || useOutbox);

	let nameInput: HTMLInputElement | undefined = $state();
	let addError = $state<string | null>(null);
	let addNotice = $state<string | null>(null);
	let onlineOnlyHint = $state<string | null>(null);

	// --- Aktionen --------------------------------------------------------------
	// Mit JS laufen Abhaken, Hinzufügen und Vorschläge über die Warteschlange
	// (sofort sichtbar, auch ohne Netz). Ohne JS bleiben es normale Form Actions.

	const formValue = (fd: FormData, key: string) => {
		const v = fd.get(key);
		return typeof v === 'string' ? v : '';
	};

	type AfterSubmit = Exclude<Awaited<ReturnType<SubmitFunction>>, void>;
	/** Fallback, wenn IndexedDB nicht nutzbar ist: normal an den Server, Formular behalten. */
	const keepForm: AfterSubmit = async ({ update }) => {
		await update({ reset: false });
	};

	/**
	 * Hängt eine Operation an die Warteschlange. Scheitert IndexedDB (z. B. Speicher voll,
	 * Safari hat aufgeräumt), geht genau diese Aktion stattdessen als Form Action an den
	 * Server – das Formular ist da schon abgebrochen (Issue #105). Alle weiteren Aktionen
	 * laufen dann direkt über die Form Actions (`useOutbox` ist aus).
	 */
	function enqueueOrPost(
		op: SyncOp,
		action: URL,
		formData: FormData,
		beforePost?: () => void
	): void {
		enqueue(op).catch(async () => {
			offline.storageUnavailable = true;
			beforePost?.();
			await postAction(action, formData);
		});
	}

	/** Form Action senden wie `use:enhance` mit Standard-Verhalten (Daten neu laden). */
	async function postAction(action: URL, formData: FormData): Promise<void> {
		try {
			const response = await fetch(action, {
				method: 'POST',
				headers: {
					accept: 'application/json',
					'content-type': 'application/x-www-form-urlencoded',
					'x-sveltekit-action': 'true'
				},
				cache: 'no-store',
				body: new URLSearchParams(formData as unknown as Record<string, string>)
			});
			const result = deserialize(await response.text());
			if (result.type === 'success') await invalidateAll();
			await applyAction(result);
		} catch {
			offline.problem = 'Die Änderung konnte nicht gespeichert werden – bitte noch einmal.';
		}
	}

	function toggle(item: ViewItem): SubmitFunction {
		return ({ action, formData, cancel }) => {
			if (!useOutbox) return keepForm;
			cancel();
			const checked = item.checkedAt === null;
			// Hinweisleiste „… im Wagen – Rückgängig“ (bei langen Listen ist der Wagen nicht im Bild).
			if (checked) showChecked(item);
			else if (lastChecked?.id === item.id) lastChecked = null;
			enqueueOrPost(
				{
					id: newId(),
					type: 'check',
					listId: data.list.id,
					itemId: item.id,
					checked,
					at: Date.now()
				},
				action,
				formData
			);
		};
	}

	// Leiste unten: zuletzt abgehakt (nur mit JavaScript) oder gelöscht (Ergebnis der Action).
	let lastChecked = $state<{ id: string; name: string; n: number } | null>(null);
	let checkCount = 0;
	/** Ergebnis, dessen „gelöscht“-Leiste schon von einem späteren Haken abgelöst wurde. */
	let dismissedForm = $state<unknown>(null);
	function showChecked(item: ViewItem) {
		lastChecked = { id: item.id, name: item.name, n: ++checkCount };
		dismissedForm = form;
	}

	/** „Rückgängig“ nach dem Abhaken: wieder auf die Liste (offline über die Warteschlange). */
	const uncheckSubmit: SubmitFunction = ({ action, formData, cancel }) => {
		const id = formValue(formData, 'id');
		lastChecked = null;
		if (!useOutbox) return keepForm;
		cancel();
		enqueueOrPost(
			{
				id: newId(),
				type: 'check',
				listId: data.list.id,
				itemId: id,
				checked: false,
				at: Date.now()
			},
			action,
			formData
		);
	};

	const suggestSubmit: SubmitFunction = ({ action, formData, cancel }) => {
		if (!useOutbox) return keepForm;
		cancel();
		const articleId = formValue(formData, 'articleId');
		const s = [...base.suggestions, ...base.otherRecurring].find((x) => x.id === articleId);
		if (!s) return;
		enqueueOrPost(
			{
				id: newId(),
				type: 'suggest',
				listId: data.list.id,
				itemId: newId(),
				articleId,
				name: s.name,
				quantity: s.quantity,
				at: Date.now()
			},
			action,
			formData
		);
	};

	const addSubmit: SubmitFunction = ({ action, formData, formElement, cancel }) => {
		if (!useOutbox) {
			return async ({ update }) => {
				await update({ reset: true });
				await tick();
				nameInput?.focus();
			};
		}
		cancel();
		addError = null;
		addNotice = null;
		let name = cleanText(formValue(formData, 'name'));
		let quantity: string | null = cleanText(formValue(formData, 'quantity')) || null;
		if (!name) return void (addError = 'Bitte einen Namen eingeben.');
		if ([...name].length > LIMITS.name) {
			return void (addError = `Der Name darf höchstens ${LIMITS.name} Zeichen haben.`);
		}
		if (quantity && [...quantity].length > LIMITS.quantity) {
			return void (addError = `Die Menge darf höchstens ${LIMITS.quantity} Zeichen haben.`);
		}
		// Wie auf dem Server: Menge nur abtrennen, wenn keine angegeben ist und der
		// ganze Text kein bekannter Artikel ist; Schreibweise aus dem Katalog.
		if (!quantity && !articleByKey.has(nameKey(name))) ({ name, quantity } = splitQuantity(name));
		name = articleByKey.get(nameKey(name)) ?? name;

		formElement.reset();
		void tick().then(() => nameInput?.focus());
		if (openKeys.has(nameKey(name))) {
			addNotice = `„${name}“ steht schon auf der Liste.`;
			return;
		}
		enqueueOrPost(
			{
				id: newId(),
				type: 'add',
				listId: data.list.id,
				itemId: newId(),
				name,
				quantity,
				at: Date.now()
			},
			action,
			formData
		);
	};

	/**
	 * Für Aktionen, die nur online gehen: vorher die Warteschlange übertragen
	 * (z. B. damit „Einkauf abschließen“ alle Haken kennt).
	 */
	async function ensureSynced(cancel: () => void): Promise<boolean> {
		onlineOnlyHint = null;
		if (!offline.online || !(await syncNow())) {
			cancel();
			// Server erreichbar, aber Änderungen warten noch (z. B. vorübergehender Serverfehler).
			onlineOnlyHint = offline.online
				? 'Noch nicht alle Änderungen übertragen – bitte gleich noch einmal.'
				: 'Ohne Verbindung nicht möglich – bitte später noch einmal.';
			return false;
		}
		return true;
	}

	const onlineOnly: SubmitFunction = async ({ cancel }) => {
		if (await ensureSynced(cancel)) return keepForm;
	};

	// --- Artikel ändern, löschen, sortieren (nur online) ----------------------

	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});

	/** Ändern, Löschen und Ziehen gehen nur online und nicht für noch nicht übertragene Einträge. */
	const editable = (item: ViewItem) => canEdit && !item.pending;

	/** Eintrag, der gerade direkt in der Liste bearbeitet wird. */
	let editingId = $state<string | null>(null);
	let editError = $state<string | null>(null);

	function cancelOnEscape(event: KeyboardEvent) {
		if (event.key === 'Escape') editingId = null;
	}

	function startEdit(item: ViewItem) {
		editingId = item.id;
		editError = null;
	}

	const updateSubmit: SubmitFunction = async ({ cancel }) => {
		if (!(await ensureSynced(cancel))) return;
		return async ({ result, update }) => {
			await update({ reset: false });
			if (result.type === 'success') {
				editingId = null;
				editError = null;
			} else if (result.type === 'failure') {
				const errors = (result.data?.update as { errors?: Record<string, string> } | undefined)
					?.errors;
				editError = errors ? Object.values(errors).join(' ') : 'Speichern fehlgeschlagen.';
			}
		};
	};

	// Ziehen und Ablegen (gemeinsames Verhalten aller Listen, siehe #lib/sortable.svelte.ts).
	let reorderForm: HTMLFormElement | undefined = $state();
	let reorderId = $state('');
	let reorderBefore = $state('');
	const sorter = new Sortable({
		canDrag: (id) => {
			const item = openItems.find((i) => i.id === id);
			return !!item && editable(item);
		},
		onSave: (id, order) => {
			reorderId = id;
			reorderBefore = order[order.indexOf(id) + 1] ?? '';
			// Erst nach dem Aktualisieren der versteckten Felder abschicken.
			void tick().then(() => reorderForm?.requestSubmit());
		}
	});
	const shownOpen = $derived(sorter.order(openItems, (i) => i.id));
	const openIds = $derived(shownOpen.map((i) => i.id));

	const reorderSubmit: SubmitFunction = async ({ cancel }) => {
		if (!(await ensureSynced(cancel))) {
			sorter.settled();
			return;
		}
		return async ({ update }) => {
			await update({ reset: false });
			sorter.settled();
		};
	};

	// „Gelöscht – Rückgängig“ (auch nach Löschen auf der Eintragsseite, die hierher sendet).
	const deleted = $derived(
		form && form !== dismissedForm && 'deleted' in form ? (form.deleted ?? null) : null
	);

	const deleteSubmit: SubmitFunction = async (input) => {
		lastChecked = null;
		return onlineOnly(input);
	};

	const restoreSubmit: SubmitFunction = async ({ cancel }) => {
		if (await ensureSynced(cancel)) return keepForm;
	};

	// --- Einkauf abschließen (auch offline, Issue #62) -------------------------

	/** Fehler beim Betrag aus der Prüfung im Browser (sonst aus der Form Action). */
	let finishLocalError = $state<{ amount: string; error: string } | null>(null);
	const finishError = $derived(
		finishLocalError ?? (form && 'finish' in form ? (form.finish ?? null) : null)
	);

	/**
	 * Mit JavaScript über die Warteschlange: nimmt genau die Artikel, die jetzt im Wagen
	 * zu sehen sind – auch ohne Verbindung. Am Familiengerät hat `KioskShell` vorher
	 * „Wer bist du?“ gefragt; die Person geht mit der Operation mit.
	 */
	const finishSubmit: SubmitFunction = async ({ action, formData, formElement, cancel }) => {
		// Auswahl am Familiengerät gilt nur für diese eine Änderung.
		const personId = useOutbox ? takeActorCookie() : null;
		finishLocalError = null;
		const raw = formValue(formData, 'amount');
		const amountCents = parseAmount(raw);
		if (amountCents === undefined) {
			cancel();
			finishLocalError = { amount: raw, error: 'Bitte einen Betrag wie 42,50 angeben.' };
			return;
		}
		const itemIds = cartItems.map((i) => i.id);
		if (!confirm(`${itemIds.length} Artikel aus dem Wagen von der Liste nehmen?`)) {
			cancel();
			return;
		}
		// „… im Wagen – Rückgängig“ passt nicht mehr: der Artikel ist von der Liste.
		lastChecked = null;
		if (!useOutbox) {
			if (await ensureSynced(cancel)) return keepForm;
			return;
		}
		cancel();
		formElement.reset();
		enqueueOrPost(
			{
				id: newId(),
				type: 'finish',
				listId: data.list.id,
				itemIds,
				amountCents,
				personId,
				at: Date.now()
			},
			action,
			formData,
			// Am Familiengerät braucht die Form Action die Auswahl „Wer bist du?“ wieder als Cookie.
			() => personId && writeActorCookie(personId)
		);
	};
</script>

<svelte:head>
	<title>{base.list.name} · Familienplaner</title>
</svelte:head>

<datalist id="article-names">
	{#each base.articleNames as name (name)}
		<option value={name}></option>
	{/each}
</datalist>

<!--
	Am Handy eine Spalte: Kopf, Hinzufügen, Vorschläge, Liste, Wagen (Reihenfolge per `order`,
	die Gruppen-Wrapper sind dort `contents`). Ab lg: Liste und Wagen links, Hinzufügen und
	Vorschläge rechts in einer Seitenleiste.
-->
<div
	class="mx-auto flex max-w-xl flex-col gap-4 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8"
>
	<div class="contents lg:block lg:space-y-4">
		<div class="order-1 space-y-4">
			<BackLink href={resolve('/(app)/einkauf')}>Einkauf</BackLink>
			<div class="flex items-center justify-between gap-3">
				<h2 class="min-w-0 truncate text-2xl font-bold">{base.list.name}</h2>
				{#if mounted && !data.editing}
					<!-- Mit JavaScript: Ziehen, Bearbeiten und Löschen direkt in der Liste. -->
				{:else if !canEdit}
					<span
						class="shrink-0 cursor-not-allowed px-3 py-2 text-sm font-semibold text-slate-400 dark:text-slate-600"
						title="Offline nicht möglich"
					>
						Bearbeiten
					</span>
				{:else}
					<a
						href={data.editing
							? resolve('/(app)/einkauf/[id]', { id: data.list.id })
							: resolve('/(app)/einkauf/[id]?bearbeiten', { id: data.list.id })}
						class={[
							'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold',
							data.editing
								? 'bg-teal-700 text-white dark:bg-teal-600'
								: 'text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950'
						]}
					>
						{data.editing ? 'Fertig' : 'Bearbeiten'}
					</a>
				{/if}
			</div>

			<ShoppingListChips
				lists={base.lists}
				activeId={data.list.id}
				creating={data.creatingList && canEdit}
				offline={!canEdit}
			/>

			<ShoppingSyncStatus pending={listOps.length} />
			{#if onlineOnlyHint}
				<p role="alert" class="ui-alert-warning">{onlineOnlyHint}</p>
			{/if}

			{#if data.creatingList && canEdit}
				<form
					method="POST"
					action="?neu&/createList"
					class="space-y-2 ui-card"
					use:enhance={() =>
						({ update }) =>
							update({ reset: false })}
				>
					<label for="new-list" class="ui-label">Neue Liste</label>
					<input
						{@attach (el: HTMLInputElement) => el.focus()}
						id="new-list"
						name="name"
						placeholder="z. B. Rewe, dm, Wochenmarkt"
						value={form?.createList?.values.name ?? ''}
						required
						maxlength="50"
						autocomplete="off"
						enterkeyhint="done"
						class="ui-input"
					/>
					{#if form?.createList?.errors.name}
						<p class="ui-field-error">{form.createList.errors.name}</p>
					{/if}
					<div class="flex gap-2 pt-1">
						<a
							href={resolve('/(app)/einkauf/[id]', { id: data.list.id })}
							class="ui-btn-secondary flex-1"
						>
							Abbrechen
						</a>
						<button type="submit" class="ui-btn-primary flex-1">Anlegen</button>
					</div>
				</form>
			{/if}
		</div>

		<section aria-label="Noch zu kaufen" class="order-4">
			<form
				bind:this={reorderForm}
				method="POST"
				action="?/reorder"
				class="hidden"
				use:enhance={reorderSubmit}
			>
				<input type="hidden" name="id" value={reorderId} />
				<input type="hidden" name="beforeId" value={reorderBefore} />
			</form>
			{#if openItems.length > 0}
				<ul class="ui-list">
					{#each data.editing ? openItems : shownOpen as item, i (item.id)}
						<li
							{...sorter.item(item.id)}
							animate:flip={{ duration: sorter.flipDuration }}
							class={['relative', sorter.isDragging(item.id) && DRAGGING_CLASS]}
						>
							{#if data.editing && canEdit}
								<div class="flex min-h-14 items-center gap-1 pr-1">
									<a
										href={resolve('/(app)/einkauf/[id]/eintrag/[itemId]', {
											id: data.list.id,
											itemId: item.id
										})}
										class="flex min-w-0 flex-1 items-center gap-2 self-stretch py-2 pl-4"
									>
										<Icon name="pencil" class="size-4 shrink-0 text-slate-400" />
										<span class="min-w-0 flex-1 truncate">{item.name}</span>
										{#if item.quantity}
											<span class="shrink-0 text-sm text-slate-500 dark:text-slate-400">
												{item.quantity}
											</span>
										{/if}
									</a>
									<form method="POST" action="?bearbeiten&/move" use:enhance={onlineOnly}>
										<input type="hidden" name="id" value={item.id} />
										<input type="hidden" name="dir" value="up" />
										<button
											type="submit"
											disabled={i === 0}
											class="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
											aria-label="{item.name} nach oben"
										>
											<Icon name="chevronUp" class="size-6" />
										</button>
									</form>
									<form method="POST" action="?bearbeiten&/move" use:enhance={onlineOnly}>
										<input type="hidden" name="id" value={item.id} />
										<input type="hidden" name="dir" value="down" />
										<button
											type="submit"
											disabled={i === openItems.length - 1}
											class="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"
											aria-label="{item.name} nach unten"
										>
											<Icon name="chevronDown" class="size-6" />
										</button>
									</form>
									<form method="POST" action="?bearbeiten&/delete" use:enhance={onlineOnly}>
										<input type="hidden" name="id" value={item.id} />
										<button
											type="submit"
											class="flex size-11 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
											aria-label="{item.name} löschen"
										>
											<Icon name="trash" class="size-5" />
										</button>
									</form>
								</div>
							{:else if editingId === item.id}
								<!-- Direkt in der Zeile bearbeiten: Enter speichert, Esc bricht ab. -->
								<form
									method="POST"
									action="?/update"
									class="flex min-h-14 items-center gap-1.5 py-2 pr-2 pl-3"
									use:enhance={updateSubmit}
								>
									<input type="hidden" name="id" value={item.id} />
									<input
										{@attach (el: HTMLInputElement) => el.select()}
										name="name"
										value={item.name}
										list="article-names"
										required
										maxlength="100"
										autocomplete="off"
										enterkeyhint="done"
										aria-label="Artikel"
										onkeydown={cancelOnEscape}
										class="ui-input mt-0 min-w-0 flex-1 py-2"
									/>
									<input
										name="quantity"
										value={item.quantity ?? ''}
										maxlength="30"
										autocomplete="off"
										enterkeyhint="done"
										placeholder="Menge"
										aria-label="Menge"
										onkeydown={cancelOnEscape}
										class="ui-input mt-0 w-20 shrink-0 py-2"
									/>
									<button
										type="submit"
										aria-label="Speichern"
										class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
									>
										<Icon name="check" class="size-5" strokeWidth={2.5} />
									</button>
									<button
										type="button"
										aria-label="Abbrechen"
										onclick={() => (editingId = null)}
										class="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
									>
										<Icon name="x" class="size-5" />
									</button>
								</form>
								{#if editError}<p class="px-4 pb-2 ui-field-error">{editError}</p>{/if}
							{:else}
								<div class="flex items-stretch">
									{#if mounted}
										<DragHandle
											{sorter}
											id={item.id}
											ids={openIds}
											label={item.name}
											disabledTitle="Offline nicht möglich"
											class="pl-1"
										/>
									{/if}
									<form
										method="POST"
										action="?/check"
										class="min-w-0 flex-1"
										use:enhance={toggle(item)}
									>
										<input type="hidden" name="id" value={item.id} />
										<input type="hidden" name="checked" value="1" />
										<ShoppingCheckRow
											name={item.name}
											quantity={item.quantity}
											checked={false}
											pending={item.pending && !offline.online}
											tight={mounted}
										/>
									</form>
									{#if mounted}
										<button
											type="button"
											onclick={() => startEdit(item)}
											disabled={!editable(item)}
											aria-label="„{item.name}“ bearbeiten"
											title={canEdit ? 'Bearbeiten' : 'Offline nicht möglich'}
											class="flex w-10 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-teal-700 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-teal-300"
										>
											<Icon name="pencil" class="size-5" />
										</button>
									{:else}
										<a
											href={resolve('/(app)/einkauf/[id]/eintrag/[itemId]', {
												id: data.list.id,
												itemId: item.id
											})}
											aria-label="„{item.name}“ bearbeiten"
											class="flex w-10 shrink-0 items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
										>
											<Icon name="pencil" class="size-5" />
										</a>
									{/if}
									<form method="POST" action="?/delete" class="flex" use:enhance={deleteSubmit}>
										<input type="hidden" name="id" value={item.id} />
										<button
											type="submit"
											disabled={mounted && !editable(item)}
											aria-label="„{item.name}“ löschen"
											title={canEdit ? 'Von der Liste nehmen' : 'Offline nicht möglich'}
											class="flex w-11 shrink-0 items-center justify-center pr-1 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-400"
										>
											<Icon name="trash" class="size-5" />
										</button>
									</form>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="ui-empty">
					{cartItems.length > 0 ? 'Alles im Wagen.' : 'Die Liste ist leer.'}
				</p>
			{/if}
		</section>

		<div class="order-5 space-y-4">
			{#if cartItems.length > 0}
				<!-- Wie „Erledigt“ bei Todos, startet aber offen (im Laden braucht man den Wagen). -->
				<details open class="group space-y-2 pt-2">
					<summary
						class="flex cursor-pointer list-none items-center gap-1 px-1 py-2 ui-section-title [&::-webkit-details-marker]:hidden"
					>
						<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
						Im Wagen ({cartItems.length})
					</summary>
					<ul
						class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/50"
					>
						{#each cartItems as item (item.id)}
							<li>
								<form method="POST" action="?/check" use:enhance={toggle(item)}>
									<input type="hidden" name="id" value={item.id} />
									<input type="hidden" name="checked" value="0" />
									<ShoppingCheckRow
										name={item.name}
										quantity={item.quantity}
										checked={true}
										pending={item.pending && !offline.online}
									/>
								</form>
							</li>
						{/each}
					</ul>
					<!-- Betrag optional (Issue #30); leer lassen geht immer. -->
					<form
						method="POST"
						action="?/finish"
						use:enhance={finishSubmit}
						class="flex items-end gap-2"
					>
						<div class="w-28 shrink-0">
							<label for="finish-amount" class="ui-label">Betrag</label>
							<div class="relative">
								<input
									id="finish-amount"
									name="amount"
									type="text"
									inputmode="decimal"
									autocomplete="off"
									placeholder="optional"
									value={finishError?.amount ?? ''}
									aria-invalid={finishError ? 'true' : undefined}
									aria-describedby={finishError ? 'finish-amount-error' : undefined}
									disabled={!canFinish}
									class="ui-input pr-7 text-right tabular-nums"
								/>
								<span
									class="pointer-events-none absolute top-1/2 right-3 mt-0.5 -translate-y-1/2 text-slate-500 dark:text-slate-400"
								>
									€
								</span>
							</div>
						</div>
						<button
							type="submit"
							disabled={!canFinish}
							title={canFinish ? undefined : 'Offline nicht möglich'}
							class="ui-btn-secondary min-w-0 flex-1"
						>
							<Icon name="check" class="size-5" />
							Einkauf abschließen
						</button>
					</form>
					{#if finishError}
						<p id="finish-amount-error" class="px-1 ui-field-error">{finishError.error}</p>
					{/if}
				</details>
			{/if}
		</div>
	</div>

	<aside
		class="contents lg:sticky lg:top-[calc(4.5rem+env(safe-area-inset-top))] lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:gap-4 lg:overflow-y-auto lg:p-px"
	>
		<div class="order-3 space-y-4 empty:hidden lg:order-2">
			{#if !data.editing && suggestions.length > 0}
				<ShoppingSuggestions
					id="vorschlaege"
					title="Vorschläge"
					items={suggestions}
					submit={suggestSubmit}
				/>
			{/if}
			{#if !data.editing && otherRecurring.length > 0}
				<ShoppingSuggestions
					id="weitere-stammartikel"
					title="Weitere Stammartikel"
					items={otherRecurring}
					submit={suggestSubmit}
				/>
			{/if}
		</div>

		<div class="order-2 space-y-2 lg:order-1 lg:ui-card">
			<h3 class="hidden font-semibold lg:block">Artikel hinzufügen</h3>
			<form
				id="neu"
				method="POST"
				action={data.editing ? '?bearbeiten&/add' : '?/add'}
				class="flex items-start gap-2"
				use:enhance={addSubmit}
			>
				<div class="min-w-0 flex-1">
					<label for="add-name" class="sr-only">Artikel</label>
					<input
						bind:this={nameInput}
						id="add-name"
						name="name"
						list="article-names"
						placeholder="Artikel hinzufügen"
						value={form?.add?.values.name ?? ''}
						required
						maxlength="100"
						autocomplete="off"
						autocapitalize="sentences"
						enterkeyhint="done"
						class="ui-input mt-0"
					/>
				</div>
				<div class="w-20 shrink-0">
					<label for="add-quantity" class="sr-only">Menge (optional)</label>
					<input
						id="add-quantity"
						name="quantity"
						placeholder="Menge"
						value={form?.add?.values.quantity ?? ''}
						maxlength="30"
						autocomplete="off"
						enterkeyhint="done"
						class="ui-input mt-0"
					/>
				</div>
				<button
					type="submit"
					class="ui-btn-primary size-[2.875rem] shrink-0 p-0"
					aria-label="Hinzufügen"
				>
					<Icon name="plus" class="size-6" strokeWidth={2.5} />
				</button>
			</form>
			{#if addError}<p class="ui-field-error">{addError}</p>{/if}
			{#if addNotice}<p role="status" class="ui-hint">{addNotice}</p>{/if}
			{#if form?.add?.errors}
				{#each Object.values(form.add.errors) as message (message)}
					<p class="ui-field-error">{message}</p>
				{/each}
			{/if}
			{#if form?.added?.duplicate}
				<p role="status" class="ui-hint">„{form.added.name}“ steht schon auf der Liste.</p>
			{/if}
		</div>
	</aside>

	<div class="order-6 space-y-4 lg:col-start-1">
		<p class="flex flex-wrap gap-x-4 gap-y-2 pt-2 text-sm">
			<a href={resolve('/(app)/einkauf/stammartikel')} class="ui-link">Stammartikel</a>
			<a href={resolve('/(app)/einkauf?bearbeiten')} class="ui-link">Listen verwalten</a>
		</p>
	</div>
</div>

{#if lastChecked}
	<Toast
		message="„{lastChecked.name}“ im Wagen"
		key={lastChecked.n}
		undo={{
			action: '?/check',
			fields: { id: lastChecked.id, checked: '0' },
			submit: uncheckSubmit
		}}
	/>
{:else}
	<Toast
		message={deleted ? `„${deleted.name}“ gelöscht` : null}
		undo={{
			action: '?/restore',
			fields: {
				name: deleted?.name,
				quantity: deleted?.quantity,
				beforeId: deleted?.beforeId
			},
			submit: restoreSubmit
		}}
	/>
{/if}
