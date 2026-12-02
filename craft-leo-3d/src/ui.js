/* Craft Leo 3D — ui.js — HUD, joystick, olhar, tap=colocar / segurar=quebrar,
 * hotbar, menus, teclado/mouse (pointer lock). Padrão Bedrock/PE. */
(function () {
'use strict';
var CORE = window.CORE;
var ui, hud, touchLayer;
var joyBase, joyKnob, btnJump, btnFly, btnDown, breakRing, hotbarEl;
var screens = {};
var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

var inp = {
  mx: 0, mz: 0,              // movimento (-1..1)
  jump: false, jumpEdge: false,
  down: false, sprint: false,
  lookDX: 0, lookDY: 0,      // delta acumulado desde o último consumo
  place: false, breakB: false, breakEdge: false, placeEdge: false,
  flyToggle: false
};
var settings = { sens: 1.0, opacity: 0.6, rd: 3, sound: 0.5, showFps: false };

// ---------------------------------------------------------------- estado
function ensureRoot() {
  ui = document.getElementById('ui');
  if (!ui) { ui = document.createElement('div'); ui.id = 'ui'; document.getElementById('app').appendChild(ui); }
}

// ---------------------------------------------------------------- HUD
function buildHUD() {
  hud = document.createElement('div'); hud.id = 'hud';
  hud.innerHTML =
    '<div id="crosshair"></div>' +
    '<div id="coords"></div>' +
    '<div id="fps"></div>' +
    '<div id="pause-btn">❚❚</div>';
  ui.appendChild(hud);

  touchLayer = document.createElement('div'); touchLayer.id = 'touch-layer';
  touchLayer.innerHTML =
    '<div id="joy-zone"></div>' +
    '<div id="joy-base"></div><div id="joy-knob"></div>' +
    '<div id="btn-jump">PULAR</div>' +
    '<div id="btn-fly">VOAR</div>' +
    '<div id="btn-down">▼</div>' +
    '<div id="break-ring"></div>';
  ui.appendChild(touchLayer);

  joyBase = touchLayer.querySelector('#joy-base');
  joyKnob = touchLayer.querySelector('#joy-knob');
  btnJump = touchLayer.querySelector('#btn-jump');
  btnFly = touchLayer.querySelector('#btn-fly');
  btnDown = touchLayer.querySelector('#btn-down');
  breakRing = touchLayer.querySelector('#break-ring');

  hotbarEl = document.createElement('div'); hotbarEl.id = 'hotbar';
  ui.appendChild(hotbarEl);

  var toast = document.createElement('div'); toast.className = 'hint-toast'; toast.id = 'toast';
  ui.appendChild(toast);
}

var blockIcons = [];
function buildHotbarIcons() {
  var atlasCanvas = null;
  // recria miniaturas a partir do mesmo desenho do atlas (tiles 1..28)
  var TS = 16;
  CORE.HOTBAR.forEach(function (id, i) {
    var cv = document.createElement('canvas'); cv.width = TS; cv.height = TS;
    var def = CORE.BLOCKS[id];
    var t = def.tiles[2];   // textura lateral como ícone
    var c = t % 8, r = (t / 8) | 0;
    var src = window.R3D.getAtlasCanvas();
    cv.getContext('2d').drawImage(src, c * TS, r * TS, TS, TS, 0, 0, TS, TS);
    blockIcons[i] = cv;
  });
}
function refreshHotbar(sel) {
  hotbarEl.innerHTML = '';
  CORE.HOTBAR.forEach(function (id, i) {
    var d = document.createElement('div');
    d.className = 'hb-slot' + (i === sel ? ' sel' : '');
    var cv = blockIcons[i];
    if (cv) d.appendChild(cv.cloneNode ? cloneCanvas(cv) : cv);
    d.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    d.addEventListener('pointerup', function (e) {
      e.stopPropagation();
      window.GAME.selectSlot(i);
    });
    hotbarEl.appendChild(d);
  });
}
function cloneCanvas(cv) {
  var c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
  c2.getContext('2d').drawImage(cv, 0, 0); return c2;
}

function toast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(function () { t.classList.remove('show'); }, 2200);
}

// ---------------------------------------------------------------- joystick
var joyActive = false, joyId = -1, joyOrigin = { x: 0, y: 0 };
var JOY_R = 52;

function joyStart(x, y, id) {
  joyActive = true; joyId = id; joyOrigin.x = x; joyOrigin.y = y;
  joyBase.style.display = 'block';
  joyKnob.style.display = 'block';
  moveJoyBase(x, y); joyMove(x, y);
}
function moveJoyBase(x, y) {
  joyBase.style.left = (x - 60) + 'px'; joyBase.style.top = (y - 60) + 'px';
  joyKnob.style.left = (x - 27) + 'px'; joyKnob.style.top = (y - 27) + 'px';
}
function joyMove(x, y) {
  var dx = x - joyOrigin.x, dy = y - joyOrigin.y;
  var len = Math.hypot(dx, dy);
  if (len > JOY_R) { dx = dx / len * JOY_R; dy = dy / len * JOY_R; }
  joyKnob.style.left = (joyOrigin.x + dx - 27) + 'px';
  joyKnob.style.top = (joyOrigin.y + dy - 27) + 'px';
  inp.mx = dx / JOY_R; inp.mz = dy / JOY_R;
  inp.sprint = (dy / JOY_R) < -0.92;   // empurrar para frente = correr
}
function joyEnd() {
  joyActive = false; joyId = -1;
  joyBase.style.display = 'none'; joyKnob.style.display = 'none';
  inp.mx = 0; inp.mz = 0; inp.sprint = false;
}

// ---------------------------------------------------------------- look + tap/hold
var lookId = -1, lookLast = { x: 0, y: 0 };
var holdTimer = null, holdStart = { x: 0, y: 0 }, holding = false, tapMoved = false;
var HOLD_MS = 320;

function onPointerDown(e) {
  if (e.target !== touchLayer && e.target !== hud && e.target.id !== 'joy-zone') return;
  if (e.pointerType === 'mouse' && document.pointerLockElement) {
    return;   // com pointer lock, document.mousedown cuida de quebrar/colocar
  }
  var x = e.clientX, y = e.clientY;
  if (e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.38 && !joyActive && e.pointerType !== 'mouse') {
    joyStart(x, y, e.pointerId);
    return;
  }
  if (lookId === -1) {
    lookId = e.pointerId;
    lookLast.x = x; lookLast.y = y;
    holdStart.x = x; holdStart.y = y; tapMoved = false; holding = false;
    if (e.pointerType !== 'mouse') {
      holdTimer = setTimeout(function () {
        holding = true;
        breakRing.classList.add('active');
        inp.breakB = true;
      }, HOLD_MS);
    } else {
      inp.breakEdge = true;   // mouse fora do lock: clique esquerdo quebra
    }
  }
}
function onPointerMove(e) {
  if (e.pointerId === joyId) { joyMove(e.clientX, e.clientY); return; }
  if (e.pointerId === lookId) {
    var dx = e.clientX - lookLast.x, dy = e.clientY - lookLast.y;
    lookLast.x = e.clientX; lookLast.y = e.clientY;
    if (Math.hypot(e.clientX - holdStart.x, e.clientY - holdStart.y) > 12) {
      tapMoved = true;
      if (!holding) { clearTimeout(holdTimer); holdTimer = null; }
    }
    var s = 0.0032 * settings.sens;
    inp.lookDX += dx * s; inp.lookDY += dy * s;
  }
}
function onPointerUp(e) {
  if (e.pointerId === joyId) { joyEnd(); return; }
  if (e.pointerId === lookId) {
    clearTimeout(holdTimer); holdTimer = null;
    breakRing.classList.remove('active');
    if (!holding && !tapMoved && e.pointerType !== 'mouse') inp.placeEdge = true;
    holding = false; inp.breakB = false;
    lookId = -1;
  }
}

// ---------------------------------------------------------------- botões
function bindButtons() {
  function press(el, on, off) {
    el.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      on();
    });
    el.addEventListener('pointerup', function (e) { e.stopPropagation(); off(); });
    el.addEventListener('pointercancel', function () { off(); });
  }
  press(btnJump, function () { touchJump = true; inp.jump = true; inp.jumpEdge = true; }, function () { touchJump = false; inp.jump = false; });
  press(btnFly, function () { inp.flyToggle = true; }, function () {});
  press(btnDown, function () { touchDown = true; inp.down = true; }, function () { touchDown = false; inp.down = false; });
  document.getElementById('pause-btn').addEventListener('click', function () {
    window.AudioSys.play('click');
    window.GAME.pause();
  });
}

