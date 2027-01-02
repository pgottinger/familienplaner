# Familienplaner – Einrichtung Schritt für Schritt

Diese Anleitung beschreibt alles, was außerhalb des Codes eingerichtet werden muss, damit der Familienplaner auf dem Raspberry Pi läuft und von allen Familienhandys erreichbar ist. Hintergrund und Entscheidungen stehen in [umsetzungsplan.md](umsetzungsplan.md).

## Übersicht

| Schritt | Was | Wo | Benötigt ab |
| --- | --- | --- | --- |
| 1 | Pi prüfen und vorbereiten | Raspberry Pi | Phase 0 |
| 2 | Tailscale einrichten, inkl. Zugriffsregeln | Tailscale-Konsole, Pi, Handys | Phase 0 |
| 3 | Zugriff auf das GitHub-Repository vom Pi | GitHub, Pi | Phase 0 |
| 4 | App auf dem Pi starten | Pi | Phase 0 |
| 5 | App über Tailscale mit HTTPS freigeben | Pi | Phase 0 |
| 5a | Zugriff im Heimnetz ohne Tailscale (optional), Alternative WireGuard der FRITZ!Box (5a.5), nur bekannte Geräte (5a.6) | Pi-hole, Pi, FRITZ!Box | Phase 1 |
| 6 | App auf den Handys installieren (PWA) | Handys | Phase 0 |
| 7 | Backups und SD-Karten-Schutz | Pi, NAS/Cloud | Phase 1 |
| 8 | Google Kalender anbinden | Google Cloud, Google Kalender | Phase 2 |
| 9 | Claude-API-Schlüssel für Essensvorschläge | Claude Console | Phase 6 |
| 10 | Updates einspielen | Pi | laufend |

---

## 1. Pi prüfen und vorbereiten

Ausgangslage: Raspberry Pi 5 mit SD-Karte, Docker läuft bereits, außerdem Home Assistant (Host-Netzwerk, Port 8123), Pi-hole (53, 8080), Portainer (8000, 9443), evcc (7070) und entry-page (80).

