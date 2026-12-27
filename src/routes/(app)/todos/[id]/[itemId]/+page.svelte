<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Attachments from '#lib/components/Attachments.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import TodoCheck from '#lib/components/TodoCheck.svelte';
	import TodoPersonPicker from '#lib/components/TodoPersonPicker.svelte';
	import { reopenLock } from '#lib/score/undo.ts';
	import type { PageProps } from './$types';

	// Bewusst ohne live(): ein Neuladen während der Eingabe würde die Felder überschreiben.
	let { data, form }: PageProps = $props();

	const item = $derived(data.item);
	const values = $derived(
		form?.update?.values ?? {
			title: item.title,
			note: item.note,
			dueDate: item.dueDate,
			assigneeIds: item.assignees.map((p) => p.id)
		}
	);
	const errors = $derived(form?.update?.errors ?? {});

	const itemHref = $derived(
		resolve('/(app)/todos/[id]/[itemId]', { id: data.list.id, itemId: item.id })
	);
	const viewerHref = (id: string | null) => (id ? `${itemHref}?anhang=${id}` : itemHref);
	// Von jemand anderem erledigt: nur diese Person und Eltern dürfen wieder öffnen (TM-06).
	const lockedHint = $derived(
		item.done && item.doneById
			? reopenLock({ id: item.doneById, name: item.doneByName ?? '' }, data)
			: null
	);
</script>

<svelte:head>
	<title>{item.title} · Todos · Familienplaner</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	<div>
		<BackLink href={resolve('/(app)/todos/[id]', { id: data.list.id })}>{data.list.name}</BackLink>
		<h2 class="mt-1 text-2xl font-bold">Todo bearbeiten</h2>
	</div>

	<form method="POST" action="?/toggle" use:enhance class="ui-card">
		<input type="hidden" name="id" value={item.id} />
		<input type="hidden" name="done" value={item.done ? '0' : '1'} />
		<button
			type="submit"
			disabled={!!lockedHint}
			class="group flex w-full items-center gap-3 text-left disabled:cursor-not-allowed"
		>
			<span class={lockedHint ? 'opacity-60' : undefined}><TodoCheck checked={item.done} /></span>
			<span class="flex-1">
				<span class="block font-medium">
					{item.done ? 'Erledigt' : 'Offen'}
				</span>
				<span class="block ui-hint">
					{#if lockedHint}
						{lockedHint}
					{:else}
						{item.done
							? `${item.doneByName ? `von ${item.doneByName} · ` : ''}Antippen zum Wiederöffnen`
							: 'Antippen zum Abhaken'}
					{/if}
				</span>
			</span>
		</button>
	</form>
	{#if form && 'toggleError' in form && form.toggleError}
		<p role="alert" class="ui-alert-error">{form.toggleError}</p>
	{/if}

	<!-- Fotos (Issue #67): eigene Karte, weil der Upload eine eigene Form Action ist. -->
	<section class="ui-card" aria-labelledby="anhaenge-titel">
		<h3 id="anhaenge-titel" class="mb-2.5 ui-label">
			Anhänge
			{#if data.attachments.length > 0}
				<span class="font-normal text-slate-500 dark:text-slate-400">
					({data.attachments.length})
				</span>
			{/if}
		</h3>
		<Attachments
			attachments={data.attachments}
			{viewerHref}
			max={data.maxAttachments}
			pendingDeletion={`Wird ${data.retentionDays} Tage nach dem Erledigen gelöscht`}
		/>
	</section>

	<form method="POST" action="?/update" class="space-y-4 ui-card" use:enhance>
		<div>
			<label for="edit-title" class="ui-label">Titel</label>
			<input
				id="edit-title"
				name="title"
				type="text"
				required
				maxlength="200"
				autocomplete="off"
				value={values.title}
				aria-invalid={errors.title ? 'true' : undefined}
				class="ui-input"
			/>
			{#if errors.title}<p class="mt-1 ui-field-error">{errors.title}</p>{/if}
		</div>

		<div>
			<label for="edit-due" class="ui-label">Fällig am</label>
			<input
				id="edit-due"
				name="dueDate"
				type="date"
				value={values.dueDate ?? ''}
				aria-invalid={errors.dueDate ? 'true' : undefined}
				class="ui-input"
			/>
			<p class="mt-1 ui-hint">Leer lassen für „ohne Datum“.</p>
			{#if errors.dueDate}<p class="mt-1 ui-field-error">{errors.dueDate}</p>{/if}
		</div>

		<TodoPersonPicker
			persons={data.persons}
			selected={values.assigneeIds}
			error={errors.assignees}
		/>

		<div>
			<label for="edit-note" class="ui-label">Notiz</label>
			<textarea
				id="edit-note"
				name="note"
				rows="3"
				maxlength="2000"
				value={values.note ?? ''}
				class="ui-input"></textarea>
			{#if errors.note}<p class="mt-1 ui-field-error">{errors.note}</p>{/if}
		</div>

		{#if data.lists.length > 1}
			<div>
				<label for="edit-list" class="ui-label">Liste</label>
				<select id="edit-list" name="listId" class="ui-input">
					{#each data.lists as l (l.id)}
						<option value={l.id} selected={l.id === data.list.id}>{l.name}</option>
					{/each}
				</select>
				{#if form?.update?.listError}
					<p class="mt-1 ui-field-error">{form.update.listError}</p>
				{/if}
			</div>
		{/if}

		<button type="submit" class="ui-btn-primary w-full">Speichern</button>
	</form>

	<!-- Löscht über die Liste: Dort erscheint „Rückgängig“ (bewusst ohne use:enhance). -->
	<form
		method="POST"
		action="{resolve('/(app)/todos/[id]', { id: data.list.id })}?/deleteItem"
		class="space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800"
	>
		<input type="hidden" name="id" value={item.id} />
		<p class="text-sm text-slate-600 dark:text-slate-400">Löscht das Todo mit Notiz und Fotos.</p>
		<button type="submit" class="ui-btn-danger w-full">
			<Icon name="trash" class="size-5" /> Todo löschen
		</button>
	</form>
</div>