// ---------------------------------------------------------------- teclado/mouse
var keys = {};
var touchJump = false, touchDown = false;
function bindKeyboard() {
  window.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'Space') inp.jumpEdge = true;
    if (e.code === 'KeyF') inp.flyToggle = true;
    if (e.code.startsWith('Digit')) {
      var n = +e.code.slice(5);
      if (n >= 1 && n <= 9) window.GAME.selectSlot(n - 1);
    }
    if (e.code === 'Escape' && window.GAME.state === 'play') window.GAME.pause();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  document.addEventListener('mousedown', function (e) {
    if (window.GAME.state !== 'play') return;
    if (!document.pointerLockElement) {
      if (e.target === touchLayer || e.target === hud || e.target === document.getElementById('game-canvas')) {
        document.getElementById('game-canvas').requestPointerLock();
      }
      return;
    }
    if (e.button === 0) inp.breakEdge = true;
    if (e.button === 2) inp.placeEdge = true;
  });
  document.addEventListener('contextmenu', function (e) { if (document.pointerLockElement) e.preventDefault(); });
  document.addEventListener('mousemove', function (e) {
    if (document.pointerLockElement) {
      var s = 0.0022 * settings.sens;
      inp.lookDX += e.movementX * s; inp.lookDY += e.movementY * s;
    }
  });
  document.addEventListener('wheel', function (e) {
    if (window.GAME.state === 'play') window.GAME.scrollSlot(e.deltaY > 0 ? 1 : -1);
  }, { passive: true });
}
function keyMove() {
  var x = 0, z = 0;
  if (keys['KeyW'] || keys['ArrowUp']) z -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) z += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) x -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) x += 1;
  if (x || z) { inp.mx = x; inp.mz = z; }
  else if (!joyActive) { inp.mx = 0; inp.mz = 0; }
  if (keys['Space'] || touchJump) inp.jump = true; else inp.jump = false;
  if (keys['ShiftLeft'] || touchDown) inp.down = true; else inp.down = false;
  if (keys['ControlLeft']) inp.sprint = true;
}


