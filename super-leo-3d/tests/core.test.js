/*
 * tests/core.test.js — testes da lógica pura do Super Leo 3D.
 * Executar: node tests/core.test.js
 */
'use strict';
const CORE = require('../src/core.js');

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('FALHOU: ' + msg); }
}
function eq(a, b, msg) { ok(a === b, msg + ' (esperado ' + b + ', obtido ' + a + ')'); }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + ' (esperado ~' + b + ', obtido ' + a + ')'); }

function NEUTRAL() {
  return { mx: 0, mz: 0, jump: false, jumpPressed: false, run: false, down: false, attackPressed: false };
}
function INP_JUMP() {
  return { mx: 0, mz: 0, jump: true, jumpPressed: true, run: false, down: false, attackPressed: false };
}

// nível plano sintético para testes determinísticos de IA
function makeFlatLevel(w, pit) {
  const lv = { id: 'test', world: 0, stage: 0, biome: 'grass', name: 't', timeLimit: 100, w,
    tiles: new Uint8Array(w * 16), blockContents: {}, spawns: [], movers: [], pipes: [],
    checkpoints: [], start: { x: 2.5, y: 2 }, goalX: w + 999, boss: null };
  for (let x = 0; x < w; x++) {
    if (pit && x >= pit[0] && x < pit[1]) continue;
    for (let y = 0; y < 2; y++) CORE.putTile(lv, x, y, CORE.T.GROUND);
  }
  return lv;
}

// ---------------------------------------------------------- chunks e geração
ok(CORE.validateChunks(), 'chunks válidos');

const meta = CORE.levelMeta();
eq(meta.length, 20, '20 fases definidas');

for (const m of meta) {
  const lv = CORE.generateLevel(m.world, m.stage);
  ok(lv.w > 20, 'fase ' + m.id + ' tem largura razoável');
  ok(lv.tiles.length === lv.w * CORE.LEVEL_H, 'fase ' + m.id + ' com tiles corretos');
  ok(Number.isFinite(lv.start.x) && Number.isFinite(lv.start.y), 'start válido ' + m.id);
  const below = CORE.getTile(lv, Math.floor(lv.start.x), Math.floor(lv.start.y) - 1);
  ok(CORE.isSolidTile(below), 'spawn ' + m.id + ' sobre tile sólido (tile=' + below + ')');
}

const a = CORE.generateLevel(0, 0), b = CORE.generateLevel(0, 0);
ok(a.tiles.every((t, i) => t === b.tiles[i]), 'geração determinística');

const castle = CORE.generateLevel(4, 0);
ok(castle.tiles.includes(CORE.T.LAVA) || castle.tiles.includes(CORE.T.SPIKE), 'castelo com perigos');
const ice = CORE.generateLevel(3, 0);
ok(ice.tiles.includes(CORE.T.ICE), 'mundo de gelo com tiles de gelo');

// ---------------------------------------------------------- física básica
const lv = CORE.generateLevel(0, 0);
const rt = CORE.createRuntime(lv);
const pl = rt.player;

for (let i = 0; i < 240; i++) {
  CORE.stepWorld(rt, NEUTRAL(), 1 / 60);
}
ok(pl.onGround, 'jogador aterrissa no chão');
ok(pl.y >= 1.99 && pl.y < 2.1, 'jogador fica sobre a superfície do chão (y=' + pl.y.toFixed(3) + ')');

const x0 = pl.x;
for (let i = 0; i < 60; i++) {
  CORE.stepWorld(rt, { mx: 1, mz: 0, jump: false, jumpPressed: false, run: false, down: false, attackPressed: false }, 1 / 60);
}
ok(pl.x > x0 + 1.5, 'jogador anda para a direita');

const bossLv = CORE.generateLevel(0, 3);
const brt = CORE.createRuntime(bossLv);
const bpl = brt.player;
for (let i = 0; i < 180; i++) {
  CORE.stepWorld(brt, { mx: -1, mz: 0, jump: false, jumpPressed: false, run: true, down: false, attackPressed: false }, 1 / 60);
}
ok(bpl.x > 1.6, 'parede esquerda segura o jogador (x=' + bpl.x.toFixed(2) + ')');

