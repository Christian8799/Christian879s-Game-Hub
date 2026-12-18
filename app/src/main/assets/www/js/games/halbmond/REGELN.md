# Halbmond-Duell – Regeln

Ein Kartenduell für zwei Spieler um die acht Mondphasen. Gelegt wird auf ein Brett aus Feldern, die durch Linien verbunden sind. Wer geschickt Paare und ganze Mondzyklen legt, sammelt Punkte – und kann dem Gegner einen Zyklus sogar wegnehmen.

Dieses Dokument beschreibt alle Regeln so, wie sie im Spiel umgesetzt sind (`rules.js`, `engine.js`, `effects.js`). Wo die Grundidee Raum für Auslegung ließ, steht hier die Entscheidung; jede davon ist durch Tests abgesichert.

## 1. Die Karten

Es gibt acht Mondphasen, die im Kreis aufeinander folgen: 0 – Neumond, 1 – Zunehmende Sichel, 2 – Erstes Viertel, 3 – Zunehmender Mond, 4 – Vollmond, 5 – Abnehmender Mond, 6 – Letztes Viertel, 7 – Abnehmende Sichel. Nach Phase 7 kommt wieder Phase 0.

- **Gegenphase:** Phase p und p + 4 sind Gegenphasen: Neumond und Vollmond, Erstes und Letztes Viertel, Zunehmende Sichel und Abnehmender Mond, Zunehmender Mond und Abnehmende Sichel.
- **Nachfolger:** Phase p + 1 (7 → 0). Eine Kette "läuft", wenn jede Karte die nächste Phase der vorigen zeigt.

Jede gelegte Karte gehört zuerst dem Spieler, der sie legt. **Neutrale Karten** liegen schon zu Beginn auf dem Brett und gehören niemandem.

## 2. Das Brett

Ein Brett besteht aus 5 bis 30 Feldern (in diesem Spiel 6 bis 26), die durch Linien verbunden sind. Nur verbundene Felder sind **Nachbarn**. Die Verbindungsregel steckt in den Brettdaten:

- *orthogonal:* oben, unten, links, rechts,
- *diagonal:* zusätzlich die vier schrägen Nachbarn,
- *Sechseck:* Sechseck-Raster, jede zweite Zeile ist um ein halbes Feld versetzt (bis zu sechs Nachbarn).

Die Startstellung ist **punktefrei**: Unter den neutralen Karten liegt kein Phasenpaar, kein Vollmondpaar und keine Kette von drei laufenden Phasen nebeneinander. Das gilt für die Bretter der Daten und für zufällig hinzugefügte neutrale Karten (Option "Zusätzlich zufällige", höchstens ein Drittel der Felder).

## 3. Punkte beim Legen

Wer am Zug ist, legt eine Handkarte auf ein freies Feld. Dafür gibt es Punkte aus drei Quellen, die sich addieren:

1. **Phasenpaar:** für jede *benachbarte* Karte gleicher Phase **+1** (einstellbar 0–3).
2. **Vollmondpaar:** für jede benachbarte Karte der Gegenphase **+2** (einstellbar 0–4).
3. **Mondzyklus:** gehört die neue Karte zu einer Kette aufeinanderfolgender Phasen, bekommt der Legende **1 Punkt pro Karte der ganzen Kette** (auch der schon liegenden) und **übernimmt alle Karten der Kette**.

Es zählen Karten beider Spieler und neutrale Karten gleichermaßen; nur Nachbarn zählen.

### Der Mondzyklus genau

- Ein Zyklus ist ein **Pfad über verbundene Felder**, auf dem die Phasen in einer Richtung jeweils genau um eins steigen (**Phase 7 geht in Phase 0 über**). Gelesen in die andere Richtung sinken sie. Beide Richtungen zählen.
- Er hat mindestens **3 Karten** (einstellbar 3–5). Zwei Karten allein sind keine Kette.
- Kein Feld darf zweimal im Pfad vorkommen. Ein Zyklus darf **länger als acht Karten** sein (zum Beispiel 0-1-…-7-0-1), aber auf einem Ring aus acht Feldern höchstens acht.
- Die neue Karte kann **vorn, hinten oder mittendrin** sitzen.
- **Mehrere mögliche Zyklen:** Es zählt der **längste**. Bei gleicher Länge gewinnt die **lexikographisch kleinste Feldliste**, wobei die Felder in Richtung steigender Phasen gelesen werden (Beispiel: Zwei gleich lange Arme über die Felder 1-4 und 2-5: Es zählt die Liste 0, 1, 4). Es wird immer nur **ein** Zyklus gewertet.
- **Übernahme:** Alle Karten der gewerteten Kette gehören danach dem Legenden: auch neutrale und die des Gegners (das ist der **Diebstahl**). Karten außerhalb der Kette ändern den Besitzer nicht. **Geschützte Karten** (Wildcard "Schutzschild") bleiben bei ihrem Besitzer; die Kette zählt für die Punkte trotzdem voll.

**Beispiel:** Auf einer Linie liegen die Phasen 3, 4, 5 des Gegners. Du legst Phase 6 ans Ende. Die Kette hat jetzt 4 Karten: Du bekommst 4 Punkte, und alle vier Karten gehören dir. Hättest du zusätzlich eine Karte gleicher Phase als Nachbarn gehabt, kämen deren +1 dazu.

