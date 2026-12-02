#!/usr/bin/env node
/* build.js — monta o index.html autocontido do Craft Leo 3D (voxel sandbox). */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

function transformThree(code) {
  const idx = code.lastIndexOf('export{');
  if (idx < 0) throw new Error('bloco export{ nao encontrado no three.module.min.js');
  const end = code.indexOf('}', idx);
  const block = code.slice(idx + 'export{'.length, end);
  const entries = block.split(',').map(s => s.trim()).filter(Boolean);
  const map = entries.map(e => {
    const m = e.match(/^(?:([\w$]+)\s+as\s+([\w$]+)|([\w$]+))$/);
    if (!m) throw new Error('entrada de export nao reconhecida: ' + e);
    const local = m[1] || m[3];
    const name = m[2] || m[3];
    return `${name}:${local}`;
  });
  const replacement =
    `const __THREE_ENTRIES__={${map.join(',')}};` +
    `window.THREE=__THREE_ENTRIES__;` +
    `window.THREE_REVISION="160";`;
  return code.slice(0, idx) + replacement + code.slice(end + 1);
}

function scriptTag(code, attrs) {
  if (/<\/script/i.test(code)) throw new Error('fonte contem </script> — escapar antes de embutir');
  return `<script${attrs || ''}>\n${code}\n</script>`;
}

const files = ['core.js', 'audio.js', 'render.js', 'ui.js', 'main.js'];
const parts = files.map(f => {
  const code = SRC(path.join('src', f));
  return `<!-- ${f} -->\n` + scriptTag(code, '');
});

const threeCode = transformThree(SRC(path.join('vendor', 'three.module.min.js')));
const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#0b0e1a">
<title>Craft Leo 3D — Voxel Sandbox</title>
<style>
${SRC(path.join('src', 'style.css'))}
</style>
</head>
<body>
<div id="app">
  <canvas id="game-canvas"></canvas>
  <div id="vignette"></div>
  <div id="fade"></div>
</div>
<!-- three.js r160 (embutido — funciona offline) -->
${scriptTag(threeCode, '')}
${parts.join('\n')}
</body>
</html>
`;

const outPath = path.join(ROOT, 'index.html');
fs.writeFileSync(outPath, html);
const kb = (fs.statSync(outPath).size / 1024).toFixed(0);
console.log(`OK: index.html gerado (${kb} KB)`);

const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m => m[1]);
fs.mkdirSync(path.join(ROOT, 'build-check'), { recursive: true });
scripts.forEach((s, i) => fs.writeFileSync(path.join(ROOT, 'build-check', `script_${i}.js`), s));
console.log(`OK: ${scripts.length} scripts inline extraidos para build-check/`);
