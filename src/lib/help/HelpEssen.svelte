<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { key }: { key: string } = $props();
</script>

{#if key === 'tag'}
	<p>Hier legst du fest, was es an einem Tag zu essen gibt.</p>
	<ul>
		<li>
			<strong>Rezept wählen:</strong> unten ein Rezept antippen. Die Suche findet Titel, Zutaten und Tags.
		</li>
		<li>
			<strong>Würfeln</strong>
			<Icon name="dice" class="inline size-4" /> wählt ein zufälliges Rezept für diesen Tag.
		</li>
		<li>
			<strong>Ohne Rezept</strong> trägst du etwas ohne Zutaten ein, z. B. „Reste“ oder „Essen gehen“.
		</li>
		<li>
			<strong>Verschieben auf</strong> legt das Gericht auf einen anderen Tag. Die Gerichte dazwischen
			rücken um einen Tag nach.
		</li>
		<li>
			<strong>Leeren</strong> nimmt das Gericht vom Plan; im Plan erscheint kurz
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{:else if key === 'einkauf'}
	<p>
		Hier kommen die Zutaten der geplanten Gerichte auf die Einkaufslisten. Gleiche Zutaten aus
		mehreren Rezepten werden zusammengezählt.
	</p>
	<ul>
		<li>
			<strong>Von</strong> und <strong>Bis</strong> bestimmen, für welche Tage eingekauft wird –
			oder schnell <strong>7 Tage</strong> bzw. <strong>14 Tage</strong>.
		</li>
		<li>
			Haken = kommt auf die Liste. Zutaten, die <strong>meist im Vorrat</strong> sind (z. B. Salz oder
			ein Esslöffel Öl), sind nicht vorausgewählt.
		</li>
		<li>
			Rechts neben jeder Zutat wählst du die Einkaufsliste (das Geschäft). Die App merkt sich die
			Wahl für das nächste Mal. Zutaten, deren Geschäft noch unbekannt ist, stehen in einer eigenen
			Gruppe.
		</li>
		<li>Der Knopf unten trägt alle gewählten Zutaten auf einmal ein.</li>
		<li>
			<strong>Schon auf den Listen</strong> zeigt, was bereits eingetragen ist. Eine andere Liste wählen
			verschiebt den Eintrag dorthin.
		</li>
	</ul>
{:else if key === 'rezepte'}
	<p>Eure Rezeptsammlung – alphabetisch sortiert.</p>
	<ul>
		<li>Die Suche findet Titel, Zutaten und Tags.</li>
		<li>
			Die Tags darunter filtern die Liste; mehrere gewählte Tags müssen alle passen. Noch einmal
			antippen hebt die Auswahl auf.
		</li>
		<li>
			Daumen <Icon name="thumbUp" class="inline size-4" /> und
			<Icon name="thumbDown" class="inline size-4" /> zeigen, wie viele „gern wieder“ bzw. „nicht wieder“
			gesagt haben; daneben steht, wann es das Gericht zuletzt gab.
		</li>
		<li><strong>Neues Rezept</strong> oben rechts legt ein Rezept an.</li>
	</ul>
{:else if key === 'rezept'}
	<p>Ein Rezept mit Zutaten, Zubereitung und euren Bewertungen.</p>
	<ul>
		<li>
			<strong>Auf den Plan:</strong> Tag wählen und <strong>Planen</strong>. Ein schon geplantes
			Gericht an diesem Tag wird ersetzt.
		</li>
		<li>
			<strong>Wie fandest du es?</strong> – „Gern wieder“, „Geht so“ oder „Nicht wieder“. Noch einmal
			antippen nimmt die Bewertung zurück. Darunter steht, wie die anderen es fanden. Gerichte mit „Nicht
			wieder“ kommen beim Würfeln nicht mehr dran.
		</li>
		<li>
			Am Familiengerät heißt es <strong>Wie war’s?</strong> und zeigt alle Bewertungen. Nach dem Antippen
			wählst du, wer du bist – jede Person bewertet für sich. Dieselbe Bewertung noch einmal nimmt deine
			zurück.
		</li>
		<li>Einen Tag (Schlagwort wie „schnell“) antippen zeigt alle Rezepte damit.</li>
		<li><strong>Bearbeiten</strong> oben rechts ändert oder löscht das Rezept.</li>
	</ul>
{:else if key === 'rezeptformular'}
	<p>Titel, Link, Tags, Zutaten und Zubereitung eines Rezepts.</p>
	<h3>Zutaten</h3>
	<ul>
		<li>
			Eine Zutat pro Zeile, Menge und Einheit vorne: „500 g Hackfleisch“, „2 Zwiebeln, gewürfelt“,
			„1 EL Öl“, „Salz“. Alles nach dem Komma ist eine Notiz.
		</li>
		<li>
			<strong>So werden die Zutaten erkannt</strong> zeigt beim Tippen, was die App verstanden hat.
		</li>
		<li>Die Zutaten kommen später über „Zutaten einkaufen“ auf die Einkaufsliste.</li>
	</ul>
	<h3>Zubereitung und Tags</h3>
	<ul>
		<li>
			Die Zubereitung ist Freitext. Steht jeder Schritt in einer eigenen Zeile (oder sind Schritte
			durch Leerzeilen getrennt), werden sie nummeriert angezeigt.
		</li>
		<li>
			Tags wie „vegetarisch“ oder „schnell“ mit Komma trennen. Mit ihnen lässt sich suchen und der
			Zufall eingrenzen.
		</li>
	</ul>
	<p>
		<strong>Rezept löschen</strong> (beim Bearbeiten ganz unten): Geplante Tage behalten den Namen als
		Text, die Bewertungen werden gelöscht.
	</p>
{:else}
	<p>Der Essensplan zeigt die nächsten 14 Tage – am Handy als Liste, sonst als Wochenraster.</p>
	<h3>Planen</h3>
	<ul>
		<li>
			Einen Tag oder <strong>Gericht wählen</strong> antippen: Dort suchst du ein Rezept aus oder trägst
			etwas ohne Rezept ein („Reste“).
		</li>
		<li>
			<strong>Freie Tage zufällig füllen</strong> verteilt Rezepte auf alle leeren Tage – nach einer
			kurzen Rückfrage, damit es nicht aus Versehen passiert. Der Würfel
			<Icon name="dice" class="inline size-4" /> an einem Tag wählt nur für diesen Tag.
		</li>
		<li>
			Beim Würfeln kommen Gerichte mit „Nicht wieder“ und solche aus den letzten 14 Tagen nicht
			dran. Unter <strong>Zufall eingrenzen</strong> wählst du Tags, die alle passen müssen.
		</li>
		<li>
			Das ✕ nimmt ein Gericht vom Plan; unten erscheint kurz <strong>Rückgängig</strong>.
		</li>
	</ul>
	<h3>Verschieben</h3>
	<p>
		Ein Gericht am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} /> auf einen anderen
		Tag ziehen. Die Gerichte dazwischen rücken um einen Tag weiter (leere Tage eingeschlossen) – getauscht
		wird nicht.
	</p>
	<h3>Bewerten und Einkaufen</h3>
	<ul>
		<li>
			<strong>Wie war gestern?</strong> – oben bewertest du das Gericht vom Vortag mit einem Tipp. Darunter
			steht, wer schon wie bewertet hat. Am Familiengerät wählst du nach dem Tipp, wer du bist; die Frage
			bleibt, bis alle bewertet haben.
		</li>
		<li>
			<strong>Zutaten einkaufen</strong> bringt die Zutaten der geplanten Gerichte auf die Einkaufslisten.
		</li>
		<li>Unter <strong>Rezepte</strong> verwaltest du eure Rezeptsammlung.</li>
	</ul>
{/if}