Alle Punkte eines Zuges werden **gleichzeitig** gewertet: Paare, Vollmondpaare und der Zyklus beziehen sich auf den Stand *vor* der Übernahme.

## 4. Hand, Stapel, Zug

- Jeder Spieler hat **Handkarten** (Standard 3, einstellbar 2–5), die der Gegner nicht sieht. Nach dem Legen wird auf die Handgröße aufgefüllt.
- Der **Stapel** ist pro Brett gemischt und enthält von jeder Phase gleich viele Karten: ⌈(freie Felder + 2 × Handgröße) / 8⌉ + 1 je Phase. Damit reicht er, auch wenn Wildcards Karten abwerfen. Wird er trotzdem leer, wird der Ablagestapel neu gemischt, notfalls kommt ein frischer Satz aus acht Karten hinzu.
- Ein Spieler darf nur auf **freie Felder** legen, die nicht für ihn gesperrt sind (siehe Wildcard "Felder sperren"). Wären alle freien Felder für ihn gesperrt, gelten die Sperren nicht – ein Zug ist immer möglich.
- **Zugzeit** (Option, 5–120 Sekunden, 0 = aus): Läuft sie ab, legt das Spiel eine zufällige Handkarte auf ein zufälliges erlaubtes Feld. Eine in diesem Zug schon eingesetzte Wildcard bleibt gültig; eine offene Kartenwahl (Kartenraub) wird zufällig beendet. Beim Doppelzug läuft die Zeit nach der ersten Karte neu.
- Bei **Ausfall eines Spielers** übernimmt auf Wunsch ein Bot an jeder Stelle (auch mitten in einer Wildcard).

## 5. Brettende und Match

- Das Brett endet, wenn kein Feld mehr frei ist.
- **Endbonus:** Jede Karte, die dann einem Spieler gehört, bringt ihm **1 Punkt** (Option). Neutrale Karten zählen für niemanden.
- Wer auf dem Brett mehr Punkte hat, gewinnt das Brett; bei gleichen Punkten ist das Brett unentschieden.
- Ein **Match** besteht aus 1 bis 9 Brettern. Der Anfangsspieler wechselt von Brett zu Brett (Brett 1: zufällig oder der erste Platz). Nach jedem Brett (außer dem letzten) gibt es eine Punkteübersicht; weiter geht es, wenn alle Menschen "Weiter" gedrückt haben (Bots gelten sofort als bereit) oder nach 15 Sekunden.
- **Wertung (Option):** *Punkte* (Standard) – die meisten Punkte über alle Bretter; *Bretter* – die meisten gewonnenen Bretter. Bei Gleichstand entscheidet die jeweils andere Wertung; sind beide gleich, ist das Match unentschieden.
- **Bretter und Monate:** Ein Monat hat neun Bretter, von klein und leicht (Brett 1) bis groß mit vielen neutralen Karten (Brett 9). Das Match spielt die ersten *n* Bretter aufsteigend, oder die letzten *n* absteigend (schwer zuerst), oder *n* zufällige. Beim Monat "Zufällig" wird ein Monat für das ganze Match gewürfelt; bei "Gemischt" hat jedes Brett einen anderen Monat.

## 6. Wildcards

Mit der Einstellung "Wildcards" gibt es zu jedem Monat **vier Wildcards** mit je einem Effekt und einer wahren Himmelsinformation. Entweder sind es alle vier des Monats oder nach einem **Draft** jeweils zwei, die jeder Spieler vor dem Match gleichzeitig und geheim wählt (bei gemischten Monaten aus dem Monat des ersten Bretts).

Regeln:

- Jede Wildcard setzt jeder Spieler **einmal pro Match** ein.
- Pro Zug **höchstens eine**, und zwar **vor dem Legen** der ersten Karte.
- Der Einsatz wird bestätigt ("Nur einmal pro Match") und ist für alle sichtbar, aber nicht, welche Karte beim Kartenraub gewählt wurde.
- Eine Wildcard, deren Voraussetzung fehlt (zum Beispiel keine neutralen Karten zum Entfernen), kann nicht eingesetzt werden und ist dann auch nicht verbraucht.
- Effekte mit "bis Brettende" enden mit dem Brett; der Zyklus-Bonus bleibt bestehen, bis er gelingt.

Die 15 Effekte:

