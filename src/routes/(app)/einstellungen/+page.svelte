<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/icons.ts';
	import { DEMO_BLOCKED_MESSAGE } from '#lib/demo.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const entries = $derived<
		{ href: string; icon: IconName; title: string; detail: string; warn?: boolean }[]
	>([
		{
			href: resolve('/(app)/einstellungen/personen'),
			icon: 'users',
			title: 'Personen',
			detail: data.personCount === 1 ? '1 Person' : `${data.personCount} Personen`
		},
		{
			href: resolve('/(app)/einstellungen/geraete'),
			icon: 'tablet',
			title: 'Familiengeräte',
			detail: data.demo
				? DEMO_BLOCKED_MESSAGE
				: data.deviceCount === 0
					? 'Tablet oder Display im Kioskmodus'
					: data.deviceCount === 1
						? '1 Gerät eingerichtet'
						: `${data.deviceCount} Geräte eingerichtet`
		},
		{
			href: resolve('/(app)/einstellungen/kalender'),
			icon: 'calendar',
			title: 'Google Kalender',
			detail: data.demo
				? DEMO_BLOCKED_MESSAGE
				: !data.calendar.configured
					? 'Nicht eingerichtet'
					: data.calendar.failing
						? 'Eingerichtet – letzter Abgleich fehlgeschlagen'
						: 'Eingerichtet',
			warn: data.calendar.configured && data.calendar.failing
		},
		{
			href: resolve('/(app)/einstellungen/anhaenge'),
			icon: 'paperclip',
			title: 'Anhänge',
			detail: `${data.attachments.count === 1 ? '1 Foto' : `${data.attachments.count} Fotos`} · löschen nach ${data.attachments.retentionDays} Tagen`
		},
		{
			href: resolve('/(app)/einstellungen/status'),
			icon: 'activity',
			title: 'Status',
			detail: data.demo
				? DEMO_BLOCKED_MESSAGE
				: data.statusWarnings === 0
					? 'Alles in Ordnung'
					: data.statusWarnings === 1
						? '1 Punkt braucht Aufmerksamkeit'
						: `${data.statusWarnings} Punkte brauchen Aufmerksamkeit`,
			warn: data.statusWarnings > 0
		},
		{
			href: resolve('/(app)/einstellungen/ueber'),
			icon: 'info',
			title: 'Über die App',
			detail: `Version ${data.version}`
		}
	]);
</script>

<!-- Seitentitel „Einstellungen“ steht in der Kopfzeile der App-Hülle. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -- Links oben mit resolve() gebaut -->
<div class="mx-auto max-w-xl">
	<ul class="ui-list">
		{#each entries as entry (entry.href)}
			<li>
				<a
					href={entry.href}
					class="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800"
				>
					<Icon name={entry.icon} class="size-6 shrink-0 text-teal-700 dark:text-teal-300" />
					<span class="min-w-0 flex-1">
						<span class="block font-medium">{entry.title}</span>
						<span
							class={[
								'block text-sm',
								entry.warn
									? 'text-amber-700 dark:text-amber-400'
									: 'text-slate-600 dark:text-slate-400'
							]}
						>
							{entry.detail}
						</span>
					</span>
					<Icon name="chevronRight" class="size-5 text-slate-400" />
				</a>
			</li>
		{/each}
	</ul>
</div>
