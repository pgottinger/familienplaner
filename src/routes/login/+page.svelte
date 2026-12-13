<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let submitting = $state(false);

	function personHref(id: string | null) {
		const query = [
			id && `person=${encodeURIComponent(id)}`,
			data.redirectTo !== '/' && `redirectTo=${encodeURIComponent(data.redirectTo)}`
		]
			.filter(Boolean)
			.join('&');
		return resolve(query ? `/login?${query}` : '/login');
	}

	function focusOnMount(el: HTMLElement) {
		el.focus();
	}
</script>

<svelte:head>
	<title>Anmelden · Familienplaner</title>
</svelte:head>

<main
	class="flex min-h-dvh items-start justify-center pt-[max(2.5rem,env(safe-area-inset-top))] px-safe pb-10 sm:items-center"
>
	<div class="w-full max-w-md ui-card p-6">
		<h1 class="text-center text-2xl font-bold">Familienplaner</h1>

		{#if !data.selected}
			<p class="mt-1 text-center text-slate-600 dark:text-slate-400">Wer bist du?</p>
			<ul class="mt-6 grid grid-cols-2 gap-3">
				{#each data.persons as p (p.id)}
					<li>
						<a
							href={personHref(p.id)}
							class="flex flex-col items-center gap-2 rounded-xl border border-slate-200 p-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-600 dark:border-slate-700 dark:hover:bg-slate-800"
						>
							<Avatar person={p} size="xl" />
							<span class="text-center font-medium break-words">{p.name}</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			{@const p = data.selected}
			<div class="mt-6 flex flex-col items-center gap-2">
				<Avatar person={p} size="2xl" />
				<p class="text-lg font-medium">Hallo {p.name}!</p>
			</div>

			<form
				method="POST"
				class="mt-6 space-y-4"
				use:enhance={() => {
					submitting = true;
					return async ({ update }) => {
						await update();
						submitting = false;
					};
				}}
			>
				<input type="hidden" name="personId" value={p.id} />
				<input type="hidden" name="redirectTo" value={data.redirectTo} />
				<!-- Benutzername für Passwort-Manager -->
				<input
					type="text"
					name="username"
					value={p.name}
					autocomplete="username"
					class="hidden"
					readonly
					tabindex="-1"
					aria-hidden="true"
				/>
				<div>
					<label for="login-pin" class="ui-label">PIN</label>
					<input
						{@attach focusOnMount}
						id="login-pin"
						name="pin"
						type="password"
						inputmode="numeric"
						pattern={'[0-9]{4,8}'}
						maxlength="8"
						required
						autocomplete="current-password"
						aria-invalid={form?.message ? 'true' : undefined}
						aria-describedby={form?.message ? 'login-error' : undefined}
						class="ui-input text-center text-2xl tracking-[0.5em]"
					/>
				</div>
				{#if form?.message}
					<p id="login-error" role="alert" class="ui-alert-error">
						{form.message}
					</p>
				{/if}
				<button type="submit" disabled={submitting} class="ui-btn-primary w-full">
					{submitting ? 'Anmelden …' : 'Anmelden'}
				</button>
			</form>

			<p class="mt-4 text-center">
				<a href={personHref(null)} class="text-sm ui-link">Andere Person wählen</a>
			</p>
		{/if}

		{#if data.deviceName}
			<p class="mt-6 border-t border-slate-200 pt-4 text-center dark:border-slate-700">
				<a href={resolve('/(app)')} class="text-sm ui-link">
					Zurück zum Familiengerät „{data.deviceName}“
				</a>
			</p>
		{/if}
	</div>
</main>
