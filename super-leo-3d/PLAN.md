# SUPER LEO 3D — Plano de Engenharia (padrão AAA)

## Visão
Homenagem ORIGINAL à jogabilidade clássica de plataforma em 3D (estilo "3D Land"):
corredor com profundidade visual, câmera em 3ª pessoa lateral, personagem original
("Leo"), 5 mundos com biomas distintos, chefes, power-ups e controles mobile.

Nenhum asset proprietário: toda a geometria é construída por código (primitivas),
todo o áudio é sintetizado em tempo real (Web Audio API), toda a arte é procedural.

## Identidade
- Jogo: **Super Leo 3D — Aventura no Reino dos Cristais**
- Herói: **Leo** (boné, macacão, luvas, botas — 100% original)
- Direção de arte: colorida, vibrante, cinematográfica; céu dinâmico, névoa por bioma.

## Pilha
- HTML5 + CSS3 + JS (ES2020), Three.js r160 (embutido no HTML final), WebGL.
- Um único arquivo `index.html` autocontido (funciona offline, sem instalação).
- Física própria (AABB + tile grid) — determinística e testável em Node.

## Arquitetura (código-fonte em `src/`, build gera `index.html`)
```
src/
  core.js     → lógica pura, sem DOM/three: tiles, geração de fases (chunks + RNG
                determinística), física AABB, entidades (IA), power-ups, colisões.
                Testável em Node.
  render.js   → cena Three.js, malhas do Leo e inimigos (procedurais), câmera,
                biomas visuais, partículas, ciclo de vida dos recursos (dispose).
  audio.js    → sintetizador de SFX + sequenciador musical por bioma.
  ui.js       → menus, HUD, controles touch (joystick + botões multitouch),
                teclado, salvamento (localStorage).
  main.js     → loop de jogo, máquina de estados, integração core↔render↔ui↔audio.
  style.css   → identidade visual da UI.
build.js      → monta o index.html embutindo three.module.min.js (transformado
                para expor window.THREE) + os módulos acima.
tests/core.test.js → testes de geração, física, IA e regras de jogo.
```

## Física (regras de ouro)
- Passo fixo 1/60 s com acumulador (determinismo).
- Resolução por eixo (X depois Y) contra o grid de tiles — sem atravessar chão/paredes.
- Altura de salto variável (corte do pulo ao soltar o botão), coyote time, jump buffer.
- Controle aéreo parcial; atrito por bioma (gelo escorrega).
- Plataformas móveis transportam o jogador (delta aplicado).

## Conteúdo
- 5 mundos × 4 fases (3 etapas + castelo/chefe) = **20 fases**.
- Fases geradas por biblioteca de "chunks" (segmentos desenhados à mão) costurados
  com RNG determinística por id de fase → variedade real, sem repetição de cenário.
- Biomas: Reino Verde, Deserto, Subterrâneo, Gelo, Castelo Final.
- Inimigos: patrulha (Casco), voador (Zumbido), perseguidor (Mordelão),
  arremessador (Cuspidor), chefes por mundo + chefe final com fases.
- Power-ups: Cogumelo (cresce/resiste), Flor de Energia (bola de fogo),
  Estrela (invulnerabilidade), Trena do Vento (velocidade).
- Blocos: comum, surpresa (?), quebrável, oculto; moedas, canos de transporte,
  plataformas móveis, checkpoints.

## Performance (alvo: Android 2 GB RAM)
- Presets Low/Medium/High/Ultra + **auto-ajuste de resolução** por FPS.
- Sombras apenas da luz direcional, com frustum acompanhando o jogador.
- InstancedMesh para decoração e moedas; névoa + far plane curto; culling nativo.
- Descarte (dispose) de geometrias/materiais/texturas ao trocar de fase.
- Partículas em pool; zero alocação por frame nos caminhos quentes.

## Riscos técnicos e mitigações
| Risco | Mitigação |
|---|---|
| Shader custom quebrado trava o jogo | Sem injeção de shader; vento via animação de objetos |
| CDN indisponível | three.js embutido no HTML (offline) |
| Travamentos por atravessamento | Física por eixo + testes unitários em Node |
| Memória em fases longas | Decor por chunk com dispose; texturas = cores de vértice |
| Multitouch inconsistente | Pointer Events com captura por id de ponteiro |

## Qualidade (Fases 5–6)
- `node --check` em todos os fontes.
- Testes unitários do core (geração determinística, física, IA, regras).
- Smoke test headless com navegador real, quando disponível.
- Revisão simulada por 5 especialistas + correções.
