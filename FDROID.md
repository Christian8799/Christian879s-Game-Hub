# Game Hub bei F-Droid

Dieses Repository ist für F-Droid vorbereitet:

- freie Lizenz (`LICENSE`, MIT) und Hinweise zu Drittanbietern (`THIRD_PARTY_NOTICES.md`)
- Beschreibung, Kurztext und Änderungen im Fastlane-Format (`fastlane/metadata/android/de-DE` und `en-US`)
- offizieller Gradle-Wrapper mit Prüfsumme, keine Binärdateien außer der Schrift
- keine Tracker, keine Google-Dienste; `dependenciesInfo` ist für die APK ausgeschaltet
- Metadaten-Entwurf für F-Droid: `fdroid/de.gamehub.lan.yml`

## Neue Version veröffentlichen

1. In `app/build.gradle.kts` `versionCode` (hochzählen) und `versionName` anpassen.
2. Eine Änderungsdatei `fastlane/metadata/android/de-DE/changelogs/<versionCode>.txt` (und `en-US`) anlegen (höchstens 500 Zeichen).
3. Committen, pushen und einen Tag setzen: `git tag v0.2.0 && git push origin v0.2.0`.

## Bei F-Droid einreichen (einmalig)

1. Das Repository https://gitlab.com/fdroid/fdroiddata forken.
2. `fdroid/de.gamehub.lan.yml` aus diesem Repository nach `metadata/de.gamehub.lan.yml` im Fork kopieren.
3. Merge Request öffnen. Die F-Droid-Werkzeuge bauen die App aus dem Tag, prüfen sie und signieren sie selbst.
   Hinweis: F-Droid-Signaturen unterscheiden sich von denen der Debug-APK aus GitHub Actions; beim Wechsel zwischen
   beiden Quellen muss die App deinstalliert und neu installiert werden.
