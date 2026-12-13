<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import TodoItemRow from '#lib/components/TodoItemRow.svelte';
	import TodoPersonPicker from '#lib/components/TodoPersonPicker.svelte';
	import UndoToast from '#lib/components/UndoToast.svelte';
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

	const listClass =
		'divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900';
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
			{#if data.open.length > 0}
				<ul class={listClass} aria-label="Offen">
					{#each data.open as item (item.id)}
						<TodoItemRow {item} href={editHref(item.id)} />
					{/each}
				</ul>
			{:else}
				<p class="py-4 text-center ui-hint">
					{data.done.length > 0 ? 'Alles erledigt!' : 'Noch keine Todos in dieser Liste.'}
				</p>
			{/if}

			{#if data.done.length > 0}
				<details class="group space-y-3">
					<summary
						class="flex cursor-pointer list-none items-center gap-2 py-2 font-semibold text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden"
					>
						<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
						Erledigt ({data.done.length})
					</summary>
					<ul class={listClass} aria-label="Erledigt">
						{#each data.done as item (item.id)}
							<TodoItemRow {item} href={editHref(item.id)} />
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

			<details class="group border-t border-slate-200 pt-4 dark:border-slate-800">
				<summary
					class="inline-flex cursor-pointer list-none items-center gap-1 py-1 text-sm ui-link [&::-webkit-details-marker]:hidden"
				>
					<Icon name="chevronRight" class="size-4 transition-transform group-open:rotate-90" />
					Liste umbenennen oder löschen
				</summary>
				<div class="mt-3 space-y-4">
					<form
						method="POST"
						action="?/rename"
						class="space-y-3 ui-card"
						use:enhance={() =>
							({ update }) =>
								update({ reset: false })}
					>
						<div>
							<label for="list-name" class="ui-label">Name der Liste</label>
							<input
								id="list-name"
								name="name"
								type="text"
								required
								maxlength="60"
								autocomplete="off"
								value={form?.rename?.name ?? data.list.name}
								aria-invalid={form?.rename?.error ? 'true' : undefined}
								class="ui-input"
							/>
							{#if form?.rename?.error}<p class="mt-1 ui-field-error">{form.rename.error}</p>{/if}
						</div>
						{#if form?.renamed}<p role="status" class="ui-alert-success">Umbenannt.</p>{/if}
						<button type="submit" class="ui-btn-primary w-full">Umbenennen</button>
					</form>

					<form
						method="POST"
						action="?/deleteList"
						class="space-y-3 ui-card"
						use:enhance={({ cancel }) => {
							if (!confirm(`Liste „${data.list.name}“ mit allen Einträgen löschen?`)) cancel();
						}}
					>
						<p class="text-sm text-slate-600 dark:text-slate-400">
							Löscht die Liste mit allen offenen und erledigten Einträgen. Das kann nicht rückgängig
							gemacht werden.
						</p>
						<button type="submit" class="ui-btn-danger w-full">
							<Icon name="trash" class="size-5" /> Liste löschen
						</button>
					</form>
				</div>
			</details>
		</div>
	</div>
	<form
		method="POST"
		action="?/add"
		class="order-2 space-y-4 ui-card lg:sticky lg:top-[calc(4.5rem+env(safe-area-inset-top))] lg:col-start-2 lg:row-start-1"
		use:enhance={() =>
			async ({ result, update }) => {
				await update({ reset: result.type === 'success' });
				if (result.type === 'success') moreOpen = false;
				else if (addErrors && !addErrors.title) moreOpen = true;
				titleInput?.focus();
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
				<button type="submit" class="ui-btn-primary px-3" aria-label="Hinzufügen">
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
				Datum, Zuständige, Notiz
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
			</div>
		</details>
	</form>
</div>

<UndoToast
	message={deleted ? `„${deleted.title}“ gelöscht` : null}
	action="?/restore"
	fields={{
		title: deleted?.title,
		note: deleted?.note,
		dueDate: deleted?.dueDate,
		assignee: deleted?.assigneeIds ?? [],
		position: deleted?.position,
		done: deleted?.done ? '1' : '0'
	}}
/>