| Effekt | Wirkung und Randfälle |
|---|---|
| Paarbonus | Deine Phasen- und Vollmondpaare sind bis Brettende je +n wert (auch bei Punktwert 0). |
| Punkte klauen | Alle Punkte, die der Gegner durch Legen erzielt, gehen bis Brettende an dich. Karten übernimmt er trotzdem, den Endbonus behält er. |
| Karte klauen | Du siehst die Hand des Gegners und nimmst dir eine Karte. Bis Brettende hast du eine Handkarte mehr, er eine weniger (er braucht dafür mindestens zwei Karten). In zwei Schritten: erst die Wildcard, dann die Karte. |
| Neutrale räumen | Alle neutralen Karten verlassen das Brett, ihre Felder sind wieder frei. |
| Doppelzug | Du legst zwei Karten nacheinander (die Hand wird dazwischen aufgefüllt). Es müssen mindestens zwei Felder frei sein. Füllt schon die erste Karte das Brett, endet es sofort. |
| Freie Phase | Deine nächste Karte darf eine beliebige Phase bekommen, die du beim Legen wählst. |
| Schutzschild | Bis zu k deiner Karten können bis Brettende nicht durch Zyklen des Gegners übernommen werden. |
| Felder sperren | Bis zu k freie Felder sind für die nächsten t Züge des Gegners gesperrt. Legst du selbst auf ein gesperrtes Feld, fällt die Sperre weg. |
| Hände tauschen | Du tauschst deine Hand mit der des Gegners; die Handgrößen bleiben bei den Spielern. |
| Blick auf die Hand | Du siehst die Hand des Gegners bis Brettende, immer aktuell. Das sieht nur der Wirkende; dass jemand schaut, ist öffentlich. |
| Neu ziehen | Du wirfst deine Hand ab und ziehst neu, in diesem Zug mit einer Karte mehr. |
| Phasen verschieben | Bis zu k Karten auf dem Brett wandern um eine Phase vor oder zurück (eine Richtung für alle gewählten Karten). Ohne Punkte. |
| Neutrale übernehmen | Bis zu k neutrale Karten werden zu deinen. |
| Karten tauschen | Zwei Karten auf dem Brett tauschen den Platz (mit Besitzer und Schutz). Ohne Punkte. |
| Zyklus-Bonus | Der nächste Mondzyklus, den du legst oder verlängerst, bringt +n Punkte. Gilt über das Brett hinaus. |

Phasen verschieben und Karten tauschen erzeugen keine Punkte, auch wenn dadurch Paare oder Ketten entstehen; gewertet wird nur das Legen.

### Alle 48 Wildcards