Docker-Befehle stehen in dieser Anleitung mit `sudo`: Der eigene Nutzer ist bewusst nicht in der Gruppe `docker`, denn wer Docker steuern darf, hat praktisch root-Rechte (siehe [Sicherheitskonzept](sicherheit.md#4-sicherheit-im-betrieb)). Die Skripte `scripts/update.sh`, `scripts/status.sh` und `scripts/lan-cert.sh` startet man ohne `sudo`; sie rufen nur die Docker-Befehle selbst mit `sudo` auf.

```bash
# System aktuell halten
sudo apt update && sudo apt full-upgrade -y

# Sicherheitsupdates künftig automatisch einspielen
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades   # „Ja“ wählen

# sqlite3 für Sicherungen und Status (scripts/update.sh, scripts/status.sh, Backup)
sudo apt install -y sqlite3

# Docker Compose v2 vorhanden?
sudo docker compose version

# Git-Version: das Repository nutzt SHA-256, dafür ist Git >= 2.29 nötig
git --version

# Port 3000 muss frei sein (geprüft am 10.12.2026: frei)
sudo ss -tlnp | grep ':3000\b' || echo "Port 3000 frei"
```

Fehlt `git`: `sudo apt install -y git`.

## 2. Tailscale einrichten

### 2.1 Tailnet anlegen

1. Auf [tailscale.com](https://tailscale.com) mit einem Konto anmelden (Google, Apple, Microsoft oder GitHub). Dieses Konto ist der Besitzer des Tailnets.
2. In der Admin-Konsole unter **DNS**:
   - **MagicDNS** aktivieren.
   - **HTTPS Certificates** aktivieren. Ohne diese Einstellung kann `tailscale serve` kein HTTPS anbieten, und die App lässt sich nicht als PWA installieren.
3. Unter **DNS** den Tailnet-Namen notieren (Form `<name>.ts.net`). Er wird Teil der App-Adresse.

### 2.2 Tailscale auf dem Pi

```bash
curl -fsSL https://tailscale.com/install.sh | sh

# --accept-dns=false: Pi-hole läuft auf diesem Pi, Tailscale soll dessen DNS nicht überschreiben
sudo tailscale up --accept-dns=false
```

Der Befehl zeigt einen Link; im Browser öffnen und den Pi dem Tailnet hinzufügen. Danach:

```bash
tailscale status        # Pi erscheint mit 100.x.y.z-Adresse
tailscale ip -4         # eigene Tailscale-Adresse
```

In der Admin-Konsole unter **Machines** den Pi bei Bedarf umbenennen (z. B. `pi5`). Der Name bestimmt die Adresse `https://pi5.<tailnet>.ts.net`.

Automatische Updates für Tailscale einschalten:

```bash
sudo tailscale set --auto-update
```

Der Ablauf der Anmeldung (Key expiry) wird in Schritt 2.4 abgeschaltet: Markierte Geräte (`tag:server`) laufen nicht ab.

### 2.3 Familienmitglieder einladen

1. Admin-Konsole → **Users** → **Invite users**, Einladung an jedes Familienmitglied mit eigenem Konto.
2. Die kostenlose Personal-Stufe erlaubt nach Stand der Planung **3 Nutzer**. Für das vierte Familienmitglied entweder
   - dessen Gerät mit einem bestehenden Konto anmelden, oder
   - auf die bezahlte Stufe wechseln.

   Aktuelle Grenzen vor dem Einladen auf der Preisseite von Tailscale prüfen.
3. Für alle Konten im Tailnet **Zwei-Faktor-Anmeldung oder Passkey** beim jeweiligen Anbieter (Google, Apple …) einschalten. Wer ein solches Konto übernimmt, kann sonst eigene Geräte ins Tailnet bringen.
4. Auf jedem Handy die **Tailscale-App** (App Store / Play Store) installieren, anmelden und das VPN einschalten. Alle Handys brauchen eine Bildschirmsperre.

### 2.4 Zugriffsregeln (wichtig)

Ohne Regeln erreicht jedes Gerät im Tailnet **jeden Port** des Pi – auch Portainer (Vollzugriff auf Docker, praktisch Root auf dem Pi), evcc (Wallbox-Steuerung), Home Assistant und die Pi-hole-Oberfläche. Docker-Ports mit `0.0.0.0` sind über Tailscale ebenfalls offen, die Router-Firewall greift hier nicht. Die Regeln setzt Tailscale auf dem Pi selbst durch.

Admin-Konsole → **Access controls**, Inhalt ersetzen (E-Mail-Adressen sind Platzhalter):

```json
{
  "groups": {
    "group:eltern": ["elternteil1@example.com", "elternteil2@example.com"],
    "group:kinder": ["kind1@example.com"]
  },
  "tagOwners": {
    "tag:server": ["group:eltern"]
  },
  "grants": [
    // Eltern: voller Zugriff, auch auf Portainer, Home Assistant, evcc
    { "src": ["group:eltern"], "dst": ["*"], "ip": ["*"] },
    // Kinder: nur der Familienplaner (HTTPS über tailscale serve)
    { "src": ["group:kinder"], "dst": ["tag:server"], "ip": ["tcp:443"] }
  ]
}
```

Danach den Pi markieren (erst nach dem Speichern der Regeln, sonst wird der Tag abgelehnt):

```bash
sudo tailscale up --accept-dns=false --advertise-tags=tag:server
```

Markierte Geräte gehören keinem einzelnen Nutzer mehr, und ihre Anmeldung läuft nicht ab.

Die Regeln entsprechen dem Wissensstand bei der Planung; vor dem Einsatz mit der aktuellen Tailscale-Dokumentation abgleichen. Mit der Vorschau in der Admin-Konsole prüfen, was jede Gruppe erreicht.

### 2.5 Zusätzliche Absicherung (falls im Plan enthalten)

- **Device approval:** Neue Geräte müssen in der Admin-Konsole freigegeben werden, bevor sie ins Tailnet dürfen.
- **Tailnet Lock:** Neue Geräte müssen von einem eigenen, vertrauenswürdigen Gerät signiert werden. Schützt auch für den Fall, dass der Koordinationsserver von Tailscale kompromittiert wird.

Ob beides in der kostenlosen Stufe verfügbar ist, auf der Tailscale-Website prüfen.

### 2.6 Test

Vom Handy mit aktivem Tailscale (WLAN aus, mobiles Netz an):

- In der Tailscale-App muss der Pi als verbunden erscheinen.
- Mit einem **Elternkonto**: `http://pi5:8123` (Home Assistant) öffnen. Funktioniert das, steht die Verbindung.
- Mit einem **Kinderkonto**: `http://pi5:8123` und `https://pi5:9443` dürfen **nicht** laden. Der Familienplaner (ab Schritt 5) muss laden.

## 3. Zugriff auf das GitHub-Repository vom Pi

Das Repository `pgottinger/familienplaner` ist privat. Der Pi braucht Lesezugriff.

**Empfohlen: Deploy Key (nur Lesen, nur dieses Repository)**

```bash
# auf dem Pi
ssh-keygen -t ed25519 -C "pi5-familienplaner" -f ~/.ssh/familienplaner_deploy -N ""
cat ~/.ssh/familienplaner_deploy.pub
```

1. Den ausgegebenen öffentlichen Schlüssel auf GitHub eintragen: Repository → **Settings** → **Deploy keys** → **Add deploy key**, Haken bei „Allow write access“ **nicht** setzen.
2. SSH-Konfiguration auf dem Pi ergänzen:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-familienplaner
    HostName github.com
    User git
    IdentityFile ~/.ssh/familienplaner_deploy
    IdentitiesOnly yes
EOF
```

3. Klonen:

```bash
mkdir -p ~/apps && cd ~/apps
git clone github-familienplaner:pgottinger/familienplaner.git
```

## 4. App auf dem Pi starten

```bash
cd ~/apps/familienplaner

# Konfiguration aus der Vorlage anlegen; ORIGIN auf die eigene Tailscale-Adresse setzen
cp .env.example .env
chmod 600 .env
nano .env

# Datenverzeichnis für die SQLite-Datei. Der Container läuft als Nutzer "node" (UID 1000)
# und muss hier schreiben dürfen.
mkdir -p data
sudo chown 1000:1000 data

# Bauen und starten (der erste Build dauert auf dem Pi einige Minuten)
sudo docker compose up -d --build
sudo docker compose logs -f      # mit Strg+C beenden
```

Ohne vorher angelegtes `data` erzeugt Docker den Ordner mit Besitzer root, und die App kann die Datenbank nicht anlegen. Die Datenbank liegt danach in `~/apps/familienplaner/data/familienplaner.db`; Migrationen werden beim Start automatisch angewendet. Fotos an Todos und Terminen (Issue #67) legt die App in `data/anhaenge/` ab (Besitzer UID 1000, nur für ihn lesbar).

Die Größe von Uploads begrenzt `BODY_SIZE_LIMIT=6M` im `Dockerfile` (Fotos bis 5 MB); auch das gehört nicht in `.env`.

Einträge in `.env`:

| Variable | Beispiel | Zweck | Ab Phase |
| --- | --- | --- | --- |
| `ORIGIN` | `https://pi5.<tailnet>.ts.net` | Öffentliche Adresse der App; SvelteKit prüft damit Formular-Anfragen (Schutz gegen CSRF). Falscher Wert: Formulare schlagen mit 403 fehl. Wird auch für Push-Benachrichtigungen gebraucht; ändert sich die Adresse, schaltet jede Person sie neu ein | 0 |
| `ANTHROPIC_API_KEY` | `sk-ant-…` | Claude API, siehe Schritt 9 | 6 |
| `APP_PORT` | `3000` | Optional: Port auf `127.0.0.1`, falls 3000 belegt ist (auch von `scripts/update.sh` und `scripts/status.sh` genutzt) | – |

Den Google Kalender richtet ein Admin in der App ein (Schritt 8), nicht über `.env`.

`APP_REVISION` (Commit für „Über die App“) setzt die CI beim Bauen des Images; auch das gehört nicht in `.env`. Nach dem ersten Bauen von Hand steht dort nur die Version.

`DATABASE_URL` (Pfad der SQLite-Datei) ist im Image auf `/data/familienplaner.db` gesetzt und gehört **nicht** in `.env` – ein Wert dort würde den Pfad im Container überschreiben. Ein Geheimnis für Sitzungen ist nicht nötig; Logins nutzen zufällige Tokens in der Datenbank.

Die App lauscht nur auf `127.0.0.1:3000`; direkt im Heimnetz ist sie absichtlich nicht erreichbar. Docker-Logs sind auf 3 × 10 MB begrenzt.

Alternativ lässt sich `docker-compose.yml` in **Portainer** als Stack anlegen (Stacks → Add stack → Repository). Die Werte aus `.env` werden dort als Umgebungsvariablen eingetragen; das Datenverzeichnis wie oben vorher anlegen.

Prüfen:

```bash
curl -s http://127.0.0.1:3000/healthz      # erwartet: {"status":"ok"}
sudo docker compose ps                          # Status: Up … (healthy)
```

`/healthz` prüft auch die Datenbank und antwortet bei einem Fehler mit `503`; Docker nutzt den Endpunkt für den Healthcheck.

## 5. App über Tailscale mit HTTPS freigeben

```bash
sudo tailscale serve --bg 3000
tailscale serve status
```

Die App ist danach im Tailnet unter `https://pi5.<tailnet>.ts.net` erreichbar, mit gültigem Zertifikat. Die Einstellung bleibt über Neustarts erhalten.

Hinweise:

- `tailscale serve` lauscht nur auf der Tailscale-Schnittstelle. Es stört weder entry-page (Port 80) noch andere Dienste im Heimnetz.
- Der erste Aufruf kann einige Sekunden dauern, weil das Zertifikat ausgestellt wird.
- Freigabe aufheben: `sudo tailscale serve reset`.
- **Niemals `tailscale funnel` verwenden.** Funnel stellt den Dienst ins öffentliche Internet. In der Ausgabe von `tailscale serve status` darf kein „Funnel on“ stehen.

## 5a. Zugriff im Heimnetz ohne Tailscale (optional)

Damit Geräte ohne Tailscale-App (Gäste, ein Wandtablet) die App zu Hause nutzen können, ist sie im Heimnetz unter **derselben Adresse** erreichbar wie über Tailscale:

```text
Unterwegs (Tailscale an):   MagicDNS → 100.x.y.z (Tailscale-IP)  → tailscale serve → App
Zu Hause (ohne Tailscale):  Pi-hole  → 192.168.0.3 (LAN-IP)       → Caddy :443      → App
```

Login, Live-Abgleich und die installierte App funktionieren in beiden Fällen gleich; ein App-Icon reicht für zu Hause und unterwegs. Caddy nutzt dasselbe gültige Zertifikat von Tailscale, das ein Skript auf dem Pi besorgt (Caddy bekommt bewusst keinen Zugriff auf die Steuerschnittstelle von Tailscale).

**Voraussetzungen**

- **Getrenntes Gäste- und IoT-WLAN.** Im Heimnetz erreicht jedes Gerät die Anmeldeseite und sieht dort die Namen aller Familienmitglieder – ohne Tailscale-Konto und ohne die Zugriffsregeln, die Kinder im Tailnet begrenzen (Bedrohungsmodell, TM-10). Gäste kommen deshalb ins **Gäste-WLAN** der FRITZ!Box (WLAN → Gastzugang, ohne Zugriff aufs Heimnetz), Smart-Home-Geräte, Fernseher und Steckdosen in ein eigenes IoT- bzw. Gästenetz. Im Heimnetz sind nur Geräte der Familie. Ist das nicht so, diesen Schritt nicht einrichten oder zusätzlich auf bekannte Geräte begrenzen ([5a.6](#5a6-optional-nur-bekannte-geräte-zulassen)).
- Die Sperre nach falschen PINs hält auch gleichzeitige Versuche auf (TM-01, behoben in #93). Ein Stand des Familienplaners vor #93 darf nicht im Heimnetz erreichbar sein.
- Feste LAN-IP des Pi (im Router als DHCP-Reservierung), hier `192.168.0.3`.
- Die Geräte im Heimnetz nutzen Pi-hole als DNS-Server (üblicherweise per DHCP-Einstellung im Router).
- Port 443 auf der LAN-IP ist frei (geprüft am 10.12.2026: Pi-hole veröffentlicht 443 nicht).

### 5a.1 DNS-Eintrag in Pi-hole

Pi-hole-Weboberfläche (`http://192.168.0.3:8080/admin`) → **Settings → Local DNS Records**:

| Domain | IP |
| --- | --- |
| `bruchtal.hamster-fiordland.ts.net` | `192.168.0.3` |

Der Name muss genau zu `ORIGIN` in `.env` passen. Test von einem Rechner im Heimnetz ohne Tailscale:

```bash
nslookup bruchtal.hamster-fiordland.ts.net 192.168.0.3   # erwartet: 192.168.0.3
```

### 5a.2 Zertifikat holen und Caddy starten

```bash
cd ~/apps/familienplaner

# In .env ergänzen
cat >> .env <<'ENV'
COMPOSE_PROFILES=lan
LAN_IP=192.168.0.3
ENV

# Zertifikat von Tailscale in caddy/certs/ schreiben
./scripts/lan-cert.sh

# Caddy zusätzlich starten
sudo docker compose up -d
sudo docker compose ps        # familienplaner und familienplaner-caddy laufen
```

Das Zertifikat ist 90 Tage gültig. Wöchentliche Erneuerung per Cron (`crontab -e`):

```bash
0 4 * * 1 cd $HOME/apps/familienplaner && scripts/lan-cert.sh >> logs/lan-cert.log 2>&1
```

Das Skript ruft `sudo tailscale cert` auf. Damit das per Cron ohne Passwort klappt, entweder den Cron-Eintrag in der Crontab von root anlegen (`sudo crontab -e`, Pfad zum Projekt absolut angeben) oder für `tailscale cert` eine passende sudoers-Regel setzen.

### 5a.3 Test

Von einem Gerät im Heimnetz **mit ausgeschaltetem Tailscale**: `https://bruchtal.hamster-fiordland.ts.net` öffnen. Die Seite lädt ohne Zertifikatswarnung, Anmelden funktioniert.

Hinweise:

- **Android:** Steht „Privates DNS“ auf einem festen Anbieter, umgeht das Handy Pi-hole und findet den Namen nicht. Auf „Automatisch“ oder „Aus“ stellen.
- Jedes Gerät im Heimnetz erreicht jetzt die Anmeldeseite und sieht die Namen der Familie. Die PIN schützt weiterhin; Geräte im Gäste-WLAN bleiben außen vor (siehe Voraussetzungen). Wer es enger möchte: [5a.6](#5a6-optional-nur-bekannte-geräte-zulassen).
- Abschalten: `COMPOSE_PROFILES=lan` aus `.env` entfernen, `sudo docker compose up -d --remove-orphans`, DNS-Eintrag in Pi-hole löschen.

### 5a.4 Verlässlich im Heimnetz

Damit der Zugriff dauerhaft funktioniert, ohne dass Geräte an Pi-hole vorbei fragen:

**Familienhandys: Tailscale immer anlassen.** Zu Hause verbindet Tailscale Handy und Pi direkt über das WLAN, kaum langsamer; der übrige Internetverkehr läuft normal weiter. So muss nie umgeschaltet werden. Der Heimnetz-Weg über Caddy bleibt für Geräte ohne Tailscale (Gäste, Wandtablet).

- Android: Einstellungen → Netzwerk & Internet → VPN → Zahnrad bei Tailscale → **„Durchgehend aktives VPN“** einschalten. **Nicht** „Verbindungen ohne VPN blockieren“ einschalten – sonst ist das Handy ohne Tailscale komplett offline.
- iPhone: In der Tailscale-App „VPN On Demand“ aktivieren.

**Router: nur Pi-hole als DNS verteilen – für IPv4 und IPv6.** Das ist die einzige Einstellung, die für alle Geräte auf einmal wirkt, auch für neue.

Bei der **FRITZ!Box 7590** (FRITZ!OS 7.5x/8.x; Bezeichnungen können je Version leicht abweichen; „Ansicht: Erweitert“ einschalten):

- **IPv4:** Heimnetz → Netzwerk → Netzwerkeinstellungen → **IPv4-Einstellungen** → „Lokaler DNS-Server“: `192.168.0.3`.
- **IPv6:** Heimnetz → Netzwerk → Netzwerkeinstellungen → **IPv6-Einstellungen**:
  - Hat Pi-hole eine feste IPv6-Adresse (ULA, beginnt mit `fd`): als „Lokaler DNSv6-Server“ eintragen.
  - Sonst: „DNSv6-Server auch über Router Advertisement bekanntgeben (RFC 5006)“ **ausschalten** und beim DHCPv6-Server keinen DNS-Server verteilen. Die Geräte fragen dann über IPv4 Pi-hole.
- Ohne diese IPv6-Einstellung fragt besonders Android die FRITZ!Box statt Pi-hole – die kennt den `ts.net`-Namen nicht. Laptops bevorzugen meist das IPv4-DNS, deshalb fällt das Problem dort oft nicht auf.

**Pro Gerät prüfen** (bei jedem neuen Gerät):

| Einstellung | Wo | Richtig |
| --- | --- | --- |
| Privates DNS (Android) | Einstellungen → Netzwerk & Internet → Privates DNS | „Automatisch“ oder „Aus“ |
| Sicheres DNS (Chrome) | Chrome → Einstellungen → Datenschutz und Sicherheit → Sicheres DNS | „Automatisch“ oder aus |

**Nach dem Ausschalten von Tailscale** kennt das Gerät kurz noch die Tailscale-Adresse des Pi. WLAN einmal aus- und wieder einschalten leert den Zwischenspeicher.

**Prüfen, ob ein Gerät Pi-hole nutzt:** Pi-hole → **Query Log**, nach der IP des Geräts filtern. Erscheinen dort keine Anfragen nach `bruchtal.hamster-fiordland.ts.net`, fragt das Gerät einen anderen DNS-Server.

### 5a.5 Alternative: Fernzugriff per WireGuard der FRITZ!Box statt Tailscale

Unterwegs kann ein Handy auch über das WireGuard-VPN der FRITZ!Box ins Heimnetz kommen und die App dann genau wie zu Hause erreichen (Pi-hole → `192.168.0.3` → Caddy). Tailscale bleibt nur auf dem Pi installiert, damit `scripts/lan-cert.sh` weiter das gültige HTTPS-Zertifikat bekommt; auf den Handys ist Tailscale dann nicht nötig.

```text
Unterwegs:  Handy → WireGuard (FRITZ!Box) → Heimnetz → Pi-hole → 192.168.0.3 → Caddy → App
Zu Hause:   Handy →                         Heimnetz → Pi-hole → 192.168.0.3 → Caddy → App
```

**Einrichten**

1. FRITZ!Box: Internet → Freigaben → **VPN (WireGuard)** → **Verbindung hinzufügen** → „Einzelgerät verbinden“ → Name (z. B. `Pixel Peter`). Die Box zeigt einen QR-Code und bietet die Konfigurationsdatei zum Herunterladen an.
2. Handy: App **WireGuard** installieren → „+“ → QR-Code scannen.
3. **DNS anpassen** (wichtig): In der WireGuard-App den Tunnel bearbeiten und unter „DNS-Server“ `192.168.0.3` eintragen. Die FRITZ!Box trägt sich selbst ein – sie kennt den Namen `bruchtal.hamster-fiordland.ts.net` nicht, und die App ist dann unterwegs nicht erreichbar.
4. „Zulässige IPs“ (AllowedIPs) muss `192.168.0.0/24` enthalten. Die FRITZ!Box-Vorlage leitet meist zusätzlich den gesamten Internetverkehr über zu Hause (`0.0.0.0/0`); wer das nicht möchte, lässt nur `192.168.0.0/24` stehen.
5. Optional: In der WireGuard-App „Bei Bedarf“ bzw. „Always-on VPN“ (Android-Einstellungen → VPN) aktivieren, damit der Tunnel automatisch steht.

**Test:** WLAN aus, mobile Daten an, WireGuard an, Tailscale aus → `https://bruchtal.hamster-fiordland.ts.net` lädt ohne Zertifikatswarnung.

Wird der Name über WireGuard nicht aufgelöst, obwohl der DNS-Server stimmt: Im Pi-hole **Query Log** nachsehen, ob die Anfrage ankommt. Beantwortet Pi-hole nur „lokale“ Anfragen (Settings → DNS → Interface settings) und die FRITZ!Box vergibt den VPN-Geräten Adressen außerhalb von `192.168.0.0/24`, lehnt Pi-hole sie ab. Dann in der WireGuard-Verbindung der FRITZ!Box prüfen, welche Adresse das Handy bekommt, und Pi-hole so einstellen, dass es diesen Bereich ebenfalls beantwortet – nicht „Permit all origins“ verwenden.

**Abwägung gegenüber Tailscale**

| | Tailscale | WireGuard der FRITZ!Box |
| --- | --- | --- |
| Zugriff | Per Zugriffsregeln begrenzbar, z. B. Kinder nur auf die App | Jedes VPN-Gerät erreicht **das ganze Heimnetz** (Portainer, Home Assistant, evcc, NAS …); die FRITZ!Box kann das nicht auf einzelne Geräte oder Ports beschränken |
| Erreichbarkeit | funktioniert auch ohne öffentliche IP | braucht eine von außen erreichbare FRITZ!Box (öffentliche IPv4 oder IPv6, MyFRITZ!-Adresse) |
| Geräte verwalten | zentral in der Tailscale-Konsole | pro Gerät in der FRITZ!Box (Verbindung löschen = Gerät gesperrt) |
| HTTPS-Zertifikat | über `tailscale serve` | über Caddy mit `scripts/lan-cert.sh` (Tailscale auf dem Pi bleibt dafür nötig) |

**Empfehlung:** WireGuard für die Geräte der Eltern ist in Ordnung. Für Kinderhandys Tailscale mit Zugriffsregeln (Schritt 2.4) verwenden oder gar keinen Fernzugriff einrichten.

Ganz ohne Tailscale ginge es nur mit einem anderen gültigen Zertifikat, z. B. eigene Domain + Let's Encrypt per DNS-Challenge in Caddy (eigenes Caddy-Image mit DNS-Modul des Domain-Anbieters). Selbst signierte Zertifikate sind keine gute Wahl: Sie müssten auf jedem Gerät installiert werden, und ohne gültiges HTTPS funktionieren Anmeldung, App-Installation und Offline-Modus nicht.

### 5a.6 Optional: nur bekannte Geräte zulassen

Caddy kann den Zugriff auf feste Adressen beschränken (Matcher `remote_ip` in `caddy/Caddyfile`). Andere Geräte im Heimnetz bekommen dann nur „Kein Zugriff von diesem Gerät.“ (403) und sehen weder Anmeldeseite noch Namen. Über Tailscale ändert sich nichts – `tailscale serve` geht nicht über Caddy.

1. **Feste Adressen vergeben:** In der FRITZ!Box für jedes zugelassene Gerät (Wandtablet, Handys und Laptops ohne Tailscale) eine feste IPv4-Adresse einstellen: Heimnetz → Netzwerk → Gerät bearbeiten → „Diesem Netzwerkgerät immer die gleiche IPv4-Adresse zuweisen“. Handys nutzen je WLAN eine eigene „private“ MAC-Adresse; die bleibt fest, solange sie nicht rotiert (iPhone: WLAN → (i) → „Private WLAN-Adresse“ auf **Fest**; Android: „Zufällige MAC-Adresse“ ist pro Netz fest, „nicht persistent“ nicht verwenden). Ein Bereich ist bequemer, z. B. alle Familiengeräte in `192.168.0.64/28` (`.64` bis `.79`).
2. **In `.env` eintragen** (mehrere Adressen oder Bereiche durch Leerzeichen getrennt; die FRITZ!Box-WireGuard-Geräte aus 5a.5 nicht vergessen):

   ```bash
   LAN_ALLOWED_IPS=192.168.0.64/28 192.168.0.20
   ```

3. **Caddy neu starten:** `sudo docker compose up -d caddy` (Compose erstellt den Container mit der neuen Umgebung neu).
4. **Testen:** Von einem zugelassenen Gerät ohne Tailscale lädt die App wie gewohnt; von einem anderen Gerät im Heimnetz (oder nach kurzem Entfernen der eigenen Adresse aus der Liste) erscheint „Kein Zugriff von diesem Gerät.“.

Ohne `LAN_ALLOWED_IPS` (Standard) sind alle Adressen erlaubt. Hinweise:

- Caddy sieht die echte Adresse des Geräts, weil Docker veröffentlichte IPv4-Ports per NAT weiterleitet. Bekommen **alle** Geräte die 403-Seite, kommt die Anfrage mit einer Docker-Adresse (`172.x`) an – dann die Einschränkung wieder entfernen und nicht etwa das Docker-Netz freigeben.
- Das ist ein zusätzlicher Riegel, keine Anmeldung: Wer im Heimnetz die Adresse eines zugelassenen Geräts übernimmt, kommt an die Anmeldeseite. Das getrennte Gäste-/IoT-WLAN bleibt die eigentliche Voraussetzung, die PIN der eigentliche Schutz.
- Ein neues Gerät ohne Tailscale braucht erst eine feste Adresse in der Liste.

## 6. App auf den Handys installieren (PWA)

Tailscale muss auf dem Handy aktiv sein – oder das Handy ist im Heimnetz bzw. per WireGuard verbunden und Schritt 5a ist eingerichtet.

- **iPhone:** Adresse in **Safari** öffnen → Teilen-Symbol → **Zum Home-Bildschirm**.
- **Android:** Adresse in **Chrome** öffnen → Menü (⋮) → **App installieren**.

Beim allerersten Aufruf führt die App über `/einrichtung` durch die Anlage der ersten Person; diese wird Admin. Weitere Personen legt ein Admin unter **Einstellungen → Personen** an. Danach meldet sich jede Person mit ihrem eigenen Login an.

### 6.1 Familiengerät (Tablet in der Küche, Kioskmodus)

Ein zentrales Tablet oder Display zeigt die App im Kioskmodus: Menü nur als Symbole am unteren Rand, Startseite als Überblick für die ganze Familie (quer in drei Spalten: Termine heute und die nächsten 7 Tage | Aufgaben und fällige Todos | Essen der nächsten 5 Tage und Einkauf), keine Person angemeldet.

1. Auf dem Tablet die App öffnen (wie oben, gern auch als PWA) und sich **als Admin** anmelden.
2. **Einstellungen → Familiengeräte** → Namen eingeben (z. B. „Küche“) → **Als Familiengerät einrichten**. Die persönliche Anmeldung auf dem Tablet endet, das Gerät bleibt dauerhaft angemeldet.
3. Wer am Tablet etwas abhakt, übernimmt oder anlegt, tippt bei **„Wer bist du?“** auf sein Bild (ohne PIN). Die Auswahl gilt nur für diese eine Änderung – das Tablet merkt sich niemanden, beim nächsten Mal wird wieder gefragt.

Im Gerätemenü (Tablet-Symbol unten rechts) lässt sich die **Darstellung** des Geräts wählen: System, Hell oder Dunkel – gilt für alle, die das Tablet benutzen.

Einstellungen sind auf dem Gerät gesperrt. Dafür im Gerätemenü **Persönlich anmelden**. Zurück in den Kioskmodus geht es durch normales **Abmelden** (das Tablet bleibt eingerichtet) oder auf der Login-Seite über **Zurück zum Familiengerät**. Die persönliche Anmeldung am Tablet endet außerdem von selbst: nach 15 Minuten ohne Bedienung, spätestens nach 1 Stunde (Issue #94). Solange sie läuft, steht unter der Kopfzeile „Am Familiengerät persönlich angemeldet als …“ mit **Abmelden**.

**Gerät abmelden** im Gerätemenü (mit der PIN von Eltern mit Admin-Recht) oder **Einstellungen → Familiengeräte → Entfernen** (von jedem Gerät aus) entfernt das Tablet als Familiengerät. Um es wieder in den Kioskmodus zu bringen, dort als Admin anmelden und Schritt 2 wiederholen.

## 7. Backups und SD-Karten-Schutz

### 7.1 Logs in den Arbeitsspeicher (log2ram)

Schont die SD-Karte. Installation laut [Projektseite von log2ram](https://github.com/azlux/log2ram); vorher dort prüfen, ob sich der Weg geändert hat:

```bash
echo "deb [signed-by=/usr/share/keyrings/azlux-archive-keyring.gpg] http://packages.azlux.fr/debian/ $(. /etc/os-release && echo "$VERSION_CODENAME") main" \
  | sudo tee /etc/apt/sources.list.d/azlux.list
sudo wget -O /usr/share/keyrings/azlux-archive-keyring.gpg https://azlux.fr/repo.gpg
sudo apt update && sudo apt install -y log2ram
sudo reboot
```

Nach dem Neustart prüfen: `df -h | grep log2ram`.

### 7.2 Tägliches Backup mit restic

Beispiel mit einem NAS per SFTP; andere Ziele (S3, Backblaze B2, USB-Platte) funktionieren genauso. Alles dafür liegt im Repo-Verzeichnis: das Skript `scripts/backup.sh` (kommt mit jedem Update), die Konfiguration `backup.env`, die Passwortdatei `.restic-password` und das Log `logs/backup.log`. `backup.env` und `.restic-password` sind weder eingecheckt noch im Docker-Image oder im Container.

```bash
sudo apt install -y restic sqlite3
cd ~/apps/familienplaner
mkdir -p logs

# Konfiguration: Ziel eintragen (RESTIC_REPOSITORY)
cp backup.env.example backup.env && chmod 600 backup.env
nano backup.env

# Passwort erzeugen – zusätzlich im Passwort-Manager ablegen, ohne Passwort ist das Backup verloren
openssl rand -base64 32 > .restic-password && chmod 600 .restic-password

# Repository auf dem NAS anlegen und ersten Lauf von Hand starten
scripts/backup.sh restic init
scripts/backup.sh
scripts/backup.sh restic snapshots
```

`scripts/backup.sh` erstellt eine konsistente Kopie der laufenden Datenbank (`sqlite3 .backup`, mit `integrity_check`), sichert sie zusammen mit `.env`, `backup.env` und den Fotos in `data/anhaenge/` und räumt alte Stände auf (14 tägliche, 8 wöchentliche, 12 monatliche). Mit `scripts/backup.sh restic <befehl>` läuft jeder restic-Befehl mit dieser Konfiguration.

Die Fotos gehören dem Nutzer mit UID 1000 und sind nur für ihn lesbar. Das Backup muss deshalb als dieser Nutzer laufen, auf dem Pi ist das der erste angelegte Nutzer (`id -u` zeigt `1000`).

Täglich per Cron (`crontab -e`, als eigener Nutzer, ohne `sudo`):

```bash
# täglich 03:30 Uhr
30 3 * * * cd $HOME/apps/familienplaner && scripts/backup.sh >> logs/backup.log 2>&1
```

Zurückspielen im Ernstfall: [Betriebskonzept – Datenbank wiederherstellen](betrieb.md#datenbank-wiederherstellen).

**Wiederherstellung testen** (einmal nach der Einrichtung, dann halbjährlich): [Betriebskonzept – Wiederherstellung üben](betrieb.md#wiederherstellung-üben).

### 7.3 Später: NVMe-SSD

Mittelfristig eine NVMe-SSD per M.2-HAT am Pi 5 nachrüsten und das System von der SSD starten. Dafür entsteht eine eigene Anleitung, wenn es so weit ist.

## 8. Google Kalender anbinden (ab Phase 2)

### 8.1 Google-Cloud-Projekt und Service-Account

1. [console.cloud.google.com](https://console.cloud.google.com) öffnen, mit einem Google-Konto anmelden.
2. **Neues Projekt** anlegen, z. B. `familienplaner`.
3. **APIs & Dienste → Bibliothek** → „Google Calendar API“ → **Aktivieren**.
4. **IAM & Verwaltung → Dienstkonten → Dienstkonto erstellen**, Name z. B. `familienplaner-kalender`. Rollen im Projekt sind nicht nötig.
5. Das Dienstkonto öffnen → **Schlüssel → Schlüssel hinzufügen → Neuen Schlüssel erstellen → JSON**. Die Datei wird heruntergeladen.
6. Die **E-Mail-Adresse des Dienstkontos** notieren (Form `…@familienplaner.iam.gserviceaccount.com`).

Die JSON-Datei ist ein Passwort: nicht ins Git-Repository legen, nicht per Messenger verschicken.

### 8.2 Familienkalender freigeben

1. [calendar.google.com](https://calendar.google.com) → beim Familienkalender **⋮ → Einstellungen und Freigabe**.
2. **Für bestimmte Personen freigeben → Personen hinzufügen**: die E-Mail-Adresse des Dienstkontos eintragen, Berechtigung **„Änderungen an Terminen vornehmen“** – die App liest den Kalender und legt neue Termine an. („Änderungen vornehmen und Freigabe verwalten“ ist nicht nötig.) Mit nur „Alle Termindetails sehen“ funktioniert die Anzeige weiter, beim Anlegen erscheint dann „Keine Schreibrechte …“.
3. Weiter unten unter **Kalender integrieren** die **Kalender-ID** kopieren.

### 8.3 In der App eintragen

Als Admin in der App: **Einstellungen** (am Handy im Menü ☰) → **Google Kalender**.

1. **Kalender-ID** einfügen.
2. Bei **Schlüsseldatei des Dienstkontos** die heruntergeladene JSON-Datei auswählen.
3. **Speichern** – die App gleicht sofort ab und zeigt oben, ob es geklappt hat.

Gespeichert werden nur E-Mail, privater Schlüssel und Token-Adresse aus der Datei, in der Datenbank unter `/data` (und damit im verschlüsselten Backup). Der Schlüssel wird nie wieder angezeigt; zum Wechseln eine neue Datei auswählen. Danach die JSON-Datei auf dem Rechner löschen oder in den Passwort-Manager legen. **Entfernen** löscht Kalender-ID, Schlüssel und die zwischengespeicherten Termine aus der App, in Google bleibt alles.

Die App gleicht den Kalender beim Start, alle 5 Minuten und beim Öffnen der Kalenderseite ab. Klappt der Zugriff nicht, zeigen die Einstellungsseite und die Kalenderseite den Grund an (z. B. „Kein Zugriff auf den Kalender – ist er für das Dienstkonto freigegeben?“); Details mit `sudo docker compose logs familienplaner`.

**Umstellung von älteren Versionen (bis Dezember 2026):** Früher kamen Kalender-ID und Schlüssel aus `.env` (`GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_FILE`) und dem Ordner `secrets/`. Nach dem Update ist der Kalender zunächst „nicht eingerichtet“: einmal wie oben eintragen (die Datei aus `secrets/` lässt sich dafür vom Pi holen: `scp pi5:~/apps/familienplaner/secrets/google-service-account.json .`). Danach die beiden Zeilen aus `.env` und den Ordner `secrets/` auf dem Pi löschen.

### 8.4 Termine den Personen zuordnen

Neue Termine lassen sich in der App anlegen (Kalender → „+“); die ausgewählten Personen schreibt die App als Präfix in den Titel. Gäste kann das Dienstkonto nicht einladen. Bearbeiten und Löschen geht in der Termin-Ansicht (bei Serien „nur dieser Termin“ oder „ganze Serie“); Serien mit Regeln, die die App nicht anbietet (z. B. „Mo und Mi“), werden als Ganzes weiter in Google Kalender geändert. Die Spalte im Monatsplaner ergibt sich so:

1. **Präfix im Titel** mit Kürzeln oder Namen: `A+B: Zahnarzt`, `A: Training`, `[Anna, Ben] Kino`. Das Präfix wird in der App ausgeblendet. Es zählt nur, wenn alle Teile bekannte Personen sind – „Info: Elternabend“ bleibt unverändert.
2. **Eingeladene Gäste:** Ist eine Person mit ihrer Google-E-Mail als Gast eingetragen (Einstellungen → Personen → „Google-E-Mail“, nur Admins), erscheint der Termin bei ihr.
3. Sonst steht der Termin in der Spalte **„Familie“**.

## 9. Claude-API-Schlüssel für Essensvorschläge (ab Phase 6)

Die Essensvorschläge laufen über einen eigenen API-Schlüssel und werden **nicht** über den Claude-Pro-Plan abgerechnet. Erwartete Kosten: ca. 1–2 $ im Monat mit Claude Opus 5.5, weniger mit Sonnet oder Haiku.

1. [platform.claude.com](https://platform.claude.com) öffnen (Claude Console) und anmelden.
2. **Billing**: Guthaben aufladen, z. B. 10 $.
3. **Limits**: ein monatliches Ausgabenlimit setzen, z. B. 5 $. Ein Fehler in der App kann dann keine hohen Kosten verursachen.
4. **API Keys → Create Key**, Name z. B. `familienplaner-pi5`. Der Schlüssel wird nur einmal angezeigt.
5. In `.env` auf dem Pi als `ANTHROPIC_API_KEY` eintragen, dann `sudo docker compose up -d`.

## 10. Updates einspielen

```bash
cd ~/apps/familienplaner
scripts/update.sh             # neuer Stand von main: Image laden, sichern, starten, prüfen
scripts/update.sh --rebuild   # monatlich: Sicherheitsupdates des Basis-Images
scripts/status.sh             # Betriebsstatus
```

`update.sh` sichert vor dem Neustart die Datenbank und rollt automatisch zurück, wenn die neue Version nicht startet. Ablauf, Zurückrollen von Hand und regelmäßige Aufgaben: [Betriebskonzept](betrieb.md#4-updates-einspielen-und-zurückrollen).

Täglicher Status per Cron (`crontab -e`), Warnungen landen im Log:

```bash
0 7 * * * cd $HOME/apps/familienplaner && scripts/status.sh --quiet >> logs/status.log 2>&1
```

Jeder Lauf schreibt sein Ergebnis zusätzlich nach `data/host-status.json`; daraus zeigt die App unter **Einstellungen → Status** die Punkte, die sie im Container nicht selbst prüfen kann (Container, Updates, Backup, Zertifikat). Ohne den Cron steht dort „noch keine Daten“ bzw. nach 26 Stunden eine Warnung.

## Sicherheit

Tailscale ist deutlich sicherer als eine Portfreigabe am Router: Nichts ist öffentlich im Internet erreichbar, der Datenverkehr ist Ende-zu-Ende verschlüsselt (WireGuard), auch Tailscales Relais-Server können nicht mitlesen. Tailscale sieht aber Metadaten (welche Geräte wann verbunden sind). Die Risiken liegen vor allem darin, **wer im Tailnet ist und was er dort erreicht**.

| Risiko | Gegenmaßnahme | Wo |
| --- | --- | --- |
| Jedes Gerät im Tailnet erreicht alle Ports des Pi (Portainer, evcc, Home Assistant, Pi-hole) | Zugriffsregeln: Kinder nur `tcp:443` auf `tag:server` | Schritt 2.4 |
| Familiengeräte erreichen sich gegenseitig (z. B. freigegebene Ordner auf Laptops) | Zugriffsregeln wie oben | Schritt 2.4 |
| Docker-Ports mit `0.0.0.0` umgehen die Router-Firewall über Tailscale | Zugriffsregeln; der Familienplaner bindet nur an `127.0.0.1` | Schritte 2.4, 4 |
| Verlorenes oder gestohlenes Handy mit aktivem Tailscale | Bildschirmsperre; Gerät sofort in der Admin-Konsole unter **Machines** entfernen | Schritt 2.3 |
| Übernommenes Login-Konto (Google, Apple …) bringt fremde Geräte ins Tailnet | Zwei-Faktor-Anmeldung oder Passkey; Device approval | Schritte 2.3, 2.5 |
| Kompromittierter Koordinationsserver von Tailscale | Tailnet Lock | Schritt 2.5 |
| Dienst versehentlich öffentlich freigegeben | Nur `tailscale serve`, nie `tailscale funnel`; `tailscale serve status` prüfen | Schritt 5 |
| Mit Schritt 5a erreicht jedes Gerät im Heimnetz die Anmeldeseite und sieht die Namen der Familie | Nur mit getrenntem Gäste-/IoT-WLAN einrichten; PIN-Login mit Sperre (auch gegen gleichzeitige Versuche, #93); optional nur bekannte Geräte (`LAN_ALLOWED_IPS`); Caddy hat nur Lesezugriff auf das Zertifikat, keinen Zugriff auf Tailscale | Schritte 5a, 5a.6 |
| Ganzes Heimnetz (NAS, Router, Drucker) aus dem Tailnet erreichbar | Pi **nicht** als Subnet Router oder Exit Node einrichten, solange es nicht gebraucht wird | – |
| Sicherheitslücken in Tailscale | `sudo tailscale set --auto-update` | Schritt 2.2 |

Unabhängig von Tailscale:

- **Portainer und Home Assistant** brauchen starke, eigene Passwörter, auch wenn sie nur im Heimnetz laufen.
- **Der Familienplaner** hat eigene Logins pro Person. Eine Verbindung über Tailscale allein reicht nicht für den Zugriff.
- **Geheimnisse** (`.env`, Google-JSON-Schlüssel, Claude-API-Schlüssel, restic-Passwort) gehören nicht ins Git-Repository; Dateirechte `600`.

**Regelmäßig prüfen** (z. B. halbjährlich mit dem Backup-Test): Geräteliste in der Admin-Konsole – unbekannte oder alte Geräte entfernen; `tailscale serve status`; Zugriffsregeln noch passend?

## Fehlersuche

| Problem | Prüfen |
| --- | --- |
| App vom Handy nicht erreichbar | Tailscale-App aktiv? `tailscale status` auf dem Pi; `tailscale serve status` |
| Im Heimnetz ohne Tailscale: „Adresse nicht gefunden“ oder in der App „Keine Verbindung“ | Gerät fragt nicht Pi-hole (Query Log prüfen). Ursachen: IPv6-DNS vom Router, „Privates DNS“ (Android), „Sicheres DNS“ (Chrome) – siehe 5a.4. Direkt nach dem Ausschalten von Tailscale: WLAN aus und an. In Chrome statt in der App öffnen zeigt den genauen Fehlercode |
| Im Heimnetz ohne Tailscale: „Kein Zugriff von diesem Gerät.“ | Adresse des Geräts steht nicht in `LAN_ALLOWED_IPS` (5a.6). Feste Adresse in der FRITZ!Box prüfen, „Private WLAN-Adresse“ am Handy auf fest |
| Im Heimnetz ohne Tailscale: Zertifikatsfehler oder Verbindung abgelehnt | `sudo docker compose ps` (läuft `familienplaner-caddy`?), `./scripts/lan-cert.sh` erneut ausführen, `sudo docker compose logs caddy` |
| Statt der App erscheint eine andere Seite oder nichts | Adresse mit `https://` aufrufen. Ohne landet der Browser auf Port 80 des Pi (dort antwortet ein anderer Dienst). Am besten die App installieren (Schritt 6) oder ein Lesezeichen mit `https://` anlegen |
| Zertifikatsfehler im Browser | HTTPS Certificates in der Tailscale-Konsole aktiviert? Adresse mit vollem Namen `pi5.<tailnet>.ts.net` aufgerufen? |
| „App installieren“ fehlt | Seite über `https://` geöffnet? iPhone: nur Safari kann installieren |
| App startet nicht | `sudo docker compose logs --tail 100`; `.env` vollständig? |
| Log zeigt `unable to open database file` oder `readonly database` | Rechte am Datenordner: `sudo chown -R 1000:1000 ~/apps/familienplaner/data` |
| Formulare (z. B. Login) melden „Cross-site … forbidden“ | `ORIGIN` in `.env` muss exakt der Adresse im Browser entsprechen (`https://pi5.<tailnet>.ts.net`), danach `sudo docker compose up -d` |
| Pi-hole löst nach Tailscale-Installation nicht mehr auf | `sudo tailscale set --accept-dns=false`, dann `cat /etc/resolv.conf` prüfen |
| Pi nach Monaten nicht mehr im Tailnet | Pi mit `tag:server` markiert (Schritt 2.4)? Markierte Geräte laufen nicht ab |
| Kinderhandy erreicht den Familienplaner nicht | Konto in `group:kinder` eingetragen? Pi mit `tag:server` markiert? Vorschau in **Access controls** |
| `--advertise-tags` wird abgelehnt | Zugriffsregeln mit `tagOwners` zuerst speichern; Befehl von einem Elternkonto aus bestätigen |
| Kalender bleibt leer | Kalender für das Dienstkonto freigegeben? Kalender-ID korrekt? Logs nach `403` durchsuchen |
| Backup schlägt fehl | `logs/backup.log` lesen; NAS erreichbar? `scripts/backup.sh restic snapshots` |
