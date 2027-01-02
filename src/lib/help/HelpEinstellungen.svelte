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
			Unter dem Namen steht die Rolle: <strong>Eltern</strong> oder <strong>Kind</strong>, bei
			Admins zusätzlich <strong>Admin</strong>.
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
		<li>
			<strong>Rolle</strong>: <strong>Eltern</strong> sehen zusätzlich die
			<strong>Finanzen</strong>,
			<strong>Kinder</strong> nicht – weder den Menüpunkt noch die Seiten. Eine Änderung wirkt sofort,
			auch auf Geräten, auf denen die Person schon angemeldet ist. Mindestens eine Person bleibt Eltern.
			Wechsel von Rolle und Admin-Recht werden protokolliert; ansehen lässt sich das Protokoll in einer
			späteren Version unter Finanzen.
		</li>
		<li>
			Die <strong>eigene</strong> Rolle und das eigene Admin-Recht kann nur ein anderer Admin ändern –
			so sperrt sich niemand versehentlich selbst aus.
		</li>
		<li>
			<strong>Admin</strong> – sieht den Menüpunkt <strong>Einstellungen</strong> und darf Personen, Familiengeräte
			und den Google Kalender verwalten. Admin geht nur mit der Rolle Eltern.
		</li>
		<li>
			<strong>Deine PIN zur Bestätigung</strong>: Person anlegen, Rolle oder Admin-Recht ändern, PIN
			zurücksetzen und Person löschen gehen nur mit deiner eigenen PIN. So kann niemand, der dein
			entsperrtes Handy in die Hand bekommt, sich still zum Admin machen. Falsche PINs zählen wie
			bei der Anmeldung: Nach 5 Fehlversuchen bist du 15 Minuten gesperrt. Name, Kürzel und Farbe
			speicherst du ohne PIN.
		</li>
		<li>
			<strong>PIN zurücksetzen</strong> vergibt eine neue PIN, hebt eine Sperre auf und meldet die
			Person auf allen Geräten ab. Deine <strong>eigene</strong> PIN änderst du unter
			<strong>Mein Konto</strong> (mit der bisherigen PIN).
		</li>
		<li>
			Beim Anlegen und Zurücksetzen eine PIN wählen, die die Person <strong>nirgends sonst</strong>
			nutzt (nicht die vom Handy oder von der Bankkarte) – aus einer Kopie der Datenbank ist eine kurze
			PIN in Minuten herauszufinden. Am besten ändert die Person sie danach selbst unter
			<strong>Mein Konto</strong>.
		</li>
		<li>
			<strong>Person löschen</strong> entfernt sie mit allen Anmeldungen. Das lässt sich nicht rückgängig
			machen. Bei den Wochenaufgaben bleibt die Einteilung der anderen: Wer gerade dran ist, bleibt dran.
			War die gelöschte Person dran, übernimmt die nächste in der Reihenfolge. Bleibt bei „Reihum“ nur
			eine Person übrig, ist die Aufgabe danach fest ihre; bleibt niemand, ist sie offen.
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
		<li>
			Einen Namen vergeben, z. B. „Küche“, deine PIN zur Bestätigung eingeben und
			<strong>Als Familiengerät einrichten</strong>.
		</li>
		<li>Du wirst auf dem Tablet abgemeldet; danach läuft es dauerhaft als Familiengerät.</li>
	</ol>
	<p>
		Unter <strong>Eingerichtete Geräte</strong> entfernst du ein Gerät mit dem Mülleimer – es ist dann
		sofort abgemeldet.
	</p>
	<h3>Alle abmelden</h3>
	<p>
		Für den Notfall, z. B. wenn ein Handy verloren ging: <strong>Alle abmelden</strong> (mit deiner
		PIN) entfernt alle Familiengeräte und meldet alle Personen auf allen Geräten ab – nur du bleibst
		auf diesem Gerät angemeldet. Danach die Familiengeräte neu einrichten und unter
		<strong>Personen</strong> prüfen, ob jemand Unbekanntes angelegt wurde.
	</p>
{:else if key === 'kalender'}
	<p>
		Hier bindest du den Google-Familienkalender an. Die App liest und schreibt seine Termine über
		ein Google-Dienstkonto.
	</p>
	<ol>
		<li>
			In der Google Cloud Console ein Dienstkonto anlegen, die Google Calendar API aktivieren und
			einen Schlüssel als <strong>JSON</strong> herunterladen.
		</li>
		<li>
			In Google Kalender den Familienkalender für die E-Mail des Dienstkontos freigeben – mit
			„Änderungen an Terminen vornehmen“.
		</li>
		<li>
			Die <strong>Kalender-ID</strong> steht in Google Kalender unter Einstellungen des Kalenders → „Kalender
			integrieren“.
		</li>
		<li>
			Kalender-ID eintragen, die Schlüsseldatei auswählen und <strong>Speichern</strong>. Danach
			gleicht die App sofort ab; klappt das nicht, steht der Grund oben auf der Seite.
		</li>
	</ol>
	<ul>
		<li>
			Der Schlüssel wird nie wieder angezeigt, nur die E-Mail des Dienstkontos. Um ihn zu ersetzen,
			einfach eine neue Datei auswählen; ohne Datei bleibt der gespeicherte.
		</li>
		<li>
			<strong>Anbindung entfernen</strong> löscht Kalender-ID und Schlüssel aus der App. Im Google Kalender
			selbst bleibt alles erhalten.
		</li>
	</ul>
{:else if key === 'anhaenge'}
	<p>Fotos an Todos und Terminen, z. B. Elternbriefe oder Einladungen.</p>
	<ul>
		<li>
			<strong>Löschen nach (Tage)</strong> – so lange bleiben Fotos nach dem Erledigen des Todos
			bzw. nach dem Ende des Termins. Danach löscht die App sie von selbst (einmal am Tag), außer
			sie sind mit <strong>Behalten</strong> markiert.
		</li>
		<li>
			Warum überhaupt löschen? Die meisten Zettel braucht man nach dem Termin nicht mehr. Fotos von
			Schreiben sind oft persönlich, und Platz auf dem Raspberry Pi und im Backup ist begrenzt.
		</li>
		<li>
			Wird ein Termin in Google Kalender gelöscht oder abgesagt, bleiben seine Fotos noch 7 Tage.
		</li>
		<li>
			Die Fotos liegen nur in der App und in ihrem Backup, nicht in Google. Insgesamt ist Platz für
			etwa 2 GB.
		</li>
	</ul>
{:else if key === 'status'}
	<p>
		Zeigt, ob die App rund läuft – dieselben Punkte wie <code>scripts/status.sh</code> auf dem Pi. Ein
		Häkchen heißt in Ordnung, ein Warndreieck braucht Aufmerksamkeit; daneben steht, was zu tun ist.
	</p>
	<ul>
		<li>
			<strong>App</strong> prüft die App bei jedem Öffnen selbst: seit wann sie läuft, Größe der Datenbank,
			Abgleich mit Google Kalender, Platz der Anhänge und freier Speicherplatz.
		</li>
		<li>
			<strong>Pi</strong> sieht die App nicht selbst (Container, Updates, Alter des Images, Backup,
			automatische Sicherheitsupdates, Zertifikat fürs Heimnetz). Diese Punkte schreibt
			<code>scripts/status.sh</code> bei jedem Lauf mit – täglich um 7 Uhr per Cron oder wenn du es auf
			dem Pi startest. Darüber steht, von wann der Stand ist.
		</li>
		<li>
			Neue Warnungen kommen auch als Nachricht aufs Handy, wenn du unter <strong>Mein Konto</strong>
			Benachrichtigungen einschaltest.
		</li>
		<li>
			<strong>Neu prüfen</strong> aktualisiert die Punkte der App; den Stand vom Pi aktualisiert nur
			ein neuer Lauf von <code>status.sh</code>.
		</li>
	</ul>
{:else if key === 'ueber'}
	<p>Welche Version läuft und wo es mehr über die App gibt.</p>
	<ul>
		<li>
			<strong>Version</strong>, z. B. 1.2.0: Die erste Zahl steigt, wenn ein Update Handarbeit auf
			dem Pi braucht, die zweite bei neuen Funktionen, die dritte bei Korrekturen. In Klammern steht
			der genaue Stand des Codes.
		</li>
		<li><strong>Änderungen</strong> zeigt auf GitHub, was in welcher Version neu ist.</li>
		<li>Ob es ein Update gibt, steht unter <strong>Status</strong>.</li>
	</ul>
{:else if key === 'konto'}
	<p>Deine persönlichen Einstellungen.</p>
	<ul>
		<li>
			<strong>Darstellung</strong> – Hell, Dunkel oder System. „System“ folgt der Einstellung des Geräts.
		</li>
		<li>
			<strong>PIN ändern</strong> – 4 bis 8 Ziffern. Danach wirst du auf allen anderen Geräten abgemeldet.
		</li>
		<li>
			Nimm eine PIN, die du <strong>nirgends sonst</strong> nutzt – nicht die vom Handy, von der Bankkarte
			oder vom Türschloss. Eine kurze PIN schützt die App gut gegen Raten, aber wer an eine Kopie der
			Datenbank kommt, kann sie in Minuten herausfinden.
		</li>
	</ul>
	<h3>Benachrichtigungen</h3>
	<ul>
		<li>
			<strong>Auf diesem Gerät</strong> schaltet Benachrichtigungen für dieses Handy ein; das Handy fragt
			dabei um Erlaubnis. Auf iPhone und iPad geht das nur, wenn die App auf dem Home-Bildschirm liegt
			(Teilen → Zum Home-Bildschirm).
		</li>
		<li>
			<strong>Neue Todos für mich</strong> – wenn dir jemand anderes ein Todo zuweist, nach etwa einer
			Minute. Mehrere Todos kommen als eine Nachricht.
		</li>
		<li>
			<strong>Heute fällige Todos</strong> – einmal am Tag zu deiner Uhrzeit, wenn für dich etwas heute
			fällig oder seit gestern überfällig ist. Todos ohne Zuständige sind nicht dabei.
		</li>
		<li>
			<strong>Betriebswarnungen</strong> (nur Admins) – wenn auf der Statusseite etwas Aufmerksamkeit
			braucht, z. B. ein fehlendes Backup. Nur zwischen 8 und 21 Uhr und einmal je Warnung; bleibt sie
			bestehen, nach einer Woche noch einmal. Ist der Pi oder die App ganz aus, kommt keine Nachricht.
		</li>
		<li>Auswahl und Uhrzeit gelten für alle deine Geräte.</li>
		<li>
			Nachrichten kommen auch ohne Tailscale an. Zum Öffnen des Todos muss das Handy im Heimnetz
			oder mit Tailscale verbunden sein.
		</li>
		<li>
			Die Titel der Todos können auf dem Sperrbildschirm stehen. Wer das nicht möchte, blendet die
			Vorschau in den Einstellungen des Handys aus.
		</li>
		<li>
			Nach dem Abmelden, nach einer PIN-Änderung auf einem anderen Gerät oder wenn du die App 30
			Tage nicht öffnest, kommt nichts mehr. Dann neu anmelden und wieder einschalten.
		</li>
	</ul>
{:else}
	<p>Einstellungen für die ganze Familie – nur für Admins.</p>
	<ul>
		<li>
			<strong>Personen</strong> – wer zur Familie gehört. Personen anlegen, PINs zurücksetzen.
		</li>
		<li><strong>Familiengeräte</strong> – ein Tablet als gemeinsamen Bildschirm einrichten.</li>
		<li>
			<strong>Google Kalender</strong> – Kalender-ID und Schlüssel des Dienstkontos für den Familienkalender.
		</li>
		<li>
			<strong>Status</strong> – läuft alles rund? App, Datenbank, Kalender, Backup und Updates.
		</li>
	</ul>
	<p>
		Darstellung, Benachrichtigungen und PIN ändert jede Person selbst unter <strong>
			Mein Konto
		</strong> (Bild oben rechts).
	</p>
{/if}