| Monat | Wildcard | Effekt | Wirkung | Himmelsinfo |
|---|---|---|---|---|
| Januar | Quadrantiden | Paarbonus | Bis Brettende sind deine Phasen- und Vollmondpaare je +1 Punkt wert. | Die Quadrantiden erreichen um den 3. und 4. Januar ihr Maximum; ihr Radiant liegt im ehemaligen Sternbild Mauerquadrant. |
| Januar | Wolfsmond | Punkte klauen | Bis Brettende gehen alle Punkte, die dein Gegner durch Legen erzielt, an dich. Er behält nur den Endbonus seiner Karten. | Im Winter steht die Sonne tief, der Vollmond ihr gegenüber dagegen hoch am Himmel. |
| Januar | Perihel | Karte klauen | Du siehst die Hand deines Gegners kurz und nimmst dir eine Karte daraus. Bis Brettende hast du eine Handkarte mehr, er eine weniger. | Anfang Januar erreicht die Erde den sonnennächsten Punkt ihrer Bahn, das Perihel, in rund 147 Millionen Kilometern Abstand. |
| Januar | Steinbock | Neutrale räumen | Alle neutralen Karten verlassen das Brett; ihre Felder werden wieder frei. | Im Lauf des Januars wandert die Sonne vom Sternbild Schütze in das Sternbild Steinbock. |
| Februar | Sirius | Doppelzug | Du legst in diesem Zug zwei Karten nacheinander. | Sirius im Sternbild Großer Hund ist der hellste Stern am Nachthimmel und im Winter am Abend gut zu sehen. |
| Februar | Wassermann | Freie Phase | Deine nächste Karte darf eine beliebige Mondphase zeigen, die du beim Legen wählst. | Mitte Februar wechselt die Sonne vom Sternbild Steinbock in das Sternbild Wassermann. |
| Februar | Orion | Schutzschild | Wähle bis zu 2 deiner Karten: Zyklen deines Gegners können sie bis Brettende nicht übernehmen. | Der Orion mit seinen drei Gürtelsternen ist im Februar am Abend gut zu sehen. |
| Februar | Schneemond | Felder sperren | Sperre bis zu 2 freie Felder für die nächsten 2 Züge deines Gegners. | Ein Mondumlauf von Vollmond zu Vollmond dauert 29,5 Tage – länger als der Februar. Deshalb kann in diesem Monat der Vollmond ausfallen. |
| März | Tagundnachtgleiche | Hände tauschen | Tausche deine Hand mit der Hand deines Gegners. | Um den 20. März sind Tag und Nacht fast gleich lang, und die Sonne geht fast genau im Osten auf. |
| März | Fische | Blick auf die Hand | Du siehst die Hand deines Gegners bis Brettende. | Der Frühlingspunkt, an dem die Sonne zu Frühlingsbeginn den Himmelsäquator quert, liegt heute im Sternbild Fische. |
| März | Wurmmond | Neu ziehen | Wirf deine Hand ab und ziehe neu – in diesem Zug mit einer Karte mehr. | Nach der Tagundnachtgleiche sind die Tage auf der Nordhalbkugel länger als die Nächte. |
| März | Ostermond | Phasen verschieben | Verschiebe die Phase von bis zu 2 Karten auf dem Brett um eine Stufe vor oder zurück (ohne Punkte). | Ostern wird nach dem ersten Vollmond nach Frühlingsbeginn berechnet und fällt auf den darauffolgenden Sonntag. |
| April | Lyriden | Neutrale übernehmen | Mache bis zu 2 neutrale Karten zu deinen. | Die Lyriden erreichen um den 22. April ihr Maximum; sie stammen vom Kometen Thatcher und sind seit über 2000 Jahren bekannt. |
| April | Widder | Karten tauschen | Vertausche zwei Karten auf dem Brett (ohne Punkte). | Mitte April wechselt die Sonne vom Sternbild Fische in das Sternbild Widder. |
| April | Arktur | Zyklus-Bonus | Der nächste Mondzyklus, den du legst oder verlängerst, bringt +3 Punkte (gilt über das Brett hinaus, bis er gelingt). | Der orangefarbene Stern Arktur im Sternbild Bootes ist im Frühjahr am Abendhimmel hoch im Osten zu finden. |
| April | Rosa Mond | Paarbonus | Bis Brettende sind deine Phasen- und Vollmondpaare je +1 Punkt wert. | Der Mond wirkt tief am Horizont größer – das ist eine optische Täuschung, gemessen ist er dort nicht größer. |
| Mai | Eta-Aquariden | Punkte klauen | Bis Brettende gehen alle Punkte, die dein Gegner durch Legen erzielt, an dich. Er behält nur den Endbonus seiner Karten. | Die Eta-Aquariden erreichen Anfang Mai ihr Maximum; ihre Staubteilchen stammen vom Halleyschen Kometen. |
| Mai | Stier | Karte klauen | Du siehst die Hand deines Gegners kurz und nimmst dir eine Karte daraus. Bis Brettende hast du eine Handkarte mehr, er eine weniger. | Mitte Mai wandert die Sonne in das Sternbild Stier. |
| Mai | Plejaden | Neutrale räumen | Alle neutralen Karten verlassen das Brett; ihre Felder werden wieder frei. | Die Plejaden sind ein offener Sternhaufen im Sternbild Stier, etwa 440 Lichtjahre von uns entfernt. |
| Mai | Blumenmond | Doppelzug | Du legst in diesem Zug zwei Karten nacheinander. | Zwischen zwei gleichen Mondphasen vergehen im Schnitt 29,5 Tage; deshalb gibt es manchmal zwei Vollmonde in einem Kalendermonat. |
| Juni | Sommersonnenwende | Freie Phase | Deine nächste Karte darf eine beliebige Mondphase zeigen, die du beim Legen wählst. | Um den 21. Juni erreicht die Sonne ihren höchsten Stand; es ist der längste Tag auf der Nordhalbkugel. |
| Juni | Zwillinge | Schutzschild | Wähle bis zu 3 deiner Karten: Zyklen deines Gegners können sie bis Brettende nicht übernehmen. | Im Juni zieht die Sonne durch die Sternbilder Stier und Zwillinge. |
| Juni | Erdbeermond | Felder sperren | Sperre bis zu 2 freie Felder für die nächsten 2 Züge deines Gegners. | Der Vollmond im Juni steht tief am Himmel, weil die Sonne hoch steht und der Vollmond ihr gegenüberliegt. |
| Juni | Leuchtende Nachtwolken | Hände tauschen | Tausche deine Hand mit der Hand deines Gegners. | Rund um die Sommersonnenwende sind in manchen Nächten Leuchtende Nachtwolken in etwa 80 Kilometern Höhe zu sehen. |
| Juli | Aphel | Blick auf die Hand | Du siehst die Hand deines Gegners bis Brettende. | Anfang Juli ist die Erde am weitesten von der Sonne entfernt (Aphel, rund 152 Millionen Kilometer). |
| Juli | Sommerdreieck | Neu ziehen | Wirf deine Hand ab und ziehe neu – in diesem Zug mit einer Karte mehr. | Wega, Deneb und Atair bilden das auffällige Sommerdreieck am Abendhimmel. |
| Juli | Krebs | Phasen verschieben | Verschiebe die Phase von bis zu 3 Karten auf dem Brett um eine Stufe vor oder zurück (ohne Punkte). | Ab Ende Juli steht die Sonne im Sternbild Krebs, einem unauffälligen Sternbild ohne helle Sterne. |
| Juli | Mondlandung | Neutrale übernehmen | Mache bis zu 1 neutrale Karte zu deinen. | Am 20. Juli 1969 landete Apollo 11 im Mare Tranquillitatis, dem Meer der Ruhe. |
| August | Perseiden | Karten tauschen | Vertausche zwei Karten auf dem Brett (ohne Punkte). | Die Perseiden erreichen um den 12. August ihr Maximum; ihr Ursprung ist der Komet Swift-Tuttle. |
| August | Löwe | Zyklus-Bonus | Der nächste Mondzyklus, den du legst oder verlängerst, bringt +4 Punkte (gilt über das Brett hinaus, bis er gelingt). | Im August zieht die Sonne vom Sternbild Krebs ins Sternbild Löwe, dessen hellster Stern Regulus ist. |
| August | Milchstraße | Paarbonus | Bis Brettende sind deine Phasen- und Vollmondpaare je +2 Punkte wert. | Im Spätsommer ist die Milchstraße in dunklen Nächten gut zu sehen; sie ist unsere Heimatgalaxie von innen betrachtet. |
| August | Stör-Mond | Punkte klauen | Bis Brettende gehen alle Punkte, die dein Gegner durch Legen erzielt, an dich. Er behält nur den Endbonus seiner Karten. | Bei Vollmond und Neumond stehen Sonne, Erde und Mond in einer Linie; dann fallen die Gezeiten besonders stark aus (Springflut). |
| September | Herbstanfang | Karte klauen | Du siehst die Hand deines Gegners kurz und nimmst dir eine Karte daraus. Bis Brettende hast du eine Handkarte mehr, er eine weniger. | Um den 22. oder 23. September sind Tag und Nacht fast gleich lang; der Herbst beginnt astronomisch. |
| September | Jungfrau | Neutrale räumen | Alle neutralen Karten verlassen das Brett; ihre Felder werden wieder frei. | Mitte September wandert die Sonne vom Sternbild Löwe in das Sternbild Jungfrau, dessen hellster Stern Spica ist. |
| September | Herbstviereck | Doppelzug | Du legst in diesem Zug zwei Karten nacheinander. | Das große Viereck des Pegasus ist im Herbst am Abendhimmel gut zu finden. |
| September | Erntemond | Freie Phase | Deine nächste Karte darf eine beliebige Mondphase zeigen, die du beim Legen wählst. | Rund um die Herbst-Tagundnachtgleiche geht der Vollmond an aufeinanderfolgenden Abenden fast zur gleichen Zeit auf. |
| Oktober | Orioniden | Schutzschild | Wähle bis zu 2 deiner Karten: Zyklen deines Gegners können sie bis Brettende nicht übernehmen. | Die Orioniden erreichen um den 21. Oktober ihr Maximum; sie stammen ebenfalls vom Halleyschen Kometen. |
| Oktober | Antares | Felder sperren | Sperre bis zu 3 freie Felder für die nächsten 1 Zug deines Gegners. | Antares, der Hauptstern des Skorpions, ist ein roter Überriese und leuchtet auffällig rötlich. |
| Oktober | Draconiden | Hände tauschen | Tausche deine Hand mit der Hand deines Gegners. | Die Draconiden um den 8. Oktober sind ein Meteorstrom mit schwankender Stärke; ihr Ursprung ist der Komet Giacobini-Zinner. |
| Oktober | Jägermond | Blick auf die Hand | Du siehst die Hand deines Gegners bis Brettende. | Nach der Herbst-Tagundnachtgleiche werden die Nächte länger als die Tage. |
| November | Leoniden | Neu ziehen | Wirf deine Hand ab und ziehe neu – in diesem Zug mit einer Karte mehr. | Die Leoniden erreichen um den 17. und 18. November ihr Maximum; 1833 und 1966 erlebten Beobachter spektakuläre Meteorstürme. |
| November | Tauriden | Phasen verschieben | Verschiebe die Phase von bis zu 2 Karten auf dem Brett um eine Stufe vor oder zurück (ohne Punkte). | Die Tauriden sind ein langsamer Meteorstrom mit hellen Feuerkugeln; sie stammen vom Kometen Encke. |
| November | Schlangenträger | Neutrale übernehmen | Mache bis zu 3 neutrale Karten zu deinen. | Ende November wandert die Sonne durch den Schlangenträger – das 13. Sternbild entlang der Ekliptik. |
| November | Bibermond | Karten tauschen | Vertausche zwei Karten auf dem Brett (ohne Punkte). | Bei Neumond ist die Nacht am dunkelsten; dann ist in dunkler Umgebung sogar die Andromedagalaxie mit bloßem Auge zu erahnen. |
| Dezember | Geminiden | Zyklus-Bonus | Der nächste Mondzyklus, den du legst oder verlängerst, bringt +3 Punkte (gilt über das Brett hinaus, bis er gelingt). | Die Geminiden erreichen um den 14. Dezember ihr Maximum und stammen vom Asteroiden Phaethon. |
| Dezember | Wintersonnenwende | Paarbonus | Bis Brettende sind deine Phasen- und Vollmondpaare je +2 Punkte wert. | Um den 21. Dezember steht die Sonne am tiefsten; es ist der kürzeste Tag auf der Nordhalbkugel. |
| Dezember | Ursiden | Punkte klauen | Bis Brettende gehen alle Punkte, die dein Gegner durch Legen erzielt, an dich. Er behält nur den Endbonus seiner Karten. | Die Ursiden um den 22. Dezember stammen vom Kometen Tuttle und sind ein eher schwacher Meteorstrom. |
| Dezember | Polarstern | Karte klauen | Du siehst die Hand deines Gegners kurz und nimmst dir eine Karte daraus. Bis Brettende hast du eine Handkarte mehr, er eine weniger. | Der Polarstern steht fast genau über dem Nordpol und bleibt im Lauf der Nacht an seinem Platz am Himmel. |