// pulo: altura variável
const lv2 = CORE.generateLevel(0, 0);
const rt2 = CORE.createRuntime(lv2);
for (let i = 0; i < 60; i++) CORE.stepWorld(rt2, NEUTRAL(), 1 / 60);
const p2 = rt2.player;
let maxY = p2.y;
for (let i = 0; i < 40; i++) {
  CORE.stepWorld(rt2, INP_JUMP(), 1 / 60);
  maxY = Math.max(maxY, p2.y);
}
near(maxY - 2, 2.8, 1.2, 'pulo alcança ~2.5-3.5 tiles');
for (let i = 0; i < 120; i++) CORE.stepWorld(rt2, NEUTRAL(), 1 / 60);
ok(p2.onGround, 'pousa após o pulo');

// ---------------------------------------------------------- moedas e blocos
const lv3 = CORE.generateLevel(0, 0);
CORE.putTile(lv3, 3, 2, CORE.T.COIN);
const rt3 = CORE.createRuntime(lv3);
const coins0 = rt3.coins;
for (let i = 0; i < 90; i++) {
  CORE.stepWorld(rt3, { mx: 1, mz: 0, jump: false, jumpPressed: false, run: false, down: false, attackPressed: false }, 1 / 60);
}
ok(rt3.coins > coins0, 'moeda coletada ao passar');

const lv4 = CORE.generateLevel(0, 0);
CORE.putTile(lv4, 3, 4, CORE.T.QBLOCK);
lv4.blockContents[CORE.tIdx(3, 4)] = 'coin';
const rt4 = CORE.createRuntime(lv4);
rt4.player.x = 3.5; rt4.player.y = 2.0;
for (let i = 0; i < 30; i++) CORE.stepWorld(rt4, NEUTRAL(), 1 / 60);
for (let i = 0; i < 14; i++) CORE.stepWorld(rt4, INP_JUMP(), 1 / 60);
const bumpTile = CORE.getTile(rt4.lv, 3, 4);
ok(bumpTile === CORE.T.USED, 'bloco-surpresa vira usado (tile=' + bumpTile + ')');
ok(rt4.events.some(e => e.type === 'block-coin'), 'evento de moeda do bloco');
for (let i = 0; i < 200; i++) CORE.stepWorld(rt4, NEUTRAL(), 1 / 60);

const lv5 = CORE.generateLevel(0, 0);
CORE.putTile(lv5, 3, 4, CORE.T.BRICK);
const rt5 = CORE.createRuntime(lv5, { big: true });
rt5.player.x = 3.5; rt5.player.y = 2.0;
for (let i = 0; i < 30; i++) CORE.stepWorld(rt5, NEUTRAL(), 1 / 60);
for (let i = 0; i < 16; i++) CORE.stepWorld(rt5, INP_JUMP(), 1 / 60);
ok(CORE.getTile(rt5.lv, 3, 4) === CORE.T.EMPTY, 'tijolo quebra quando grande');
ok(rt5.events.some(e => e.type === 'break'), 'evento de quebra');

// ---------------------------------------------------------- inimigos e IA
const lv6 = makeFlatLevel(24, [12, 15]);
const rt6 = CORE.createRuntime(lv6);
rt6.enemies.length = 0;
const walker = CORE.makeEnemy('walker', 10.0, 2, 0);
rt6.enemies.push(walker);
walker.dir = 1;
for (let i = 0; i < 240; i++) CORE.stepWorld(rt6, NEUTRAL(), 1 / 60);
ok(walker.alive && walker.x < 12.2, 'patrulheiro não cai do beiral (x=' + walker.x.toFixed(2) + ')');
ok(walker.dir === -1, 'patrulheiro virou de direção');

