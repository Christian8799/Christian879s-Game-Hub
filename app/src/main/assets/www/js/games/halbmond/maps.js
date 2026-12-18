// Die Bretter des Halbmond-Duells: 12 Monate × 9 Bretter, von Brett 1 (klein, ohne neutrale Karten) bis Brett 9
// (groß, mit mehreren neutralen Karten). Jedes Brett ist eine kleine ASCII-Zeichnung:
//   #  freies Feld            .  leer (kein Feld)            0–7  Feld mit neutraler Karte dieser Mondphase
// Die Verbindungsregel (r) macht aus den Feldern den Graphen:
//   orthogonal  oben/unten/links/rechts          diagonal  zusätzlich die vier Diagonalen
//   hex         Sechseck-Raster; jede zweite Zeile ist um ein halbes Feld nach rechts versetzt und in der
//               Zeichnung um ein Leerzeichen eingerückt (die Felder stehen dort im Abstand von zwei Zeichen)
// Entworfen sind alle Bretter selbst (Form je Monatsmotiv, Größe nimmt von Brett 1 bis 9 zu).

const RAW = [
  // Januar
  [
    { n: 'Heulender Winkel', r: 'hex', a: ['# # .', ' # # .', '# # #'] },
    { n: 'Eisiges Feld', r: 'orthogonal', a: ['###', '##0', '###'] },
    { n: 'Verschneite Sanduhr', r: 'hex', a: ['# # #', ' # # .', '. # .', ' # # .', '# # 6'] },
    { n: 'Nächtliche Sichel', r: 'diagonal', a: ['..#..', '.7##.', '4####', '.###.', '..#..'] },
    { n: 'Frostige Sichel', r: 'orthogonal', a: ['.###', '0##.', '#50.', '###.', '.###'] },
    { n: 'Einsamer Winkel', r: 'hex', a: ['5 # . .', ' # # . .', '# # . .', ' 5 7 . .', '# # . .', ' # # . .', '# # . .', ' # # # #'] },
    { n: 'Grimmiges Feld', r: 'diagonal', a: ['1###', '#30#', '####', '##5#', '####'] },
    { n: 'Wilder Pfeil', r: 'orthogonal', a: ['..#..', '.###.', '##3##', '.###.', '.##2.', '.###.', '.05#.', '.3##.'] },
    { n: 'Winterliche Raute', r: 'hex', a: ['. . . # . . .', ' . . 6 # 0 . .', '. # # 7 # # .', ' # # # # # # #', '. 7 0 # # # .', ' . . # # # . .', '. . . 5 . . .'] },
  ],
  // Februar
  [
    { n: 'Glitzerndes Dreieck', r: 'hex', a: ['# . .', ' # # .', '# # #'] },
    { n: 'Stilles Feld', r: 'orthogonal', a: ['#5', '##', '##', '##'] },
    { n: 'Weißes Dreieck', r: 'diagonal', a: ['#...', '##..', '###.', '#0##'] },
    { n: 'Klirrendes Feld', r: 'orthogonal', a: ['###', '###', '3##', '5##'] },
    { n: 'Gefrorene Sichel', r: 'hex', a: ['. # 5 #', ' # # # .', '3 5 # .', ' # # # .', '. # # #'] },
    { n: 'Funkelnde Sichel', r: 'hex', a: ['. . . #', ' . # # 7', '. # # 6', ' 1 # # .', '. # # #', ' . # # #', '. . . #'] },
    { n: 'Tiefer Pfeil', r: 'hex', a: ['. . 3 . .', ' . # # # .', '# 4 # 3 #', ' . # # 0 .', '. # # # .', ' . # # # .', '. # # # .'] },
    { n: 'Zarter Pfeil', r: 'diagonal', a: ['...#...', '..###..', '.##1##.', '6##2###', '..##5..', '..0##..'] },
    { n: 'Flockige Raute', r: 'orthogonal', a: ['...1...', '..###..', '.#####.', '1######', '.#50##.', '..#1#..', '...0...'] },
  ],
  // März
  [
    { n: 'Erwachendes Feld', r: 'orthogonal', a: ['##', '##', '##', '##'] },
    { n: 'Feuchter Winkel', r: 'hex', a: ['# # . .', ' # 0 . .', '# # . .', ' # # # #'] },
    { n: 'Sprießendes Feld', r: 'orthogonal', a: ['###', '#6#', '###', '###'] },
    { n: 'Taufrischer Winkel', r: 'diagonal', a: ['##..', '0#..', '##..', '#7..', '##..', '####'] },
    { n: 'Kriechender Zickzack', r: 'hex', a: ['2 # # # . . .', ' . # # # # . .', '. . # 0 3 # .', ' . . . # # # #'] },
    { n: 'Weiche Tanne', r: 'diagonal', a: ['...#...', '..###..', '.7####.', '###5###', '...#...', '...0...'] },
    { n: 'Frühes Dreieck', r: 'orthogonal', a: ['6.....', '##....', '##0...', '1#6#..', '#####.', '######'] },
    { n: 'Lockerer Pfeil', r: 'hex', a: ['. . # . .', ' . # # # .', '3 0 # 3 #', ' . # # 6 .', '. # # # .', ' . # 7 # .', '. # # # .', ' . # # # .'] },
    { n: 'Keimende Raute', r: 'diagonal', a: ['...3...', '..#10..', '.#0#6#.', '#######', '.####3.', '..###..', '...#...'] },
  ],
  // April
  [
    { n: 'Rosiger Winkel', r: 'hex', a: ['# # .', ' # # .', '# # #'] },
    { n: 'Launisches Feld', r: 'orthogonal', a: ['##', '##', '##', '#5'] },
    { n: 'Blühende Sichel', r: 'hex', a: ['. # #', ' # 5 .', '# # .', ' # # .', '. # #'] },
    { n: 'Duftende Sichel', r: 'diagonal', a: ['..3..', '.###.', '##2##', '.###.', '..#..'] },
    { n: 'Sanfte Pyramide', r: 'orthogonal', a: ['...#...', '..###..', '.#02##.', '####0##'] },
    { n: 'Knospende Sanduhr', r: 'hex', a: ['# # # #', ' . # # 2', '. # 5 .', ' . . # .', '. # # .', ' . # # #', '# # 3 #'] },
    { n: 'Windiges Dreieck', r: 'diagonal', a: ['4.....', '1#....', '###...', '7##5..', '#####.', '######'] },
    { n: 'Helles Feld', r: 'orthogonal', a: ['#3##', '#17#', '####', '7###', '####', '##2#'] },
    { n: 'Heitere Raute', r: 'hex', a: ['. . . # . . .', ' . . # # # . .', '. # 0 1 # # .', ' 6 3 # 6 # # #', '. # # # # 6 .', ' . . # # # . .', '. . . # . . .'] },
  ],
  // Mai
  [
    { n: 'Bunter Winkel', r: 'hex', a: ['# # .', ' # # .', '# # #'] },
    { n: 'Summendes Feld', r: 'orthogonal', a: ['###', '###', '#1#'] },
    { n: 'Blütenreiche Sichel', r: 'diagonal', a: ['..#.', '.0##', '###.', '.###', '..#.'] },
    { n: 'Sonniger Winkel', r: 'orthogonal', a: ['##.', '6#.', '##.', '#1.', '##.', '###'] },
    { n: 'Üppiges Dreieck', r: 'hex', a: ['# . . . .', ' # # . . .', '# # # . .', ' # 2 # # .', '# 0 # 5 #'] },
    { n: 'Leuchtender Pfeil', r: 'orthogonal', a: ['..7..', '.0##.', '#####', '.###.', '.#0#.', '.###.'] },
    { n: 'Duftiges Feld', r: 'hex', a: ['# # # #', ' 6 3 # #', '# 1 # #', ' 2 # # #', '# # # #'] },
    { n: 'Fröhlicher Pfeil', r: 'diagonal', a: ['..#..', '.#6#.', '###5#', '.##6.', '.7##.', '.##4.', '.###.', '.###.'] },
    { n: 'Wiesenfrische Raute', r: 'orthogonal', a: ['...#...', '..###..', '.07###.', '#####7#', '.####0.', '..#05..', '...#...'] },
  ],
  // Juni
  [
    { n: 'Süßes Dreieck', r: 'hex', a: ['# . .', ' # # .', '# # #'] },
    { n: 'Reifer Winkel', r: 'hex', a: ['# # . .', ' # # . .', '3 # # #'] },
    { n: 'Rotes Dreieck', r: 'hex', a: ['# . . .', ' # 5 . .', '# # # .', ' # # # #'] },
    { n: 'Saftige Sichel', r: 'diagonal', a: ['..5.', '.###', '####', '.#1#', '..#.'] },
    { n: 'Sommerliche Sichel', r: 'hex', a: ['. # # #', ' # # 7 .', '6 # # .', ' # # # .', '. 0 # #'] },
    { n: 'Langer Winkel', r: 'diagonal', a: ['##...', '##...', '1#...', '##...', '##...', '1#...', '#3###'] },
    { n: 'Strahlendes Feld', r: 'orthogonal', a: ['2###3', '#6###', '#3###', '#####'] },
    { n: 'Warmer Pfeil', r: 'hex', a: ['. . . # . . .', ' . . # # # . .', '. # 6 7 6 # .', ' # # # # # 1 #', '. . # # 3 . .', ' . . # # # . .'] },
    { n: 'Goldene Raute', r: 'diagonal', a: ['...0...', '..#3#..', '.#20##.', '#######', '.#0###.', '..#7#..', '...#...'] },
  ],
  // Juli
  [
    { n: 'Stolzer Winkel', r: 'hex', a: ['# # . .', ' # # . .', '# # # #'] },
    { n: 'Kräftiges Dreieck', r: 'hex', a: ['# . . .', ' # # . .', '# # # .', ' 6 # # #'] },
    { n: 'Mächtige Sichel', r: 'hex', a: ['. . # .', ' . # # #', '# # 6 #', ' . # # #', '. . # .'] },
    { n: 'Sengender Winkel', r: 'diagonal', a: ['##......', '##......', '##......', '4######2'] },
    { n: 'Schwüle Pyramide', r: 'orthogonal', a: ['...#...', '..##2..', '.30###.', '#######'] },
    { n: 'Weiter Pfeil', r: 'hex', a: ['. . 0 . .', ' . 7 # # .', '# # # # #', ' . # # # .', '. # # 1 .', ' . # # # .'] },
    { n: 'Flirrender Pfeil', r: 'diagonal', a: ['..#..', '.#30.', '#####', '.#6#.', '.###.', '.#0#.', '.###.'] },
    { n: 'Trockene Raute', r: 'orthogonal', a: ['...#...', '..###..', '.2####.', '3####2#', '.5####.', '..#0#..', '...#...'] },
    { n: 'Edle Raute', r: 'hex', a: ['. . . 1 . . .', ' . . 0 # # . .', '. # # # # 0 .', ' # # # # # 1 7', '. # # # 1 # .', ' . . # # # . .', '. . . # . . .'] },
  ],
  // August
  [
    { n: 'Silberner Ring', r: 'hex', a: ['# # #', ' # . #', '# # #'] },
    { n: 'Gleitende Sichel', r: 'diagonal', a: ['..7', '.##', '##.', '.##', '..#'] },
    { n: 'Schimmerndes Dreieck', r: 'diagonal', a: ['#...', '##..', '3##.', '####'] },
    { n: 'Träge Raute', r: 'hex', a: ['. . # . .', ' . # # # .', '1 # 0 # #', ' . # # # .', '. . # . .'] },
    { n: 'Mondheller Zickzack', r: 'hex', a: ['# # # # . . .', ' . 3 # # # . .', '. . 6 # # # .', ' . . . # 0 # #'] },
    { n: 'Flinke Linse', r: 'hex', a: ['. . . 3 . . .', ' . # # 6 # # .', '# # # # # # 6', ' . # # # # # .', '. . . # . . .'] },
    { n: 'Schuppiges Dreieck', r: 'hex', a: ['0 . . . . .', ' # # . . . .', '3 # # . . .', ' # # # # . .', '# # # # 4 .', ' 6 # # # # #'] },
    { n: 'Wacher Pfeil', r: 'diagonal', a: ['..#..', '.###.', '#2###', '.#4#.', '.#3#.', '.#0#.', '.2##.', '.###.'] },
    { n: 'Uralte Raute', r: 'orthogonal', a: ['...5...', '..###..', '.1##7#.', '#0#####', '.####7.', '..##0..', '...#...'] },
  ],
  // September
  [
    { n: 'Reicher Ring', r: 'hex', a: ['# # #', ' # . #', '# # #'] },
    { n: 'Volle Pyramide', r: 'hex', a: ['. . # . .', ' . # # # .', '# # 4 # #'] },
    { n: 'Schwere Sanduhr', r: 'hex', a: ['0 # #', ' # # .', '. # .', ' # # .', '# # #'] },
    { n: 'Gesegnete Scheibe', r: 'diagonal', a: ['..#..', '.###.', '23###', '.###.', '..#..'] },
    { n: 'Fleißiges Dreieck', r: 'hex', a: ['# . . . .', ' # # . . .', '# 4 # . .', ' # 6 # # .', '2 # # # #'] },
    { n: 'Satte Tanne', r: 'diagonal', a: ['...7...', '..###..', '.####0.', '#0#####', '...#...', '...#...'] },
    { n: 'Reifender Pfeil', r: 'orthogonal', a: ['..#..', '.###.', '#####', '.##3.', '.##0.', '.#4#.', '.3##.'] },
    { n: 'Wogende Raute', r: 'hex', a: ['. . . # . . .', ' . . # # # . .', '. # 2 # # # .', ' 7 1 # # # # #', '. # # 3 # # .', ' . . # # # . .', '. . . 5 . . .'] },
    { n: 'Bernsteinfarbenes Feld', r: 'diagonal', a: ['#63#2', '###0#', '#0###', '##2##', '#####'] },
  ],
  // Oktober
  [
    { n: 'Pirschender Ring', r: 'hex', a: ['# # #', ' # . #', '# # #'] },
    { n: 'Scharfe Pyramide', r: 'hex', a: ['. . # . .', ' . # # # .', '# 2 # # #'] },
    { n: 'Neblige Tanne', r: 'hex', a: ['. . 7 . .', ' . # # # .', '# # # # #', ' . . # . .'] },
    { n: 'Herbstliche Scheibe', r: 'diagonal', a: ['..#..', '.###.', '#06##', '.###.', '..#..'] },
    { n: 'Wachsame Pyramide', r: 'orthogonal', a: ['...#...', '..###..', '.##21#.', '###0###'] },
    { n: 'Rauhe Tanne', r: 'hex', a: ['. . . # . . .', ' . . # 2 # . .', '. # # # 4 # .', ' # # # # 7 # #', '. . . # . . .'] },
    { n: 'Dunkle Sanduhr', r: 'diagonal', a: ['54#3', '.###', '.4#.', '..#.', '.##.', '.###', '####'] },
    { n: 'Späte Sanduhr', r: 'hex', a: ['# # # #', ' . 6 # 6', '. # # .', ' . . # .', '. # 0 .', ' . # # 7', '# # 6 #'] },
    { n: 'Schneller Pfeil', r: 'hex', a: ['. . . # . . .', ' . . # # 1 . .', '. # # # # # .', ' # # # # # 4 5', '. . 7 # # . .', ' . . # # # . .', '. . 0 5 # . .'] },
  ],
  // November
  [
    { n: 'Emsiger Ring', r: 'hex', a: ['# # #', ' # . #', '# # #'] },
    { n: 'Nasse Tanne', r: 'hex', a: ['. . # . .', ' . # # # .', '# # # # 7', ' . . # . .'] },
    { n: 'Graue Scheibe', r: 'diagonal', a: ['..#..', '.###.', '#####', '.##3.', '..#..'] },
    { n: 'Dichte Scheibe', r: 'hex', a: ['. . # . .', ' . # # # .', '# 2 # # #', ' . # 5 # .', '. . # . .'] },
    { n: 'Starke Pyramide', r: 'hex', a: ['. . . 3 . . .', ' . . # # # . .', '. # # # 7 # .', ' # # 3 # # # #'] },
    { n: 'Kluge Tanne', r: 'hex', a: ['. . . 1 . . .', ' . . # 0 # . .', '. # # # # # .', ' # # # # # # 5', '. . . # . . .', ' . . . # . . .'] },
    { n: 'Nebelige Sanduhr', r: 'hex', a: ['# # 6 5', ' . # # 0', '. # # .', ' . . # .', '. # # .', ' . # # 2', '# # # #'] },
    { n: 'Verwobenes Feld', r: 'diagonal', a: ['##42##', '0#1###', '1#####', '######'] },
    { n: 'Zähes Feld', r: 'orthogonal', a: ['###0#', '##6##', '#####', '###0#', '31#1#'] },
  ],
  // Dezember
  [
    { n: 'Kalter Ring', r: 'hex', a: ['# # #', ' # . #', '# # #'] },
    { n: 'Klare Pyramide', r: 'hex', a: ['. . # . .', ' . 3 # # .', '# # # # #'] },
    { n: 'Heilige Tanne', r: 'hex', a: ['. . # . .', ' . # # # .', '# # # # #', ' . . 2 . .'] },
    { n: 'Eisklare Scheibe', r: 'diagonal', a: ['..3..', '.###.', '#####', '.###.', '..0..'] },
    { n: 'Sternklare Pyramide', r: 'hex', a: ['. . . 0 . . .', ' . . # # # . .', '. # # # 0 # .', ' # 5 # # # # #'] },
    { n: 'Lichterfüllte Sanduhr', r: 'diagonal', a: ['####', '.#4#', '.##.', '..#.', '.##.', '.0##', '1###'] },
    { n: 'Verschlafene Sanduhr', r: 'hex', a: ['# # # 7', ' . # # #', '. # # .', ' . . # .', '. # # .', ' . 2 7 #', '# 0 # #'] },
    { n: 'Knisterndes Feld', r: 'hex', a: ['# # # #', ' 6 # 3 #', '# # # #', ' # 5 6 #', '4 # # #', ' # # # #'] },
    { n: 'Ewige Raute', r: 'diagonal', a: ['...4...', '..###..', '.0####.', '######0', '.###52.', '..0##..', '...#...'] },
  ],
];

