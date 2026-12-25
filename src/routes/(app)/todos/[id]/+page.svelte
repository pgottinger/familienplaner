<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import PhotoPicker from '#lib/components/PhotoPicker.svelte';
	import type { PhotoPickerHandle } from '#lib/attachments/upload.ts';
	import TodoPersonPicker from '#lib/components/TodoPersonPicker.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { live } from '#lib/live.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	live('todos');

	let titleInput: HTMLInputElement | undefined = $state();
	// Bei Fehlern in den Zusatzfeldern diese offen zeigen (auch ohne JavaScript).
	// svelte-ignore state_referenced_locally
	let moreOpen = $state(!!form?.add?.errors && !form.add.errors.title);
	const addErrors = $derived(form?.add?.errors);
	const addValues = $derived(form?.add?.values);
	const deleted = $derived(form && 'deleted' in form ? (form.deleted ?? null) : null);

	// Fotos beim Anlegen (Issue #67): mit JavaScript nach dem Anlegen einzeln hochgeladen.
	let picker: PhotoPickerHandle | undefined = $state();
	let adding = $state(false);
	let uploadErrors = $state<string[]>([]);
	const photoErrors = $derived(
		uploadErrors.length > 0
			? uploadErrors
			: form && 'photoErrors' in form
				? (form.photoErrors ?? [])
				: []
	);

	const listClass = 'ui-list';
	const editHref = (itemId: string) =>
		resolve('/(app)/todos/[id]/[itemId]', { id: data.list.id, itemId });
</script>

<svelte:head>
	<title>{data.list.name} · Todos · Familienplaner</title>
</svelte:head>

<!-- Am Handy eine Spalte (Hinzufügen oben); ab lg Liste links, Hinzufügen rechts. -->
<div
	class="mx-auto flex max-w-xl flex-col gap-6 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8"
>
	<div class="contents lg:col-start-1 lg:row-start-1 lg:block lg:space-y-6">
		<div class="order-1">
			<BackLink href={resolve('/(app)/todos')}>Todos</BackLink>
			<h2 class="mt-1 text-2xl font-bold break-words">{data.list.name}</h2>
		</div>

		<div class="order-3 space-y-6">
			{#if form && 'toggleError' in form && form.toggleError}
				<p role="alert" class="ui-alert-error">{form.toggleError}</p>
			{/if}
			{#if data.open.length > 0}
				<ul class={listClass} aria-label="Offen">
					{#each data.open as item (item.id)}
						<TodoItemRow {item} href={editHref(item.id)} viewer={data} />
					{/each}
				</ul>
			{:else}
				<p class="ui-empty">
					{data.done.length > 0 ? 'Alles erledigt!' : 'Noch keine Todos in dieser Liste.'}
				</p>
			{/if}

			{#if data.done.length > 0}
				<details class="group space-y-3">
					<summary
						class="flex cursor-pointer list-none items-center gap-1 px-1 py-2 ui-section-title [&::-webkit-details-marker]:hidden"
					>
						<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
						Erledigt ({data.done.length})
					</summary>
					<ul class={listClass} aria-label="Erledigt">
						{#each data.done as item (item.id)}
							<TodoItemRow {item} href={editHref(item.id)} viewer={data} />
						{/each}
					</ul>
					<form
						method="POST"
						action="?/clearDone"
						use:enhance={({ cancel }) => {
							if (!confirm(`${data.done.length} erledigte Einträge löschen?`)) cancel();
						}}
					>
						<button type="submit" class="ui-btn-secondary w-full">Erledigte löschen</button>
					</form>
				</details>
			{/if}
		</div>
	</div>
	<form
		method="POST"
		action="?/add"
		class="order-2 space-y-4 ui-card lg:sticky lg:top-[calc(4.5rem+env(safe-area-inset-top))] lg:col-start-2 lg:row-start-1"
		enctype="multipart/form-data"
		use:enhance={() => {
			adding = true;
			uploadErrors = [];
			return async ({ result, update }) => {
				const newId = result.type === 'success' ? result.data?.id : undefined;
				if (typeof newId === 'string' && picker && picker.count() > 0) {
					uploadErrors = await picker.upload(editHref(newId) + '?/attachUpload');
				}
				await update({ reset: result.type === 'success' });
				adding = false;
				if (result.type === 'success') moreOpen = false;
				else if (addErrors && !addErrors.title) moreOpen = true;
				titleInput?.focus();
			};
		}}
	>
		<div>
			<label for="add-title" class="sr-only">Neues Todo</label>
			<div class="flex gap-2">
				<input
					bind:this={titleInput}
					id="add-title"
					name="title"
					type="text"
					required
					maxlength="200"
					autocomplete="off"
					enterkeyhint="done"
					placeholder="Neues Todo …"
					value={addValues?.title ?? ''}
					aria-invalid={addErrors?.title ? 'true' : undefined}
					class="ui-input mt-0 min-w-0 flex-1"
				/>
				<button type="submit" class="ui-btn-primary px-3" aria-label="Hinzufügen" disabled={adding}>
					<Icon name="plus" class="size-6" strokeWidth={2.5} />
				</button>
			</div>
			{#if addErrors?.title}<p class="mt-1 ui-field-error">{addErrors.title}</p>{/if}
		</div>

		<details bind:open={moreOpen} class="group">
			<summary
				class="inline-flex cursor-pointer list-none items-center gap-1 py-1 text-sm ui-link [&::-webkit-details-marker]:hidden"
			>
				<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
				Datum, Zuständige, Notiz, Fotos
			</summary>
			<div class="mt-3 space-y-4">
				<div>
					<label for="add-due" class="ui-label">Fällig am</label>
					<input
						id="add-due"
						name="dueDate"
						type="date"
						value={addValues?.dueDate ?? ''}
						aria-invalid={addErrors?.dueDate ? 'true' : undefined}
						class="ui-input"
					/>
					{#if addErrors?.dueDate}<p class="mt-1 ui-field-error">{addErrors.dueDate}</p>{/if}
				</div>
				<TodoPersonPicker
					persons={data.persons}
					selected={addValues?.assigneeIds ?? []}
					error={addErrors?.assignees}
				/>
				<div>
					<label for="add-note" class="ui-label">Notiz</label>
					<textarea
						id="add-note"
						name="note"
						rows="2"
						maxlength="2000"
						value={addValues?.note ?? ''}
						class="ui-input"></textarea>
					{#if addErrors?.note}<p class="mt-1 ui-field-error">{addErrors.note}</p>{/if}
				</div>
				<PhotoPicker bind:this={picker} id="add-photos" max={data.maxAttachments} />
			</div>
		</details>
		{#each photoErrors as message (message)}
			<p class="ui-alert-error" role="alert">{message}</p>
		{/each}
	</form>
</div>

<Toast
	message={deleted ? `„${deleted.title}“ gelöscht` : null}
	undo={{
		action: '?/restore',
		fields: {
			title: deleted?.title,
			note: deleted?.note,
			dueDate: deleted?.dueDate,
			assignee: deleted?.assigneeIds ?? [],
			position: deleted?.position,
			done: deleted?.done ? '1' : '0',
			attachmentId: deleted?.attachmentIds ?? []
		}
	}}
/>