const rt7 = CORE.createRuntime(makeFlatLevel(24));
rt7.enemies.length = 0;
const g = CORE.makeEnemy('walker', 4.0, 2, 0);
g.dir = 0; g.speed = 0;
rt7.enemies.push(g);
const p7 = rt7.player;
p7.x = 4.0; p7.y = 4.0; p7.z = g.z; p7.vy = -5;
let bounced = false;
for (let i = 0; i < 30; i++) {
  CORE.stepWorld(rt7, NEUTRAL(), 1 / 60);
  if (p7.vy > 4) bounced = true;
}
ok(!g.alive, 'pisão derrota o patrulheiro');
ok(bounced, 'jogador quica após pisão');
ok(rt7.score > 0, 'pontos por pisão');

const rt8 = CORE.createRuntime(makeFlatLevel(24));
rt8.enemies.length = 0;
const g8 = CORE.makeEnemy('walker', 3.2, 2, 0);
g8.dir = -1;
rt8.enemies.push(g8);
const p8 = rt8.player;
p8.x = 2.0; p8.y = 2.0; p8.z = g8.z;
for (let i = 0; i < 40; i++) CORE.stepWorld(rt8, NEUTRAL(), 1 / 60);
ok(p8.state === 'dying', 'contato com inimigo derruba jogador pequeno');
ok(rt8.events.some(e => e.type === 'player-died'), 'evento de morte emitido');

const rt9 = CORE.createRuntime(makeFlatLevel(24), { big: true });
rt9.enemies.length = 0;
const g9 = CORE.makeEnemy('walker', 3.2, 2, 0);
g9.dir = -1;
rt9.enemies.push(g9);
const p9 = rt9.player;
p9.x = 2.0; p9.y = 2.0; p9.z = g9.z;
for (let i = 0; i < 30; i++) CORE.stepWorld(rt9, NEUTRAL(), 1 / 60);
ok(p9.big === false, 'jogador grande encolhe ao ser atingido');
ok(p9.state !== 'dying', 'jogador grande não morre no primeiro hit');
ok(p9.invT > 0, 'invencibilidade temporária após dano');

const rt10 = CORE.createRuntime(CORE.generateLevel(0, 0));
rt10.enemies.length = 0;
const fl = CORE.makeEnemy('flyer', 5, 4, 0);
rt10.enemies.push(fl);
const y10 = fl.y;
for (let i = 0; i < 60; i++) CORE.stepWorld(rt10, NEUTRAL(), 1 / 60);
ok(Math.abs(fl.y - y10) > 0.05, 'voador oscila verticalmente');

// ---------------------------------------------------------- power-ups
const rt11 = CORE.createRuntime(CORE.generateLevel(0, 0));
const p11 = rt11.player;
p11.big = true; p11.fire = true;
CORE.shootFire(rt11);
ok(rt11.fireballs.length === 1, 'bola de fogo disparada');
CORE.stepWorld(rt11, NEUTRAL(), 1 / 60);
ok(rt11.fireballs[0].x !== p11.x, 'bola de fogo se move');

const rt12 = CORE.createRuntime(makeFlatLevel(24));
rt12.player.starT = 5;
rt12.enemies.length = 0;
const g12 = CORE.makeEnemy('walker', 3.2, 2, 0);
g12.dir = -1;
rt12.enemies.push(g12);
rt12.player.x = 2.6; rt12.player.y = 2.0; rt12.player.z = g12.z;
for (let i = 0; i < 20; i++) CORE.stepWorld(rt12, NEUTRAL(), 1 / 60);
ok(!g12.alive, 'estrela destrói inimigo por contato');
ok(rt12.player.state !== 'dying', 'estrela protege o jogador');

// ---------------------------------------------------------- canos e checkpoints
let foundPipeLink = false;
for (let w = 0; w < 5; w++) for (let s = 0; s < 3; s++) {
  const l = CORE.generateLevel(w, s);
  if (l.pipes.some(p => p.exit)) foundPipeLink = true;
}
ok(foundPipeLink, 'existe fase com cano de transporte ligado');

