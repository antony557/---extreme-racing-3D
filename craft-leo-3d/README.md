# Craft Leo 3D — Voxel Sandbox

Sandbox voxel 3D original em um único `index.html` (725 KB, zero assets
externos, funciona offline). Homenagem ao gênero criado por Minecraft —
todas as texturas são desenhadas proceduralmente em canvas e todos os
sons são sintetizados em Web Audio. Nenhum arquivo da Mojang é usado.

## Como jogar

Abra `index.html` em qualquer navegador (Android, iOS, PC).

**Toque (celular)**
- Joystick virtual (canto inferior esquerdo): mover — empurre até o topo para correr
- Arrastar no resto da tela: olhar
- **Toque curto**: colocar o bloco selecionado
- **Segurar** (~0,3 s): quebrar o bloco mirado
- **PULAR** (direita), **VOAR** (alterna voo criativo; ▼ desce)
- Hotbar na base: 9 blocos para construir

**Teclado/mouse (PC)**
- WASD mover, Ctrl correr, Espaço pular, F voar (Shift desce voando)
- Mouse olha (clique trava o cursor), clique esquerdo quebra, direito coloca
- 1–9 ou roda do mouse: hotbar · Esc: pausa

## O mundo
- Terreno infinito gerado por seed: planícies, florestas, desertos com
  cactos, montanhas de neve, lagos, praias
- Cavernas subterrâneas com carvão, ferro, ouro e diamante
- Árvores, flores, grama alta
- Água com nado e névoa subaquática
- Suas edições são salvas automaticamente (localStorage) — "Continuar" no menu

## Pesquisa aplicada (Minecraft Wiki / Blockbench Style Guide)
- Bloco = 1 m³ · textura de face = 16×16 px (1 texel = 6,25 cm)
- Jogador 0,6×1,8 m, olhos a 1,62 m · alcance de 5 blocos
- Pulo ≈ 1,25 bloco (medido: 1,28) · passo automático ≤ 0,6
- Controles no padrão Bedrock/PE (joystick + tap/hold + hotbar)

## Performance (testado com 2 GB RAM como alvo)
- Chunks 16×16×64 em Uint8Array (16 KB); mesh com culling de faces +
  oclusão de ambiente por vértice; 1 draw call por chunk (opaquo) + água
- Streaming com orçamento por frame; geometria descartada ao se afastar
- Qualidades Curta/Média/Longa/Ultra + redução automática se FPS < 26
- `navigator.deviceMemory ≤ 2` inicia em qualidade baixa

## Estrutura
```
index.html        jogo completo autocontido (node build.js gera)
src/core.js       lógica pura: noise, chunks, física AABB, raycast (testável)
src/render.js     atlas 16×16 procedural, meshing + AO, céu, nuvens, água
src/ui.js         joystick, tap/hold, hotbar, menus, teclado
src/audio.js      SFX + música sintetizados
src/main.js       loop 1/60, streaming de chunks, save
tests/            14 testes de lógica (node tests/core.test.js)
```

## Desenvolvimento
```bash
node tests/core.test.js   # 14/14 testes de lógica
node build.js             # regenera index.html
```
