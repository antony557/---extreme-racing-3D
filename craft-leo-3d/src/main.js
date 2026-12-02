/* Craft Leo 3D — main.js — bootstrap, streaming de chunks, loop de passo
 * fixo 1/60, interação (quebrar/colocar), save e qualidade adaptativa. */
(function () {
'use strict';
var CORE = window.CORE;
var CH = CORE.CH, CY = CORE.CY, SEA = CORE.SEA;

var world, player, hotbarSel = 0;
var state = 'boot';   // boot | menu | play | pause
var STEP = 1 / 60, acc = 0, lastT = 0;
var fpsEMA = 60, fpsShown = 60, lastFpsT = 0, frames = 0;
var stepDistAcc = 0;
var adaptedDown = false;
var saveTimer = 0;

// ----------------------------------------------------------- chunks
function chunkKey(cx, cz) { return cx + ',' + cz; }
var genQueue = [];

function ensureChunks() {
  var pcx = Math.floor(player.x / CH), pcz = Math.floor(player.z / CH);
  var R = UI.settings.rd;
  // gera dados até R+1, mesh até R — orçamento por frame
  var gens = 0, meshes = 0;
  for (var d = 0; d <= R + 1 && (gens < 2 || meshes < 1); d++) {
    for (var cx = pcx - d; cx <= pcx + d; cx++) {
      for (var cz = pcz - d; cz <= pcz + d; cz++) {
        if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) !== d) continue;
        var c = world.getChunk(cx, cz);
        if (!c) {
          if (gens < 2) { world.genChunk(cx, cz); gens++; }
          continue;
        }
        if (d <= R && !c.meshed && meshes < 1) {
          if (neighborsReady(cx, cz)) {
            var geo = R3D.buildChunkGeometry(world, c);
            R3D.setChunkMesh(cx, cz, {
              solid: geo.solid.idx.length ? R3D.arraysToGeometry(geo.solid) : null,
              water: geo.water.idx.length ? R3D.arraysToGeometry(geo.water) : null
            });
            c.meshed = true;
            meshes++;
          }
        }
      }
    }
  }
  // re-mesh de chunks editados
  if (world.dirty.size) {
    var done = 0;
    for (var dk of world.dirty) {
      if (done >= 2) break;
      var parts = dk.split(',');
      var dcx = +parts[0], dcz = +parts[1];
      var dcc = world.getChunk(dcx, dcz);
      if (dcc && dcc.meshed) {
        var g2 = R3D.buildChunkGeometry(world, dcc);
        R3D.setChunkMesh(dcx, dcz, {
          solid: g2.solid.idx.length ? R3D.arraysToGeometry(g2.solid) : null,
          water: g2.water.idx.length ? R3D.arraysToGeometry(g2.water) : null
        });
        done++;
      }
      world.dirty.delete(dk);
    }
  }
  // descarrega meshes distantes (dados ficam — 16 KB/chunk)
  var maxD = R + 2;
  for (var key of Array.from(world.chunks.keys())) {
    var pp = key.split(',');
    var ocx = +pp[0], ocz = +pp[1];
    if (Math.abs(ocx - pcx) > maxD || Math.abs(ocz - pcz) > maxD) {
      var occ = world.chunks.get(key);
      if (occ.meshed) { R3D.removeChunk(ocx, ocz); occ.meshed = false; }
    }
  }
}
function neighborsReady(cx, cz) {
  return world.getChunk(cx - 1, cz) && world.getChunk(cx + 1, cz) &&
         world.getChunk(cx, cz - 1) && world.getChunk(cx, cz + 1);
}

// ----------------------------------------------------------- interação
function currentHit() {
  var dir = R3D.getLookDir();
  return CORE.raycast(world, player.x, player.eyeY(), player.z, dir.x, dir.y, dir.z, 5);
}
function doBreak() {
  var hit = currentHit();
  if (!hit || hit.id === CORE.B.BEDROCK) return;
  world.setBlock(hit.x, hit.y, hit.z, CORE.B.AIR);
  window.AudioSys.play('breakBlk');
}
function doPlace() {
  var hit = currentHit();
  if (!hit) return;
  var px = hit.x + hit.fx, py = hit.y + hit.fy, pz = hit.z + hit.fz;
  if (py < 0 || py >= CY) return;
  if (world.getBlock(px, py, pz) !== CORE.B.AIR && !CORE.isCross(world.getBlock(px, py, pz)) && world.getBlock(px, py, pz) !== CORE.B.WATER) return;
  // não colocar dentro do próprio corpo
  var ox = Math.abs(px + 0.5 - player.x), oz = Math.abs(pz + 0.5 - player.z);
  if (ox < 0.8 && oz < 0.8 && py >= Math.floor(player.y) && py <= Math.floor(player.y + 1.7)) return;
  var id = CORE.HOTBAR[hotbarSel];
  if (world.setBlock(px, py, pz, id)) window.AudioSys.play('place');
}