const lv13 = CORE.generateLevel(0, 0);
const mine13 = { x: 5.5, y: 2, taken: false };
lv13.checkpoints.push(mine13);
const rt13 = CORE.createRuntime(lv13);
rt13.player.x = 5.5; rt13.player.y = 2.0;
CORE.stepWorld(rt13, NEUTRAL(), 1 / 60);
ok(mine13.taken || rt13.checkpoints.some(c => c.taken), 'checkpoint ativado');
ok(!!rt13.checkpoint, 'ponto de respawn definido');

// ---------------------------------------------------------- chegada e tempo
const lv14 = CORE.generateLevel(0, 0);
const rt14 = CORE.createRuntime(lv14);
rt14.player.x = lv14.goalX - 1; rt14.player.y = 2.5;
for (let i = 0; i < 240; i++) CORE.stepWorld(rt14, { mx: 1, mz: 0, jump: false, jumpPressed: false, run: true, down: false, attackPressed: false }, 1 / 60);
ok(rt14.player.state === 'win' || rt14.winEmitted, 'chegada dispara vitória');

const rt15 = CORE.createRuntime(CORE.generateLevel(0, 0));
rt15.timeLeft = 0.01;
for (let i = 0; i < 10; i++) CORE.stepWorld(rt15, NEUTRAL(), 1 / 60);
ok(rt15.player.state === 'dying', 'tempo esgotado derrota o jogador');

// ---------------------------------------------------------- chefe
const blv = CORE.generateLevel(0, 3);
const brt2 = CORE.createRuntime(blv);
ok(brt2.boss !== null, 'arena de chefe criada');
eq(brt2.boss.hp, 3, 'chefe do mundo 1 com 3 de vida');
ok(CORE.getTile(blv, 0, 3) === CORE.T.HARD, 'arena com paredes');
for (let i = 0; i < 150; i++) CORE.stepWorld(brt2, NEUTRAL(), 1 / 60);
ok(brt2.boss.state !== 'intro', 'chefe sai da introdução');
brt2.boss.state = 'dizzy'; brt2.boss.t = 0;
const hp0 = brt2.boss.hp;
const bp = brt2.player;
bp.x = brt2.boss.x; bp.y = brt2.boss.y + brt2.boss.h * 0.8; bp.z = 0; bp.vy = -6;
for (let i = 0; i < 5; i++) CORE.stepWorld(brt2, NEUTRAL(), 1 / 60);
ok(brt2.boss.hp === hp0 - 1, 'pisão na janela vulnerável causa dano');
ok(brt2.events.some(e => e.type === 'boss-hit'), 'evento de dano no chefe');

// ---------------------------------------------------------- estabilidade 30s
function sanityRun(world, stage, frames) {
  const l = CORE.generateLevel(world, stage);
  const r = CORE.createRuntime(l);
  for (let i = 0; i < frames; i++) {
    const inp = {
      mx: Math.sin(i / 90) * 0.9, mz: Math.cos(i / 130) * 0.5,
      jump: (i % 50) < 20, jumpPressed: (i % 50) === 0,
      run: true, down: false, attackPressed: (i % 37) === 0
    };
    CORE.stepWorld(r, inp, 1 / 60);
    const p = r.player;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vy)) return 'NaN no jogador';
    for (const e of r.enemies) if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) return 'NaN em inimigo';
    if (r.boss && !Number.isFinite(r.boss.x)) return 'NaN no chefe';
    r.events.length = 0;
  }
  return null;
}
for (const [w, s] of [[0, 0], [1, 1], [2, 2], [3, 0], [4, 1], [0, 3], [4, 3]]) {
  const err = sanityRun(w, s, 1800);
  ok(err === null, 'simulação 30s estável em ' + (w + 1) + '-' + (s + 1) + (err ? ' -> ' + err : ''));
}

console.log('\n' + passed + ' testes passaram, ' + failed + ' falharam');
process.exit(failed > 0 ? 1 : 0);
