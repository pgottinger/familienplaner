<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { key }: { key: string } = $props();
</script>

{#if key === 'liste'}
	<p>
		Die Einkaufsliste ist für den Laden gemacht: Ein Tipp legt einen Artikel in den Wagen. Sie
		funktioniert auch ohne Verbindung.
	</p>
	<h3>Artikel hinzufügen</h3>
	<ul>
		<li>
			Artikel ins Feld tippen, optional eine Menge, dann Enter oder ＋. Bekannte Artikel werden beim
			Tippen vorgeschlagen. Steht ein Artikel schon auf der Liste, kommt er nicht doppelt dazu.
		</li>
		<li>
			<strong>Vorschläge</strong> sind Stammartikel, die bald wieder gebraucht werden. Antippen
			setzt sie ans Ende der Liste. <strong>Weitere Stammartikel</strong> sind noch nicht fällig, lassen
			sich aber genauso hinzufügen.
		</li>
	</ul>
	<h3>Im Laden</h3>
	<ul>
		<li>
			Artikel antippen = in den Wagen. Unten erscheint kurz <strong>Rückgängig</strong>, falls es
			ein Versehen war.
		</li>
		<li>
			Unter <strong>Im Wagen</strong> stehen die eingepackten Artikel; antippen legt sie zurück auf die
			Liste.
		</li>
		<li>
			<strong>Einkauf abschließen</strong> nimmt alles im Wagen von der Liste. Den bezahlten
			<strong>Betrag</strong> kannst du dabei angeben – er fließt in die Statistik. Wer abschließt, bekommt
			die Punkte für die Familienwertung.
		</li>
	</ul>
	<h3>Ändern, löschen, sortieren</h3>
	<ul>
		<li>
			Der Stift <Icon name="pencil" class="inline size-4" /> ändert Name und Menge direkt in der Zeile.
		</li>
		<li>
			Der Mülleimer <Icon name="trash" class="inline size-4" /> löscht sofort; unten erscheint kurz
			<strong>Rückgängig</strong>.
		</li>
		<li>
			Am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} /> ziehst du Artikel in die Reihenfolge,
			in der du durch den Laden gehst.
		</li>
		<li>
			<strong>Bearbeiten</strong> neben dem Namen zeigt Pfeile zum Sortieren und führt per Antippen zur
			Seite des Eintrags.
		</li>
	</ul>
	<h3>Listen wechseln</h3>
	<p>
		Die Knöpfe unter der Überschrift wechseln zwischen den Listen (die Zahl zeigt offene Artikel).
		<strong>Neue Liste</strong> legt eine weitere an.
	</p>
	<h3>Ohne Verbindung</h3>
	<p>
		Offline kannst du weiter abhaken, hinzufügen und den Einkauf abschließen. Noch nicht übertragene
		Änderungen tragen das Symbol <Icon name="offline" class="inline size-4" />; sie werden
		automatisch übertragen, sobald die Verbindung steht. Listen anlegen und Bearbeiten gehen nur mit
		Verbindung. Vor dem Abmelden überträgt die App offene Änderungen bzw. warnt dich. Was länger als
		14 Tage offline lag, zählt mit dem Datum von vor 14 Tagen.
	</p>
	<p>
		Beim Abschließen zählt, was bei dir im Wagen liegt: Hat jemand anderes inzwischen etwas
		abgehakt, bleibt das in seinem Wagen; hat jemand einen deiner Artikel zurück auf die Liste
		gelegt, bleibt er auf der Liste. War der Einkauf schon auf einem anderen Gerät abgeschlossen,
		zählt er nicht doppelt – dann erscheint ein Hinweis.
	</p>
{:else if key === 'eintrag'}
	<p>Hier änderst du einen Eintrag auf der Einkaufsliste.</p>
	<ul>
		<li>
			<strong>Artikel</strong> und <strong>Menge</strong> ändern, dann <strong>Speichern</strong>.
		</li>
		<li>
			<strong>Als Stammartikel merken</strong> führt zum Artikel im Katalog: Dort legst du fest, dass
			er regelmäßig vorgeschlagen wird.
		</li>
		<li>
			<strong>Von der Liste löschen</strong> entfernt den Eintrag; auf der Liste erscheint kurz
			<strong>Rückgängig</strong>.
		</li>
	</ul>
{:else if key === 'stammartikel'}
	<p>
		Stammartikel sind Dinge, die regelmäßig gebraucht werden – z. B. Milch alle 3 Tage. Kurz bevor
		sie wieder fällig sind, erscheinen sie oben auf der Einkaufsliste als
		<strong>Vorschlag</strong>.
	</p>
	<h3>Stammartikel anlegen</h3>
	<ul>
		<li><strong>Alle … Tage</strong> – wie oft der Artikel ungefähr gebraucht wird.</li>
		<li><strong>Übliche Menge</strong> – wird beim Übernehmen auf die Liste mitgenommen.</li>
		<li>
			<strong>Liste</strong> – in welchem Geschäft du ihn kaufst. Vorgeschlagen wird er nur auf dieser
			Liste (oder auf allen, wenn keine gewählt ist).
		</li>
	</ul>
	<h3>Die Übersicht</h3>
	<ul>
		<li>
			Jeder Stammartikel zeigt, wann er fällig ist und wann er zuletzt gekauft (in den Wagen gelegt)
			wurde.
		</li>
		<li>
			<strong>auf der Liste</strong> bzw. <strong>Vorschlag</strong> zeigt, ob er schon auf einer Liste
			steht oder gerade vorgeschlagen wird.
		</li>
		<li>
			<strong>Weitere Artikel im Katalog</strong> ist alles, was je auf einer Liste stand. Antippen, um
			einen Artikel zum Stammartikel zu machen oder aus dem Katalog zu löschen.
		</li>
	</ul>
{:else if key === 'artikel'}
	<p>
		Ein Artikel aus dem Katalog – also etwas, das schon einmal auf einer Liste stand. Oben steht,
		wann er zuletzt gekauft wurde.
	</p>
	<ul>
		<li>
			<strong>Stammartikel</strong> einschalten, damit er regelmäßig vorgeschlagen wird – dazu
			<strong>Alle … Tage</strong> und die Liste angeben.
		</li>
		<li>Der Name gilt überall, z. B. auch bei der Autovervollständigung.</li>
		<li>
			<strong>Aus dem Katalog löschen</strong>: Der Artikel wird nicht mehr vorgeschlagen; Einträge
			auf Listen bleiben stehen.
		</li>
	</ul>
{:else}
	<p>
		Hier stehen alle Einkaufslisten – am besten eine pro Geschäft (Supermarkt, Drogerie, Markt …).
	</p>
	<ul>
		<li>Eine Liste antippen öffnet sie. Rechts steht, wie viele Artikel offen sind.</li>
		<li>
			Am Griff <Icon name="grip" class="inline size-4" strokeWidth={3} /> änderst du die Reihenfolge der
			Listen.
		</li>
		<li>Unter <strong>Neue Liste</strong> legst du eine weitere Liste an.</li>
		<li>
			<strong>Bearbeiten</strong> neben der Überschrift: Listen umbenennen, mit Pfeilen umsortieren oder
			löschen.
		</li>
		<li>
			<strong>Stammartikel</strong> sind Dinge, die regelmäßig gekauft werden; sie erscheinen auf der
			Liste als Vorschlag, wenn sie wieder fällig sind.
		</li>
	</ul>
	<p>Die Einkaufslisten funktionieren auch ohne Verbindung.</p>
{/if}
