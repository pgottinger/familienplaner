<!-- Felder „PIN“ + „Wiederholen“ (Namen `pin`, `pinRepeat`). -->
<script lang="ts">
	let {
		errors = {},
		idPrefix = 'pin',
		label = 'PIN'
	}: {
		errors?: Partial<Record<'pin' | 'pinRepeat', string>>;
		idPrefix?: string;
		label?: string;
	} = $props();
</script>

<div>
	<div class="grid grid-cols-2 gap-3">
		<div>
			<label for="{idPrefix}-pin" class="ui-label">{label}</label>
			<input
				id="{idPrefix}-pin"
				name="pin"
				type="password"
				inputmode="numeric"
				pattern={'[0-9]{4,8}'}
				minlength="4"
				maxlength="8"
				required
				autocomplete="new-password"
				aria-invalid={errors.pin ? 'true' : undefined}
				class="ui-input tracking-widest"
			/>
		</div>
		<div>
			<label for="{idPrefix}-pin-repeat" class="ui-label"> Wiederholen </label>
			<input
				id="{idPrefix}-pin-repeat"
				name="pinRepeat"
				type="password"
				inputmode="numeric"
				pattern={'[0-9]{4,8}'}
				minlength="4"
				maxlength="8"
				required
				autocomplete="new-password"
				aria-invalid={errors.pinRepeat ? 'true' : undefined}
				class="ui-input tracking-widest"
			/>
		</div>
	</div>
	<p class="mt-1 ui-hint">4–8 Ziffern, keine anderswo genutzte PIN (Handy, Bankkarte)</p>
	{#if errors.pin}<p class="mt-1 ui-field-error">{errors.pin}</p>{/if}
	{#if errors.pinRepeat}<p class="mt-1 ui-field-error">{errors.pinRepeat}</p>{/if}
</div>