## 7. Mondfakten

Auf dem Brett und in den Wildcard-Texten stehen kurze, belegbare Aussagen zum Himmel. Zusätzlich zeigt jeder Monat zwei Fakten:

**Januar – Wolfsmond**

- Anfang Januar ist die Erde der Sonne am nächsten (Perihel, rund 147 Millionen Kilometer) – trotzdem ist bei uns Winter, weil die Erdachse geneigt ist.
- Ein Umlauf des Mondes um die Erde dauert etwa 27,3 Tage; von Neumond zu Neumond vergehen dagegen im Mittel 29,5 Tage.

**Februar – Schneemond**

- Der Mond zeigt der Erde immer dieselbe Seite, weil seine Eigendrehung genauso lange dauert wie ein Umlauf (gebundene Rotation).
- Der Mond ist im Mittel rund 384.400 Kilometer von der Erde entfernt.

**März – Wurmmond**

- Der Name Wurmmond erinnert daran, dass im Frühjahr der Boden auftaut und Regenwürmer wieder an die Oberfläche kommen.
- Der Mond entfernt sich jedes Jahr um rund 3,8 Zentimeter von der Erde.

**April – Rosa Mond**

- Der Rosa Mond ist nicht rosa: Sein Name geht auf eine rosa blühende Pflanze zurück, die in Nordamerika im April blüht.
- Der Mond wirft nur rund ein Zehntel des Sonnenlichts zurück, das ihn trifft – seine Oberfläche ist sehr dunkel.