const NEIGHBORS = {
  orthogonal: () => [[1, 0], [0, 1]],
  diagonal: () => [[1, 0], [0, 1], [1, 1], [-1, 1]],
  // Zeile gerade: untere Nachbarn bei x-1 und x; Zeile ungerade (nach rechts versetzt): bei x und x+1
  hex: (y) => (y & 1 ? [[1, 0], [0, 1], [1, 1]] : [[1, 0], [-1, 1], [0, 1]]),
};

/** Liest die ASCII-Zeichnung eines Bretts und baut Felder, Verbindungen und neutrale Karten daraus. */
export function buildBoard(spec, month, index) {
  const { r: rule, a: rows } = spec;
  if (!NEIGHBORS[rule]) throw new Error('Unbekannte Verbindungsregel: ' + rule);
  const cells = [];
  rows.forEach((row, y) => {
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ' ' || ch === '.') continue;
      if (ch !== '#' && !/[0-7]/.test(ch)) throw new Error('Ungültiges Zeichen in der Brettzeichnung: ' + ch);
      let x = c;
      if (rule === 'hex') {
        if ((c - (y & 1)) % 2 !== 0) throw new Error('Hex-Zeichnung ist nicht ausgerichtet (Zeile ' + y + ')');
        x = (c - (y & 1)) / 2;
      }
      cells.push({ x, y, phase: ch === '#' ? null : Number(ch) });
    }
  });
  cells.sort((p, q) => p.y - q.y || p.x - q.x);
  const at = new Map(cells.map((c, i) => [c.x + ',' + c.y, i]));
  const links = [];
  cells.forEach((c, i) => {
    for (const [dx, dy] of NEIGHBORS[rule](c.y)) {
      const j = at.get(c.x + dx + ',' + (c.y + dy));
      if (j !== undefined) links.push([i, j]);
    }
  });
  links.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const round = (v) => Math.round(v * 1000) / 1000;
  return {
    id: 'm' + String(month).padStart(2, '0') + 'b' + index,
    month,
    index,
    name: spec.n,
    rule,
    slots: cells.map((c) => (rule === 'hex' ? { x: c.x + (c.y & 1) * 0.5, y: round(c.y * 0.866) } : { x: c.x, y: c.y })),
    links,
    neutral: cells.map((c, slot) => (c.phase === null ? null : { slot, phase: c.phase })).filter(Boolean),
  };
}

/** Alle 108 Bretter (Monat 1–12, Brett 1–9) in dieser Reihenfolge. */
export const BOARDS = RAW.flatMap((boards, m) => boards.map((spec, i) => buildBoard(spec, m + 1, i + 1)));

export function getBoard(month, index) {
  return BOARDS[(month - 1) * 9 + (index - 1)];
}

export const boardsOfMonth = (month) => BOARDS.slice((month - 1) * 9, month * 9);
