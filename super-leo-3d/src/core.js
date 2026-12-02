/*
 * core.js — Super Leo 3D: lógica pura do jogo (sem DOM, sem THREE).
 * Determinístico e testável em Node. A camada de render consome o estado aqui.
 */
'use strict';
const CORE = (function () {

  // ---------------------------------------------------------------- constantes
  const LEVEL_H = 16;            // altura da fase em tiles
  const TILE = 1;
  const Z_MAX = 2.6;             // semi-largura do corredor de jogo (profundidade)

  const T = {
    EMPTY: 0, GROUND: 1, DIRT: 2, BRICK: 3, QBLOCK: 4, USED: 5, PLATFORM: 6,
    PIPE: 7, PIPE_TOP: 8, LAVA: 9, SPIKE: 10, ICE: 11, STONE: 12, HARD: 13,
    HIDDEN: 14, COIN: 15, SAND: 16, SNOW: 17
  };

  const SOLID_SET = new Set([T.GROUND, T.DIRT, T.BRICK, T.QBLOCK, T.USED, T.PIPE,
    T.PIPE_TOP, T.ICE, T.STONE, T.HARD, T.SAND, T.SNOW]);
  const SEMI_SET = new Set([T.PLATFORM]);
  const SLIPPERY_SET = new Set([T.ICE]);

  const WORLDS = [
    { name: 'Reino Verde', biome: 'grass' },
    { name: 'Dunas de Areia', biome: 'desert' },
    { name: 'Cavernas de Cristal', biome: 'cave' },
    { name: 'Picos Gelados', biome: 'ice' },
    { name: 'Fortaleza Final', biome: 'castle' }
  ];

  const BOSSES = [
    { name: 'Rei Casco', hp: 3, color1: 0x8a4b2a, color2: 0xf2d048, pattern: 'slam' },
    { name: 'Faraó das Dunas', hp: 3, color1: 0xd8b25a, color2: 0x3f7ec4, pattern: 'volley' },
    { name: 'Golem de Cristal', hp: 4, color1: 0x6f7bd6, color2: 0x9ef2e8, pattern: 'rocks' },
    { name: 'Colosso de Gelo', hp: 4, color1: 0x9fd8f2, color2: 0xffffff, pattern: 'charge' },
    { name: 'Rei das Sombras', hp: 5, color1: 0x3c2f52, color2: 0xff5a3c, pattern: 'all' }
  ];

  const SCORE = { coin: 100, brick: 50, stomp: 100, powerup: 1000, checkpoint: 200,
    fireKill: 200, starKill: 200, bossHit: 500, bossKill: 5000, timeBonus: 10 };

  // ---------------------------------------------------------------- utilidades
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------------------------------------------------------------- chunks
  // Desenhados de BAIXO para CIMA: rows[0] = linha do chão (y=0); ar acima até LEVEL_H.
  // Símbolos:
  //  . ar | # chão | S pedra | I gelo | H bloco duro | D areia | N neve
  //  B tijolo | ? bloco-surpresa(moeda) | ! bloco(power-up) | * bloco(estrela)
  //  + bloco(velocidade) | x bloco oculto | o moeda | - plataforma unidirecional
  //  ^ espinhos | ~ lava | P cano | g patrulha | a blindado | f voador
  //  k perseguidor | s cuspidor | M plataforma móvel horizontal | W vertical
  //  C checkpoint
  const CHUNKS = [
    { id: 'flat_q', d: [0, 2], b: null, rows: [
      '##############', '##############', '..............', '..............',
      '..............', '..............', '....?.........'
    ] },
    { id: 'coins_row', d: [0, 2], b: null, rows: [
      '#############', '#############', '.............', '....ooo......',
      '.............', '.............', '....?..?.....'
    ] },
    { id: 'gap_small', d: [0, 2], b: null, rows: [
      '####...######', '####...######', '.............', '..o.......o..', '.............'
    ] },
    { id: 'steps', d: [0, 2], b: null, rows: [
      '.....####....', '..#######....', '#############', '.............', '.....g.......'
    ] },
    { id: 'qrow', d: [0, 2], b: null, rows: [
      '##############', '##############', '..............', '..............',
      '..............', '..............', '..B?B?B..B?B..', '..............', '......g.......'
    ] },
    { id: 'pipes_two', d: [0, 2], b: null, rows: [
      '################', '################', '................', '................',
      '..PP......PP....', '..PP......PP....', '................', '.....g.....g....'
    ] },
    { id: 'float_bridges', d: [0, 2], b: null, rows: [
      '#######......########', '#######......########', '.....................',
      '......----...........', '.....................', '..o------------o.....',
      '.....................', '..........f..........'
    ] },
    { id: 'pit_bridge', d: [0, 2], b: null, rows: [
      '####.....#####', '####.....#####', '..............', '......o.......',
      '.....---......', '..............'
    ] },
    { id: 'plateau', d: [0, 2], b: null, rows: [
      '......########.....', '......########.....', '...................',
      '..o.......o........', '...................', '...................',
      '..?................', '.........g.........'
    ] },
    { id: 'mover_h', d: [1, 2], b: null, rows: [
      '#####......#####', '#####......#####', '................', '.......M........',
      '................', '....o.....o.....'
    ] },
    { id: 'mover_v', d: [1, 2], b: null, rows: [
      '.................', '.................', '......*....------', '.................',
      '.................', '.......W.........', '.................', '#####.......#####',
      '#####.......#####', '.................', '.....k...........'
    ] },
    { id: 'spikes', d: [1, 2], b: ['desert', 'cave', 'castle'], rows: [
      '#########..########', '#########..########', '...................',
      '.......----........', '...................', '..^^^........^^^...'
    ] },
    { id: 'tower', d: [1, 2], b: null, rows: [
      '..........####....', '......##..####....', '......##..####....', '..##..##..........',
      '..##..##...a......', '..##..##..........', '####..##..........', '####..############',
      '####..############', '..................', '.......o.o........'
    ] },
    { id: 'flyer_gauntlet', d: [1, 2], b: null, rows: [
      '.................', '.................', '....----...----..', '.................',
      '..f.......f......', '.................', '####........#####', '####........#####',
      '.................', '.....o.o.o.......'
    ] },
    { id: 'lava_pool', d: [1, 2], b: ['castle'], rows: [
      '####.......####', '####.......####', '~~~~~~~~~~~~~~~', '....M..........',
      '...............', '..o.......o....'
    ] },
    { id: 'crystal_halls', d: [0, 2], b: ['cave'], rows: [
      '########..########', '########..########', '..................',
      '...SS......SS.....', '..................', '..o..........o....', '........s.........'
    ] },
    { id: 'ice_slide', d: [0, 2], b: ['ice'], rows: [
      'IIIIIIII....IIIIIII', 'IIIIIIII....IIIIIII', '...................',
      '.......o.o.o.......', '...................'
    ] },
    { id: 'spitter_trench', d: [1, 2], b: null, rows: [
      '#################', '#################', '.................', '....BBB.....BBB..',
      '.................', '.................', '..o.....s.....o..'
    ] },
    { id: 'coin_arc', d: [0, 2], b: null, rows: [
      '####......####', '####......####', '..............', '.....o.o......', '....o...o.....', '..............'
    ] },
    { id: 'chaser_yard', d: [1, 2], b: null, rows: [
      '###############', '###############', '...............', '...............',
      '...B..?..B.....', '...............', '......k........'
    ] },
    { id: 'double_gap', d: [1, 2], b: null, rows: [
      '###....###....###', '###....###....###', '.................', '..o..........o...',
      '.................', '.......g.........'
    ] },
    { id: 'pyramid', d: [0, 2], b: ['desert'], rows: [
      '......SSSS......', '.....SSSSSS.....', '....SSSSSSSS....', '...SSSSSSSSSS...',
      '...SSSSSSSSSS...', 'SSSSSSSSSSSSSSSS', 'SSSSSSSSSSSSSSSS', '................',
      '.....g....f.....'
    ] },
    { id: 'hidden_row', d: [0, 2], b: null, rows: [
      '#############', '#############', '.............', '.............',
      '.............', '..xxx..o.....', '.............', '.....!.......'
    ] },
    { id: 'power_ledge', d: [0, 2], b: null, rows: [
      '...............', '...............', '......------...', '...............',
      '...............', '..!.......+....', '...............', '###############',
      '###############', '...............', '......g........'
    ] },
    { id: 'bridge_high', d: [1, 2], b: null, rows: [
      '.....-------.....', '.................', '..o...........o..', '.................',
      '####.........####', '####.........####', '.................', '.......f.........'
    ] },
    { id: 'pipe_bonus', d: [0, 2], b: null, rows: [
      '###############', '###############', '...............', '...............',
      '...PP....PP....', '...PP....PP....', '...............', '....g.....g....'
    ] },
    { id: 'stair_down', d: [0, 2], b: null, rows: [
      '#####..........', '#####..........', '###............', '###............',
      '##.............', '##.............', '##.............', '##.............',
      '...............', '....o......o...', '...............'
    ] },
    { id: 'fort_wall', d: [1, 2], b: ['castle'], rows: [
      'HHHHHH..HHHHHH', 'HHHHHH..HHHHHH', '..............', '..............',
      '..HHHH..HHHH..', '..............', '..............', 'HHHHHHHHHHHHHH',
      'HHHHHHHHHHHHHH', '~~~~~~~~~~~~~~', '....M.........'
    ] },
    { id: 'snow_hills', d: [0, 2], b: ['ice'], rows: [
      'NNNNN.....NNNNN', 'NNNNN.....NNNNN', '...............', '....o.....o....',
      '...............', 'IIIIIIIII......', 'IIIIIIIII......', '...............', '.....g.........'
    ] },
    { id: 'rock_gaps', d: [1, 2], b: ['cave'], rows: [
      'SSS...SSS...SSS', 'SSS...SSS...SSS', '...............', '..o.........o..',
      '...............', '...............', '......f........'
    ] },
    { id: 'lava_bridges', d: [1, 2], b: ['castle'], rows: [
      'HHHH......HHHH', 'HHHH......HHHH', '~~~~~~~~~~~~~~', '...--...--....',
      '..............', '..o........o..', '.........s....'
    ] },
    { id: 'final_run', d: [2, 2], b: null, rows: [
      '######......######......######', '######......######......######',
      '..............................', '.....----....----....----.....',
      '..............................', '..o......o........o......o....',
      '..............................', '....g...f.....k.....g....f....'
    ] }
  ];

  function validateChunks() {
    const known = new Set(['.', '#', 'S', 'I', 'H', 'D', 'N', 'B', '?', '!', '*', '+',
      'x', 'o', '-', '^', '~', 'P', 'g', 'a', 'f', 'k', 's', 'M', 'W', 'C']);
    for (const c of CHUNKS) {
      if (!c.rows.length) throw new Error('chunk vazio: ' + c.id);
      const w = c.rows[0].length;
      for (const r of c.rows) {
        if (r.length !== w) throw new Error('chunk ' + c.id + ': largura inconsistente');
        for (const ch of r) if (!known.has(ch)) throw new Error('chunk ' + c.id + ': simbolo desconhecido "' + ch + '"');
      }
    }
    return true;
  }

  // ------------------------------------------------------------- geração de fase
  function makeTiles(w) { return new Uint8Array(w * LEVEL_H); }
  function tIdx(x, y) { return x * LEVEL_H + y; }

  function biomeGround(biome) {
    switch (biome) {
      case 'grass': return T.GROUND;
      case 'desert': return T.SAND;
      case 'cave': return T.STONE;
      case 'ice': return T.ICE;
      case 'castle': return T.HARD;
      default: return T.GROUND;
    }
  }

  const CHAR_TILE = {
    '#': T.GROUND, 'S': T.STONE, 'I': T.ICE, 'H': T.HARD, 'D': T.SAND, 'N': T.SNOW,
    'B': T.BRICK, '?': T.QBLOCK, '!': T.QBLOCK, '*': T.QBLOCK, '+': T.QBLOCK,
    'x': T.HIDDEN, '-': T.PLATFORM, '^': T.SPIKE, '~': T.LAVA, 'P': T.PIPE
  };

  function putTile(lv, x, y, t) { if (x >= 0 && x < lv.w && y >= 0 && y < LEVEL_H) lv.tiles[tIdx(x, y)] = t; }
  function getTile(lv, x, y) {
    if (x < 0 || x >= lv.w || y < 0 || y >= LEVEL_H) return T.EMPTY;
    return lv.tiles[tIdx(x, y)];
  }

  function stampChunk(lv, rng, chunk, x0, biome) {
    const ground = biomeGround(biome);
    const rows = chunk.rows;
    for (let r = 0; r < rows.length; r++) {
      const y = r;
      const line = rows[r];
      for (let cx = 0; cx < line.length; cx++) {
        const ch = line[cx];
        const x = x0 + cx;
        if (ch === '.') continue;
        if (CHAR_TILE[ch] !== undefined) {
          let t = CHAR_TILE[ch];
          if (t === T.GROUND) t = ground;
          if (t === T.QBLOCK) {
            putTile(lv, x, y, T.QBLOCK);
            const roll = rng();
            let content = (roll < 0.72 ? 'coin' : (roll < 0.92 ? 'power' : 'star'));
            if (ch === '!') content = 'power';
            if (ch === '*') content = 'star';
            if (ch === '+') content = 'speed';
            lv.blockContents[tIdx(x, y)] = content;
            continue;
          }
          putTile(lv, x, y, t);
          if (ch === 'x') lv.blockContents[tIdx(x, y)] = 'coin';
        } else if (ch === 'o') {
          putTile(lv, x, y, T.COIN);
        } else if ('gafks'.includes(ch)) {
          const kinds = { g: 'walker', a: 'armored', f: 'flyer', k: 'chaser', s: 'spitter' };
          lv.spawns.push({ kind: kinds[ch], x: x + 0.5, y: y, z: (rng() - 0.5) * 3.2 });
        } else if (ch === 'M' || ch === 'W') {
          lv.movers.push({ x: x + 1, y: y + 0.5, w: 3, h: 0.5, axis: ch === 'M' ? 'x' : 'y',
            range: ch === 'M' ? 3.2 : 2.4, speed: 1.1 + rng() * 0.5, phase: rng() * Math.PI * 2, z0: 0 });
        } else if (ch === 'C') {
          lv.checkpoints.push({ x: x + 0.5, y: y, taken: false });
        }
      }
    }
  }

  function stampStart(lv, biome) {
    const ground = biomeGround(biome);
    for (let x = 0; x < 10; x++)
      for (let y = 0; y < 2; y++) putTile(lv, x, y, ground);
  }
  function stampEnd(lv, x0, biome) {
    const ground = biomeGround(biome);
    for (let x = x0; x < lv.w; x++)
      for (let y = 0; y < 2; y++) putTile(lv, x, y, ground);
    for (let x = lv.w - 3; x < lv.w; x++) putTile(lv, x, 2, biome === 'castle' ? T.HARD : T.STONE);
  }

  function linkPipes(lv) {
    const pipes = [];
    const seen = new Set();
    for (let x = 0; x < lv.w; x++) {
      for (let y = LEVEL_H - 1; y >= 0; y--) {
        const t = getTile(lv, x, y);
        if ((t === T.PIPE || t === T.PIPE_TOP) && !seen.has(tIdx(x, y))) {
          const right = getTile(lv, x + 1, y);
          if (right === T.PIPE || right === T.PIPE_TOP) {
            pipes.push({ x: x, topY: y });
            for (let yy = 0; yy <= y; yy++) {
              seen.add(tIdx(x, yy));
              seen.add(tIdx(x + 1, yy));
            }
          }
        }
      }
    }
    lv.pipes = pipes.map(p => ({ x: p.x, y: p.topY + 1, exit: null }));
    for (let i = 0; i < lv.pipes.length - 1; i++) {
      lv.pipes[i].exit = { x: lv.pipes[i + 1].x + 1, y: lv.pipes[i + 1].y };
    }
    if (lv.pipes.length > 2) lv.pipes[lv.pipes.length - 1].exit = { x: lv.pipes[0].x + 1, y: lv.pipes[0].y };
  }

  function generateLevel(world, stage) {
    const biome = WORLDS[world].biome;
    const rng = mulberry32(0x9E3779B9 ^ (world * 7349 + stage * 911));
    if (stage === 3) return generateBossLevel(world);

    const diff = stage;
    let pool = CHUNKS.filter(c => (c.b === null || c.b.includes(biome)) && diff >= c.d[0] && diff <= c.d[1]);
    if (pool.length < 4) pool = CHUNKS.filter(c => c.b === null || c.b.includes(biome));
    const count = 5 + stage;
    const picks = shuffle(rng, pool).slice(0, Math.min(count, pool.length));
    // garante bloco surpresa e um inimigo terrestre no início da fase
    const earlyHasQ = picks.slice(0, 2).some(c => c.rows.some(r => r.includes('?')));
    if (!earlyHasQ) {
      const qc = CHUNKS.find(c => c.id === 'flat_q');
      if (qc) picks[1 % picks.length] = qc;
    }
    if (!picks.some(c => c.rows.some(r => /[gk]/.test(r)))) {
      const ec = CHUNKS.find(c => c.rows.some(r => /[gk]/.test(r)) &&
        (c.b === null || c.b.includes(biome)) && diff >= c.d[0] && diff <= c.d[1]);
      if (ec) picks[Math.min(2, picks.length - 1)] = ec;
    }

    const chunkWidths = picks.map(c => c.rows[0].length);
    const w = 10 + chunkWidths.reduce((a, b) => a + b, 0) + 12;
    const lv = {
      id: (world + 1) + '-' + (stage + 1), world, stage, biome,
      name: WORLDS[world].name, timeLimit: 240 + stage * 20,
      w, tiles: makeTiles(w), blockContents: {},
      spawns: [], movers: [], pipes: [], checkpoints: [],
      start: { x: 2.5, y: 2 }, goalX: w - 6, boss: null
    };
    stampStart(lv, biome);
    let x0 = 10;
    picks.forEach((c, i) => {
      stampChunk(lv, rng, c, x0, biome);
      if (i === Math.floor(picks.length / 2)) {
        const cx = x0 + 1;
        const cy = groundTopAt(lv, cx);
        if (cy > 0) lv.checkpoints.push({ x: cx + 0.5, y: cy, taken: false });
      }
      x0 += c.rows[0].length;
    });
    stampEnd(lv, x0, biome);
    if (biome === 'castle') {
      for (let x = 10; x < lv.w - 12; x++) {
        if (getTile(lv, x, 0) === T.EMPTY && getTile(lv, x, 1) === T.EMPTY) {
          putTile(lv, x, 0, T.LAVA);
        }
      }
    }
    linkPipes(lv);
    return lv;
  }

  function groundTopAt(lv, x) {
    for (let y = LEVEL_H - 1; y >= 0; y--) {
      const t = getTile(lv, x, y);
      if (SOLID_SET.has(t)) return y + 1;
    }
    return -1;
  }

  function generateBossLevel(world) {
    const w = 44;
    const lv = {
      id: (world + 1) + '-4', world, stage: 3, biome: WORLDS[world].biome,
      name: WORLDS[world].name, timeLimit: 300,
      w, tiles: makeTiles(w), blockContents: {},
      spawns: [], movers: [], pipes: [], checkpoints: [],
      start: { x: 4.5, y: 2 }, goalX: w - 4, boss: null
    };
    for (let x = 0; x < w; x++)
      for (let y = 0; y < 2; y++) putTile(lv, x, y, T.HARD);
    for (let y = 0; y < 8; y++) {
      putTile(lv, 0, y, T.HARD); putTile(lv, 1, y, T.HARD);
      putTile(lv, w - 1, y, T.HARD); putTile(lv, w - 2, y, T.HARD);
    }
    const plats = [[8, 5, 4], [w - 13, 5, 4], [Math.floor(w / 2) - 2, 7, 4]];
    plats.forEach(p => { for (let i = 0; i < p[2]; i++) putTile(lv, p[0] + i, p[1], T.PLATFORM); });
    putTile(lv, 12, 5, T.QBLOCK); lv.blockContents[tIdx(12, 5)] = 'power';
    putTile(lv, w - 14, 5, T.QBLOCK); lv.blockContents[tIdx(w - 14, 5)] = 'power';
    putTile(lv, 13, 5, T.BRICK); putTile(lv, w - 15, 5, T.BRICK);
    const bd = BOSSES[world];
    lv.boss = { x: w / 2, y: 2, type: world, name: bd.name, hp: bd.hp, maxHp: bd.hp, pattern: bd.pattern };
    return lv;
  }

  function levelMeta() {
    const list = [];
    for (let w = 0; w < WORLDS.length; w++)
      for (let s = 0; s < 4; s++)
        list.push({ world: w, stage: s, id: (w + 1) + '-' + (s + 1), name: WORLDS[w].name,
          biome: WORLDS[w].biome, boss: s === 3 });
    return list;
  }

  // ---------------------------------------------------------------- física
  const P = {
    wSmall: 0.42, hSmall: 0.78, wBig: 0.52, hBig: 1.18,
    walk: 3.4, run: 6.3, accG: 16, accA: 9, fric: 18, fricIce: 2.2,
    grav: 24, maxFall: 14, jumpWalk: 11, jumpRun: 12.6, jumpCut: 3.2,
    coyote: 0.09, buffer: 0.12, stomp: 8.5, stompHold: 11.5, zSpeed: 2.6
  };

  function isSolidTile(t) { return SOLID_SET.has(t); }
  function isSemiTile(t) { return SEMI_SET.has(t); }

  function moveBodyX(lv, body, dx) {
    body.x += dx;
    const hw = body.w / 2;
    const x0 = Math.floor(body.x - hw), x1 = Math.floor(body.x + hw);
    const y0 = Math.floor(body.y + 0.001), y1 = Math.floor(body.y + body.h - 0.001);
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const t = getTile(lv, tx, ty);
        if (isSolidTile(t)) {
          if (dx > 0) { body.x = tx - hw - 0.001; }
          else if (dx < 0) { body.x = tx + 1 + hw + 0.001; }
          body.hitWall = true;
          return;
        }
      }
    }
  }

  function moveBodyY(lv, body, dy, events, isPlayer, blockCb) {
    const prevY = body.y;
    body.y += dy;
    const hw = body.w / 2;
    const x0 = Math.floor(body.x - hw + 0.001), x1 = Math.floor(body.x + hw - 0.001);
    if (dy <= 0) {
      const ty = Math.floor(body.y);
      for (let tx = x0; tx <= x1; tx++) {
        const t = getTile(lv, tx, ty);
        if (isSolidTile(t) || (isSemiTile(t) && prevY >= ty + 1 - 0.01)) {
          body.y = ty + 1; body.vy = 0; body.onGround = true;
          return;
        }
      }
      body.onGround = false;
    } else {
      const ty = Math.floor(body.y + body.h);
      for (let tx = x0; tx <= x1; tx++) {
        const t = getTile(lv, tx, ty);
        if (isSolidTile(t) || (isPlayer && t === T.HIDDEN)) {
          body.y = ty - body.h - 0.001; body.vy = 0;
          if (isPlayer && blockCb) blockCb(tx, ty, t);
          return;
        }
      }
    }
  }

  // ---------------------------------------------------------------- runtime
  function createRuntime(level, opts) {
    opts = opts || {};
    const lv = {
      id: level.id, world: level.world, stage: level.stage, biome: level.biome,
      name: level.name, timeLimit: level.timeLimit, w: level.w, boss: level.boss,
      goalX: level.goalX,
      tiles: level.tiles.slice(),
      blockContents: Object.assign({}, level.blockContents),
      pipes: level.pipes
    };
    const big = !!opts.big;
    const rt = {
      lv, frame: 0, time: 0, state: 'play',
      timeLeft: level.timeLimit,
      score: opts.score || 0, coins: opts.coins || 0,
      stompCombo: 0, events: [],
      checkpoint: opts.checkpoint || null,
      player: null, enemies: [], items: [], fireballs: [], shots: [],
      movers: level.movers.map(m => Object.assign({ px: m.x, py: m.y, prevX: m.x, prevY: m.y }, m)),
      boss: null, shake: 0, pipesCooldown: 0, winEmitted: false, bossDone: false,
      _jumpHeld: false
    };
    rt.player = {
      kind: 'player', x: opts.x !== undefined ? opts.x : level.start.x,
      y: opts.y !== undefined ? opts.y : level.start.y, z: 0,
      vx: 0, vy: 0, w: big ? P.wBig : P.wSmall, h: big ? P.hBig : P.hSmall,
      big, fire: !!opts.fire, invT: opts.invT || 0, starT: 0, speedT: 0, fireCd: 0,
      onGround: false, coyote: 0, jumpBuf: 0, facing: 1, hitWall: false,
      state: 'idle', animT: 0, dyingT: 0, winT: 0, hurtT: 0, groundTile: T.EMPTY,
      pipeT: 0, pipeTarget: null, landT: 0
    };
    for (const s of level.spawns) rt.enemies.push(makeEnemy(s.kind, s.x, s.y, s.z || 0));
    rt.checkpoints = level.checkpoints.map(c => Object.assign({}, c));
    if (lv.boss) {
      const bd = BOSSES[lv.boss.type];
      rt.boss = {
        kind: 'boss', x: lv.boss.x, y: lv.boss.y, z: 0, vx: 0, vy: 0,
        w: 1.7, h: 2.0, hp: bd.hp, maxHp: bd.hp, name: bd.name,
        state: 'intro', t: 0, dir: -1, vulnerable: false, next: null,
        pattern: bd.pattern, phase: 1, spawnedMinions: false, deadT: 0,
        animT: 0, hitFlash: 0, color1: bd.color1, color2: bd.color2, speedMul: 1,
        shots: 0
      };
    }
    return rt;
  }

  function makeEnemy(kind, x, y, z) {
    const base = { kind, x, y, z: clamp(z, -Z_MAX + 0.3, Z_MAX - 0.3), vx: 0, vy: 0,
      dir: 1, alive: true, animT: 0, state: 'walk', deadT: 0, onGround: false,
      t: 0, baseY: y, baseX: x, hitFlash: 0, hitWall: false, chasing: false, how: null };
    switch (kind) {
      case 'walker': return Object.assign(base, { w: 0.62, h: 0.62, speed: 1.3, stompable: true });
      case 'armored': return Object.assign(base, { w: 0.7, h: 0.72, speed: 1.0, stompable: false, hp: 2 });
      case 'flyer': return Object.assign(base, { w: 0.6, h: 0.55, speed: 1.6, stompable: true, range: 3.0, fly: true });
      case 'chaser': return Object.assign(base, { w: 0.72, h: 0.85, speed: 1.4, chaseSpeed: 2.6, stompable: true });
      case 'spitter': return Object.assign(base, { w: 0.7, h: 0.7, speed: 0, stompable: false, cd: 1.5 });
      default: return base;
    }
  }

  function addScore(rt, pts) { rt.score += pts; }
  function emit(rt, type, data) { rt.events.push(Object.assign({ type }, data || {})); }

  function damagePlayer(rt) {
    const pl = rt.player;
    if (pl.starT > 0 || pl.invT > 0 || pl.state === 'dying' || pl.state === 'win') return;
    if (pl.big) {
      pl.big = false; pl.fire = false;
      pl.w = P.wSmall; pl.h = P.hSmall; pl.invT = 2.0; pl.hurtT = 0.5;
      emit(rt, 'shrink', {});
    } else {
      killPlayer(rt, 'hurt');
    }
  }

  function killPlayer(rt, cause) {
    const pl = rt.player;
    if (pl.state === 'dying') return;
    pl.state = 'dying'; pl.dyingT = 0; pl.vy = 10; pl.vx = 0;
    emit(rt, 'player-died', { cause });
  }

  function applyPowerup(rt, kind) {
    const pl = rt.player;
    if (kind === 'mushroom') {
      if (!pl.big) { pl.big = true; pl.w = P.wBig; pl.h = P.hBig; pl.y += P.hBig - P.hSmall; }
      addScore(rt, SCORE.powerup);
    } else if (kind === 'flower') {
      pl.fire = true;
      if (!pl.big) { pl.big = true; pl.w = P.wBig; pl.h = P.hBig; pl.y += P.hBig - P.hSmall; }
      addScore(rt, SCORE.powerup);
    } else if (kind === 'star') {
      pl.starT = 10;
      addScore(rt, SCORE.powerup);
    } else if (kind === 'speed') {
      pl.speedT = 8;
      addScore(rt, SCORE.powerup);
    }
    emit(rt, 'powerup', { kind });
  }

  function bumpEnemiesAbove(rt, tx, ty) {
    for (const e of rt.enemies) {
      if (!e.alive) continue;
      if (Math.floor(e.x) === tx && Math.abs(e.y - (ty + 1)) < 0.3) {
        killEnemy(rt, e, 'flip');
      }
    }
  }

  function blockBump(rt, tx, ty, t) {
    const lv = rt.lv;
    const pl = rt.player;
    if (t === T.QBLOCK) {
      const content = lv.blockContents[tIdx(tx, ty)] || 'coin';
      putTile(lv, tx, ty, T.USED);
      if (content === 'coin') {
        rt.coins++; addScore(rt, SCORE.coin);
        if (rt.coins >= 100) { rt.coins -= 100; emit(rt, 'extra-life', {}); }
        emit(rt, 'block-coin', { x: tx + 0.5, y: ty + 1 });
      } else {
        const kind = content === 'power' ? (pl.big && !pl.fire ? 'flower' : 'mushroom') : content;
        spawnItem(rt, kind, tx + 0.5, ty + 1);
      }
      emit(rt, 'bump', { x: tx, y: ty, tile: T.USED });
      bumpEnemiesAbove(rt, tx, ty);
    } else if (t === T.BRICK) {
      if (pl.big) {
        putTile(lv, tx, ty, T.EMPTY);
        addScore(rt, SCORE.brick);
        emit(rt, 'break', { x: tx, y: ty });
        bumpEnemiesAbove(rt, tx, ty);
      } else {
        emit(rt, 'bump', { x: tx, y: ty, tile: T.BRICK });
        bumpEnemiesAbove(rt, tx, ty);
      }
    } else if (t === T.HIDDEN) {
      putTile(lv, tx, ty, T.USED);
      rt.coins++; addScore(rt, SCORE.coin);
      emit(rt, 'block-coin', { x: tx + 0.5, y: ty + 1 });
    } else {
      emit(rt, 'thud', { x: tx, y: ty });
    }
  }

  function spawnItem(rt, kind, x, y) {
    const it = { kind, x, y: y + 0.2, z: 0, vx: 0, vy: 0, w: 0.5, h: 0.5, t: 0, emergeT: 0.6,
      alive: true, onGround: false, hitWall: false };
    if (kind === 'mushroom') it.vx = 1.6;
    if (kind === 'star') { it.vx = 2.2; it.vy = 4; }
    rt.items.push(it);
  }

  function killEnemy(rt, e, how) {
    if (!e.alive) return;
    e.alive = false; e.state = 'dead'; e.deadT = 0; e.how = how;
    if (how === 'stomp') {
      rt.stompCombo = Math.min(rt.stompCombo + 1, 8);
      addScore(rt, SCORE.stomp * rt.stompCombo);
      emit(rt, 'stomp', { x: e.x, y: e.y, combo: rt.stompCombo });
    } else if (how === 'fire') {
      addScore(rt, SCORE.fireKill); emit(rt, 'enemy-die', { x: e.x, y: e.y, how });
    } else if (how === 'star') {
      addScore(rt, SCORE.starKill); emit(rt, 'enemy-die', { x: e.x, y: e.y, how });
    } else if (how === 'flip') {
      addScore(rt, SCORE.stomp); emit(rt, 'enemy-die', { x: e.x, y: e.y, how });
    } else {
      emit(rt, 'enemy-die', { x: e.x, y: e.y, how });
    }
  }

  function overlaps(ax, ay, az, aw, ah, bx, by, bz, bw, bh, zTol) {
    return ax + aw / 2 > bx - bw / 2 && ax - aw / 2 < bx + bw / 2 &&
      ay + ah > by && ay < by + bh && Math.abs(az - bz) < (zTol || 0.8);
  }

  // ---------------------------------------------------------------- passo principal
  function stepWorld(rt, inp, dt) {
    if (rt.state !== 'play' && rt.state !== 'clear') return;
    rt.frame++;
    const pl = rt.player;
    const lv = rt.lv;

    if (rt.state === 'play' && pl.state !== 'dying') {
      rt.timeLeft -= dt;
      if (rt.timeLeft <= 0) { rt.timeLeft = 0; killPlayer(rt, 'time'); }
    }
    if (rt.shake > 0) rt.shake = Math.max(0, rt.shake - dt * 3);
    if (rt.pipesCooldown > 0) rt.pipesCooldown -= dt;

    for (const m of rt.movers) {
      m.prevX = m.px; m.prevY = m.py;
      const off = Math.sin(rt.time * m.speed + m.phase) * m.range;
      m.px = m.axis === 'x' ? m.x + off : m.x;
      m.py = m.axis === 'y' ? m.y + off : m.y;
    }
    rt.time += dt;

    stepPlayer(rt, inp, dt);
    stepEnemies(rt, dt);
    stepItems(rt, dt);
    stepFireballs(rt, dt);
    stepShots(rt, dt);
    if (rt.boss) stepBoss(rt, dt);

    rt.enemies = rt.enemies.filter(e => e.alive || e.deadT < 1.2);
    rt.items = rt.items.filter(i => i.alive);
    rt.fireballs = rt.fireballs.filter(f => f.alive);
    rt.shots = rt.shots.filter(s => s.alive);
  }

  function stepPlayer(rt, inp, dt) {
    const pl = rt.player;
    const lv = rt.lv;
    pl.animT += dt;
    if (pl.invT > 0) pl.invT -= dt;
    if (pl.starT > 0) { pl.starT -= dt; if (pl.starT <= 0) emit(rt, 'star-end', {}); }
    if (pl.speedT > 0) pl.speedT -= dt;
    if (pl.hurtT > 0) pl.hurtT -= dt;
    if (pl.landT > 0) pl.landT -= dt;

    if (pl.state === 'dying') {
      pl.dyingT += dt;
      pl.vy -= P.grav * dt;
      pl.y += pl.vy * dt;
      if (pl.dyingT > 2.6) emit(rt, 'respawn-request', {});
      return;
    }
    if (pl.state === 'win') {
      pl.winT += dt;
      if (pl.onGround && pl.winT < 2.2) pl.vy = 5.5;
      pl.vy -= P.grav * dt;
      pl.y += pl.vy * dt;
      pl.onGround = false;
      moveBodyY(lv, pl, 0, null, false, null);
      if (pl.winT > 3.0 && !rt.winEmitted) { rt.winEmitted = true; emit(rt, 'level-clear', { timeLeft: rt.timeLeft }); }
      return;
    }

    if (pl.pipeT > 0) {
      pl.pipeT -= dt;
      if (pl.pipeT <= 0 && pl.pipeTarget) {
        pl.x = pl.pipeTarget.x; pl.y = pl.pipeTarget.y; pl.z = 0;
        pl.vx = 0; pl.vy = 0;
        pl.pipeTarget = null;
        emit(rt, 'pipe-exit', {});
      }
      return;
    }

    const running = inp.run || Math.abs(inp.mx) > 0.92;
    const maxSpeed = (running ? P.run : P.walk) * (pl.speedT > 0 ? 1.35 : 1);
    const accel = pl.onGround ? P.accG : P.accA;
    const slippery = pl.onGround && SLIPPERY_SET.has(pl.groundTile);
    const fric = slippery ? P.fricIce : P.fric;

    if (Math.abs(inp.mx) > 0.08) {
      pl.vx += inp.mx * accel * dt;
      pl.facing = inp.mx > 0 ? 1 : -1;
      if (Math.abs(pl.vx) > maxSpeed) pl.vx = lerp(pl.vx, Math.sign(pl.vx) * maxSpeed, 0.25);
    } else if (pl.onGround) {
      const s = Math.sign(pl.vx);
      pl.vx -= s * fric * dt;
      if (Math.sign(pl.vx) !== s) pl.vx = 0;
    }
    pl.z += inp.mz * P.zSpeed * dt;
    const zLim = Z_MAX - pl.w / 2 - 0.05;
    pl.z = clamp(pl.z, -zLim, zLim);

    if (inp.jumpPressed) pl.jumpBuf = P.buffer;
    if (pl.jumpBuf > 0) pl.jumpBuf -= dt;
    if (pl.onGround) pl.coyote = P.coyote; else if (pl.coyote > 0) pl.coyote -= dt;
    if (pl.jumpBuf > 0 && pl.coyote > 0) {
      const v = P.jumpWalk + (P.jumpRun - P.jumpWalk) * Math.min(1, Math.abs(pl.vx) / P.run);
      pl.vy = v; pl.onGround = false; pl.coyote = 0; pl.jumpBuf = 0;
      emit(rt, 'jump', { big: Math.abs(pl.vx) > P.walk + 0.5 });
    }
    if (!inp.jump && pl.vy > P.jumpCut) pl.vy = P.jumpCut;

    pl.vy -= P.grav * dt;
    if (pl.vy < -P.maxFall) pl.vy = -P.maxFall;

    const wasAir = !pl.onGround;
    const prevVy = pl.vy;
    pl.hitWall = false;

    moveBodyX(lv, pl, pl.vx * dt);
    if (pl.hitWall) pl.vx = 0;

    pl.onGround = false;
    moveBodyY(lv, pl, pl.vy * dt, rt.events, true, (tx, ty, t) => blockBump(rt, tx, ty, t));

    // plataformas móveis: aterrissagem por cima e transporte
    if (pl.vy <= 0.01) {
      for (const m of rt.movers) {
        const hw = pl.w / 2;
        if (pl.x + hw > m.px - m.w / 2 && pl.x - hw < m.px + m.w / 2) {
          const top = m.py + m.h / 2 + 0.25;
          if (pl.y >= top - 0.5 && pl.y <= top + 0.35 && pl.vy - (m.py - m.prevY) / dt <= 0.5) {
            pl.y = top + (m.py - m.prevY);
            pl.vy = 0; pl.onGround = true;
            pl.x += (m.px - m.prevX);
            pl.groundTile = T.PLATFORM;
            break;
          }
        }
      }
    }

    if (pl.onGround && wasAir) {
      pl.landT = 0.18;
      if (prevVy < -9) emit(rt, 'land', { hard: prevVy < -13 });
      rt.stompCombo = 0;
    }
    if (pl.onGround && pl.groundTile !== T.PLATFORM) {
      const ty = Math.floor(pl.y - 0.05);
      const t = getTile(lv, Math.floor(pl.x), ty);
      pl.groundTile = (SOLID_SET.has(t) || SEMI_SET.has(t)) ? t : T.EMPTY;
    }

    const centerTx = Math.floor(pl.x);
    const tFeet = getTile(lv, centerTx, Math.floor(pl.y + 0.1));
    if (tFeet === T.LAVA) { killPlayer(rt, 'lava'); return; }
    if (tFeet === T.SPIKE) { damagePlayer(rt); pl.vy = 6; }
    if (getTile(lv, centerTx, Math.floor(pl.y + pl.h * 0.5)) === T.SPIKE) damagePlayer(rt);

    const hw = pl.w / 2;
    const tx0 = Math.floor(pl.x - hw), tx1 = Math.floor(pl.x + hw);
    const ty0 = Math.floor(pl.y), ty1 = Math.floor(pl.y + pl.h);
    for (let tx = tx0; tx <= tx1; tx++) {
      for (let ty = ty0; ty <= ty1; ty++) {
        if (getTile(lv, tx, ty) === T.COIN) {
          putTile(lv, tx, ty, T.EMPTY);
          rt.coins++; addScore(rt, SCORE.coin);
          if (rt.coins >= 100) { rt.coins -= 100; emit(rt, 'extra-life', {}); }
          emit(rt, 'coin', { x: tx + 0.5, y: ty + 0.5 });
        }
      }
    }

    for (const c of rt.checkpoints) {
      if (!c.taken && Math.abs(pl.x - c.x) < 1.2 && Math.abs(pl.y - c.y) < 3) {
        c.taken = true;
        rt.checkpoint = { x: c.x, y: c.y };
        addScore(rt, SCORE.checkpoint);
        emit(rt, 'checkpoint', { x: c.x, y: c.y });
      }
    }

    if (inp.down && pl.onGround && rt.pipesCooldown <= 0 && lv.pipes) {
      for (const pp of lv.pipes) {
        if (pp.exit && Math.abs(pl.x - (pp.x + 1)) < 0.6 && Math.abs(pl.y - pp.y) < 0.3) {
          pl.pipeT = 0.5; pl.pipeTarget = { x: pp.exit.x, y: pp.exit.y + 0.1 };
          pl.vx = 0; pl.vy = 0;
          rt.pipesCooldown = 1.0;
          emit(rt, 'pipe-enter', { x: pp.x, y: pp.y });
          break;
        }
      }
    }

    if (lv.boss == null && pl.x >= lv.goalX - 0.4 && pl.state !== 'win') {
      pl.state = 'win'; pl.winT = 0; pl.vx = 0;
      emit(rt, 'goal', { x: lv.goalX });
    }

    if (pl.y < -4) killPlayer(rt, 'fall');

    if (pl.state !== 'dying' && pl.state !== 'win') {
      if (!pl.onGround) pl.state = pl.vy > 0.5 ? 'jump' : 'fall';
      else if (Math.abs(pl.vx) > 0.3) pl.state = Math.abs(pl.vx) > P.walk + 0.6 ? 'run' : 'walk';
      else pl.state = 'idle';
    }
  }

  // ---------------------------------------------------------------- inimigos
  function stepEnemies(rt, dt) {
    const pl = rt.player;
    const lv = rt.lv;
    for (const e of rt.enemies) {
      e.animT += dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (!e.alive) {
        e.deadT += dt;
        if (e.how === 'flip') { e.vy -= P.grav * dt; e.y += e.vy * dt; e.x += e.dir * 0.5 * dt; }
        continue;
      }
      if (e.state === 'squash') { e.deadT += dt; continue; }

      if (e.kind === 'flyer') {
        e.x += e.dir * e.speed * dt;
        e.y = e.baseY + Math.sin(e.animT * 3) * 0.5;
        if (e.x > e.baseX + e.range) e.dir = -1;
        if (e.x < e.baseX - e.range) e.dir = 1;
      } else if (e.kind === 'spitter') {
        e.cd -= dt;
        const dx = pl.x - e.x, dy = (pl.y + 0.5) - (e.y + 0.5);
        if (e.cd <= 0 && Math.abs(dx) < 9 && Math.abs(dy) < 5 && pl.state !== 'dying') {
          e.cd = 2.2;
          const T2 = 0.85;
          rt.shots.push({ kind: 'shot', x: e.x, y: e.y + 0.5, z: e.z, w: 0.3, h: 0.3,
            vx: dx / T2, vy: dy / T2 + 0.5 * P.grav * T2, alive: true, t: 0, hostile: true });
          emit(rt, 'spit', { x: e.x, y: e.y });
        }
      } else {
        let speed = e.speed;
        if (e.kind === 'chaser') {
          const dx = pl.x - e.x;
          if (Math.abs(dx) < 7 && Math.abs(pl.y - e.y) < 3 && pl.state !== 'dying') {
            speed = e.chaseSpeed;
            e.dir = dx > 0 ? 1 : -1;
            e.chasing = true;
          } else e.chasing = false;
        }
        e.vx = e.dir * speed;
        e.hitWall = false;
        moveBodyX(lv, e, e.vx * dt);
        if (e.hitWall) { e.dir = -e.dir; }
        if (!e.chasing && e.onGround) {
          const aheadX = Math.floor(e.x + e.dir * (e.w / 2 + 0.15));
          const belowY = Math.floor(e.y - 0.1);
          const tBelow = getTile(lv, aheadX, belowY);
          if (!isSolidTile(tBelow) && !isSemiTile(tBelow)) e.dir = -e.dir;
        }
        e.vy -= P.grav * dt;
        if (e.vy < -P.maxFall) e.vy = -P.maxFall;
        e.onGround = false;
        moveBodyY(lv, e, e.vy * dt, null, false, null);
        if (getTile(lv, Math.floor(e.x), Math.floor(e.y + 0.1)) === T.LAVA) killEnemy(rt, e, 'lava');
      }
      if (e.y < -4) killEnemy(rt, e, 'fall');

      if (pl.state !== 'dying' && pl.state !== 'win' && e.alive && e.state !== 'squash') {
        if (overlaps(pl.x, pl.y, pl.z, pl.w, pl.h, e.x, e.y, e.z, e.w, e.h)) {
          const stomping = pl.vy < -1 && (pl.y + pl.h * 0.5) > (e.y + e.h * 0.55);
          if (pl.starT > 0) {
            killEnemy(rt, e, 'star');
          } else if (stomping && e.stompable) {
            killEnemy(rt, e, 'stomp');
            e.state = 'squash'; e.alive = false; e.deadT = 0;
            pl.vy = (rt._jumpHeld ? P.stompHold : P.stomp);
            pl.y = Math.max(pl.y, e.y + e.h * 0.6);
            rt.shake = Math.max(rt.shake, 0.25);
          } else {
            damagePlayer(rt);
          }
        }
      }
    }
    const groundOnes = rt.enemies.filter(e => e.alive && (e.kind === 'walker' || e.kind === 'armored'));
    for (let i = 0; i < groundOnes.length; i++) {
      for (let j = i + 1; j < groundOnes.length; j++) {
        const a = groundOnes[i], b = groundOnes[j];
        if (Math.abs(a.z - b.z) < 0.8 && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < 1) {
          if (a.x < b.x) { a.dir = -1; b.dir = 1; } else { a.dir = 1; b.dir = -1; }
        }
      }
    }
  }

  // ---------------------------------------------------------------- itens
  function stepItems(rt, dt) {
    const pl = rt.player;
    const lv = rt.lv;
    for (const it of rt.items) {
      it.t += dt;
      if (it.emergeT > 0) { it.emergeT -= dt; it.y += dt * 0.9; continue; }
      if (it.kind === 'mushroom' || it.kind === 'star') {
        it.hitWall = false;
        moveBodyX(lv, it, it.vx * dt);
        if (it.hitWall) it.vx = -it.vx;
        it.vy -= P.grav * dt;
        it.onGround = false;
        moveBodyY(lv, it, it.vy * dt, null, false, null);
        if (it.kind === 'star' && it.onGround) it.vy = 6;
      }
      if (it.y < -4) { it.alive = false; continue; }
      if (pl.state !== 'dying' && overlaps(pl.x, pl.y, pl.z, pl.w, pl.h, it.x, it.y, it.z, it.w, it.h, 1.2)) {
        it.alive = false;
        applyPowerup(rt, it.kind === 'power' ? 'mushroom' : it.kind);
      }
    }
  }

  // ---------------------------------------------------------------- bolas de fogo
  function shootFire(rt) {
    const pl = rt.player;
    if (!pl.fire || pl.fireCd > 0 || pl.state === 'dying' || pl.state === 'win') return;
    const mine = rt.fireballs.filter(f => f.fromPlayer).length;
    if (mine >= 2) return;
    pl.fireCd = 0.35;
    rt.fireballs.push({ kind: 'fire', fromPlayer: true, x: pl.x + pl.facing * 0.45, y: pl.y + pl.h * 0.55,
      z: pl.z, w: 0.3, h: 0.3, vx: pl.facing * 7.5, vy: 2.0, alive: true, t: 0, onGround: false, hitWall: false });
    emit(rt, 'fireball', { x: pl.x, y: pl.y });
  }

  function stepFireballs(rt, dt) {
    const pl = rt.player;
    for (const f of rt.fireballs) {
      f.t += dt;
      if (f.t > 2.8) { f.alive = false; continue; }
      f.hitWall = false;
      moveBodyX(rt.lv, f, f.vx * dt);
      if (f.hitWall) { f.alive = false; emit(rt, 'fire-pop', { x: f.x, y: f.y }); continue; }
      f.vy -= P.grav * 0.8 * dt;
      f.onGround = false;
      moveBodyY(rt.lv, f, f.vy * dt, null, false, null);
      if (f.onGround) f.vy = 6;
      if (f.y < -3) { f.alive = false; continue; }
      for (const e of rt.enemies) {
        if (!e.alive) continue;
        if (overlaps(f.x, f.y, f.z, f.w, f.h, e.x, e.y, e.z, e.w, e.h)) {
          f.alive = false;
          if (e.kind === 'armored') {
            e.hp = (e.hp || 2) - 1; e.hitFlash = 0.3;
            emit(rt, 'clink', { x: e.x, y: e.y });
            if (e.hp <= 0) killEnemy(rt, e, 'fire');
          } else killEnemy(rt, e, 'fire');
          break;
        }
      }
      if (rt.boss && rt.boss.state !== 'defeat' && f.alive) {
        const b = rt.boss;
        if (overlaps(f.x, f.y, f.z, f.w, f.h, b.x, b.y, b.z, b.w, b.h)) {
          f.alive = false;
          hitBoss(rt, 'fire');
        }
      }
    }
    if (pl.fireCd > 0) pl.fireCd -= dt;
  }

  function stepShots(rt, dt) {
    const pl = rt.player;
    for (const s of rt.shots) {
      s.t += dt;
      if (s.kind !== 'wave') s.vy -= P.grav * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.t > 4 || s.y < -3) { s.alive = false; continue; }
      if (isSolidTile(getTile(rt.lv, Math.floor(s.x), Math.floor(s.y)))) {
        if (s.kind === 'wave') { s.vy = 0; s.y = Math.floor(s.y) + 1.01; }
        else { s.alive = false; emit(rt, 'pop', { x: s.x, y: s.y }); continue; }
      }
      if (pl.state !== 'dying' && overlaps(pl.x, pl.y, pl.z, pl.w, pl.h, s.x, s.y, s.z, s.w, s.h)) {
        s.alive = false;
        if (pl.starT <= 0) damagePlayer(rt);
      }
    }
  }

  // ---------------------------------------------------------------- chefe
  function bossHurtPlayerContact(rt) {
    const pl = rt.player;
    if (pl.state === 'dying' || pl.state === 'win') return;
    const b = rt.boss;
    if (!b || b.state === 'defeat') return;
    if (overlaps(pl.x, pl.y, pl.z, pl.w, pl.h, b.x, b.y, b.z, b.w, b.h)) {
      const stomping = pl.vy < -1 && (pl.y + pl.h * 0.5) > (b.y + b.h * 0.55);
      if (stomping && b.state === 'dizzy') {
        hitBoss(rt, 'stomp');
        pl.vy = P.stompHold;
      } else if (stomping) {
        pl.vy = P.stomp * 0.7;
        damagePlayer(rt);
      } else {
        damagePlayer(rt);
      }
    }
  }

  function hitBoss(rt, how) {
    const b = rt.boss;
    if (b.state === 'defeat') return;
    if (how === 'stomp' && b.state !== 'dizzy') return;
    if (how === 'fire' && b.state !== 'dizzy' && b.state !== 'volley') return;
    b.hp -= 1; b.hitFlash = 0.4;
    addScore(rt, SCORE.bossHit);
    rt.shake = Math.max(rt.shake, 0.5);
    emit(rt, 'boss-hit', { hp: b.hp, maxHp: b.maxHp });
    if (b.hp <= 0) {
      b.state = 'defeat'; b.deadT = 0;
      addScore(rt, SCORE.bossKill);
      emit(rt, 'boss-dead', {});
    } else if (b.hp <= b.maxHp / 2 && b.phase === 1) {
      b.phase = 2;
      emit(rt, 'boss-phase', { phase: 2 });
      if (!b.spawnedMinions) {
        b.spawnedMinions = true;
        const lx = Math.max(4, Math.floor(b.x) - 5);
        const rx = Math.min(rt.lv.w - 4, Math.floor(b.x) + 5);
        rt.enemies.push(makeEnemy('walker', lx, groundTopAt(rt.lv, lx) > 0 ? groundTopAt(rt.lv, lx) : 2, -1.5));
        rt.enemies.push(makeEnemy('walker', rx, groundTopAt(rt.lv, rx) > 0 ? groundTopAt(rt.lv, rx) : 2, 1.5));
      }
      b.state = 'wait'; b.t = 0;
    } else {
      b.state = 'wait'; b.t = 0;
    }
  }

  function stepBoss(rt, dt) {
    const b = rt.boss;
    const pl = rt.player;
    b.animT += dt;
    if (b.hitFlash > 0) b.hitFlash -= dt;

    if (b.state === 'defeat') {
      b.deadT += dt;
      if (b.deadT > 2.5 && !rt.bossDone) {
        rt.bossDone = true;
        emit(rt, 'boss-defeated-done', {});
        if (!rt.winEmitted) {
          rt.winEmitted = true;
          rt.state = 'clear';
          emit(rt, 'level-clear', { timeLeft: rt.timeLeft });
        }
      }
      return;
    }

    b.t += dt;
    b.speedMul = b.phase === 2 ? 1.3 : 1;

    switch (b.state) {
      case 'intro':
        if (b.t > 1.6) { b.state = 'wait'; b.t = 0; emit(rt, 'boss-fight', { name: b.name }); }
        break;
      case 'wait':
        b.dir = pl.x < b.x ? -1 : 1;
        if (b.t > (b.phase === 2 ? 0.9 : 1.4)) {
          b.t = 0;
          const r = Math.random();
          const pat = b.pattern;
          let pick;
          if (pat === 'slam') pick = r < 0.55 ? 'slam' : 'charge';
          else if (pat === 'volley') pick = r < 0.6 ? 'volley' : 'charge';
          else if (pat === 'rocks') pick = r < 0.5 ? 'volley' : 'slam';
          else if (pat === 'charge') pick = r < 0.6 ? 'charge' : 'slam';
          else pick = r < 0.34 ? 'volley' : (r < 0.67 ? 'charge' : 'slam');
          if (pick === 'volley') { b.state = 'volley'; b.shots = 0; }
          else { b.state = 'telegraph'; b.next = pick; }
        }
        break;
      case 'telegraph':
        if (b.t > 0.7) {
          b.t = 0;
          if (b.next === 'slam' || b.next === 'rocks') {
            b.state = 'slam'; b.vy = 12; b.vx = clamp((pl.x - b.x) * 1.2, -6, 6); b.next = null;
          } else {
            b.state = 'charge'; b.vx = b.dir * 7 * b.speedMul; b.next = null;
          }
        }
        break;
      case 'charge':
        b.x += b.vx * dt;
        if (b.x < 3.2 || b.x > rt.lv.w - 3.2 || b.t > 1.6) {
          b.x = clamp(b.x, 3.2, rt.lv.w - 3.2);
          b.state = 'wait'; b.t = 0; b.vx = 0;
          rt.shake = Math.max(rt.shake, 0.4);
          emit(rt, 'boss-charge-end', { x: b.x });
        }
        break;
      case 'slam':
        b.vy -= P.grav * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y <= 2) {
          b.y = 2; b.vy = 0;
          rt.shake = Math.max(rt.shake, 0.8);
          emit(rt, 'boss-slam', { x: b.x, y: b.y });
          rt.shots.push({ kind: 'wave', x: b.x - 1, y: 2.1, z: 0, w: 0.5, h: 0.6, vx: -6, vy: 0, alive: true, t: 0, hostile: true });
          rt.shots.push({ kind: 'wave', x: b.x + 1, y: 2.1, z: 0, w: 0.5, h: 0.6, vx: 6, vy: 0, alive: true, t: 0, hostile: true });
          b.state = 'dizzy'; b.t = 0;
        }
        break;
      case 'dizzy':
        b.vulnerable = true;
        if (b.t > (b.phase === 2 ? 1.5 : 2.1)) {
          b.vulnerable = false;
          b.state = 'wait'; b.t = 0;
        }
        break;
      case 'volley': {
        const interval = b.phase === 2 ? 0.22 : 0.32;
        const count = b.phase === 2 ? 5 : 3;
        if (b.t > interval * (b.shots + 1)) {
          b.shots++;
          const T2 = 0.8;
          const dx = (pl.x - b.x), dy = (pl.y + 0.6) - (b.y + 1.2);
          rt.shots.push({ kind: 'orb', x: b.x, y: b.y + 1.4, z: 0, w: 0.4, h: 0.4,
            vx: clamp(dx / T2, -9, 9), vy: dy / T2 + 0.5 * P.grav * T2, alive: true, t: 0, hostile: true });
          emit(rt, 'boss-volley', { x: b.x, y: b.y });
          if (b.shots >= count) { b.state = 'wait'; b.t = 0; }
        }
        break;
      }
      default: b.state = 'wait';
    }

    if (b.state !== 'slam') {
      b.vy -= P.grav * dt;
      b.y += b.vy * dt;
      if (b.y < 2) { b.y = 2; b.vy = 0; }
    }

    bossHurtPlayerContact(rt);
    if (pl.starT > 0 && b.state !== 'defeat' &&
      overlaps(pl.x, pl.y, pl.z, pl.w, pl.h, b.x, b.y, b.z, b.w, b.h)) {
      hitBoss(rt, 'stomp');
    }
  }

  // ---------------------------------------------------------------- API
  return {
    LEVEL_H, T, WORLDS, BOSSES, SCORE, P, Z_MAX,
    SOLID_SET, SEMI_SET, SLIPPERY_SET,
    mulberry32, shuffle, clamp, lerp,
    validateChunks,
    generateLevel, levelMeta, groundTopAt,
    getTile, putTile, tIdx, isSolidTile, isSemiTile,
    createRuntime, stepWorld, shootFire,
    makeEnemy,
    _moveBodyX: moveBodyX, _moveBodyY: moveBodyY, _damagePlayer: damagePlayer, _killPlayer: killPlayer
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CORE;
if (typeof window !== 'undefined') window.CORE = CORE;