**Mai – Blumenmond**

- Der Blumenmond heißt so, weil im Mai in Mitteleuropa die Blütezeit ihren Höhepunkt erreicht.
- Auf dem Mond ist die Schwerkraft nur etwa ein Sechstel so stark wie auf der Erde.

**Juni – Erdbeermond**

- Der Name Erdbeermond erinnert an die Erdbeerernte im Juni.
- Der Mond hat keine nennenswerte Atmosphäre; deshalb ist sein Himmel auch am Tag schwarz.

**Juli – Hirschmond**

- Der Name Hirschmond erinnert daran, dass Hirschen im Juli das Geweih neu wächst.
- Die dunklen Flecken auf dem Mond heißen Maria (Meere), sind aber erstarrte Lavaebenen.

**August – Stör-Mond**

- Der Name Stör-Mond geht auf die Fischer zurück, die im August besonders gut Störe fangen konnten.
- Der Mond leuchtet nicht selbst: Sein Licht ist reflektiertes Sonnenlicht.

**September – Erntemond**

- Als Erntemond bezeichnet man den Vollmond, der der Herbst-Tagundnachtgleiche am nächsten liegt – er kann also auch im Oktober stattfinden.
- Die meisten Mondkrater sind Einschlagkrater von Asteroiden und Kometen.

**Oktober – Jägermond**

- Der Jägermond folgt auf den Erntemond: Die Felder sind abgeerntet, und im hellen Mondlicht ließ sich gut jagen.
- Mondfinsternisse gibt es nur bei Vollmond, Sonnenfinsternisse nur bei Neumond.

**November – Bibermond**

- Der Name Bibermond erinnert daran, dass die Biber im November ihre Dämme für den Winter fertigstellen.
- Ein Tag auf dem Mond dauert etwa 29,5 Erdentage: rund zwei Wochen Sonnenlicht, dann rund zwei Wochen Nacht.

**Dezember – Kalter Mond**

- Der Vollmond im Dezember steht hoch am Himmel, fast so hoch wie die Sommersonne mittags.
- Auf dem Mond schwanken die Temperaturen zwischen rund minus 170 und plus 120 Grad Celsius.


## 8. Einstellungen

| Einstellung | Werte | Standard |
|---|---|---|
| Monat | zufällig, gemischt, Januar bis Dezember | zufällig |
| Bretter pro Match | 1–9 | 3 |
| Reihenfolge der Bretter | leicht→schwer, schwer→leicht, zufällig | leicht→schwer |
| Neutrale Karten | wie auf dem Brett, keine, zusätzlich zufällige | wie auf dem Brett |
| Handkarten | 2–5 | 3 |
| Punkte Phasenpaar / Vollmondpaar | 0–3 / 0–4 | 1 / 2 |
| Kürzester Mondzyklus | 3–5 | 3 |
| Endbonus | an / aus | an |
| Wildcards | aus, die vier des Monats, zwei aus vier (Draft) | die vier des Monats |
| Wertung | Punkte, Bretter | Punkte |
| Anfangsspieler | zufällig, der erste Platz | zufällig |
| Zugzeit | 0 (aus) bis 120 s | aus |
| Punkte-Vorschau | an / aus | an |

Beim Draft gilt dieselbe Zugzeit mindestens 20 Sekunden für die Wahl; läuft sie ab, werden zwei Wildcards zufällig zugeteilt.

## 9. Die 108 Bretter

Alle Bretter sind selbst entworfen: Form und Name folgen dem Monatsmotiv, Brett 1 hat 6–8 Felder und keine neutralen Karten, Brett 9 hat 22–26 Felder und mehrere neutrale Karten, innerhalb eines Monats wächst die Größe von Brett zu Brett.

### Januar (Wolfsmond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Heulender Winkel | 7 | Sechseck | 0 |
| 2 | Eisiges Feld | 9 | orthogonal | 1 |
| 3 | Verschneite Sanduhr | 11 | Sechseck | 1 |
| 4 | Nächtliche Sichel | 13 | diagonal | 2 |
| 5 | Frostige Sichel | 15 | orthogonal | 3 |
| 6 | Einsamer Winkel | 18 | Sechseck | 3 |
| 7 | Grimmiges Feld | 20 | diagonal | 4 |
| 8 | Wilder Pfeil | 24 | orthogonal | 5 |
| 9 | Winterliche Raute | 25 | Sechseck | 6 |

