/*
 * main.js — Super Leo 3D: orquestração (estados, loop, progressão, qualidade).
 */
'use strict';
(function () {

  const CORE = window.CORE, R3D = window.R3D, UI = window.UI, AudioSys = window.AudioSys;
  const STEP = 1 / 60;
  const TOTAL_LEVELS = 20;

  let state = 'loading';          // loading | menu | play | pause | clear | dead | victory
  let rt = null, level = null, meta = null;
  let curWorld = 0, curStage = 0, curIndex = 0;
  let lastCp = null;              // último checkpoint atingido {x, y}
  let acc = 0, lastT = 0, started = false;
  let fpsAvg = 60, adaptTimer = 0, downgrades = 0, adaptScale = 1;

  // ---------------------------------------------------------------- eventos → som
  const EVENT_SFX = {
    'coin': 'coin', 'block-coin': 'coin', 'stomp': 'stomp', 'break': 'breakBlock',
    'bump': 'bump', 'thud': 'thud', 'powerup': 'powerup', 'grow': 'grow',
    'shrink': 'shrink', 'hurt': 'hurt', 'goal': 'goal', 'checkpoint': 'checkpoint',
    'fireball': 'fireball', 'spit': 'spit', 'pop': 'pop', 'clink': 'clink',
    'extra-life': 'extraLife', 'pipe-enter': 'pipe', 'pipe-exit': 'pipe',
    'boss-hit': 'bossHit', 'boss-slam': 'bossSlam', 'land': 'land'
  };

  // ---------------------------------------------------------------- boot
  function boot() {
    if (!R3D.hasWebGL()) {
      document.body.innerHTML = '<div style="color:#fff;font-family:sans-serif;padding:2em">' +
        'Seu navegador não suporta WebGL. Tente o Chrome atualizado.</div>';
      return;
    }
    UI.build();
    const canvas = document.getElementById('game-canvas');
    R3D.init(canvas);
    R3D.applyQuality(UI.settings.quality);
    AudioSys.setVolumes(UI.settings.music, UI.settings.sfx);

    UI.on({
      onPlay, onContinue, onStartLevel, onResume, onRestart, onQuit, onNext, onRetry,
      onSettings: s => { R3D.applyQuality(s.quality); AudioSys.setVolumes(s.music, s.sfx); },
      onUi: () => AudioSys.play('ui'),
      onPauseKey: togglePause,
      onEnterKey: () => { if (state === 'menu') onPlay(); }
    });

    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state === 'play') togglePause();
    });

    // carregamento progressivo simulado + aquecimento
    let p = 0;
    const tips = ['Preparando o reino...', 'Plantando cogumelos...', 'Polindo os cristais...', 'Pronto!'];
    const iv = setInterval(() => {
      p += 0.12 + Math.random() * 0.15;
      UI.showLoading(Math.min(p, 1), tips[Math.min(tips.length - 1, Math.floor(p * tips.length))]);
      if (p >= 1) {
        clearInterval(iv);
        setTimeout(toMenu, 350);
      }
    }, 130);
    requestAnimationFrame(loop);
  }

  let audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    AudioSys.resume();
    if (state === 'menu') AudioSys.playMusic(AudioSys.musicTrackForBiome('grass', false));
  }

  function toMenu() {
    state = 'menu';
    UI.setFade(false);
    UI.showMain();
    if (audioUnlocked) AudioSys.playMusic(AudioSys.musicTrackForBiome('grass', false));
  }

  // ---------------------------------------------------------------- fluxo de fases
  function metaList() { return CORE.levelMeta(); }

  function onPlay() {
    UI.save.lives = 4;
    UI.save.score = 0;
    UI.persist();
    const idx = Math.min(UI.save.unlocked - 1, TOTAL_LEVELS - 1);
    startLevelIndex(idx);
  }
  function onContinue() {
    if (UI.save.last) startLevel(UI.save.last.w, UI.save.last.s);
    else onPlay();
  }
  function onStartLevel(w, s) { startLevel(w, s); }
  function onResume() { if (state === 'pause') togglePause(); }
  function onRestart() {
    if (UI.save.lives < 0) { UI.save.lives = 4; UI.persist(); }
    startLevel(curWorld, curStage);
  }
  function onRetry() {
    if (UI.save.lives < 0) { UI.save.lives = 4; UI.persist(); }
    startLevel(curWorld, curStage);
  }
  function onQuit() {
    AudioSys.stopMusic();
    rt = null;
    R3D.clearLevel();
    toMenu();
  }
  function onNext() {
    if (curIndex + 1 >= TOTAL_LEVELS) { showVictory(); return; }
    startLevelIndex(curIndex + 1);
  }

  function startLevelIndex(idx) {
    const m = metaList()[idx];
    startLevel(m.world, m.stage);
  }

  function startLevel(w, s) {
    curWorld = w; curStage = s;
    curIndex = w * 4 + s;
    meta = metaList()[curIndex];
    level = CORE.generateLevel(w, s);
    lastCp = null;
    const opts = {
      score: UI.save.score || 0,
      coins: 0
    };
    rt = CORE.createRuntime(level, opts);
    UI.save.last = { w, s };
    UI.persist();

    UI.setFade(true, 0);
    R3D.buildLevel(level, rt);
    UI.hideAll();
    UI.setHudVisible(true);
    UI.setAttackVisible(false);
    UI.updateHud(rt, meta);
    requestAnimationFrame(() => UI.setFade(false, 400));

    state = 'play';
    acc = 0;
    downgrades = 0;
    adaptScale = 1;
    R3D.setAdaptScale(1);
    AudioSys.playMusic(AudioSys.musicTrackForBiome(meta.boss ? 'castle' : meta.biome, false));
  }

  function respawn() {
    UI.save.lives -= 1;
    UI.persist();
    if (UI.save.lives < 0) {
      state = 'dead';
      AudioSys.stopMusic();
      UI.showDead(`<p>Pontuação: ${String(rt.score).padStart(6, '0')}</p>` +
        `<p>Moedas: ${rt.coins}</p>`);
      return;
    }
    const opts = {
      score: rt.score, coins: rt.coins, x: lastCp ? lastCp.x : undefined,
      y: lastCp ? lastCp.y : undefined
    };
    rt = CORE.createRuntime(level, opts);
    R3D.buildLevel(level, rt);
    UI.hideAll();
    UI.setHudVisible(true);
    UI.setAttackVisible(false);
    UI.updateHud(rt, meta);
    UI.setFade(true, 0);
    requestAnimationFrame(() => UI.setFade(false, 400));
    state = 'play';
    acc = 0;
    AudioSys.playMusic(AudioSys.musicTrackForBiome(meta.boss ? 'castle' : meta.biome, false));
  }

  function levelCleared(ev) {
    state = 'clear';
    AudioSys.stopMusic();
    AudioSys.play('goal');
    const bonus = Math.ceil(ev.timeLeft) * 10;
    rt.score += bonus;
    UI.save.score = rt.score;
    const id = meta.id;
    UI.save.best[id] = Math.max(UI.save.best[id] || 0, rt.score);
    UI.save.unlocked = Math.max(UI.save.unlocked, Math.min(curIndex + 2, TOTAL_LEVELS));
    UI.persist();
    if (curIndex + 1 >= TOTAL_LEVELS) {
      setTimeout(showVictory, 1400);
    } else {
      setTimeout(() => {
        UI.showClear(`<p>Fase ${id} — ${meta.name}</p>` +
          `<p>Bônus de tempo: +${bonus}</p>` +
          `<p>Pontuação: ${String(rt.score).padStart(6, '0')}</p>` +
          `<p>Moedas: ${rt.coins}</p>`);
      }, 1400);
    }
  }

  function showVictory() {
    state = 'victory';
    AudioSys.playMusic(AudioSys.musicTrackForBiome('grass', false));
    UI.showVictory(`<p>Pontuação final: ${String(rt.score).padStart(6, '0')}</p>` +
      `<p>Vidas restantes: ${Math.max(0, UI.save.lives)}</p>` +
      `<p>O Reino dos Cristais está salvo. Obrigado, Leo!</p>`);
    UI.save.last = null;
    UI.persist();
  }

  function togglePause() {
    if (state === 'play') {
      state = 'pause';
      AudioSys.setMuted(true);
      UI.showPause();
    } else if (state === 'pause') {
      state = 'play';
      AudioSys.setMuted(false);
      UI.hideAll();
      lastT = performance.now();
    }
  }

  // ---------------------------------------------------------------- loop principal
  function loop(now) {
    requestAnimationFrame(loop);
    if (!lastT) lastT = now;
    let frameDt = (now - lastT) / 1000;
    lastT = now;
    if (frameDt > 0.1) frameDt = 0.1;

    monitorPerf(frameDt);

    if ((state === 'play' || state === 'clear') && rt) {
      acc += frameDt;
      let steps = 0;
      while (acc >= STEP && steps < 5) {
        acc -= STEP;
        steps++;
        const raw = UI.takeInput();
        const inp = {
          mx: (raw.right ? 1 : 0) - (raw.left ? 1 : 0),
          mz: (raw.down ? 1 : 0) - (raw.up ? 1 : 0),
          jump: raw.jump, jumpPressed: raw.jumpPressed,
          run: raw.run, down: raw.down
        };
        rt._jumpHeld = raw.jump;
        CORE.stepWorld(rt, inp, STEP);
        if (raw.attackPressed && rt.player.fire) CORE.shootFire(rt);
        drainEvents();
        if (state !== 'play' && state !== 'clear') { acc = 0; break; }
      }
      UI.updateHud(rt, meta);
      UI.setAttackVisible(rt.player.fire);
    } else if (state === 'pause') {
      R3D.update(rt, 0);
      return;
    }
    if (rt && (state === 'play' || state === 'clear' || state === 'pause')) {
      R3D.update(rt, state === 'pause' ? 0 : frameDt);
    }
  }

  function drainEvents() {
    const evs = rt.events;
    rt.events = [];
    for (const ev of evs) {
      R3D.onEvent(ev, rt);
      const sfxName = EVENT_SFX[ev.type];
      if (sfxName) {
        if (ev.type === 'jump') AudioSys.play('jump', rt.player.big);
        else if (ev.type === 'land') AudioSys.play('land', ev.hard);
        else AudioSys.play(sfxName);
      }
      switch (ev.type) {
        case 'checkpoint':
          lastCp = { x: ev.x, y: ev.y };
          break;
        case 'player-died':
          AudioSys.play('die');
          break;
        case 'respawn-request':
          respawn();
          break;
        case 'level-clear':
          levelCleared(ev);
          break;
        case 'boss-fight':
          AudioSys.playMusic(AudioSys.musicTrackForBiome(meta.biome, true));
          break;
        case 'boss-defeated-done':
          AudioSys.playMusic(AudioSys.musicTrackForBiome(meta.biome, false));
          break;
        case 'powerup':
          if (ev.kind === 'flower') UI.setAttackVisible(true);
          break;
      }
    }
  }

  // ---------------------------------------------------------------- qualidade adaptativa
  function monitorPerf(frameDt) {
    if (state !== 'play' || !rt) return;
    const inst = 1 / Math.max(frameDt, 0.001);
    fpsAvg = fpsAvg * 0.95 + inst * 0.05;
    adaptTimer += frameDt;
    if (adaptTimer < 3) return;
    adaptTimer = 0;
    if (fpsAvg < 30 && downgrades < 1) {
      downgrades++;
      const order = ['low', 'medium', 'high', 'ultra'];
      const cur = order.indexOf(UI.settings.quality);
      if (cur > 0) {
        UI.settings.quality = order[cur - 1];
        R3D.applyQuality(UI.settings.quality);
      }
      adaptScale = 0.8;
      R3D.setAdaptScale(adaptScale);
    } else if (fpsAvg < 45 && adaptScale > 0.65) {
      adaptScale -= 0.15;
      R3D.setAdaptScale(adaptScale);
    } else if (fpsAvg > 58 && adaptScale < 1) {
      adaptScale = Math.min(1, adaptScale + 0.1);
      R3D.setAdaptScale(adaptScale);
    }
  }

  // ---------------------------------------------------------------- start
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // hook de depuração (usado por testes automatizados)
  window.__SL3D__ = {
    get state() { return state; },
    get rt() { return rt; },
    get fps() { return Math.round(fpsAvg); }
  };
})();
