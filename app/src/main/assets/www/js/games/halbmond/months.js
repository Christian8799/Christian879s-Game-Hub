// Die zwölf Monate des Halbmond-Duells: deutscher Name des Vollmonds, Farbpalette für die Optik,
// kurze Mond- und Himmelsfakten und je vier Wildcards. Jede Wildcard trägt eine Himmelsinformation
// (text) und verweist auf einen Effekt aus effects.js (effect + params). Die vier Wildcards eines
// Monats haben verschiedene Effekte; über das Jahr kehren die 15 Effekte unter neuen Namen wieder.
//
// Palette: sky/sky2 = Brett-Hintergrund (dunkel), accent = Linien und Hervorhebungen,
// glow = Licht des Mondes auf den Karten.

export const MONTHS = [
  {
    id: 1, name: 'Januar', fullMoon: 'Wolfsmond',
    palette: { sky: '#1b2d4f', sky2: '#2c4a7a', accent: '#8fd3ff', glow: '#eaf6ff' },
    facts: [
      'Anfang Januar ist die Erde der Sonne am nächsten (Perihel, rund 147 Millionen Kilometer) – trotzdem ist bei uns Winter, weil die Erdachse geneigt ist.',
      'Ein Umlauf des Mondes um die Erde dauert etwa 27,3 Tage; von Neumond zu Neumond vergehen dagegen im Mittel 29,5 Tage.',
    ],
    wildcards: [
      { id: 'jan-quadrantiden', name: 'Quadrantiden', effect: 'pairBonus', params: { n: 1 }, popup: 'Sternschnuppen-Regen!',
        text: 'Die Quadrantiden erreichen um den 3. und 4. Januar ihr Maximum; ihr Radiant liegt im ehemaligen Sternbild Mauerquadrant.' },
      { id: 'jan-wolfsmond', name: 'Wolfsmond', effect: 'stealPoints', params: {}, popup: 'Das Rudel jagt!',
        text: 'Im Winter steht die Sonne tief, der Vollmond ihr gegenüber dagegen hoch am Himmel.' },
      { id: 'jan-perihel', name: 'Perihel', effect: 'stealCard', params: {}, popup: 'Karte geklaut!',
        text: 'Anfang Januar erreicht die Erde den sonnennächsten Punkt ihrer Bahn, das Perihel, in rund 147 Millionen Kilometern Abstand.' },
      { id: 'jan-steinbock', name: 'Steinbock', effect: 'clearNeutral', params: {}, popup: 'Freie Bahn!',
        text: 'Im Lauf des Januars wandert die Sonne vom Sternbild Schütze in das Sternbild Steinbock.' },
    ],
  },
  {
    id: 2, name: 'Februar', fullMoon: 'Schneemond',
    palette: { sky: '#2b3361', sky2: '#4a5aa0', accent: '#c7d2ff', glow: '#ffffff' },
    facts: [
      'Der Mond zeigt der Erde immer dieselbe Seite, weil seine Eigendrehung genauso lange dauert wie ein Umlauf (gebundene Rotation).',
      'Der Mond ist im Mittel rund 384.400 Kilometer von der Erde entfernt.',
    ],
    wildcards: [
      { id: 'feb-sirius', name: 'Sirius', effect: 'doubleTurn', params: {}, popup: 'Doppelt hell!',
        text: 'Sirius im Sternbild Großer Hund ist der hellste Stern am Nachthimmel und im Winter am Abend gut zu sehen.' },
      { id: 'feb-wassermann', name: 'Wassermann', effect: 'wildPhase', params: {}, popup: 'Frei gewählt!',
        text: 'Mitte Februar wechselt die Sonne vom Sternbild Steinbock in das Sternbild Wassermann.' },
      { id: 'feb-orion', name: 'Orion', effect: 'shield', params: { k: 2 }, popup: 'Schutzschild!',
        text: 'Der Orion mit seinen drei Gürtelsternen ist im Februar am Abend gut zu sehen.' },
      { id: 'feb-schneemond', name: 'Schneemond', effect: 'lockSlots', params: { k: 2, t: 2 }, popup: 'Zugefroren!',
        text: 'Ein Mondumlauf von Vollmond zu Vollmond dauert 29,5 Tage – länger als der Februar. Deshalb kann in diesem Monat der Vollmond ausfallen.' },
    ],
  },
  {
    id: 3, name: 'März', fullMoon: 'Wurmmond',
    palette: { sky: '#2f3a2a', sky2: '#4f6b3a', accent: '#c5e08a', glow: '#f6ffd9' },
    facts: [
      'Der Name Wurmmond erinnert daran, dass im Frühjahr der Boden auftaut und Regenwürmer wieder an die Oberfläche kommen.',
      'Der Mond entfernt sich jedes Jahr um rund 3,8 Zentimeter von der Erde.',
    ],
    wildcards: [
      { id: 'mar-tagundnachtgleiche', name: 'Tagundnachtgleiche', effect: 'swapHands', params: {}, popup: 'Alles getauscht!',
        text: 'Um den 20. März sind Tag und Nacht fast gleich lang, und die Sonne geht fast genau im Osten auf.' },
      { id: 'mar-fische', name: 'Fische', effect: 'peek', params: {}, popup: 'Blick in die Karten!',
        text: 'Der Frühlingspunkt, an dem die Sonne zu Frühlingsbeginn den Himmelsäquator quert, liegt heute im Sternbild Fische.' },
      { id: 'mar-wurmmond', name: 'Wurmmond', effect: 'redraw', params: {}, popup: 'Neu gemischt!',
        text: 'Nach der Tagundnachtgleiche sind die Tage auf der Nordhalbkugel länger als die Nächte.' },
      { id: 'mar-ostermond', name: 'Ostermond', effect: 'shiftPhase', params: { k: 2 }, popup: 'Phasenwandel!',
        text: 'Ostern wird nach dem ersten Vollmond nach Frühlingsbeginn berechnet und fällt auf den darauffolgenden Sonntag.' },
    ],
  },
  {
    id: 4, name: 'April', fullMoon: 'Rosa Mond',
    palette: { sky: '#5a2a4a', sky2: '#9c4f7c', accent: '#ffb3d1', glow: '#fff0f6' },
    facts: [
      'Der Rosa Mond ist nicht rosa: Sein Name geht auf eine rosa blühende Pflanze zurück, die in Nordamerika im April blüht.',
      'Der Mond wirft nur rund ein Zehntel des Sonnenlichts zurück, das ihn trifft – seine Oberfläche ist sehr dunkel.',
    ],
    wildcards: [
      { id: 'apr-lyriden', name: 'Lyriden', effect: 'claimNeutral', params: { k: 2 }, popup: 'Sternschnuppen!',
        text: 'Die Lyriden erreichen um den 22. April ihr Maximum; sie stammen vom Kometen Thatcher und sind seit über 2000 Jahren bekannt.' },
      { id: 'apr-widder', name: 'Widder', effect: 'swapCards', params: {}, popup: 'Plätze getauscht!',
        text: 'Mitte April wechselt die Sonne vom Sternbild Fische in das Sternbild Widder.' },
      { id: 'apr-arktur', name: 'Arktur', effect: 'cycleBonus', params: { n: 3 }, popup: 'Zyklus-Segen!',
        text: 'Der orangefarbene Stern Arktur im Sternbild Bootes ist im Frühjahr am Abendhimmel hoch im Osten zu finden.' },
      { id: 'apr-rosa-mond', name: 'Rosa Mond', effect: 'pairBonus', params: { n: 1 }, popup: 'Rosige Zeiten!',
        text: 'Der Mond wirkt tief am Horizont größer – das ist eine optische Täuschung, gemessen ist er dort nicht größer.' },
    ],
  },
  {
    id: 5, name: 'Mai', fullMoon: 'Blumenmond',
    palette: { sky: '#3a2f66', sky2: '#6b55b0', accent: '#ffd36b', glow: '#fff8dc' },
    facts: [
      'Der Blumenmond heißt so, weil im Mai in Mitteleuropa die Blütezeit ihren Höhepunkt erreicht.',
      'Auf dem Mond ist die Schwerkraft nur etwa ein Sechstel so stark wie auf der Erde.',
    ],
    wildcards: [
      { id: 'mai-eta-aquariden', name: 'Eta-Aquariden', effect: 'stealPoints', params: {}, popup: 'Beute!',
        text: 'Die Eta-Aquariden erreichen Anfang Mai ihr Maximum; ihre Staubteilchen stammen vom Halleyschen Kometen.' },
      { id: 'mai-stier', name: 'Stier', effect: 'stealCard', params: {}, popup: 'Karte geraubt!',
        text: 'Mitte Mai wandert die Sonne in das Sternbild Stier.' },
      { id: 'mai-plejaden', name: 'Plejaden', effect: 'clearNeutral', params: {}, popup: 'Freie Bahn!',
        text: 'Die Plejaden sind ein offener Sternhaufen im Sternbild Stier, etwa 440 Lichtjahre von uns entfernt.' },
      { id: 'mai-blumenmond', name: 'Blumenmond', effect: 'doubleTurn', params: {}, popup: 'Zweimal erblüht!',
        text: 'Zwischen zwei gleichen Mondphasen vergehen im Schnitt 29,5 Tage; deshalb gibt es manchmal zwei Vollmonde in einem Kalendermonat.' },
    ],
  },
  {
    id: 6, name: 'Juni', fullMoon: 'Erdbeermond',
    palette: { sky: '#5a1f2b', sky2: '#a63247', accent: '#ff8a98', glow: '#fff0f0' },
    facts: [
      'Der Name Erdbeermond erinnert an die Erdbeerernte im Juni.',
      'Der Mond hat keine nennenswerte Atmosphäre; deshalb ist sein Himmel auch am Tag schwarz.',
    ],
    wildcards: [
      { id: 'jun-sommersonnenwende', name: 'Sommersonnenwende', effect: 'wildPhase', params: {}, popup: 'Freie Wahl!',
        text: 'Um den 21. Juni erreicht die Sonne ihren höchsten Stand; es ist der längste Tag auf der Nordhalbkugel.' },
      { id: 'jun-zwillinge', name: 'Zwillinge', effect: 'shield', params: { k: 3 }, popup: 'Schutzschild!',
        text: 'Im Juni zieht die Sonne durch die Sternbilder Stier und Zwillinge.' },
      { id: 'jun-erdbeermond', name: 'Erdbeermond', effect: 'lockSlots', params: { k: 2, t: 2 }, popup: 'Gesperrt!',
        text: 'Der Vollmond im Juni steht tief am Himmel, weil die Sonne hoch steht und der Vollmond ihr gegenüberliegt.' },
      { id: 'jun-nachtwolken', name: 'Leuchtende Nachtwolken', effect: 'swapHands', params: {}, popup: 'Hände getauscht!',
        text: 'Rund um die Sommersonnenwende sind in manchen Nächten Leuchtende Nachtwolken in etwa 80 Kilometern Höhe zu sehen.' },
    ],
  },
  {
    id: 7, name: 'Juli', fullMoon: 'Hirschmond',
    palette: { sky: '#4a3318', sky2: '#8b5e2a', accent: '#ffcf7a', glow: '#fff4d6' },
    facts: [
      'Der Name Hirschmond erinnert daran, dass Hirschen im Juli das Geweih neu wächst.',
      'Die dunklen Flecken auf dem Mond heißen Maria (Meere), sind aber erstarrte Lavaebenen.',
    ],
    wildcards: [
      { id: 'jul-aphel', name: 'Aphel', effect: 'peek', params: {}, popup: 'Weitblick!',
        text: 'Anfang Juli ist die Erde am weitesten von der Sonne entfernt (Aphel, rund 152 Millionen Kilometer).' },
      { id: 'jul-sommerdreieck', name: 'Sommerdreieck', effect: 'redraw', params: {}, popup: 'Neu gemischt!',
        text: 'Wega, Deneb und Atair bilden das auffällige Sommerdreieck am Abendhimmel.' },
      { id: 'jul-krebs', name: 'Krebs', effect: 'shiftPhase', params: { k: 3 }, popup: 'Phasenwandel!',
        text: 'Ab Ende Juli steht die Sonne im Sternbild Krebs, einem unauffälligen Sternbild ohne helle Sterne.' },
      { id: 'jul-mondlandung', name: 'Mondlandung', effect: 'claimNeutral', params: { k: 1 }, popup: 'Flagge gesetzt!',
        text: 'Am 20. Juli 1969 landete Apollo 11 im Mare Tranquillitatis, dem Meer der Ruhe.' },
    ],
  },
  {
    id: 8, name: 'August', fullMoon: 'Stör-Mond',
    palette: { sky: '#123f4a', sky2: '#1f7a8c', accent: '#7fe0e0', glow: '#e8ffff' },
    facts: [
      'Der Name Stör-Mond geht auf die Fischer zurück, die im August besonders gut Störe fangen konnten.',
      'Der Mond leuchtet nicht selbst: Sein Licht ist reflektiertes Sonnenlicht.',
    ],
    wildcards: [
      { id: 'aug-perseiden', name: 'Perseiden', effect: 'swapCards', params: {}, popup: 'Sternschnuppen!',
        text: 'Die Perseiden erreichen um den 12. August ihr Maximum; ihr Ursprung ist der Komet Swift-Tuttle.' },
      { id: 'aug-loewe', name: 'Löwe', effect: 'cycleBonus', params: { n: 4 }, popup: 'Löwenstark!',
        text: 'Im August zieht die Sonne vom Sternbild Krebs ins Sternbild Löwe, dessen hellster Stern Regulus ist.' },
      { id: 'aug-milchstrasse', name: 'Milchstraße', effect: 'pairBonus', params: { n: 2 }, popup: 'Sternenband!',
        text: 'Im Spätsommer ist die Milchstraße in dunklen Nächten gut zu sehen; sie ist unsere Heimatgalaxie von innen betrachtet.' },
      { id: 'aug-stoer-mond', name: 'Stör-Mond', effect: 'stealPoints', params: {}, popup: 'Die Flut kommt!',
        text: 'Bei Vollmond und Neumond stehen Sonne, Erde und Mond in einer Linie; dann fallen die Gezeiten besonders stark aus (Springflut).' },
    ],
  },
  {
    id: 9, name: 'September', fullMoon: 'Erntemond',
    palette: { sky: '#4d3b0f', sky2: '#a67c1a', accent: '#ffd75e', glow: '#fff6cc' },
    facts: [
      'Als Erntemond bezeichnet man den Vollmond, der der Herbst-Tagundnachtgleiche am nächsten liegt – er kann also auch im Oktober stattfinden.',
      'Die meisten Mondkrater sind Einschlagkrater von Asteroiden und Kometen.',
    ],
    wildcards: [
      { id: 'sep-herbstanfang', name: 'Herbstanfang', effect: 'stealCard', params: {}, popup: 'Karte gepflückt!',
        text: 'Um den 22. oder 23. September sind Tag und Nacht fast gleich lang; der Herbst beginnt astronomisch.' },
      { id: 'sep-jungfrau', name: 'Jungfrau', effect: 'clearNeutral', params: {}, popup: 'Feld geräumt!',
        text: 'Mitte September wandert die Sonne vom Sternbild Löwe in das Sternbild Jungfrau, dessen hellster Stern Spica ist.' },
      { id: 'sep-herbstviereck', name: 'Herbstviereck', effect: 'doubleTurn', params: {}, popup: 'Doppelzug!',
        text: 'Das große Viereck des Pegasus ist im Herbst am Abendhimmel gut zu finden.' },
      { id: 'sep-erntemond', name: 'Erntemond', effect: 'wildPhase', params: {}, popup: 'Reiche Ernte!',
        text: 'Rund um die Herbst-Tagundnachtgleiche geht der Vollmond an aufeinanderfolgenden Abenden fast zur gleichen Zeit auf.' },
    ],
  },
  {
    id: 10, name: 'Oktober', fullMoon: 'Jägermond',
    palette: { sky: '#4a2410', sky2: '#a4491b', accent: '#ff9a52', glow: '#ffeede' },
    facts: [
      'Der Jägermond folgt auf den Erntemond: Die Felder sind abgeerntet, und im hellen Mondlicht ließ sich gut jagen.',
      'Mondfinsternisse gibt es nur bei Vollmond, Sonnenfinsternisse nur bei Neumond.',
    ],
    wildcards: [
      { id: 'okt-orioniden', name: 'Orioniden', effect: 'shield', params: { k: 2 }, popup: 'Schild hoch!',
        text: 'Die Orioniden erreichen um den 21. Oktober ihr Maximum; sie stammen ebenfalls vom Halleyschen Kometen.' },
      { id: 'okt-antares', name: 'Antares', effect: 'lockSlots', params: { k: 3, t: 1 }, popup: 'Gesperrt!',
        text: 'Antares, der Hauptstern des Skorpions, ist ein roter Überriese und leuchtet auffällig rötlich.' },
      { id: 'okt-draconiden', name: 'Draconiden', effect: 'swapHands', params: {}, popup: 'Hände getauscht!',
        text: 'Die Draconiden um den 8. Oktober sind ein Meteorstrom mit schwankender Stärke; ihr Ursprung ist der Komet Giacobini-Zinner.' },
      { id: 'okt-jaegermond', name: 'Jägermond', effect: 'peek', params: {}, popup: 'Auf der Pirsch!',
        text: 'Nach der Herbst-Tagundnachtgleiche werden die Nächte länger als die Tage.' },
    ],
  },
  {
    id: 11, name: 'November', fullMoon: 'Bibermond',
    palette: { sky: '#33302b', sky2: '#5f574b', accent: '#d9b98c', glow: '#f6efe4' },
    facts: [
      'Der Name Bibermond erinnert daran, dass die Biber im November ihre Dämme für den Winter fertigstellen.',
      'Ein Tag auf dem Mond dauert etwa 29,5 Erdentage: rund zwei Wochen Sonnenlicht, dann rund zwei Wochen Nacht.',
    ],
    wildcards: [
      { id: 'nov-leoniden', name: 'Leoniden', effect: 'redraw', params: {}, popup: 'Neu gemischt!',
        text: 'Die Leoniden erreichen um den 17. und 18. November ihr Maximum; 1833 und 1966 erlebten Beobachter spektakuläre Meteorstürme.' },
      { id: 'nov-tauriden', name: 'Tauriden', effect: 'shiftPhase', params: { k: 2 }, popup: 'Phasenwandel!',
        text: 'Die Tauriden sind ein langsamer Meteorstrom mit hellen Feuerkugeln; sie stammen vom Kometen Encke.' },
      { id: 'nov-schlangentraeger', name: 'Schlangenträger', effect: 'claimNeutral', params: { k: 3 }, popup: 'Neutrale Beute!',
        text: 'Ende November wandert die Sonne durch den Schlangenträger – das 13. Sternbild entlang der Ekliptik.' },
      { id: 'nov-bibermond', name: 'Bibermond', effect: 'swapCards', params: {}, popup: 'Alles verschoben!',
        text: 'Bei Neumond ist die Nacht am dunkelsten; dann ist in dunkler Umgebung sogar die Andromedagalaxie mit bloßem Auge zu erahnen.' },
    ],
  },
  {
    id: 12, name: 'Dezember', fullMoon: 'Kalter Mond',
    palette: { sky: '#0f2a3d', sky2: '#1d5a6b', accent: '#9fe3d1', glow: '#f0fffb' },
    facts: [
      'Der Vollmond im Dezember steht hoch am Himmel, fast so hoch wie die Sommersonne mittags.',
      'Auf dem Mond schwanken die Temperaturen zwischen rund minus 170 und plus 120 Grad Celsius.',
    ],
    wildcards: [
      { id: 'dez-geminiden', name: 'Geminiden', effect: 'cycleBonus', params: { n: 3 }, popup: 'Zyklus-Segen!',
        text: 'Die Geminiden erreichen um den 14. Dezember ihr Maximum und stammen vom Asteroiden Phaethon.' },
      { id: 'dez-wintersonnenwende', name: 'Wintersonnenwende', effect: 'pairBonus', params: { n: 2 }, popup: 'Lichtblick!',
        text: 'Um den 21. Dezember steht die Sonne am tiefsten; es ist der kürzeste Tag auf der Nordhalbkugel.' },
      { id: 'dez-ursiden', name: 'Ursiden', effect: 'stealPoints', params: {}, popup: 'Beute!',
        text: 'Die Ursiden um den 22. Dezember stammen vom Kometen Tuttle und sind ein eher schwacher Meteorstrom.' },
      { id: 'dez-polarstern', name: 'Polarstern', effect: 'stealCard', params: {}, popup: 'Karte geklaut!',
        text: 'Der Polarstern steht fast genau über dem Nordpol und bleibt im Lauf der Nacht an seinem Platz am Himmel.' },
    ],
  },
];

export const getMonth = (id) => MONTHS[id - 1];

/** Alle 48 Wildcards nach ID (mit Verweis auf ihren Monat). */
export const WILDCARDS = Object.fromEntries(
  MONTHS.flatMap((m) => m.wildcards.map((w) => [w.id, { ...w, month: m.id }])),
);

export const getWildcard = (id) => (Object.prototype.hasOwnProperty.call(WILDCARDS, id) ? WILDCARDS[id] : null);
