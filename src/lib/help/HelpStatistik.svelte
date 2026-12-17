<script lang="ts">
	import { POINTS } from '#lib/score/points.ts';

	let { key }: { key: string } = $props();

	const rules = [
		{ label: 'Wochenaufgabe erledigt', points: 'je Aufgabe' },
		{ label: '… vorher übernommen (Bonus)', points: `+${POINTS.takenOver}` },
		{ label: 'Einkauf abgeschlossen', points: `${POINTS.shopping}` },
		{ label: 'Todo erledigt', points: `${POINTS.todo}` },
		{ label: 'Gericht bewertet', points: `${POINTS.rating}` }
	];
</script>

{#snippet period()}
	<p>
		Oben wählst du den Zeitraum: <strong>30 Tage</strong>, <strong>3 Monate</strong>,
		<strong>1 Jahr</strong> oder <strong>Gesamt</strong>. Die Wahl bleibt beim Wechsel zwischen den
		Tabs erhalten.
	</p>
{/snippet}

{#if key === 'einkauf'}
	<p>Wie oft, was und wo eingekauft wird – und was es gekostet hat.</p>
	{@render period()}
	<ul>
		<li>
			Gezählt wird beim Tipp auf <strong>Einkauf abschließen</strong>. Ein Einkauf = alle Käufe
			einer Liste an einem Tag.
		</li>
		<li>
			<strong>Ausgaben</strong> stammen aus dem Betrag, den man beim Abschließen angeben kann. Darunter
			steht, bei wie vielen Einkäufen ein Betrag eingetragen wurde.
		</li>
		<li>
			<strong>Einkaufshäufigkeit</strong> zeigt die Einkäufe pro Woche bzw. Monat,
			<strong>Am meisten gekauft</strong> die häufigsten Artikel und wie oft sie im Schnitt gekauft werden.
		</li>
		<li>
			<strong>Nach Geschäft</strong> und <strong>Wer kauft ein</strong> teilen die Einkäufe auf.
		</li>
	</ul>
{:else if key === 'todos'}
	<p>Wie viele Todos erledigt werden, von wem und wie pünktlich.</p>
	{@render period()}
	<ul>
		<li>Gezählt wird beim Abhaken – auch wenn Erledigtes später gelöscht wird.</li>
		<li>
			<strong>Pünktlich erledigt</strong>: Anteil der Todos mit Datum, die spätestens am
			Fälligkeitstag abgehakt wurden.
		</li>
		<li><strong>Jetzt offen</strong> zählt alle offenen Todos, darunter die überfälligen.</li>
		<li>
			<strong>Am längsten offen</strong> listet Todos, die schon lange auf Erledigung warten.
		</li>
	</ul>
{:else if key === 'aufgaben'}
	<p>Wie zuverlässig die Wochenaufgaben erledigt werden.</p>
	{@render period()}
	<ul>
		<li>
			<strong>Erledigt</strong>: Anteil der fälligen Male, die abgehakt wurden. Fällig sind alle
			vergangenen Male; das laufende zählt erst, wenn es erledigt ist.
		</li>
		<li><strong>Übernommen</strong>: wie oft jemand für eine andere Person eingesprungen ist.</li>
		<li><strong>Liegen geblieben</strong>: fällige Male ohne Haken.</li>
		<li>
			<strong>Je Aufgabe</strong> zeigt die am seltensten erledigten Aufgaben zuerst und wer sie gemacht
			hat.
		</li>
	</ul>
{:else if key === 'essen'}
	<p>Was gekocht wurde, wie es ankam und was mal wieder dran wäre.</p>
	{@render period()}
	<ul>
		<li>Gezählt werden die Tage im Essensplan bis heute.</li>
		<li>
			<strong>Mal wieder kochen?</strong> – Gerichte, die gern gegessen wurden, aber lange nicht auf dem
			Plan standen.
		</li>
		<li>
			<strong>Nach Tag</strong> zeigt, wie oft Gerichte mit einem Tag (z. B. „vegetarisch“) geplant waren.
		</li>
		<li>
			<strong>Wer bewertet wie</strong> zählt alle Bewertungen, unabhängig vom Zeitraum.
		</li>
	</ul>
{:else}
	<p>
		Die Familienwertung ist ein kleiner Wettbewerb: Wer im Haushalt mithilft, sammelt Punkte. Eine
		Wertungswoche läuft von Montag bis Sonntag – wer am Sonntagabend vorne liegt, holt den Pokal.
	</p>
	<h3>So gibt es Punkte</h3>
	<table class="w-full">
		<tbody>
			{#each rules as r (r.label)}
				<tr class="border-b border-slate-200 last:border-0 dark:border-slate-700">
					<td class="py-1.5">{r.label}</td>
					<td class="py-1.5 text-right font-semibold tabular-nums">{r.points}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<ul>
		<li>
			Wie viele Punkte eine Wochenaufgabe bringt, steht bei der Aufgabe (Standard {POINTS.chore}).
			Große Aufgaben bekommen mehr – einstellbar beim Bearbeiten der Aufgabe.
		</li>
		<li>Wer zurücknimmt (Haken weg), verliert die Punkte wieder.</li>
		<li>Einkaufen zählt für die Person, die den Einkauf abschließt.</li>
		<li>Bei Gleichstand gibt es mehrere Sieger.</li>
	</ul>
	<h3>Die Seite</h3>
	<ul>
		<li><strong>Diese Woche</strong> – die aktuelle Rangliste mit Punkten je Bereich.</li>
		<li><strong>Zuletzt erledigt</strong> – was diese Woche wer geschafft hat.</li>
		<li><strong>Titel der Woche</strong> – wer in einem Bereich vorne liegt.</li>
		<li><strong>Vergangene Wochen</strong> – die Sieger und wie viele Pokale jede Person hat.</li>
	</ul>
	<p>Die Tabs oben führen zu den Statistiken für Einkauf, Todos, Aufgaben und Essen.</p>
{/if}
