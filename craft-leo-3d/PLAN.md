# Craft Leo 3D — Plano (Fase 1-2)

Homenagem original ao gênero voxel sandbox. Zero assets da Mojang: texturas
procedurais 16x16 geradas em canvas, sons sintetizados em Web Audio.

## Pesquisa aplicada (Minecraft Wiki / Blockbench Style Guide)
- Bloco = 1 m^3; textura de face = 16x16 px (texel = 6,25 cm); NearestFilter.
- Jogador: 0,6 de largura, 1,8 de altura, olhos a 1,62 m; alcance 5 blocos.
- Controles mobile (padrao Bedrock): joystick a esquerda, arrastar para olhar,
  toque curto = colocar, segurar = quebrar, botao de pulo, hotbar na base,
  tamanho/opacidade ajustaveis.

## Arquitetura
- core.js  — logica pura (sem DOM/THREE): noise seeded, geracao de chunks,
  blocos, fisica AABB passo a passo, raycast DDA, save. Testavel em Node.
- audio.js — SFX sintetizados (dig, place, step, splash, pop, jump) + musica.
- render.js — atlas 16x16 procedural, meshing por chunk (culling de faces +
  AO por vertice), agua transparente, ceu/fog/sol, nuvens, highlight.
- ui.js — joystick, look, tap/hold, hotbar, HUD, menus, teclado/mouse.
- main.js — bootstrap, streaming de chunks (dados R+1, mesh R), passo fixo
  1/60, save localStorage, qualidade adaptativa.

## Mundo
- Chunks 16x16x64; altura por fbm 2D; biomas por temperatura/umidade
  (planície, floresta, deserto, neve); cavernas por noise 3D; minérios;
  água no nível 27; árvores/cactos/flores.

## Performance (2 GB RAM)
- Uint8Array por chunk (16 KB); dispose de geometria ao descarregar;
  dados mantidos (16 KB/chunk permite mundo editado grande); orçamento de
  1 mesh + 2 gen por frame; render distance 2/3/4/5; pixelRatio limitado.
