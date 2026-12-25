<!-- Bestätigung einer kritischen Admin-Aktion mit der eigenen PIN (TM-03, #95). Feld
     `adminPin`; geprüft wird wie bei der Anmeldung (Fehlversuche zählen zur Sperre).
     Eingabe wie bei der Freigabe der Finanzen (E-3). -->
<script lang="ts">
	let {
		idPrefix,
		error = undefined
	}: {
		idPrefix: string;
		/** Fehlermeldung zur PIN (falsch, gesperrt, leer). */
		error?: string;
	} = $props();
</script>

<div>
	<label for="{idPrefix}-admin-pin" class="ui-label">Deine PIN zur Bestätigung</label>
	<input
		id="{idPrefix}-admin-pin"
		name="adminPin"
		type="password"
		inputmode="numeric"
		pattern={'[0-9]{4,8}'}
		maxlength="8"
		required
		autocomplete="current-password"
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${idPrefix}-admin-pin-error` : undefined}
		class="ui-input tracking-widest"
	/>
	{#if error}
		<p id="{idPrefix}-admin-pin-error" role="alert" class="mt-1 ui-field-error">{error}</p>
	{/if}
</div>
