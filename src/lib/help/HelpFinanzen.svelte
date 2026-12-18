<script lang="ts">
	let { key }: { key: string } = $props();
</script>

{#if key === 'uebersicht'}
	<p>
		Die Finanzen der Familie an einem Ort: Monatsplan, Konten und Kredite. Der Bereich wird in
		Stufen aufgebaut; die Inhalte kommen mit den nächsten Versionen.
	</p>
	<ul>
		<li>
			<strong>Nur für Eltern:</strong> Kinder sehen weder den Menüpunkt noch die Seiten. Am Familiengerät
			ist der Bereich immer gesperrt, auch nach „Wer bist du?“ und wenn man sich dort persönlich anmeldet.
			Wer Eltern und wer Kind ist, legt ein Admin unter Einstellungen → Personen fest.
		</li>
		<li>
			Die App rechnet nur mit dem, was ihr eintragt. Sie ist <strong>
				keine Steuer-, Anlage- oder Finanzberatung
			</strong>.
		</li>
	</ul>
{/if}
