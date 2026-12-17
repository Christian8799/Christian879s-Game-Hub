# Drittanbieter-Software und -Schriften

Game Hub selbst steht unter der MIT-Lizenz (siehe `LICENSE`). Folgende freie Komponenten sind enthalten:

| Komponente | Verwendung | Lizenz |
|---|---|---|
| [NanoHTTPD](https://github.com/NanoHttpd/nanohttpd) 2.3.1 (`nanohttpd`, `nanohttpd-websocket`) | eingebetteter HTTP- und WebSocket-Server | BSD-3-Clause |
| [ZXing](https://github.com/zxing/zxing) `core` 3.5.3 | QR-Code für die Adresse im Hotspot | Apache License 2.0 |
| Schrift **Fredoka** (Variable Font, Latein; `app/src/main/assets/www/fonts/fredoka-latin-wght-normal.woff2`), bezogen über das Paket `@fontsource-variable/fredoka` | Oberfläche der Web-App | SIL Open Font License 1.1 (https://openfontlicense.org) |

Die Android-Bibliotheken und Build-Werkzeuge (Android Gradle Plugin, Kotlin, Gradle) werden nur zum Bauen verwendet.

Es gibt **keine** Tracker, keine Werbung, keine Google-Play-Dienste und keine Netzwerkzugriffe ins Internet:
Der Server läuft nur im lokalen Netz (Hotspot) und die Web-App lädt nichts von außerhalb.