// ---------------------------------------------------------------- telas
function showScreen(name) {
  Object.keys(screens).forEach(function (k) { screens[k].classList.toggle('hidden', k !== name); });
  touchLayer.style.display = name === 'none' ? 'block' : 'none';
  hotbarEl.style.display = name === 'none' ? 'flex' : 'none';
  hud.style.display = name === 'none' ? 'block' : 'none';
}
function buildScreens(onPlay, onContinue, onSettings) {
  var main = document.createElement('div'); main.className = 'screen'; main.id = 'screen-main';
  main.innerHTML =
    '<div class="title">CRAFT LEO 3D</div>' +
    '<div class="subtitle">sandbox voxel original — homenagem ao gênero</div>' +
    '<button class="btn" id="bt-play">▶ Novo Mundo</button>' +
    '<button class="btn" id="bt-continue">Continuar</button>' +
    '<button class="btn secondary" id="bt-settings">⚙ Configurações</button>' +
    '<div class="help"><b>Toque:</b> joystick move • arraste para olhar • <b>toque</b> coloca bloco • <b>segure</b> quebra<br>' +
    '<b>Teclado:</b> WASD move • mouse olha • clique quebra • direito coloca • F voa • 1-9 hotbar</div>';
  ui.appendChild(main);
  screens.main = main;

  var pause = document.createElement('div'); pause.className = 'screen hidden'; pause.id = 'screen-pause';
  pause.innerHTML =
    '<div class="title" style="font-size:34px">PAUSA</div>' +
    '<button class="btn" id="bt-resume">▶ Continuar</button>' +
    '<button class="btn secondary" id="bt-settings2">⚙ Configurações</button>' +
    '<button class="btn danger" id="bt-quit">Salvar e Sair</button>';
  ui.appendChild(pause);
  screens.pause = pause;

  var set = document.createElement('div'); set.className = 'screen hidden'; set.id = 'screen-settings';
  set.innerHTML =
    '<div class="title" style="font-size:30px">CONFIGURAÇÕES</div>' +
    '<div id="settings-panel">' +
    '<label>Sensibilidade <input type="range" id="st-sens" min="0.4" max="2" step="0.1" value="1"></label>' +
    '<label>Opacidade dos controles <input type="range" id="st-op" min="0.2" max="1" step="0.05" value="0.6"></label>' +
    '<label>Distância de render <select id="st-rd">' +
    '<option value="2">Curta (fraco)</option><option value="3" selected>Média</option>' +
    '<option value="4">Longa</option><option value="5">Ultra</option></select></label>' +
    '<label>Volume <input type="range" id="st-vol" min="0" max="1" step="0.05" value="0.5"></label>' +
    '<label>Mostrar FPS <input type="checkbox" id="st-fps"></label>' +
    '</div>' +
    '<button class="btn" id="bt-back">← Voltar</button>';
  ui.appendChild(set);
  screens.settings = set;

  main.querySelector('#bt-play').addEventListener('click', function () { window.AudioSys.play('click'); window.GAME.newWorld(); });
  main.querySelector('#bt-continue').addEventListener('click', function () { window.AudioSys.play('click'); window.GAME.continueWorld(); });
  var bc = main.querySelector('#bt-continue');
  if (!window.CORE.loadWorld(window.localStorage)) bc.style.display = 'none';

  main.querySelector('#bt-settings').addEventListener('click', function () { showScreen('settings'); set.dataset.from = 'main'; });
  pause.querySelector('#bt-resume').addEventListener('click', function () { window.GAME.resume(); });
  pause.querySelector('#bt-settings2').addEventListener('click', function () { showScreen('settings'); set.dataset.from = 'pause'; });
  pause.querySelector('#bt-quit').addEventListener('click', function () { window.GAME.quitToMenu(); });

  set.querySelector('#bt-back').addEventListener('click', function () {
    showScreen(set.dataset.from === 'pause' ? 'pause' : 'main');
  });
  set.querySelector('#st-sens').addEventListener('input', function (e) { settings.sens = +e.target.value; saveSettings(); });
  set.querySelector('#st-op').addEventListener('input', function (e) { settings.opacity = +e.target.value; applyOpacity(); saveSettings(); });
  set.querySelector('#st-rd').addEventListener('change', function (e) { settings.rd = +e.target.value; onSettings && onSettings(settings.rd); saveSettings(); });
  set.querySelector('#st-vol').addEventListener('input', function (e) { settings.sound = +e.target.value; window.AudioSys.setVolume(settings.sound); saveSettings(); });
  set.querySelector('#st-fps').addEventListener('change', function (e) { settings.showFps = e.target.checked; document.getElementById('fps').style.display = settings.showFps ? 'block' : 'none'; saveSettings(); });

  loadSettings();
  set.querySelector('#st-sens').value = settings.sens;
  set.querySelector('#st-op').value = settings.opacity;
  set.querySelector('#st-rd').value = settings.rd;
  set.querySelector('#st-vol').value = settings.sound;
  set.querySelector('#st-fps').checked = settings.showFps;
  applyOpacity();
}
function applyOpacity() {
  var els = [btnJump, btnFly, btnDown, joyBase, joyKnob];
  els.forEach(function (el) {
    if (el) el.style.opacity = settings.opacity + 0.35 > 1 ? 1 : settings.opacity + 0.35;
  });
}
function saveSettings() {
  try { window.localStorage.setItem('craftleo_settings', JSON.stringify(settings)); } catch (e) {}
}
function loadSettings() {
  try {
    var s = window.localStorage.getItem('craftleo_settings');
    if (s) Object.assign(settings, JSON.parse(s));
  } catch (e) {}
}

