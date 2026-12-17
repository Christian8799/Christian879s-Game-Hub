# Game Hub

Eine Android-App, die auf dem Handy einen kleinen Webserver startet. Mitspieler verbinden sich mit dem
**Hotspot** des Handys, öffnen die Adresse im Browser und spielen zusammen – **ganz ohne Internet**.
Gegen andere Menschen oder gegen Bots, mit vielen Einstellungsmöglichkeiten für den Host.

## Stand

| Spiel | Status |
| --- | --- |
| Tic Tac Toe (Feldgröße 3–12, bis 4 Spieler, Schwerkraft, Misère, begrenzte Steine, Zugzeit, Bots in 3 Stufen) | fertig |
| Käsekästchen (Feld 2–10 × 2–10, bis 4 Spieler, Extrazug an/aus, vorgegebene Striche, Zugzeit, Bots in 3 Stufen) | fertig |
| Mühle (3–11 Steine, optional Diagonalen, Springen, Schutz für Mühlen, Remis-Regeln, Zugzeit, Bots in 3 Stufen) | fertig |
| Schiffe versenken (2–4 Spieler, Flotten, Salven, Platzieren per Ziehen, Bots in 3 Stufen) | fertig |
| Schach (volle Regeln, Uhr, Vorgabe, Ziehen per Maus/Finger, Bots in 3 Stufen) | fertig |
| Imposter (Wort-Variante, 3–10 Spieler, viele Optionen, Bots in 3 Stufen) | fertig |
| Stadt Land Fluss (2–10 Spieler, eigene Kategorien, Prüfung durch Mitspieler, Bots in 3 Stufen) | fertig |

Fertig sind außerdem: Server + App, Lobbys mit Code und Lobbyliste, Mensch/Bot-Mischung, Zuschauer,
automatisches Wiederverbinden, Revanche, Siegzähler.

## Bei F-Droid

Das Projekt ist als freie Software (MIT) für F-Droid vorbereitet, siehe [FDROID.md](FDROID.md).

## Die APK bauen (GitHub erledigt das für dich)

1. Auf github.com ein neues Repository anlegen (z. B. `GameHub`, privat reicht).
2. Den **kompletten Inhalt dieses Ordners** hochladen. Am zuverlässigsten mit Git oder *GitHub Desktop*.
   Über die Webseite („Add file → Upload files“) klappt es auch (es sind weniger als 100 Dateien). Achtung: Der Ordner
   `.github` ist versteckt. Falls er nach dem Upload fehlt, lege `.github/workflows/build-apk.yml` über
   „Add file → Create new file“ von Hand an und kopiere den Inhalt hinein.
3. Im Reiter **Actions** läuft „APK bauen“ automatisch. Der erste Lauf dauert ca. 5–10 Minuten.
4. Ist der Lauf grün, unten bei **Artifacts** `GameHub-APK` herunterladen und entpacken. Darin liegt `app-debug.apk`.
5. APK aufs Handy kopieren, antippen und die Installation aus „unbekannten Quellen“ erlauben.

Wird der Lauf rot: Den Log-Text des fehlgeschlagenen Schritts kopieren und mir schicken.

Alternativ: Ordner in **Android Studio** öffnen und *Build → Build APK(s)*.

## Benutzen

1. Hotspot am Handy einschalten (die App hat dafür einen Knopf zu den Einstellungen).
2. App öffnen, **Server starten** (Benachrichtigungen erlauben, sonst sieht man nicht, dass er läuft).
3. Die App zeigt Adresse und QR-Code. Mitspieler verbinden sich mit dem Hotspot und scannen den Code
   oder tippen die Adresse (z. B. `http://192.168.43.1:8080`) im Browser ein.
4. Der Host tippt in der App auf **Auf diesem Handy öffnen** (oder nutzt ein anderes Gerät), gibt seinen Namen ein
   und erstellt eine **Lobby**. Die anderen sehen sie in der Liste oder geben den 4-stelligen Code ein.
5. Spiel wählen, Einstellungen anpassen, Bots hinzufügen, starten.

Tipps:

- Die Spiellogik und die Bots laufen im Browser des **Hosts**. Seine Seite sollte also geöffnet bleiben.
- Fragt Android auf den Mitspieler-Handys „WLAN ohne Internet – verbunden bleiben?“, mit **Ja** antworten.
- Bricht eine Verbindung ab (Bildschirm aus), verbindet sich der Browser selbst wieder. Der Platz bleibt 90 Sekunden reserviert,
  danach übernimmt ein Bot. Der Host kann einen offline gegangenen Spieler auch sofort durch einen Bot ersetzen.
- Manche Handys beenden Hintergrund-Apps aggressiv. Falls der Server ausgeht: In den Akku-Einstellungen für „Game Hub“
  „Nicht optimieren“ wählen.

## Aufbau

```
app/src/main/java/de/gamehub/lan/   Android + Server (Kotlin)
  MainActivity.kt                    Oberfläche: Start/Stopp, Adresse, QR-Code
  ServerService.kt                   Foreground-Service, hält den Server am Leben
  GameServer.kt                      HTTP (liefert die Web-App) + WebSocket (/ws)
  RoomHub.kt                         Lobbys und Nachrichten-Weiterleitung (ohne Spiellogik)
app/src/main/assets/www/            die Web-App (komplett offline, auch die Schriftart)
  js/session.js                      Host = Spielleiter (Lobby, Bots, Ablauf), Client = Mitspieler
  js/games/<spiel>/                  pro Spiel: rules/engine/bot, view (Darstellung), index (Optionen)
tests/                              automatische Tests
dev/                                JVM-Hilfen für die Server-Tests
```

Der Server ist absichtlich „dumm“: Er vermittelt nur Lobbys und leitet Nachrichten weiter. Die Spiellogik läuft im Browser
des Hosts, der als Schiedsrichter jedem Spieler nur das schickt, was er sehen darf. Das ist die Grundlage für
Imposter und Stadt Land Fluss mit geheimen Informationen.

### Ein neues Spiel hinzufügen

Ordner `js/games/<id>/` mit `engine.js` (`awaiting`, `act`, `view`, `result`, optional `tick`), `bot.js`,
`view.js` (Darstellung) und `index.js` (Name, Options-Schema, `players()`). Dann in `js/games/index.js` eintragen. Lobby,
Einstellungs-Formular, Bots, Zeitlimits und Revanche funktionieren automatisch.

## Tests

```
node --test                 # Spiel-Regeln und Bots (laufen auch in GitHub Actions vor dem Build)
bash dev/build-jvm.sh       # baut den echten Server für die JVM (braucht JDK + kotlinc)
export GAMEHUB_JVM_CP=...   # Ausgabe des Skripts
npm i --no-save jsdom ws    # dann zusätzlich: Server-End-to-End- und Oberflächen-Tests
node --test
```

## Bekannte Grenzen

- Die APK ist eine *Debug-Version* (mit Standard-Testschlüssel signiert). Für den privaten Gebrauch ist das in Ordnung.
- Der Host muss seine Seite offen lassen, solange gespielt wird.
- Ohne Internet gibt es nur Standard-Systemschrift als Rückfall, falls die gebündelte Schrift nicht lädt. Emoji hängen vom Handy ab.
