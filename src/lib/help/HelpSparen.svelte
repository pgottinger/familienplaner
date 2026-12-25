<script lang="ts">
	let { key }: { key: string } = $props();
</script>

{#if key === 'konto'}
	<p>
		Das Sparkonto eines Kindes bei den Eltern: Jeden Monat wird ein Teil des Taschengelds gespart,
		und das Geld bekommt Zinsen. Alle in der Familie sehen alle Sparkonten; ändern können nur
		Eltern.
	</p>
	<ul>
		<li>Oben wählst du das <strong>Kind</strong>. Kinder sehen zuerst ihr eigenes Konto.</li>
		<li>
			Der Balken unter dem Kontostand zeigt, was <strong>eingezahlt</strong> wurde (teal) und was an
			<strong>Zinsen</strong> dazugekommen ist (gelb).
		</li>
		<li>
			<strong>Als Nächstes</strong> nennt die nächste Zinsgutschrift und die nächste Sparrate. Steht „≈“
			vor dem Betrag, ist der Monat noch nicht vorbei; dann ist es ein ungefährer Wert.
		</li>
		<li>
			<strong>So wächst das Geld</strong> zeigt den Verlauf und zwei Jahre voraus, wenn weiter so
			gespart wird. Unter <strong>Was wäre, wenn …?</strong> probierst du eine andere Sparrate aus; das
			ändert nichts am Sparplan.
		</li>
		<li>
			<strong>Wie entstehen Zinsen?</strong> rechnet die nächsten Zinsen mit den echten Zahlen vor.
		</li>
		<li>
			Im <strong>Kontoauszug</strong> stehen alle Buchungen, die neueste oben, rechts der Kontostand danach.
		</li>
	</ul>
	<h3>Für Eltern</h3>
	<ul>
		<li>
			<strong>＋ Buchung</strong> trägt eine Einzahlung, eine Entnahme oder einen ausgesetzten Monat ein.
		</li>
		<li>
			<strong>Bearbeiten</strong> ändert den Sparplan: Sparrate, Zinssatz und Zinsrhythmus.
			<strong>Sparkonto anlegen</strong>
			erscheint, solange ein Kind noch keins hat; dort wählst du das Kind aus.
		</li>
		<li>
			Der Mülleimer neben einer Buchung löscht sie sofort; mit <strong>Rückgängig</strong> holst du sie
			zurück. Sparraten und Zinsen rechnet die App selbst, sie lassen sich nicht löschen.
		</li>
	</ul>
	<h3>So wird gerechnet</h3>
	<ul>
		<li>Die Sparrate kommt am 1. jedes Monats aufs Konto, außer der Monat ist ausgesetzt.</li>
		<li>
			Zinsen je Monat = Kontostand am Monatsende × Zinssatz ÷ 12, auf Cent gerundet. Sie werden
			gesammelt und am letzten Tag des Zeitraums (Monat, Quartal oder Jahr) gutgeschrieben; danach
			bekommen auch sie Zinsen (Zinseszins).
		</li>
		<li>Die Vorschau rechnet mit dem Sparplan, ohne weitere Ein- und Auszahlungen.</li>
	</ul>
	<p>Am Familiengerät lassen sich die Sparkonten nur ansehen.</p>
{:else if key === 'buchung'}
	<p>Eine Buchung auf dem Sparkonto. Danach geht es zurück zum Konto.</p>
	<ul>
		<li><strong>Einzahlung</strong>: zum Beispiel Geldgeschenke oder Geld aus der Spardose.</li>
		<li>
			<strong>Entnahme</strong>: Geld, das das Kind ausgibt. Mehr als an diesem Tag auf dem Konto
			war, geht nicht.
		</li>
		<li>
			<strong>Sparrate aussetzen</strong>: In dem Monat, in dem das Datum liegt, wird nichts vom
			Taschengeld gespart – bis zu ein Jahr im Voraus. Ausgesetzte Monate stehen auf dem Konto unter
			„Als Nächstes“ und lassen sich dort wieder löschen.
		</li>
		<li>
			<strong>Wofür</strong> erscheint im Kontoauszug; das Kind sieht den Text. Ein- und Auszahlungen
			gehen bis heute, nicht in die Zukunft.
		</li>
	</ul>
{:else if key === 'sparplan'}
	<p>Sparrate, Zinssatz und Zinsrhythmus eines Sparkontos.</p>
	<ul>
		<li>
			Ein Sparplan gilt <strong>ab einem Monat</strong>. Eine Änderung legt eine neue Version an;
			die Monate davor bleiben, wie sie waren. Mit demselben Monat ersetzt du eine Version.
		</li>
		<li>„gilt jetzt“, „künftig“ und „abgelöst“ zeigen, welche Version heute gilt.</li>
		<li>
			<strong>Zinsen gutschreiben</strong>: monatlich, vierteljährlich oder jährlich. Gerechnet wird
			immer gleich, nur der Tag der Gutschrift ändert sich.
		</li>
		<li>Die Zeile unter dem Formular zeigt, wie viel in zwei Jahren auf dem Konto wäre.</li>
		<li>
			<strong>Sparkonto löschen</strong> entfernt den Sparplan und alle Buchungen. Beim Anlegen
			eines neuen Sparkontos wählst du zuerst das <strong>Kind</strong> (nur Kinder ohne Konto);
			<strong>Anlegen</strong> legt es mit dem ersten Sparplan an.
		</li>
	</ul>
{/if}
