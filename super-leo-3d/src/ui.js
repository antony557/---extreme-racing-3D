/*
 * ui.js — Super Leo 3D: interface, menus, HUD e controles (touch + teclado).
 * Não acessa Three.js nem o core diretamente: comunica-se por callbacks.
 */
'use strict';
const UI = (function () {

  const el = id => document.getElementById(id);
  let callbacks = {};
  let inputState = { left: false, right: false, up: false, down: false,
    jump: false, jumpPressed: false, run: false, attack: false, attackPressed: false };
  let settings = { quality: 'medium', music: 0.7, sfx: 0.9, touchOpacity: 0.55 };
  let hudVisible = false;
  let joystickActive = false, joystickId = null, joyStart = { x: 0, y: 0 };
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    Space: 'jump', KeyZ: 'jump',
    ShiftLeft: 'run', ShiftRight: 'run', KeyX: 'run',
    KeyF: 'attack', KeyC: 'attack'
  };

  // ---------------------------------------------------------------- save
  const SAVE_KEY = 'sl3d_save';
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage indisponível */ }
    return null;
  }
  function writeSave(data) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { /* ignora */ }
  }
  function defaultSave() {
    // aparelhos com pouca RAM (ex.: Android 2 GB) começam em qualidade baixa
    const lowRam = (navigator.deviceMemory !== undefined && navigator.deviceMemory <= 2);
    return { unlocked: 1, best: {}, lives: 4, coins: 0, score: 0,
      last: null, settings: { quality: lowRam ? 'low' : 'medium', music: 0.7, sfx: 0.9, touchOpacity: 0.55 } };
  }
  let save = loadSave() || defaultSave();
  if (!save.settings) save.settings = Object.assign({}, defaultSave().settings);
  settings = Object.assign(settings, save.settings);

  function persist() {
    save.settings = Object.assign({}, settings);
    writeSave(save);
  }

  // ---------------------------------------------------------------- construção do DOM
  function build() {
    let root = document.getElementById('ui');
    if (!root) {
      root = document.createElement('div');
      root.id = 'ui';
      document.body.appendChild(root);
    }
    root.innerHTML = `
      <div id="hud" class="hidden">
        <div id="hud-top">
          <span id="hud-world">1-1</span>
          <span id="hud-lives">♥ x4</span>
          <span id="hud-coins">◉ 00</span>
          <span id="hud-score">000000</span>
          <span id="hud-time">300</span>
        </div>
        <div id="hud-progress"><div id="hud-progress-fill"></div><div id="hud-progress-leo">☻</div></div>
        <div id="hud-bossbar" class="hidden"><div id="hud-bossname"></div><div id="hud-bossfill"></div></div>
      </div>
      <div id="touch" class="hidden">
        <div id="joy-zone"><div id="joy-base"><div id="joy-stick"></div></div></div>
        <div id="btn-col">
          <button id="btn-attack" class="tbtn small hidden">ATK</button>
          <button id="btn-run" class="tbtn">RUN</button>
          <button id="btn-jump" class="tbtn big">JUMP</button>
        </div>
      </div>
      <div id="screens">
        <div id="scr-loading" class="screen">
          <div class="logo-small">SUPER LEO 3D</div>
          <div class="loader"><div class="loader-fill" id="load-fill"></div></div>
          <div id="load-tip" class="tip">Preparando o reino...</div>
        </div>
        <div id="scr-main" class="screen hidden">
          <div class="logo">SUPER<br>LEO 3D</div>
          <div class="subtitle">Aventura no Reino dos Cristais</div>
          <div class="menu">
            <button class="mbtn" id="m-play">JOGAR</button>
            <button class="mbtn" id="m-continue">CONTINUAR</button>
            <button class="mbtn" id="m-worlds">MUNDOS</button>
            <button class="mbtn" id="m-settings">CONFIGURAÇÕES</button>
            <button class="mbtn" id="m-credits">CRÉDITOS</button>
          </div>
          <div class="hint">Teclado: setas/WASD · Espaço pula · Shift corre · F ataca · S desce em canos</div>
        </div>
        <div id="scr-worlds" class="screen hidden">
          <div class="scr-title">SELECIONE O MUNDO</div>
          <div id="world-grid" class="grid"></div>
          <button class="mbtn back" id="w-back">VOLTAR</button>
        </div>
        <div id="scr-levels" class="screen hidden">
          <div class="scr-title" id="levels-title">MUNDO 1</div>
          <div id="level-grid" class="grid"></div>
          <button class="mbtn back" id="l-back">VOLTAR</button>
        </div>
        <div id="scr-settings" class="screen hidden">
          <div class="scr-title">CONFIGURAÇÕES</div>
          <div class="set-row"><label>Qualidade</label>
            <div class="seg" id="seg-quality">
              <button data-q="low">BAIXA</button><button data-q="medium">MÉDIA</button>
              <button data-q="high">ALTA</button><button data-q="ultra">ULTRA</button>
            </div></div>
          <div class="set-row"><label>Música</label><input type="range" id="set-music" min="0" max="1" step="0.05"></div>
          <div class="set-row"><label>Efeitos</label><input type="range" id="set-sfx" min="0" max="1" step="0.05"></div>
          <div class="set-row"><label>Transparência dos controles</label><input type="range" id="set-op" min="0.15" max="1" step="0.05"></div>
          <button class="mbtn back" id="s-back">VOLTAR</button>
        </div>
        <div id="scr-credits" class="screen hidden">
          <div class="scr-title">CRÉDITOS</div>
          <div class="credits">
            <p><b>SUPER LEO 3D — Aventura no Reino dos Cristais</b></p>
            <p>Uma homenagem original aos clássicos de plataforma.</p>
            <p>Personagens, músicas, artes e mecânicas 100% originais,</p>
            <p>gerados proceduralmente — sem assets de terceiros.</p>
            <p class="dim">Engine de renderização: three.js (licença MIT)</p>
          </div>
          <button class="mbtn back" id="c-back">VOLTAR</button>
        </div>
        <div id="scr-pause" class="screen hidden">
          <div class="scr-title">PAUSA</div>
          <div class="menu">
            <button class="mbtn" id="p-resume">CONTINUAR</button>
            <button class="mbtn" id="p-restart">REINICIAR FASE</button>
            <button class="mbtn" id="p-settings">CONFIGURAÇÕES</button>
            <button class="mbtn" id="p-quit">SAIR AO MENU</button>
          </div>
        </div>
        <div id="scr-clear" class="screen hidden">
          <div class="scr-title gold">FASE CONCLUÍDA!</div>
          <div id="clear-stats" class="stats"></div>
          <div class="menu"><button class="mbtn" id="cl-next">PRÓXIMA FASE</button></div>
        </div>
        <div id="scr-dead" class="screen hidden">
          <div class="scr-title red">FIM DE JOGO</div>
          <div class="stats" id="dead-stats"></div>
          <div class="menu">
            <button class="mbtn" id="d-retry">TENTAR DE NOVO</button>
            <button class="mbtn" id="d-quit">SAIR AO MENU</button>
          </div>
        </div>
        <div id="scr-victory" class="screen hidden">
          <div class="scr-title gold">VOCÊ SALVOU O REINO!</div>
          <div class="stats" id="vic-stats"></div>
          <div class="menu"><button class="mbtn" id="v-quit">MENU PRINCIPAL</button></div>
        </div>
      </div>`;
    wire();
    refreshWorldGrids();
    applySettingsToDom();
  }

  function show(id) {
    document.querySelectorAll('#screens .screen').forEach(s => s.classList.add('hidden'));
    if (id) el(id).classList.remove('hidden');
  }
  function hideAll() { show(null); }

  function fade(instant) {
    const f = el('fade');
    if (instant) { f.style.transition = 'none'; f.style.opacity = '1'; return; }
    f.style.transition = 'opacity 0.35s';
  }
  function setFade(v, ms) {
    const f = el('fade');
    f.style.transition = 'opacity ' + (ms || 350) + 'ms';
    f.style.opacity = v ? '1' : '0';
  }

  // ---------------------------------------------------------------- HUD
  function setHudVisible(v) {
    hudVisible = v;
    el('hud').classList.toggle('hidden', !v);
    el('touch').classList.toggle('hidden', !v);
  }
  function updateHud(rt, meta) {
    if (!hudVisible || !rt) return;
    el('hud-world').textContent = meta.id;
    el('hud-lives').textContent = '♥ x' + Math.max(0, save.lives);
    el('hud-coins').textContent = '◉ ' + String(rt.coins).padStart(2, '0');
    el('hud-score').textContent = String(rt.score).padStart(6, '0');
    el('hud-time').textContent = Math.ceil(rt.timeLeft);
    const prog = Math.max(0, Math.min(1, rt.player.x / Math.max(1, rt.lv.goalX)));
    el('hud-progress-fill').style.width = (prog * 100).toFixed(1) + '%';
    el('hud-progress-leo').style.left = (prog * 100).toFixed(1) + '%';
    const boss = rt.boss;
    const bar = el('hud-bossbar');
    if (boss && boss.state !== 'defeat' && boss.hp > 0) {
      bar.classList.remove('hidden');
      el('hud-bossname').textContent = boss.name;
      el('hud-bossfill').style.width = (100 * boss.hp / boss.maxHp) + '%';
    } else {
      bar.classList.add('hidden');
    }
  }

  // ---------------------------------------------------------------- grids de mundo/fase
  const WORLD_ICONS = { 0: '🌳', 1: '🏜️', 2: '💎', 3: '❄️', 4: '🏰' };
  function refreshWorldGrids() {
    const wg = el('world-grid');
    wg.innerHTML = '';
    for (let w = 0; w < 5; w++) {
      const unlocked = save.unlocked > w * 4;
      const b = document.createElement('button');
      b.className = 'cell' + (unlocked ? '' : ' locked');
      b.innerHTML = `<span class="ic">${WORLD_ICONS[w]}</span><span class="nm">${w + 1}</span>` +
        (unlocked ? '' : '<span class="lock">🔒</span>');
      if (unlocked) b.addEventListener('click', () => { callbacks.onUi && callbacks.onUi('ui'); openLevels(w); });
      wg.appendChild(b);
    }
  }
  function openLevels(w) {
    el('levels-title').textContent = 'MUNDO ' + (w + 1);
    const lg = el('level-grid');
    lg.innerHTML = '';
    for (let s = 0; s < 4; s++) {
      const idx = w * 4 + s;
      const unlocked = save.unlocked > idx;
      const id = (w + 1) + '-' + (s + 1);
      const best = save.best[id];
      const b = document.createElement('button');
      b.className = 'cell level' + (unlocked ? '' : ' locked');
      b.innerHTML = `<span class="nm">${id}</span>` +
        (s === 3 ? '<span class="ic">👑</span>' : '') +
        (best !== undefined ? `<span class="best">${best}</span>` : '') +
        (unlocked ? '' : '<span class="lock">🔒</span>');
      if (unlocked) b.addEventListener('click', () => {
        callbacks.onUi && callbacks.onUi('ui');
        callbacks.onStartLevel && callbacks.onStartLevel(w, s);
      });
      lg.appendChild(b);
    }
    show('scr-levels');
  }

  // ---------------------------------------------------------------- configurações
  function applySettingsToDom() {
    document.querySelectorAll('#seg-quality button').forEach(b =>
      b.classList.toggle('on', b.dataset.q === settings.quality));
    el('set-music').value = settings.music;
    el('set-sfx').value = settings.sfx;
    el('set-op').value = settings.touchOpacity;
    document.getElementById('touch').style.opacity = settings.touchOpacity;
    callbacks.onSettings && callbacks.onSettings(settings);
  }
  function setSettingsScreen(from) {
    settingsBackTo = from;
    show('scr-settings');
  }
  let settingsBackTo = 'scr-main';

  // ---------------------------------------------------------------- eventos de UI
  function wire() {
    const on = (id, fn) => el(id).addEventListener('click', e => { e.preventDefault(); fn(); });
    on('m-play', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onPlay && callbacks.onPlay(); });
    on('m-continue', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onContinue && callbacks.onContinue(); });
    on('m-worlds', () => { callbacks.onUi && callbacks.onUi('ui'); refreshWorldGrids(); show('scr-worlds'); });
    on('m-settings', () => { callbacks.onUi && callbacks.onUi('ui'); settingsBackTo = 'scr-main'; show('scr-settings'); });
    on('m-credits', () => { callbacks.onUi && callbacks.onUi('ui'); show('scr-credits'); });
    on('w-back', () => show('scr-main'));
    on('l-back', () => show('scr-worlds'));
    on('s-back', () => { persist(); show(settingsBackTo); });
    on('c-back', () => show('scr-main'));
    on('p-resume', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onResume && callbacks.onResume(); });
    on('p-restart', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onRestart && callbacks.onRestart(); });
    on('p-settings', () => { callbacks.onUi && callbacks.onUi('ui'); settingsBackTo = 'scr-pause'; show('scr-settings'); });
    on('p-quit', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onQuit && callbacks.onQuit(); });
    on('cl-next', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onNext && callbacks.onNext(); });
    on('d-retry', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onRetry && callbacks.onRetry(); });
    on('d-quit', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onQuit && callbacks.onQuit(); });
    on('v-quit', () => { callbacks.onUi && callbacks.onUi('ui'); callbacks.onQuit && callbacks.onQuit(); });

    document.querySelectorAll('#seg-quality button').forEach(b => {
      b.addEventListener('click', () => {
        settings.quality = b.dataset.q;
        callbacks.onUi && callbacks.onUi('ui');
        persist(); applySettingsToDom();
      });
    });
    el('set-music').addEventListener('input', e => { settings.music = +e.target.value; persist(); applySettingsToDom(); });
    el('set-sfx').addEventListener('input', e => { settings.sfx = +e.target.value; persist(); applySettingsToDom(); });
    el('set-op').addEventListener('input', e => { settings.touchOpacity = +e.target.value; persist(); applySettingsToDom(); });
    wireTouch();
    wireKeyboard();
  }

  // ---------------------------------------------------------------- controles touch
  function wireTouch() {
    const zone = el('joy-zone');
    const base = el('joy-base');
    const stick = el('joy-stick');

    function joyStartFn(e) {
      const t = e.changedTouches ? e.changedTouches[0] : e;
      joystickId = e.changedTouches ? t.identifier : 'mouse';
      joystickActive = true;
      joyStart = { x: t.clientX, y: t.clientY };
      const r = base.getBoundingClientRect();
      base.style.left = (t.clientX - r.width / 2) + 'px';
      base.style.top = (t.clientY - r.height / 2) + 'px';
      base.classList.add('active');
      e.preventDefault();
    }
    function joyMove(e) {
      if (!joystickActive) return;
      const touches = e.changedTouches || [e];
      for (const t of touches) {
        const tid = e.changedTouches ? t.identifier : 'mouse';
        if (tid !== joystickId) continue;
        const dx = t.clientX - joyStart.x, dy = t.clientY - joyStart.y;
        const max = 52;
        const len = Math.min(1, Math.hypot(dx, dy) / max);
        const ang = Math.atan2(dy, dx);
        stick.style.transform = `translate(${Math.cos(ang) * len * max}px, ${Math.sin(ang) * len * max}px)`;
        const dead = 0.22;
        inputState.left = (dx < -max * dead);
        inputState.right = (dx > max * dead);
        inputState.up = (dy < -max * dead);
        inputState.down = (dy > max * dead);
      }
      e.preventDefault();
    }
    function joyEnd(e) {
      const touches = e.changedTouches || [e];
      for (const t of touches) {
        const tid = e.changedTouches ? t.identifier : 'mouse';
        if (tid !== joystickId) continue;
        joystickActive = false; joystickId = null;
        inputState.left = inputState.right = inputState.up = inputState.down = false;
        stick.style.transform = 'translate(0,0)';
        base.classList.remove('active');
        const zr = zone.getBoundingClientRect();
        base.style.left = '28px';
        base.style.top = (zr.height - 132) + 'px';
      }
    }
    zone.addEventListener('touchstart', joyStartFn, { passive: false });
    zone.addEventListener('touchmove', joyMove, { passive: false });
    zone.addEventListener('touchend', joyEnd);
    zone.addEventListener('touchcancel', joyEnd);
    zone.addEventListener('mousedown', joyStartFn);
    window.addEventListener('mousemove', joyMove);
    window.addEventListener('mouseup', joyEnd);

    const bindBtn = (id, key, pressedFlag) => {
      const b = el(id);
      const down = e => {
        e.preventDefault();
        b.classList.add('pressed');
        if (!inputState[key] && pressedFlag) inputState[pressedFlag] = true;
        inputState[key] = true;
      };
      const up = e => {
        e.preventDefault();
        b.classList.remove('pressed');
        inputState[key] = false;
      };
      b.addEventListener('touchstart', down, { passive: false });
      b.addEventListener('touchend', up);
      b.addEventListener('touchcancel', up);
      b.addEventListener('mousedown', down);
      b.addEventListener('mouseup', up);
      b.addEventListener('mouseleave', e => { if (inputState[key]) up(e); });
    };
    bindBtn('btn-jump', 'jump', 'jumpPressed');
    bindBtn('btn-run', 'run');
    bindBtn('btn-attack', 'attack', 'attackPressed');
  }

  // ---------------------------------------------------------------- teclado
  function wireKeyboard() {
    window.addEventListener('keydown', e => {
      if (e.code === 'Escape') { callbacks.onPauseKey && callbacks.onPauseKey(); return; }
      if (e.code === 'Enter') { callbacks.onEnterKey && callbacks.onEnterKey(); return; }
      const k = KEYMAP[e.code];
      if (!k) return;
      e.preventDefault();
      if (!inputState[k] && k === 'jump') inputState.jumpPressed = true;
      if (!inputState[k] && k === 'attack') inputState.attackPressed = true;
      inputState[k] = true;
    });
    window.addEventListener('keyup', e => {
      const k = KEYMAP[e.code];
      if (!k) return;
      inputState[k] = false;
    });
    window.addEventListener('blur', () => {
      for (const k in inputState) inputState[k] = false;
    });
  }

  // consumo dos "pressed" (borda de subida)
  function takeInput() {
    const snap = {
      left: inputState.left, right: inputState.right, up: inputState.up, down: inputState.down,
      jump: inputState.jump, jumpPressed: inputState.jumpPressed,
      run: inputState.run, attack: inputState.attack,
      attackPressed: inputState.attackPressed
    };
    inputState.jumpPressed = false;
    inputState.attackPressed = false;
    return snap;
  }

  // ---------------------------------------------------------------- telas de estado
  function showLoading(pct, tip) {
    show('scr-loading');
    el('load-fill').style.width = Math.round((pct || 0) * 100) + '%';
    if (tip) el('load-tip').textContent = tip;
  }
  function showMain() {
    setHudVisible(false);
    show('scr-main');
    el('m-continue').style.display = save.last ? '' : 'none';
  }
  function showPause() { show('scr-pause'); }
  function showClear(stats) {
    el('clear-stats').innerHTML = stats;
    show('scr-clear');
  }
  function showDead(stats) {
    el('dead-stats').innerHTML = stats;
    show('scr-dead');
  }
  function showVictory(stats) {
    el('vic-stats').innerHTML = stats;
    show('scr-victory');
  }

  function setAttackVisible(v) { el('btn-attack').classList.toggle('hidden', !v); }

  return {
    build, show, hideAll, setFade, showLoading, showMain, showPause,
    showClear, showDead, showVictory, setHudVisible, updateHud,
    setAttackVisible, refreshWorldGrids, takeInput,
    get save() { return save; },
    get settings() { return settings; },
    on(cb) { callbacks = Object.assign(callbacks, cb); },
    persist
  };
})();
if (typeof window !== 'undefined') window.UI = UI;