### Februar (Schneemond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Glitzerndes Dreieck | 6 | Sechseck | 0 |
| 2 | Stilles Feld | 8 | orthogonal | 1 |
| 3 | Weißes Dreieck | 10 | diagonal | 1 |
| 4 | Klirrendes Feld | 12 | orthogonal | 2 |
| 5 | Gefrorene Sichel | 15 | Sechseck | 3 |
| 6 | Funkelnde Sichel | 17 | Sechseck | 3 |
| 7 | Tiefer Pfeil | 21 | Sechseck | 4 |
| 8 | Zarter Pfeil | 22 | diagonal | 5 |
| 9 | Flockige Raute | 25 | orthogonal | 6 |

### März (Wurmmond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Erwachendes Feld | 8 | orthogonal | 0 |
| 2 | Feuchter Winkel | 10 | Sechseck | 1 |
| 3 | Sprießendes Feld | 12 | orthogonal | 1 |
| 4 | Taufrischer Winkel | 14 | diagonal | 2 |
| 5 | Kriechender Zickzack | 16 | Sechseck | 3 |
| 6 | Weiche Tanne | 18 | diagonal | 3 |
| 7 | Frühes Dreieck | 21 | orthogonal | 4 |
| 8 | Lockerer Pfeil | 24 | Sechseck | 5 |
| 9 | Keimende Raute | 25 | diagonal | 6 |

### April (Rosa Mond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Rosiger Winkel | 7 | Sechseck | 0 |
| 2 | Launisches Feld | 8 | orthogonal | 1 |
| 3 | Blühende Sichel | 10 | Sechseck | 1 |
| 4 | Duftende Sichel | 13 | diagonal | 2 |
| 5 | Sanfte Pyramide | 16 | orthogonal | 3 |
| 6 | Knospende Sanduhr | 19 | Sechseck | 3 |
| 7 | Windiges Dreieck | 21 | diagonal | 4 |
| 8 | Helles Feld | 24 | orthogonal | 5 |
| 9 | Heitere Raute | 25 | Sechseck | 6 |

### Mai (Blumenmond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Bunter Winkel | 7 | Sechseck | 0 |
| 2 | Summendes Feld | 9 | orthogonal | 1 |
| 3 | Blütenreiche Sichel | 11 | diagonal | 1 |
| 4 | Sonniger Winkel | 13 | orthogonal | 2 |
| 5 | Üppiges Dreieck | 15 | Sechseck | 3 |
| 6 | Leuchtender Pfeil | 18 | orthogonal | 3 |
| 7 | Duftiges Feld | 20 | Sechseck | 4 |
| 8 | Fröhlicher Pfeil | 24 | diagonal | 5 |
| 9 | Wiesenfrische Raute | 25 | orthogonal | 6 |

### Juni (Erdbeermond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Süßes Dreieck | 6 | Sechseck | 0 |
| 2 | Reifer Winkel | 8 | Sechseck | 1 |
| 3 | Rotes Dreieck | 10 | Sechseck | 1 |
| 4 | Saftige Sichel | 12 | diagonal | 2 |
| 5 | Sommerliche Sichel | 15 | Sechseck | 3 |
| 6 | Langer Winkel | 17 | diagonal | 3 |
| 7 | Strahlendes Feld | 20 | orthogonal | 4 |
| 8 | Warmer Pfeil | 22 | Sechseck | 5 |
| 9 | Goldene Raute | 25 | diagonal | 6 |

### Juli (Hirschmond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Stolzer Winkel | 8 | Sechseck | 0 |
| 2 | Kräftiges Dreieck | 10 | Sechseck | 1 |
| 3 | Mächtige Sichel | 12 | Sechseck | 1 |
| 4 | Sengender Winkel | 14 | diagonal | 2 |
| 5 | Schwüle Pyramide | 16 | orthogonal | 3 |
| 6 | Weiter Pfeil | 18 | Sechseck | 3 |
| 7 | Flirrender Pfeil | 21 | diagonal | 4 |
| 8 | Trockene Raute | 25 | orthogonal | 5 |
| 9 | Edle Raute | 25 | Sechseck | 6 |

### August (Stör-Mond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Silberner Ring | 8 | Sechseck | 0 |
| 2 | Gleitende Sichel | 8 | diagonal | 1 |
| 3 | Schimmerndes Dreieck | 10 | diagonal | 1 |
| 4 | Träge Raute | 13 | Sechseck | 2 |
| 5 | Mondheller Zickzack | 16 | Sechseck | 3 |
| 6 | Flinke Linse | 19 | Sechseck | 3 |
| 7 | Schuppiges Dreieck | 21 | Sechseck | 4 |
| 8 | Wacher Pfeil | 24 | diagonal | 5 |
| 9 | Uralte Raute | 25 | orthogonal | 6 |

### September (Erntemond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Reicher Ring | 8 | Sechseck | 0 |
| 2 | Volle Pyramide | 9 | Sechseck | 1 |
| 3 | Schwere Sanduhr | 11 | Sechseck | 1 |
| 4 | Gesegnete Scheibe | 13 | diagonal | 2 |
| 5 | Fleißiges Dreieck | 15 | Sechseck | 3 |
| 6 | Satte Tanne | 18 | diagonal | 3 |
| 7 | Reifender Pfeil | 21 | orthogonal | 4 |
| 8 | Wogende Raute | 25 | Sechseck | 5 |
| 9 | Bernsteinfarbenes Feld | 25 | diagonal | 6 |

