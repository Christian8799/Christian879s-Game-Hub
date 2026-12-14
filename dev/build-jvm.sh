#!/usr/bin/env bash
# Baut den Server (RoomHub/GameServer) für eine normale JVM, damit die Server-Tests am PC laufen.
# Voraussetzungen: javac (JDK 17+), kotlinc im PATH, curl, tar.
# Danach:  export GAMEHUB_JVM_CP=<ausgegebener Pfad>  und  node --test
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=dev/out
rm -rf "$OUT" && mkdir -p "$OUT/src" "$OUT/classes"
curl -sL -o "$OUT/nanohttpd.tgz" https://codeload.github.com/NanoHttpd/nanohttpd/tar.gz/refs/tags/nanohttpd-project-2.3.1
curl -sL -o "$OUT/json.tgz" https://codeload.github.com/stleary/JSON-java/tar.gz/refs/tags/20240303
tar xzf "$OUT/nanohttpd.tgz" -C "$OUT/src"
tar xzf "$OUT/json.tgz" -C "$OUT/src"
N=$(ls -d "$OUT"/src/nanohttpd-*)
J=$(ls -d "$OUT"/src/JSON-java-*)
javac -nowarn -d "$OUT/classes" $(find "$N/core/src/main/java" "$N/websocket/src/main/java" "$J/src/main/java" -name '*.java') 2>&1 | grep -v '^Note' || true
cp -r "$N"/core/src/main/resources/* "$OUT/classes/"
kotlinc -nowarn -cp "$OUT/classes" -d "$OUT/app.jar" app/src/main/java/de/gamehub/lan/RoomHub.kt app/src/main/java/de/gamehub/lan/GameServer.kt dev/Harness.kt
STD="$(dirname "$(readlink -f "$(command -v kotlinc)")")/../lib/kotlin-stdlib.jar"
echo "export GAMEHUB_JVM_CP=$PWD/$OUT/app.jar:$PWD/$OUT/classes:$STD"
