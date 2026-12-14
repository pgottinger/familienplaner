<script lang="ts">
	let { key }: { key: string } = $props();
</script>

{#if key === 'personen'}
	<p>Alle Personen der Familie. Jede meldet sich mit ihrem Namen und einer eigenen PIN an.</p>
	<ul>
		<li>
			Admins können Personen antippen, um sie zu bearbeiten, und mit <strong>Neue Person</strong>
			weitere anlegen.
		</li>
		<li>
			<strong>gesperrt</strong> heißt: zu viele falsche PINs. Ein Admin hebt die Sperre auf, indem er
			die PIN zurücksetzt.
		</li>
	</ul>
{:else if key === 'person'}
	<p>Name, Kürzel und Farbe einer Person – so erscheint sie überall in der App.</p>
	<ul>
		<li>
			<strong>Kürzel</strong> (1–3 Zeichen) steht in Avataren und im Kalender. Es dient auch als Präfix
			für Termine in Google Kalender („A: Zahnarzt“).
		</li>
		<li><strong>Farbe</strong> kennzeichnet die Person in Kalender und Listen.</li>
		<li>
			<strong>Google-E-Mail</strong> (optional): Termine, zu denen die Person in Google Kalender eingeladen
			ist, stehen dann bei ihr.
		</li>
		<li><strong>Admin</strong> – darf Personen und Familiengeräte verwalten.</li>
		<li>
			<strong>PIN zurücksetzen</strong> vergibt eine neue PIN, hebt eine Sperre auf und meldet die Person
			auf allen Geräten ab.
		</li>
		<li>
			<strong>Person löschen</strong> entfernt sie mit allen Anmeldungen. Das lässt sich nicht rückgängig
			machen.
		</li>
	</ul>
{:else if key === 'geraete'}
	<p>
		Ein Familiengerät ist ein zentrales Tablet oder Display, z. B. in der Küche. Es zeigt die App im
		Kioskmodus: das Menü nur als Symbole am unteren Rand, der ganze Platz für den Inhalt.
	</p>
	<ul>
		<li>
			Niemand ist darauf angemeldet. Wer etwas abhakt oder übernimmt, tippt vorher kurz auf sein
			Bild.
		</li>
		<li>Einstellungen und Personenverwaltung sind am Gerät gesperrt.</li>
	</ul>
	<h3>Einrichten</h3>
	<ol>
		<li>Diese Seite auf dem Tablet selbst öffnen (als Admin angemeldet).</li>
		<li>Einen Namen vergeben, z. B. „Küche“, und <strong>Als Familiengerät einrichten</strong>.</li>
		<li>Du wirst auf dem Tablet abgemeldet; danach läuft es dauerhaft als Familiengerät.</li>
	</ol>
	<p>
		Unter <strong>Eingerichtete Geräte</strong> entfernst du ein Gerät mit dem Mülleimer – es ist dann
		sofort abgemeldet.
	</p>
{:else}
	<p>Deine persönlichen Einstellungen.</p>
	<ul>
		<li>
			<strong>Personen</strong> – wer zur Familie gehört. Admins legen hier Personen an und setzen PINs
			zurück.
		</li>
		<li>
			<strong>Familiengeräte</strong> (nur für Admins) – ein Tablet als gemeinsamen Bildschirm einrichten.
		</li>
		<li>
			<strong>Darstellung</strong> – Hell, Dunkel oder System. „System“ folgt der Einstellung des Geräts.
		</li>
		<li>
			<strong>PIN ändern</strong> – 4 bis 8 Ziffern. Danach wirst du auf allen anderen Geräten abgemeldet.
		</li>
	</ul>
{/if}
