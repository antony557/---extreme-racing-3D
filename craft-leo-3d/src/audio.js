/* Craft Leo 3D — audio.js — SFX sintetizados (Web Audio, zero assets). */
(function () {
'use strict';
var ctx = null, master = null, musicGain = null, musicTimer = null;

function ensure() {
  if (ctx) return true;
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
  return true;
}
function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }
function setVolume(v) { if (master) master.gain.value = v; }

function noiseBurst(dur, freq, vol, type) {
  if (!ensure()) return;
  var n = ctx.sampleRate * dur;
  var buf = ctx.createBuffer(1, n, ctx.sampleRate);
  var d = buf.getChannelData(0);
  for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  var src = ctx.createBufferSource(); src.buffer = buf;
  var f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq;
  var g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start();
}
function tone(freq, dur, vol, type, slide) {
  if (!ensure()) return;
  var o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || 'square'; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), ctx.currentTime + dur);
  g.gain.value = vol;
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + dur);
}

var SFX = {
  dig: function () { noiseBurst(0.09, 900, 0.5); },
  place: function () { noiseBurst(0.06, 1400, 0.4); tone(220, 0.06, 0.15, 'triangle'); },
  breakBlk: function () { noiseBurst(0.16, 700, 0.6); },
  step: function () { noiseBurst(0.05, 500, 0.14); },
  jump: function () { tone(300, 0.12, 0.12, 'sine', 1.6); },
  splash: function () { noiseBurst(0.3, 1200, 0.4, 'bandpass'); },
  click: function () { tone(600, 0.05, 0.15, 'square'); }
};

// música calma: arpejo pentatônico suave em loop (original)
var SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
var seq = [0, 2, 4, 7, 4, 2, 5, 4, 2, 0, 2, 3, 1, 0, 2, 1];
var stepI = 0;
function musicTick() {
  if (!ctx) return;
  var f = SCALE[seq[stepI % seq.length]] / 2;
  var o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = f;
  g.gain.value = 0.0;
  g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.08);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
  o.connect(g); g.connect(musicGain);
  o.start(); o.stop(ctx.currentTime + 1.0);
  if (stepI % 4 === 0) {
    var b = ctx.createOscillator(), bg = ctx.createGain();
    b.type = 'sine'; b.frequency.value = SCALE[seq[(stepI + 4) % seq.length]] / 4;
    bg.gain.value = 0.4; bg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.6);
    b.connect(bg); bg.connect(musicGain);
    b.start(); b.stop(ctx.currentTime + 1.7);
  }
  stepI++;
}
function startMusic() {
  if (!ensure() || musicTimer) return;
  musicTimer = setInterval(musicTick, 750);
}
function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }

window.AudioSys = {
  play: function (name) { if (SFX[name]) SFX[name](); },
  resume: resume, setVolume: setVolume,
  startMusic: startMusic, stopMusic: stopMusic
};
})();