// ----------------------------------------------------------- estado
function startWorld(save) {
  var seed = save ? save.seed : (Math.random() * 0x7fffffff) | 0;
  world = new CORE.World(seed);
  if (save && save.edits && save.edits.length) {
    for (var i = 0; i < save.edits.length; i += 2) world.edits.set(save.edits[i], save.edits[i + 1]);
  }
  var sx = 8, sz = 8;
  player = new CORE.Player(sx + 0.5, 0, sz + 0.5);
  // pré-gera área inicial para nascer no chão
  for (var cx = -2; cx <= 2; cx++) for (var cz = -2; cz <= 2; cz++) world.genChunk(cx, cz);
  var sy = world.surfaceY(sx, sz);
  player.y = sy + 1.02;
  if (save) {
    player.x = save.px; player.y = save.py; player.z = save.pz;
    player.yaw = save.yaw; player.pitch = save.pitch; player.flying = !!save.fly;
    hotbarSel = save.sel | 0;
  }
  R3D.setRenderDistance(UI.settings.rd);
  UI.refreshHotbar(hotbarSel);
  UI.setFlyButtons(player.flying);
  UI.showScreen('none');
  UI.toast(save ? 'Mundo carregado' : 'Toque para colocar • segure para quebrar');
  state = 'play';
  acc = 0; lastT = performance.now();
}
function pauseGame() {
  if (state !== 'play') return;
  state = 'pause';
  CORE.saveWorld(world, player, hotbarSel, window.localStorage);
  UI.showScreen('pause');
}
function resumeGame() {
  if (state !== 'pause') return;
  UI.showScreen('none');
  state = 'play';
  lastT = performance.now();
}
function quitToMenu() {
  CORE.saveWorld(world, player, hotbarSel, window.localStorage);
  state = 'menu';
  UI.showScreen('main');
  var bc = document.querySelector('#bt-continue');
  if (bc) bc.style.display = 'block';
}

window.GAME = {
  get state() { return state; },
  pause: pauseGame, resume: resumeGame, quitToMenu: quitToMenu,
  newWorld: function () {
    window.AudioSys.resume(); window.AudioSys.startMusic();
    startWorld(null);
  },
  continueWorld: function () {
    window.AudioSys.resume(); window.AudioSys.startMusic();
    var s = CORE.loadWorld(window.localStorage);
    if (s) startWorld(s); else startWorld(null);
  },
  selectSlot: function (i) { hotbarSel = i; UI.refreshHotbar(hotbarSel); },
  scrollSlot: function (d) { hotbarSel = (hotbarSel + d + 9) % 9; UI.refreshHotbar(hotbarSel); }
};

// ----------------------------------------------------------- loop
function tick(dt) {
  var ui2 = UI.getInp();
  if (ui2.flyToggle) { player.flying = !player.flying; UI.setFlyButtons(player.flying); }
  player.yaw -= ui2.lookDX;
  player.pitch -= ui2.lookDY;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch));

  player.step(world, ui2.mx, ui2.mz, ui2.jump, ui2.down, ui2.sprint, dt);

  // som de passos
  if (player.onGround) {
    stepDistAcc += Math.hypot(player.vx, player.vz) * dt;
    if (stepDistAcc > 2.2) { stepDistAcc = 0; window.AudioSys.play('step'); }
  }
  // splash ao entrar na água
  if (player.inWater && !player._wasWater) window.AudioSys.play('splash');
  player._wasWater = player.inWater;

  if (ui2.breakEdge || ui2.breakHeld) doBreak();
  if (ui2.placeEdge) doPlace();

  R3D.updateCamera(player);
  var hit = currentHit();
  R3D.setHighlight(hit);

  var headIn = world.getBlock(Math.floor(player.x), Math.floor(player.eyeY()), Math.floor(player.z));
  R3D.setUnderwater(headIn === CORE.B.WATER);
  if (headIn !== CORE.B.WATER) R3D.setRenderDistance(UI.settings.rd);

  UI.updateHUD(player, fpsShown);
}

function frame(t) {
  requestAnimationFrame(frame);
  var dt = Math.min(0.1, (t - lastT) / 1000 || 0.016);
  lastT = t;
  frames++;
  if (t - lastFpsT > 1000) {
    fpsShown = frames; frames = 0; lastFpsT = t;
    fpsEMA = fpsEMA * 0.7 + fpsShown * 0.3;
    adaptQuality();
  }
  if (state === 'play') {
    acc += dt;
    var steps = 0;
    while (acc >= STEP && steps < 5) { tick(STEP); acc -= STEP; steps++; }
    if (acc > STEP * 5) acc = 0;
    ensureChunks();
    saveTimer += dt;
    if (saveTimer > 20) { saveTimer = 0; CORE.saveWorld(world, player, hotbarSel, window.localStorage); }
  } else {
    // menu: câmera orbita devagar sobre o mundo se existir
  }
  R3D.render(dt);
}

function adaptQuality() {
  if (adaptedDown) return;
  if (fpsEMA < 26 && UI.settings.rd > 2) {
    UI.settings.rd = UI.settings.rd - 1;
    adaptedDown = true;
    R3D.setRenderDistance(UI.settings.rd);
    UI.toast('Qualidade reduzida automaticamente');
  }
}

// ----------------------------------------------------------- boot
function boot() {
  var canvas = document.getElementById('game-canvas');
  window.R3D.init(canvas);
  if ((navigator.deviceMemory || 8) <= 2) { UI.settings.rd = 2; window.R3D.setPixelRatio(1); }
  window.UI.init();
  R3D.setRenderDistance(UI.settings.rd);
  requestAnimationFrame(function (t) { lastT = t; requestAnimationFrame(frame); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

// hook de debug/teste
window.__CL3D__ = {
  get state() { return state; },
  get player() { return player; },
  get world() { return world; },
  forceChunk: function () { ensureChunks(); },
  breakAt: function () { doBreak(); },
  placeAt: function () { doPlace(); },
  hit: currentHit
};
})();
