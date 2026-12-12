<!-- Formular zum Anlegen und Bearbeiten eines Rezepts (ohne JavaScript nutzbar). -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import TagInput from './TagInput.svelte';
	import { formatQuantity, parseIngredients } from '#lib/meals/ingredients.ts';

	interface Props {
		values: {
			title: string;
			sourceUrl: string;
			ingredients: string;
			instructions: string;
			tags: string;
		};
		errors?: Partial<Record<keyof Props['values'], string>>;
		allTags: string[];
		submitLabel: string;
		/** Form-Action, z. B. "?/save"; ohne Angabe die Standard-Action. */
		action?: string;
	}

	let { values, errors, allTags, submitLabel, action }: Props = $props();

	// Vorschau, wie die Zutaten erkannt werden (nur mit JavaScript).
	// svelte-ignore state_referenced_locally
	let ingredientsText = $state(values.ingredients);
	const preview = $derived(parseIngredients(ingredientsText));
	let mounted = $state(false);
	onMount(() => {
		mounted = true;
	});
	let saving = $state(false);
	const ingredientsPlaceholder = '500 g Hackfleisch\n2 Zwiebeln\n1 Dose Tomaten';
</script>

<form
	method="POST"
	{action}
	class="space-y-5"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update({ reset: false });
			saving = false;
		};
	}}
>
	<div class="space-y-4 ui-card">
		<div>
			<label for="title" class="ui-label">Titel</label>
			<input
				id="title"
				name="title"
				value={values.title}
				required
				maxlength="100"
				autocomplete="off"
				placeholder="z. B. Lasagne"
				class="ui-input"
			/>
			{#if errors?.title}<p class="mt-1 ui-field-error">{errors.title}</p>{/if}
		</div>
		<div>
			<label for="sourceUrl" class="ui-label">
				Link zum Rezept <span class="font-normal text-slate-500">(optional)</span>
			</label>
			<input
				id="sourceUrl"
				name="sourceUrl"
				value={values.sourceUrl}
				inputmode="url"
				maxlength="500"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				placeholder="https://…"
				class="ui-input"
			/>
			{#if errors?.sourceUrl}<p class="mt-1 ui-field-error">{errors.sourceUrl}</p>{/if}
		</div>
		<TagInput id="tags" name="tags" value={values.tags} {allTags} error={errors?.tags} />
	</div>

	<div class="space-y-2 ui-card">
		<label for="ingredients" class="text-lg font-semibold">Zutaten</label>
		<p class="ui-hint">
			Eine Zutat pro Zeile, Menge vorne: „500 g Hackfleisch“, „2 Zwiebeln, gewürfelt“, „1 EL Öl“,
			„Salz“. Die Zutaten landen später mit einem Klick auf der Einkaufsliste.
		</p>
		<textarea
			id="ingredients"
			name="ingredients"
			bind:value={ingredientsText}
			rows="8"
			autocapitalize="sentences"
			placeholder={ingredientsPlaceholder}
			class="ui-input font-mono text-sm leading-6"></textarea>
		{#if errors?.ingredients}<p class="ui-field-error">{errors.ingredients}</p>{/if}
		{#if mounted && preview.length > 0}
			<details class="text-sm">
				<summary class="cursor-pointer ui-hint">So werden die Zutaten erkannt</summary>
				<table class="mt-2 w-full">
					<tbody>
						{#each preview as i, idx (idx)}
							<tr class="border-t border-slate-100 dark:border-slate-800">
								<td class="w-24 py-1 pr-3 text-right whitespace-nowrap tabular-nums">
									{formatQuantity(i.amount, i.unit) || '–'}
								</td>
								<td class="py-1">
									<span class="font-medium">{i.name}</span>
									{#if i.note}<span class="text-slate-500 dark:text-slate-400">
											, {i.note}
										</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</details>
		{/if}
	</div>

	<div class="space-y-2 ui-card">
		<label for="instructions" class="text-lg font-semibold">Zubereitung</label>
		<p class="ui-hint">
			Freitext. Steht jeder Schritt in einer eigenen Zeile oder sind Schritte durch Leerzeilen
			getrennt, werden sie nummeriert angezeigt.
		</p>
		<textarea
			id="instructions"
			name="instructions"
			rows="10"
			value={values.instructions}
			class="ui-input text-base leading-6"></textarea>
		{#if errors?.instructions}<p class="ui-field-error">{errors.instructions}</p>{/if}
	</div>

	<button type="submit" class="ui-btn-primary w-full" disabled={saving}>{submitLabel}</button>
</form>