// ---------------------------------------------------------------- API
function init() {
  ensureRoot();
  buildHUD();
  buildHotbarIcons();
  buildScreens();
  refreshHotbar(0);
  bindButtons();
  bindKeyboard();
  touchLayer.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  showScreen('main');
}
function getInp() {
  keyMove();
  var out = {
    mx: inp.mx, mz: inp.mz, jump: inp.jump || inp.jumpEdge, down: inp.down,
    sprint: inp.sprint, lookDX: inp.lookDX, lookDY: inp.lookDY,
    placeEdge: inp.placeEdge, breakEdge: inp.breakEdge, breakHeld: inp.breakB,
    flyToggle: inp.flyToggle
  };
  inp.lookDX = 0; inp.lookDY = 0;
  inp.jumpEdge = false; inp.placeEdge = false; inp.breakEdge = false; inp.flyToggle = false;
  return out;
}
function updateHUD(player, fps) {
  document.getElementById('coords').textContent =
    'X ' + player.x.toFixed(0) + '  Y ' + player.y.toFixed(0) + '  Z ' + player.z.toFixed(0) +
    (player.flying ? '  ✈' : '');
  if (settings.showFps) document.getElementById('fps').textContent = fps + ' FPS';
}

window.UI = {
  init: init, getInp: getInp, showScreen: showScreen, updateHUD: updateHUD,
  refreshHotbar: refreshHotbar, toast: toast,
  settings: settings,
  setFlyButtons: function (fly) { btnDown.style.display = fly ? 'flex' : 'none'; btnFly.style.borderColor = fly ? '#8fc7ee' : 'rgba(255,255,255,.4)'; }
};
})();
