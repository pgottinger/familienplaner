<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { CHORE_POINTS_MAX, CHORE_POINTS_MIN, POINTS } from '#lib/score/points.ts';

	let { key }: { key: string } = $props();
</script>

{#if key === 'aufgabe'}
	<p>
		Eine Wochenaufgabe im Detail: wer gerade dran ist, wer als Nächstes und was zu beachten ist.
	</p>
	<ul>
		<li>
			<strong>Heute</strong> bzw. <strong>Aktuell</strong>: Mit <strong>Erledigt</strong> hakst du
			das laufende Mal ab, <strong>Wieder öffnen</strong> nimmt den Haken zurück. Hat es jemand anderes
			erledigt, können das nur diese Person und Eltern – der Knopf fehlt dann.
		</li>
		<li>
			<strong>Übernehmen</strong> – du machst es diesmal statt der eingeteilten Person (dafür gibt
			es Bonuspunkte). <strong>Abgeben</strong> macht das wieder rückgängig; abgeben können nur, wer übernommen
			hat, und Eltern.
		</li>
		<li>
			<strong>Wer macht es?</strong> zeigt die Einteilung; bei „Reihum“ die Reihenfolge und wer jetzt
			dran ist.
		</li>
		<li>
			<strong>Als Nächstes</strong> listet die kommenden Male. Auch dort lässt sich ein Termin im Voraus
			übernehmen.
		</li>
		<li>Unter dem Namen stehen Häufigkeit, Einteilung und die Punkte je Erledigung.</li>
		<li><strong>Bearbeiten</strong> oben rechts ändert oder löscht die Aufgabe.</li>
	</ul>
{:else if key === 'formular'}
	<p>Name, Häufigkeit, Punkte und Einteilung einer Wochenaufgabe.</p>
	<ul>
		<li><strong>Wie oft?</strong> – täglich, wöchentlich, alle 2 Wochen oder monatlich.</li>
		<li>
			<strong>Punkte</strong> – so viele Punkte gibt es in der Familienwertung, wenn jemand die
			Aufgabe erledigt ({CHORE_POINTS_MIN}–{CHORE_POINTS_MAX}, Standard {POINTS.chore}). Große
			Aufgaben wie „Bad putzen“ bekommen mehr als kleine wie „Spülmaschine ausräumen“. Eine Änderung
			gilt ab dem nächsten Abhaken; schon Erledigtes behält seine Punkte.
		</li>
		<li><strong>Notiz</strong> – jede Zeile wird in der Übersicht ein eigener Punkt.</li>
	</ul>
	<h3>Wer macht es?</h3>
	<ul>
		<li>
			<strong>Reihum</strong> – die Personen wechseln sich ab. Haken = macht mit. Die Reihenfolge
			änderst du am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} />; mit
			<strong>jetzt</strong> markierst du, wer gerade dran ist. <strong>Wechsel</strong> legt fest, wie
			oft die nächste Person drankommt.
		</li>
		<li><strong>Fest</strong> – immer dieselbe Person bzw. dieselben Personen.</li>
		<li>
			<strong>Offen</strong> – niemand ist eingeteilt. In der Wochenansicht kann jede Person die Aufgabe
			übernehmen oder einfach abhaken.
		</li>
	</ul>
	<p>
		<strong>Aufgabe löschen</strong> (beim Bearbeiten ganz unten) entfernt sie samt allem, was schon abgehakt
		wurde.
	</p>
{:else}
	<p>
		Wochenaufgaben sind wiederkehrende Hausarbeiten wie „Müll rausbringen“ oder „Bad putzen“. Die
		Seite zeigt eine Kalenderwoche.
	</p>
	<h3>Woche und Filter</h3>
	<ul>
		<li>
			Mit den Pfeilen neben „KW“ wechselst du die Woche, <strong>Diese Woche</strong> springt zurück.
		</li>
		<li>
			<strong>Alle</strong> / <strong>Meine</strong> – alle Aufgaben oder nur deine (nicht am Familiengerät).
		</li>
		<li><strong>Neue Aufgabe</strong> legt eine Aufgabe an.</li>
	</ul>
	<h3>Abhaken</h3>
	<ul>
		<li>
			<strong>Tägliche Aufgaben</strong> haben einen Kreis je Wochentag mit dem Kürzel der Person, die
			dran ist. Antippen hakt den Tag ab.
		</li>
		<li>
			Bei <strong>wöchentlichen und selteneren</strong> Aufgaben hakst du mit dem Kreis links ab; darunter
			steht, wer dran ist und bis wann.
		</li>
		<li>
			Mit <Icon name="userPlus" class="inline size-4" /> <strong>übernimmst</strong> du eine Aufgabe
			von jemand anderem (gibt Bonuspunkte), mit <Icon name="userMinus" class="inline size-4" />
			gibst du sie wieder ab. Bei „offenen“ Aufgaben ist niemand eingeteilt – wer Zeit hat, übernimmt.
		</li>
		<li>
			Noch einmal antippen öffnet ein erledigtes Mal wieder. Hat es jemand anderes erledigt, geht
			das nur für diese Person und Eltern (der Kreis ist dann blass), damit niemand fremde Punkte
			wegnehmen kann.
		</li>
		<li>Den Namen antippen öffnet die Aufgabe mit Notiz und Einteilung.</li>
	</ul>
	<h3>Reihenfolge</h3>
	<p>
		Am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} /> ziehst du Aufgaben innerhalb ihrer
		Gruppe in die gewünschte Reihenfolge.
	</p>
{/if}
