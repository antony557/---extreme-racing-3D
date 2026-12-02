/*
 * audio.js — Super Leo 3D: áudio 100% sintetizado (Web Audio API).
 * SFX por síntese direta + trilha por sequenciador com lookahead.
 * Composições originais (nenhum material proprietário).
 */
'use strict';
const AudioSys = (function () {
  let ctx = null, master = null, musicBus = null, sfxBus = null;
  let musicVol = 0.7, sfxVol = 0.9;
  let seqTimer = null, trackName = null, step = 0, nextTime = 0, tempo = 120;
  let muted = false;

  function ensureCtx() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = musicVol; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol; sfxBus.connect(master);
      return true;
    } catch (e) { return false; }
  }

  function resume() {
    if (!ensureCtx()) return;
    if (ctx.state === 'suspended') ctx.resume();
  }

  function setVolumes(mv, sv) {
    musicVol = mv; sfxVol = sv;
    if (musicBus) musicBus.gain.value = muted ? 0 : mv;
    if (sfxBus) sfxBus.gain.value = muted ? 0 : sv;
  }
  function setMuted(m) {
    muted = m;
    if (musicBus) musicBus.gain.value = muted ? 0 : musicVol;
    if (sfxBus) sfxBus.gain.value = muted ? 0 : sfxVol;
  }

  // ------------------------------------------------------------- primitivas
  function tone(opt) {
    if (!ctx) return;
    const t0 = opt.when || ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opt.type || 'square';
    osc.frequency.setValueAtTime(opt.freq, t0);
    if (opt.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opt.slide), t0 + opt.dur);
    const v = opt.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (opt.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opt.dur);
    osc.connect(g); g.connect(opt.bus || sfxBus);
    osc.start(t0); osc.stop(t0 + opt.dur + 0.05);
  }

  function noise(opt) {
    if (!ctx) return;
    const t0 = opt.when || ctx.currentTime;
    const dur = opt.dur || 0.15;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = opt.filter || 'lowpass';
    f.frequency.value = opt.freq || 1200;
    const g = ctx.createGain();
    const v = opt.vol || 0.2;
    g.gain.setValueAtTime(v, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(opt.bus || sfxBus);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  const NOTE = n => 440 * Math.pow(2, (n - 69) / 12); // n = MIDI

  // ------------------------------------------------------------- SFX
  const sfx = {
    jump(big) { tone({ freq: big ? 300 : 360, slide: big ? 620 : 760, dur: 0.18, type: 'square', vol: 0.16 }); },
    coin() { tone({ freq: NOTE(88), dur: 0.07, type: 'square', vol: 0.14 }); tone({ freq: NOTE(93), dur: 0.28, type: 'square', vol: 0.14, when: ctx ? ctx.currentTime + 0.07 : 0 }); },
    stomp() { tone({ freq: 280, slide: 90, dur: 0.14, type: 'square', vol: 0.2 }); noise({ dur: 0.08, freq: 900, vol: 0.12 }); },
    breakBlock() { noise({ dur: 0.25, freq: 1600, vol: 0.25 }); tone({ freq: 180, slide: 60, dur: 0.2, type: 'triangle', vol: 0.18 }); },
    bump() { tone({ freq: 160, slide: 110, dur: 0.09, type: 'square', vol: 0.16 }); },
    thud() { tone({ freq: 110, slide: 80, dur: 0.07, type: 'triangle', vol: 0.12 }); },
    powerup() { if (!ctx) return; const t = ctx.currentTime; [76, 80, 83, 88].forEach((n, i) => tone({ freq: NOTE(n), dur: 0.12, type: 'square', vol: 0.15, when: t + i * 0.07 })); },
    grow() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 6; i++) tone({ freq: 200 + i * 90, dur: 0.09, type: 'square', vol: 0.12, when: t + i * 0.05 }); },
    shrink() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 5; i++) tone({ freq: 500 - i * 80, dur: 0.09, type: 'sawtooth', vol: 0.12, when: t + i * 0.05 }); },
    hurt() { tone({ freq: 300, slide: 120, dur: 0.3, type: 'sawtooth', vol: 0.18 }); },
    die() { if (!ctx) return; const t = ctx.currentTime; [[72, 0], [68, .12], [64, .24], [59, .4], [52, .6]].forEach(p => tone({ freq: NOTE(p[0]), dur: 0.22, type: 'triangle', vol: 0.18, when: t + p[1] })); },
    goal() { if (!ctx) return; const t = ctx.currentTime; [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => tone({ freq: NOTE(n), dur: 0.16, type: 'square', vol: 0.15, when: t + i * 0.11 })); },
    checkpoint() { if (!ctx) return; const t = ctx.currentTime; [79, 84, 88].forEach((n, i) => tone({ freq: NOTE(n), dur: 0.14, type: 'triangle', vol: 0.15, when: t + i * 0.08 })); },
    fireball() { tone({ freq: 700, slide: 220, dur: 0.14, type: 'sawtooth', vol: 0.12 }); },
    firePop() { noise({ dur: 0.1, freq: 2200, vol: 0.1 }); },
    spit() { tone({ freq: 240, slide: 420, dur: 0.16, type: 'sawtooth', vol: 0.1 }); },
    pop() { noise({ dur: 0.07, freq: 1400, vol: 0.1 }); },
    clink() { tone({ freq: 1200, slide: 900, dur: 0.08, type: 'square', vol: 0.1 }); },
    pipe() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 8; i++) tone({ freq: i < 4 ? 300 - i * 40 : 200 + (i - 4) * 40, dur: 0.07, type: 'square', vol: 0.1, when: t + i * 0.05 }); },
    bossHit() { tone({ freq: 160, slide: 60, dur: 0.3, type: 'sawtooth', vol: 0.25 }); noise({ dur: 0.2, freq: 700, vol: 0.2 }); },
    bossSlam() { tone({ freq: 90, slide: 40, dur: 0.5, type: 'sawtooth', vol: 0.3 }); noise({ dur: 0.4, freq: 400, vol: 0.3 }); },
    land(hard) { noise({ dur: hard ? 0.12 : 0.06, freq: 500, vol: hard ? 0.16 : 0.08 }); },
    ui() { tone({ freq: 600, dur: 0.05, type: 'square', vol: 0.08 }); },
    extraLife() { if (!ctx) return; const t = ctx.currentTime; [84, 88, 91, 96].forEach((n, i) => tone({ freq: NOTE(n), dur: 0.12, type: 'square', vol: 0.15, when: t + i * 0.09 })); }
  };

  function play(name, arg) {
    if (!ctx || muted) return;
    if (sfx[name]) { try { sfx[name](arg); } catch (e) { /* áudio nunca derruba o jogo */ } }
  }

  // ------------------------------------------------------------- trilha
  // Padrões de 32 passos (semicolcheias). 0 = silêncio. Números = MIDI.
  const TRACKS = {
    grass: { tempo: 132, bass: [36, 0, 36, 0, 43, 0, 36, 0, 41, 0, 41, 0, 48, 0, 43, 0, 38, 0, 38, 0, 45, 0, 38, 0, 43, 0, 43, 0, 50, 0, 43, 0],
      lead: [72, 0, 76, 79, 0, 76, 72, 0, 74, 0, 77, 81, 0, 79, 76, 0, 74, 0, 77, 74, 0, 71, 74, 0, 72, 0, 76, 79, 81, 0, 79, 0], hat: true },
    desert: { tempo: 116, bass: [38, 0, 0, 38, 0, 45, 0, 38, 39, 0, 0, 39, 0, 46, 0, 39, 38, 0, 0, 38, 0, 45, 0, 38, 36, 0, 0, 36, 0, 43, 0, 36],
      lead: [62, 0, 65, 0, 67, 0, 65, 62, 0, 60, 0, 62, 0, 0, 0, 0, 62, 0, 65, 0, 69, 0, 67, 65, 0, 62, 0, 60, 0, 0, 0, 0], hat: true },
    cave: { tempo: 96, bass: [33, 0, 0, 0, 40, 0, 0, 0, 36, 0, 0, 0, 43, 0, 0, 0, 31, 0, 0, 0, 38, 0, 0, 0, 33, 0, 0, 0, 45, 0, 0, 0],
      lead: [0, 0, 69, 0, 0, 72, 0, 0, 0, 76, 0, 0, 75, 0, 72, 0, 0, 0, 67, 0, 0, 71, 0, 0, 0, 69, 0, 0, 64, 0, 0, 0], hat: false },
    ice: { tempo: 108, bass: [40, 0, 47, 0, 40, 0, 47, 0, 45, 0, 52, 0, 45, 0, 52, 0, 42, 0, 49, 0, 42, 0, 49, 0, 43, 0, 50, 0, 43, 0, 50, 0],
      lead: [76, 0, 83, 0, 81, 0, 78, 0, 76, 0, 83, 0, 85, 0, 81, 0, 78, 0, 85, 0, 83, 0, 78, 0, 79, 0, 86, 0, 83, 0, 79, 0], hat: false },
    castle: { tempo: 122, bass: [33, 33, 0, 33, 0, 33, 36, 0, 33, 33, 0, 33, 0, 32, 0, 0, 33, 33, 0, 33, 0, 33, 36, 0, 38, 38, 0, 38, 0, 37, 0, 0],
      lead: [69, 0, 0, 68, 0, 0, 69, 0, 72, 0, 0, 0, 0, 0, 0, 0, 69, 0, 0, 68, 0, 0, 69, 0, 74, 0, 0, 73, 0, 0, 0, 0], hat: true },
    boss: { tempo: 150, bass: [36, 36, 43, 36, 34, 34, 41, 34, 36, 36, 43, 36, 39, 39, 46, 39, 36, 36, 43, 36, 34, 34, 41, 34, 32, 32, 39, 32, 31, 31, 38, 31],
      lead: [69, 0, 69, 72, 0, 71, 0, 69, 67, 0, 67, 69, 0, 68, 0, 67, 69, 0, 69, 72, 0, 74, 0, 72, 71, 0, 71, 69, 0, 67, 0, 0], hat: true }
  };

  function scheduleStep(t, tr) {
    const i = step % 32;
    const b = tr.bass[i];
    if (b) tone({ freq: NOTE(b - 12), dur: 0.16, type: 'triangle', vol: 0.16, when: t, bus: musicBus });
    const l = tr.lead[i];
    if (l) tone({ freq: NOTE(l), dur: 0.14, type: 'square', vol: 0.075, when: t, bus: musicBus });
    if (tr.hat && (i % 4 === 2)) noise({ dur: 0.03, freq: 6000, vol: 0.03, when: t, filter: 'highpass', bus: musicBus });
    if (i % 8 === 0) tone({ freq: 60, slide: 40, dur: 0.1, type: 'sine', vol: 0.14, when: t, bus: musicBus });
  }

  function playMusic(name) {
    if (trackName === name) return;
    stopMusic();
    if (!ensureCtx()) return;
    const tr = TRACKS[name];
    if (!tr) return;
    trackName = name; step = 0;
    tempo = tr.tempo;
    nextTime = ctx.currentTime + 0.1;
    seqTimer = setInterval(() => {
      if (!ctx || !trackName) return;
      const spb = 60 / tempo / 4;
      while (nextTime < ctx.currentTime + 0.15) {
        scheduleStep(nextTime, TRACKS[trackName]);
        nextTime += spb;
        step++;
      }
    }, 40);
  }

  function stopMusic() {
    if (seqTimer) { clearInterval(seqTimer); seqTimer = null; }
    trackName = null;
  }

  function musicTrackForBiome(biome, isBoss) {
    if (isBoss) return 'boss';
    return TRACKS[biome] ? biome : 'grass';
  }

  return { resume, play, playMusic, stopMusic, setVolumes, setMuted, musicTrackForBiome,
    get enabled() { return !!ctx; } };
})();
window.AudioSys = AudioSys;
