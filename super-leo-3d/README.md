# Super Leo 3D — Aventura no Reino dos Cristais

Plataforma 3D completa para navegador (desktop e Android), feita como **homenagem original**
aos clássicos de plataforma. Nenhum asset de terceiros: personagens, músicas, sons, modelos
e texturas são 100% gerados por código. Engine de renderização: three.js r160 (MIT), embutida.

## Como jogar

**Opção 1 — arquivo único (recomendado):** abra `index.html` em qualquer navegador moderno
(Chrome/Edge/Firefox/Safari). Funciona offline; não requer servidor nem instalação.

**Opção 2 — servir localmente:**
```bash
python3 -m http.server 8080
# http://localhost:8080
```

### Android
Abra o arquivo no Chrome do celular. Controles: joystick virtual à esquerda,
JUMP/RUN/ATK à direita (multitouch, transparência ajustável nas Configurações).
Aparelhos com pouca RAM iniciam automaticamente em qualidade baixa, com
redução adaptativa de resolução durante o jogo.

### Teclado (desktop)
| Ação | Tecla |
|---|---|
| Mover | Setas ou WASD |
| Pular | Espaço / Z |
| Correr | Shift / X |
| Atacar (com Flor) | F / C |
| Entrar em cano | S / ↓ sobre o cano |
| Pausa | Esc |

## Conteúdo

- **5 mundos × 4 fases = 20 níveis** com geração determinística por semente:
  Reino Verde, Dunas de Areia, Cavernas de Cristal, Picos Gelados, Fortaleza Final.
- **Chefe no fim de cada mundo**, com barra de vida, telegrafia de ataques,
  fase 2 (mais rápido + reforços) e janela de vulnerabilidade (vertigem).
- **Inimigos:** patrulheiro, blindado (resistente), voador, perseguidor, cuspidor.
- **Blocos:** surpresa `?`, quebráveis (com Leo grande), escondidos; moedas,
  moedas de bloco, checkpoints, canos teletransportadores, plataformas móveis.
- **Power-ups:** Cogumelo (cresce/resiste), Flor de Energia (bolas de fogo),
  Estrela (invulnerabilidade temporária), Bônus de Velocidade.
- **Física:** gravidade consistente, aceleração/desaceleração, controle aéreo,
  altura de salto variável, coyote time, jump buffer, gelo escorregadio,
  plataformas móveis que carregam o jogador.
- **Áudio:** síntese via Web Audio — 23 efeitos + trilha sequenciada original
  por bioma (e tema de chefe). Sem arquivos de áudio.
- **Progresso:** save automático em `localStorage` (fases desbloqueadas,
  recordes, vidas, configurações).

## Performance

- Qualidades **Baixa / Média / Alta / Ultra** (pixels, sombras, decoração, partículas).
- `InstancedMesh` para terreno e decoração repetida; caches globais de
  geometria/material; descarte de recursos da fase anterior ao trocar de fase.
- Redução adaptativa de resolução e downgrade automático quando o FPS cai.
- Materiais PBR (metal/roughness) exceto no modo Baixa (Lambert).

## Estrutura do projeto

```
index.html          ← jogo final autocontido (gerado)
build.js            ← montador (embutida three.js + módulos)
src/
  core.js           ← lógica pura: fases, física, IA, chefes (sem DOM/THREE)
  render.js         ← cena Three.js, biomas, personagens, câmera, partículas
  audio.js          ← síntese de efeitos e trilhas (Web Audio)
  ui.js             ← menus, HUD, telas, controles touch/teclado, save
  main.js           ← máquina de estados, loop de passo fixo, progressão
  style.css         ← identidade visual da interface
tests/core.test.js  ← 129 testes unitários da lógica
vendor/three.module.min.js
```

## Desenvolvimento e testes

```bash
node build.js            # gera index.html + build-check/ (JS extraído)
node tests/core.test.js  # 129 asserções da lógica pura
node --check build-check/script_*.js
```

O jogo também foi validado com navegador headless (Puppeteer/Chrome):
inicialização, menu, 20/20 fases, colisões, pulo, dano/respawn, checkpoint,
blocos `?`, power-ups, stomp, chefe final, pausa e progressão — sem erros
de página. Veja `screenshots/` para capturas reais.
