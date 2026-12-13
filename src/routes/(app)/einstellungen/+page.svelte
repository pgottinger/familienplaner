<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import { THEMES, THEME_LABELS } from '#lib/theme.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const me = $derived(data.person);
	const pinErrors = $derived<Record<string, string>>(form?.pinErrors ?? {});
</script>

<svelte:head>
	<title>Einstellungen · Familienplaner</title>
</svelte:head>

<!-- Seitentitel steht in der Kopfzeile der App-Hülle. -->
<div class="mx-auto max-w-xl space-y-6">
	<section class="flex items-center gap-4 ui-card">
		<Avatar person={me} size="lg" />
		<div class="min-w-0 flex-1">
			<p class="truncate font-semibold">{me.name}</p>
			<p class="ui-hint">{me.isAdmin ? 'Admin' : 'Familienmitglied'}</p>
		</div>
		<form method="POST" action="/logout" use:enhance>
			<button type="submit" class="ui-btn-secondary px-3 py-2 text-sm">Abmelden</button>
		</form>
	</section>

	<a
		href={resolve('/(app)/einstellungen/personen')}
		class="flex items-center justify-between ui-card hover:bg-slate-50 dark:hover:bg-slate-800"
	>
		<span class="font-medium">Personen</span>
		<Icon name="chevronRight" class="size-5 text-slate-400" />
	</a>

	{#if me.isAdmin}
		<a
			href={resolve('/(app)/einstellungen/geraete')}
			class="flex items-center justify-between ui-card hover:bg-slate-50 dark:hover:bg-slate-800"
		>
			<span>
				<span class="block font-medium">Familiengeräte</span>
				<span class="block text-sm text-slate-600 dark:text-slate-400">
					Tablet oder Display im Kioskmodus
				</span>
			</span>
			<Icon name="chevronRight" class="size-5 text-slate-400" />
		</a>
	{/if}

	<section class="ui-card">
		<h2 class="text-lg font-semibold">Darstellung</h2>
		<form method="POST" action="?/setTheme" class="mt-3" use:enhance>
			<div
				role="group"
				aria-label="Darstellung"
				class="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
			>
				{#each THEMES as theme (theme)}
					{@const active = me.theme === theme}
					<button
						type="submit"
						name="theme"
						value={theme}
						aria-pressed={active}
						class={[
							'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
							active
								? 'bg-white text-teal-800 shadow-sm dark:bg-slate-950 dark:text-teal-300'
								: 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
						]}
					>
						{THEME_LABELS[theme]}
					</button>
				{/each}
			</div>
			<p class="mt-2 ui-hint">„System“ folgt der Einstellung des Geräts.</p>
			{#if form?.themeError}<p class="mt-1 ui-field-error">{form.themeError}</p>{/if}
		</form>
	</section>

	<section class="ui-card">
		<h2 class="text-lg font-semibold">PIN ändern</h2>
		<form method="POST" action="?/changePin" class="mt-4 space-y-4" use:enhance>
			<div>
				<label for="old-pin" class="ui-label">Aktuelle PIN</label>
				<input
					id="old-pin"
					name="oldPin"
					type="password"
					inputmode="numeric"
					maxlength="8"
					required
					autocomplete="current-password"
					class="ui-input tracking-widest"
				/>
				{#if pinErrors.oldPin}<p class="mt-1 ui-field-error">{pinErrors.oldPin}</p>{/if}
			</div>
			<div class="grid grid-cols-2 gap-3">
				<div>
					<label for="new-pin" class="ui-label">Neue PIN</label>
					<input
						id="new-pin"
						name="pin"
						type="password"
						inputmode="numeric"
						pattern={'[0-9]{4,8}'}
						minlength="4"
						maxlength="8"
						required
						autocomplete="new-password"
						class="ui-input tracking-widest"
					/>
				</div>
				<div>
					<label for="new-pin-repeat" class="ui-label">Wiederholen</label>
					<input
						id="new-pin-repeat"
						name="pinRepeat"
						type="password"
						inputmode="numeric"
						pattern={'[0-9]{4,8}'}
						minlength="4"
						maxlength="8"
						required
						autocomplete="new-password"
						class="ui-input tracking-widest"
					/>
				</div>
			</div>
			<p class="ui-hint">4–8 Ziffern</p>
			{#if pinErrors.pin}<p class="ui-field-error">{pinErrors.pin}</p>{/if}
			{#if pinErrors.pinRepeat}<p class="ui-field-error">{pinErrors.pinRepeat}</p>{/if}
			<button type="submit" class="ui-btn-primary w-full">PIN ändern</button>
		</form>
	</section>
</div>

<Toast message={form?.pinChanged ? 'PIN geändert. Andere Geräte wurden abgemeldet.' : null} />