### Oktober (Jägermond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Pirschender Ring | 8 | Sechseck | 0 |
| 2 | Scharfe Pyramide | 9 | Sechseck | 1 |
| 3 | Neblige Tanne | 10 | Sechseck | 1 |
| 4 | Herbstliche Scheibe | 13 | diagonal | 2 |
| 5 | Wachsame Pyramide | 16 | orthogonal | 3 |
| 6 | Rauhe Tanne | 17 | Sechseck | 3 |
| 7 | Dunkle Sanduhr | 19 | diagonal | 4 |
| 8 | Späte Sanduhr | 19 | Sechseck | 5 |
| 9 | Schneller Pfeil | 25 | Sechseck | 6 |

### November (Bibermond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Emsiger Ring | 8 | Sechseck | 0 |
| 2 | Nasse Tanne | 10 | Sechseck | 1 |
| 3 | Graue Scheibe | 13 | diagonal | 1 |
| 4 | Dichte Scheibe | 13 | Sechseck | 2 |
| 5 | Starke Pyramide | 16 | Sechseck | 3 |
| 6 | Kluge Tanne | 18 | Sechseck | 3 |
| 7 | Nebelige Sanduhr | 19 | Sechseck | 4 |
| 8 | Verwobenes Feld | 24 | diagonal | 5 |
| 9 | Zähes Feld | 25 | orthogonal | 6 |

### Dezember (Kalter Mond)

| Brett | Name | Felder | Verbindung | Neutrale Karten |
|---|---|---|---|---|
| 1 | Kalter Ring | 8 | Sechseck | 0 |
| 2 | Klare Pyramide | 9 | Sechseck | 1 |
| 3 | Heilige Tanne | 10 | Sechseck | 1 |
| 4 | Eisklare Scheibe | 13 | diagonal | 2 |
| 5 | Sternklare Pyramide | 16 | Sechseck | 3 |
| 6 | Lichterfüllte Sanduhr | 19 | diagonal | 3 |
| 7 | Verschlafene Sanduhr | 19 | Sechseck | 4 |
| 8 | Knisterndes Feld | 24 | Sechseck | 5 |
| 9 | Ewige Raute | 25 | diagonal | 6 |


## 10. Bots

- **Leicht:** meist zufällige Züge, nimmt Punkte nur manchmal mit, setzt Wildcards selten und zufällig ein.
- **Mittel:** wählt den Zug mit dem besten Gewinn (Punkte, übernommene Karten, Endbonus) und zieht ab, was der Gegner danach voraussichtlich legen kann. Er schätzt die Gegnerhand aus den noch nicht gespielten Karten des Stapels. Wildcards setzt er ein, wenn der geschätzte Nutzen eine Schwelle übersteigt.
- **Schwer:** wie Mittel, aber mit Stichproben möglicher Gegnerhände (er rechnet zwei Züge voraus: eigener Zug, Antwort des Gegners, eigener Folgezug), prüft alle Wildcards mit Zielwahl und rechnet ihren Nutzen aus. Sieht er die Gegnerhand (Blick auf die Hand), nutzt er sie.

Gemessen in Testläufen (je 16 Matches mit drei Brettern, Seiten getauscht): Schwer gewinnt fast alle Matches gegen Leicht, Mittel ebenso, Schwer schlägt Mittel klar. Bots kennen nur ihre eigene Sicht, nie die verdeckten Karten.

## 11. Ausgewogenheit (Messwerte)

Aus 240 Einzelbrettern zwischen zwei mittleren Bots (Monat reihum, zufälliges Brett):

- **Anfangsspieler:** gewinnt etwa 52 % der Bretter ohne Wildcards (126 : 103, 11 unentschieden) und etwa 58 % mit Wildcards (138 : 80, 22 unentschieden). Bei ungerader Feldzahl legt er eine Karte mehr. Weil der Anfangsspieler von Brett zu Brett wechselt, gleicht sich das im Match aus. Bei einer ungeraden Zahl von Brettern beginnt der erste Spieler einmal öfter; wer das vermeiden will, spielt eine gerade Zahl.
- **Punkte je Spieler und Brett:** klein (bis 10 Felder) etwa 10, mittel (11–18) etwa 22 bis 23, groß (ab 19) etwa 42 bis 46 – der Schwierigkeitsanstieg über die Bretter ist also deutlich.
- Lange Zyklen werden hin- und hergeklaut. Das ist gewollt, macht aber große Bretter volatil: Der letzte lange Zyklus entscheidet oft das Brett.

## 12. Rechtliches und Originalität

Das Halbmond-Duell ist ein **eigenständiges Spiel**. Es teilt mit anderen Mondphasen-Kartenspielen nur die allgemeine Idee (Karten mit Mondphasen auf ein Brett legen, Paare und Ketten bringen Punkte), und Spielideen sind nicht geschützt. Übernommen wurde **nichts** Geschütztes: weder Name noch Grafiken, Kartenmotive, Brettformen, Texte oder Regelwortlaut eines Vorbilds. Alle Karten sind eigene SVG-Zeichnungen, alle Bretter, Wildcards, Namen und Texte sind selbst entworfen, die Himmelsinformationen sind allgemein bekanntes Wissen in eigenen Worten.
