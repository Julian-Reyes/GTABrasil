// The radio's stations, one per Brazilian style, each a small band playing
// generated songs (songs.js). Every station and song name is invented.
//
// Patterns are one character per sixteenth note, two bars of 2/4 or one bar of
// 4/4 at a time, read from the start of each section. Drums: X loud, x normal,
// o soft, '.' rest, and the instruments' own strokes (instruments.js: surdo m
// muted / O open, pandeiro T thumb / f finger / h heel / F accented finger,
// agogô H L high and low bell, zabumba O boom / m muted / b bacalhau,
// triangle c closed / O open, hi-hat c closed / x accent / o open, toms H M L).
// Comping (kind 'comp'): D d down strum, U u up strum, m muted chuck, P p the
// chord plucked or held. Bass (kind 'bass'): R r root, F f fifth, O octave,
// A a chromatic approach into the next chord, '.' rest; `runs` is how often a
// bar before a new chord walks down (or up) the scale into it instead.
//
// A part plays in every section unless it lists `only`; in the intro it comes
// in at bar `intro` (none: it waits for the first verse). `fill` replaces the
// pattern in the last bar of a section, `chance` makes a part play only some bars.
// `gain` evens the stations' loudness out (measured offline).

export const GENRES = {
  samba: {
    id: 'samba', name: 'Samba', station: 'Rádio Batucada', freq: '98.3', colour: '#ffcf3a',
    meter: 2, tempo: [96, 112], swing: [0, 0.06, -0.02, 0.05], phrase: 16, keys: [0, 2, 5, 7, 9, 10],
    harmony: [
      {
        scale: 'major',
        A: [
          'I6 I6 VI7b9 VI7b9 ii7 ii7 V7 V7 ii7 V7 I6 VI7 II7 II7 V7 V7',
          'I I7 IV iv6 I6 VI7 II7 V7 I I7 IV iv6 iii7 VI7 ii7,V7 I6',
          'vi vi II7 II7 V7 V7 I6 I6 vi vi II7 II7 ii7 V7 I6 V7',
        ],
        B: [
          'IV IV iv6 iv6 I6 I6 VI7 VI7 II7 II7 V7 V7 I6 VI7 ii7 V7',
          'iii7 VI7 ii7 V7 iii7 VI7 II7 V7 IV iv6 iii7 VI7 ii7 V7 I6 V7',
        ],
      },
      {
        scale: 'minor',
        A: ['i i iv iv V7 V7 i i iv iv i i bVI7 V7 i V7'],
        B: ['iv iv i i V7 V7 i i bVII7 bVII7 bIII bIII bVI7 V7 i V7'],
      },
    ],
    parts: [
      { inst: 'surdo', pat: 'm...O...', fill: 'm...O.OO', intro: 0 },
      { inst: 'pandeiro', pat: 'tfhFTfhF', intro: 0 },
      { inst: 'ganza', pat: 'XooxXoox', intro: 0 },
      { inst: 'tamborim', pat: 'X.X.XX.X.X.XX.X.', fill: 'X.X.XXXX', intro: 2 },
      { inst: 'agogo', pat: 'H.L.HL.L.H.LL.H.', intro: 2, only: ['A', 'solo'] },
      { inst: 'cuica', pat: 'U..D..U.', chance: 0.35, only: ['B', 'solo'] },
      { inst: 'cavaco', kind: 'comp', pat: 'd.Ud.uD.u.Ud.uD.', range: [62, 81], size: 4, intro: 0 },
      { inst: 'violao7', kind: 'bass', pat: 'R...F...', range: [38, 55], runs: 0.55, intro: 2 },
    ],
    lead: { A: 'bandolim', B: 'bandolim', solo: 'cavacoSolo' }, leadRange: [67, 88],
    feel: [0.9, 0.2, 0.55, 0.6, 0.5, 0.15, 0.6, 0.55, 0.85, 0.2, 0.5, 0.6, 0.45, 0.25, 0.6, 0.5], density: 0.75, legato: 0.85,
    titles: {
      a: ['Samba', 'Batuque', 'Roda', 'Alegria', 'Saudade', 'Partido', 'Pandeiro', 'Cavaco', 'Ginga', 'Tamborim'],
      b: ['da Laje', 'no Morro', 'de Quintal', 'do Arpoador', 'da Avenida', 'de Terreiro', 'no Botequim', 'de Madureira', 'da Esquina', 'na Areia'],
    },
    artists: ['Grupo Pé na Areia', 'Tia Zezé e o Cavaco de Ouro', 'Bamba do Leme', 'Conjunto Telecoteco', 'Seu Jorginho da Cuíca', 'Os Batuqueiros da Laje', 'Dona Neném'],
  },

  bossa: {
    id: 'bossa', name: 'Bossa nova', station: 'Ipanema FM', freq: '89.1', colour: '#7fd6e8', gain: 0.85,
    meter: 2, tempo: [122, 140], swing: [0, 0.06, 0, 0.06], phrase: 16, keys: [5, 0, 7, 2, 10, 3],
    harmony: [
      {
        scale: 'major',
        A: [
          'Imaj7 Imaj7 VI7b9 VI7b9 ii9 ii9 V13 V13 iii7 iii7 VI7b9 VI7b9 ii9 ii9 V13 V13',
          'Imaj9 Imaj9 #Io7 #Io7 ii7 ii7 V7b9 V7b9 iii7 iii7 biiio7 biiio7 ii7 ii7 V7 V7',
          'ii9 ii9 V13 V13 Imaj7 Imaj7 Imaj7 Imaj7 iih7 iih7 V7b9 V7b9 iii7 VI7b9 ii9 V13',
        ],
        B: [
          'IVmaj7 IVmaj7 iv6 iv6 iii7 iii7 VI7b9 VI7b9 ii9 ii9 bII7 bII7 Imaj7 Imaj7 V13 V13',
          'iv9 iv9 bVII7 bVII7 Imaj7 Imaj7 vi9 vi9 ii9 ii9 V7b9 V7b9 Imaj9 Imaj9 ii7 V7',
        ],
      },
      {
        scale: 'minor',
        A: ['i9 i9 i9 i9 iv9 iv9 iv9 iv9 iih7 iih7 V7b9 V7b9 i9 i9 V7b9 V7b9'],
        B: ['bVImaj7 bVImaj7 bVImaj7 bVImaj7 iih7 iih7 V7b9 V7b9 i9 i9 iv9 iv9 iih7 iih7 V7b9 V7b9'],
      },
    ],
    parts: [
      { inst: 'nylon', kind: 'comp', pat: 'P..P..P...P..P..', range: [52, 71], size: 4, intro: 0 },
      { inst: 'thumb', kind: 'bass', pat: 'R...F...', range: [40, 52], intro: 0 },
      { inst: 'upright', kind: 'bass', pat: 'R.....F.', range: [31, 45] },
      { inst: 'brush', pat: 'SsxsSsxs', intro: 2 },
      { inst: 'rim', pat: 'x..x..x...x..x..', intro: 2 },
    ],
    lead: { A: 'flute', B: 'flute', solo: 'epiano' }, leadRange: [65, 86],
    feel: [0.85, 0.1, 0.35, 0.3, 0.55, 0.1, 0.35, 0.35, 0.75, 0.1, 0.35, 0.3, 0.45, 0.1, 0.4, 0.35], density: 0.55, legato: 1,
    titles: {
      a: ['Tarde', 'Brisa', 'Canção', 'Valsa', 'Bossa', 'Manhã', 'Saudade', 'Barquinho', 'Olhar', 'Garota'],
      b: ['em Ipanema', 'do Leblon', 'de Verão', 'Azul', 'do Mar', 'Tranquila', 'na Lagoa', 'de Copacabana', 'Morena', 'de Domingo'],
    },
    artists: ['Trio Arpoador', 'Lúcia Mar', 'Quarteto Vieira Souto', 'Paulinho Brisa', 'Nara e o Violão', 'Conjunto Lagoa'],
  },

  funk: {
    id: 'funk', name: 'Funk carioca', station: 'Baile FM', freq: '102.7', colour: '#ff4fa0', gain: 1.35,
    meter: 4, tempo: [126, 134], swing: [0, 0, 0, 0], phrase: 8, keys: [9, 2, 4, 7, 0, 6],
    harmony: [
      {
        scale: 'minor',
        A: ['i i i i bVI bVI bVII bVII', 'i i iv iv i i V V', 'i i i i i i i i'],
        B: ['bVI bVII i i bVI bVII V V', 'iv iv i i bVI bVI V V'],
      },
    ],
    parts: [
      { inst: 'kick808', pat: 'X..x..x.X..x....', fill: 'X..x..x.X.X.X.XX', intro: 0 },
      { inst: 'hat', pat: '..c...c...c...c.', intro: 0 },
      { inst: 'tom', pat: '..H..L.H..H..LHL', intro: 2 },
      { inst: 'clap', pat: '....X.......X...', intro: 2 },
      { inst: 'bass808', kind: 'bass', pat: 'R..r..r.R..r....', range: [28, 40], intro: 2 },
      { inst: 'stab', kind: 'comp', pat: 'P' + '.'.repeat(31), range: [57, 72], size: 3, intro: 0 },
    ],
    lead: { A: 'pluck', B: 'whistle', solo: 'pluck' }, leadRange: [69, 88], repeat: true,
    feel: [0.9, 0.2, 0.3, 0.7, 0.2, 0.3, 0.7, 0.2, 0.5, 0.2, 0.3, 0.7, 0.2, 0.5, 0.3, 0.3], density: 0.8, legato: 0.4,
    titles: {
      a: ['Baile', 'Montagem', 'Passinho', 'Tá', 'Rebola', 'Bonde', 'Tamborzão', 'Proibidão', 'Batidão', 'Vem'],
      b: ['do Pavão', 'no Cantagalo', 'Envolvente', 'Sinistro', 'da Favela', 'pro Baile', 'de Sexta', 'no Grave', 'Bolado', 'Brabo'],
    },
    artists: ['MC Pipoca da Laje', 'DJ Tamborzinho', 'MC Lekinho', 'Bonde do Pavão', 'DJ Grave Sinistro', 'MC Juju Rebola'],
  },

  pagode: {
    id: 'pagode', name: 'Pagode', station: 'Laje FM', freq: '94.5', colour: '#ff8a3d',
    meter: 2, tempo: [92, 104], swing: [0, 0.05, 0, 0.05], phrase: 16, keys: [2, 4, 5, 7, 9, 0],
    harmony: [
      {
        scale: 'major',
        A: [
          'Imaj7 Imaj7 vi7 vi7 ii7 ii7 V7 V7 Imaj7 Imaj7 vi7 vi7 ii7 ii7 V7 V7',
          'IVmaj7 IVmaj7 V7 V7 iii7 iii7 vi7 vi7 ii7 ii7 V7 V7 Imaj7 Imaj7 V7 V7',
          'Imaj7 Imaj7 I7 I7 IVmaj7 IVmaj7 iv6 iv6 iii7 iii7 VI7 VI7 ii7 ii7 V7 V7',
        ],
        B: [
          'vi7 vi7 III7 III7 IVmaj7 IVmaj7 Imaj7 Imaj7 ii7 ii7 V7 V7 Imaj7 Imaj7 Vsus V7',
          'IVmaj7 IVmaj7 V7 V7 iii7 iii7 VI7 VI7 ii7 ii7 V7 V7 Imaj7 VI7 ii7 V7',
        ],
      },
    ],
    parts: [
      { inst: 'tanta', pat: 'm.x.O..x', fill: 'O.O.OOOO', intro: 0 },
      { inst: 'pandeiro', pat: 'tfhFTfhF', intro: 0 },
      { inst: 'repique', pat: '..x.X..x..x.X.x.', intro: 2 },
      { inst: 'ganza', pat: 'xooXxooX', intro: 2 },
      { inst: 'banjo', kind: 'comp', pat: 'd.Ud.UdUd.Ud.UdU', range: [60, 79], size: 4, intro: 0 },
      { inst: 'keys', kind: 'comp', pat: 'P' + '.'.repeat(15), range: [55, 74], size: 4 },
      { inst: 'ebass', kind: 'bass', pat: 'R..R.F..', range: [36, 52], runs: 0.35, intro: 2 },
    ],
    lead: { A: 'voice', B: 'choir', solo: 'cavacoSolo' }, leadRange: [57, 76],
    feel: [0.85, 0.15, 0.45, 0.55, 0.5, 0.2, 0.55, 0.5, 0.8, 0.15, 0.45, 0.55, 0.4, 0.2, 0.5, 0.45], density: 0.7, legato: 0.95,
    titles: {
      a: ['Amor', 'Coração', 'Vem Cá', 'Fim de Tarde', 'Saudade', 'Volta', 'Cheiro', 'Beijo', 'Pagode', 'Sorriso'],
      b: ['de Verão', 'Bandido', 'Morena', 'na Laje', 'de Domingo', 'Pra Mim', 'Sem Fim', 'do Teu Lado', 'Danado', 'no Quintal'],
    },
    artists: ['Grupo Pagode na Laje', 'Turma do Quintal', 'Grupo Fim de Tarde', 'Os Moleques do Pandeiro', 'Grupo Sabor de Verão'],
  },

  sertanejo: {
    id: 'sertanejo', name: 'Sertanejo', station: 'Estrada FM', freq: '105.3', colour: '#c9a46a',
    meter: 4, tempo: [86, 100], swing: [0, 0.03, 0, 0.03], phrase: 8, keys: [2, 4, 7, 9, 0],
    harmony: [
      {
        scale: 'major',
        A: ['I V vi IV I V vi IV', 'vi IV I V vi IV I V', 'I iii IV V I iii IV V', 'I I IV IV vi V IV V'],
        B: ['IV V vi I IV V I I', 'IV I V vi IV I V V'],
      },
    ],
    parts: [
      { inst: 'kick', pat: 'X.......X.x.....', intro: 2 },
      { inst: 'snare', pat: '....X.......X...', fill: '....X...X.XXXXXX', intro: 2 },
      { inst: 'hat', pat: 'x.c.x.c.x.c.x.c.', intro: 2 },
      { inst: 'steel', kind: 'comp', pat: 'D...D.U...U.D.U.', range: [52, 71], size: 5, intro: 0 },
      { inst: 'accordion', kind: 'comp', pat: 'P.......P.......', range: [60, 76], size: 3, only: ['B', 'solo', 'outro'] },
      { inst: 'ebass', kind: 'bass', pat: 'R.....R.F.....A.', range: [36, 50], intro: 2 },
    ],
    lead: { intro: 'viola', A: 'duet', B: 'duet', solo: 'accordionLead' }, leadRange: [59, 76],
    feel: [0.9, 0.1, 0.4, 0.3, 0.7, 0.1, 0.45, 0.3, 0.8, 0.1, 0.4, 0.3, 0.6, 0.15, 0.45, 0.3], density: 0.6, legato: 1,
    titles: {
      a: ['Saudade', 'Coração', 'Moda', 'Estrada', 'Boteco', 'Viola', 'Paixão', 'Cerveja', 'Amor', 'Chão'],
      b: ['de Boteco', 'Apaixonado', 'de Viola', 'sem Fim', 'do Interior', 'Bandida', 'de Peão', 'na Estrada', 'Machucado', 'de Rodeio'],
    },
    artists: ['Rafael & Ronaldo', 'Tião & Tonico Neto', 'Duda & Diego', 'Os Irmãos da Estrada', 'Marquinhos & Mateus'],
  },

  forro: {
    id: 'forro', name: 'Forró', station: 'Xodó FM', freq: '91.9', colour: '#5fd36b',
    meter: 2, tempo: [112, 128], swing: [0, 0.1, 0, 0.1], phrase: 16, keys: [7, 9, 0, 2, 4],
    harmony: [
      {
        scale: 'mixolydian',
        A: ['I I I I V7 V7 V7 V7 V7 V7 V7 V7 I I I I', 'I I IV IV V7 V7 I I I I IV IV V7 V7 I I', 'I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 I7 IV7 IV7 V7 V7 I7 V7'],
        B: ['IV IV I I V7 V7 I I IV IV I I V7 V7 I V7'],
      },
      {
        scale: 'minor',
        A: ['i i iv iv V7 V7 i i i i iv iv V7 V7 i i'],
        B: ['bVII bVII bIII bIII iv iv V7 V7 bVII bVII bIII bIII V7 V7 i V7'],
      },
    ],
    parts: [
      { inst: 'zabumba', pat: 'O.bO.mb.', fill: 'O.OO.OOO', intro: 0 },
      { inst: 'triangle', pat: 'ccOcccOc', intro: 0 },
      { inst: 'accBass', kind: 'bass', pat: 'R...F...', range: [38, 52], intro: 2 },
      { inst: 'accChord', kind: 'comp', pat: '..p...p.', range: [57, 69], size: 3, intro: 2 },
    ],
    lead: { intro: 'accordionLead', A: 'accordionLead', B: 'accordionLead', solo: 'pife' }, leadRange: [64, 86],
    feel: [0.9, 0.25, 0.5, 0.6, 0.55, 0.3, 0.6, 0.5, 0.85, 0.25, 0.5, 0.6, 0.5, 0.3, 0.6, 0.5], density: 0.85, legato: 0.7,
    titles: {
      a: ['Xote', 'Forró', 'Baião', 'Xodó', 'Arrasta-pé', 'Sanfona', 'Fogueira', 'Asa', 'Chamego', 'Cheiro'],
      b: ['da Maria', 'do Sertão', 'de São João', 'Arretado', 'no Pé de Serra', 'da Feira', 'Danado', 'de Caruaru', 'Bom', 'da Morena'],
    },
    artists: ['Trio Xodó', 'Zé do Acordeon', 'Mariazinha do Pé de Serra', 'Os Três do Sertão', 'Chico Sanfoneiro'],
  },
}

/** The generated stations, in dial order. Live stations come after them (live.js). */
export const STATION_ORDER = ['samba', 'bossa', 'pagode', 'funk', 'sertanejo', 'forro']
