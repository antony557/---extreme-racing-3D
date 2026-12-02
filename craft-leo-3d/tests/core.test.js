/* Testes de lógica do Craft Leo 3D — rodam em Node puro. */
global.window = {};
require('../src/core.js');
var CORE = window.CORE;
var B = CORE.B;
var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok  - ' + name); }
  catch (e) { fail++; console.log('FALHOU - ' + name + ': ' + e.message); }
}
function assert(c, msg) { if (!c) throw new Error(msg || 'assert'); }

t('block table consistente', function () {
  assert(CORE.BLOCKS.length === 25, '25 blocos');
  assert(CORE.BLOCKS[B.AIR].solid === false, 'ar não sólido');
  assert(CORE.BLOCKS[B.WATER].liquid === true, 'água é líquido');
  assert(CORE.BLOCKS[B.FLOWER_R].cross === true, 'flor é cross');
  CORE.BLOCKS.forEach(function (d, i) { assert(d.tiles && d.tiles.length === 3, 'tiles de ' + i); });
});

t('geração: chunk tem chão sólido e rocha-mãe', function () {
  var w = new CORE.World(12345);
  var c = w.genChunk(0, 0);
  assert(c.data instanceof Uint8Array, 'data Uint8Array');
  var foundGround = false;
  for (var x = 0; x < 16; x++) for (var z = 0; z < 16; z++) {
    assert(c.data[(x * 16 + z) * 64 + 0] === B.BEDROCK, 'bedrock em y=0');
    var sy = w.surfaceY(x, z);
    if (sy > CORE.SEA) foundGround = true;
    for (var y = 1; y <= sy; y++) {
      var id = c.data[(x * 16 + z) * 64 + y];
      if (id !== B.AIR) { assert(CORE.BLOCKS[id].solid || id === B.WATER, 'blocos de terreno sólidos'); break; }
    }
  }
  assert(foundGround, 'existe terra acima do mar em algum lugar');
});

t('geração determinística (mesma seed = mesmo mundo)', function () {
  var w1 = new CORE.World(777), w2 = new CORE.World(777);
  var c1 = w1.genChunk(1, 1), c2 = w2.genChunk(1, 1);
  for (var i = 0; i < c1.data.length; i += 97) assert(c1.data[i] === c2.data[i], 'diff em ' + i);
});

t('getBlock/setBlock com bounds', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(5, 5);
  assert(w.getBlock(5, y, 5) !== B.AIR, 'topo não é ar');
  w.setBlock(5, y, 5, B.AIR);
  assert(w.getBlock(5, y, 5) === B.AIR, 'setBlock quebrado');
  w.setBlock(5, y, 5, B.BRICK);
  assert(w.getBlock(5, y, 5) === B.BRICK, 'setBlock colocado');
  assert(w.getBlock(5, 64, 5) === B.AIR, 'fora do topo = ar');
  assert(w.getBlock(5, -1, 5) === B.AIR, 'abaixo de 0 = ar');
});

t('edição sobrevive a regen (edits reaplicadas)', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(3, 3);
  w.setBlock(3, y, 3, B.WOOL_B);
  var w2 = new CORE.World(42);
  w2.edits.set('3,' + y + ',3', B.WOOL_B);
  var c2 = w2.genChunk(0, 0);
  assert(c2.data[(3 * 16 + 3) * 64 + y] === B.WOOL_B, 'edição reaplicada');
});

t('física: jogador cai e pousa no chão', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  var p = new CORE.Player(8.5, y + 6, 8.5);
  for (var i = 0; i < 240; i++) p.step(w, 0, 0, false, false, false, 1 / 60);
  assert(p.onGround, 'pousou');
  assert(Math.abs(p.y - (y + 1)) < 0.02, 'repouso a 1 bloco acima da superfície: y=' + p.y.toFixed(3));
});

t('física: pulo alcança ~1,25 bloco e volta ao chão', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  var p = new CORE.Player(8.5, y + 1.0, 8.5);
  var maxY = p.y, landed = false;
  p.onGround = true;
  for (var i = 0; i < 180; i++) {
    p.step(w, 0, 0, i < 3, false, false, 1 / 60);
    if (p.y > maxY) maxY = p.y;
    if (i > 10 && p.onGround) { landed = true; break; }
  }
  assert(landed, 'voltou ao chão');
  var h = maxY - (y + 1.0);
  assert(h > 1.0 && h < 1.6, 'altura de pulo ' + h.toFixed(2) + ' entre 1,0 e 1,6');
});

t('física: nunca atravessa parede sólida', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  for (var x = 11; x <= 13; x++) for (var yy = y + 1; yy <= y + 3; yy++) w.setBlock(x, yy, 8, B.STONE);
  var p = new CORE.Player(8.5, y + 1.0, 8.5);
  p.onGround = true;
  for (var i = 0; i < 300; i++) p.step(w, 1, 0, false, false, true, 1 / 60);  // corre p/ direita (+X no yaw 0)
  assert(p.x < 10.75, 'parou na parede: x=' + p.x.toFixed(2));
  assert(p.x > 9.5, 'andou em direção à parede: x=' + p.x.toFixed(2));
});

t('piso elevado: sobe degrau de 1 pulando', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  w.setBlock(10, y + 1, 8, B.STONE);
  var p = new CORE.Player(8.5, y + 1.0, 8.5);
  p.onGround = true;
  var ok = false;
  for (var i = 0; i < 300; i++) {
    p.step(w, 1, 0, p.onGround, false, false, 1 / 60);
    if (p.y > y + 1.9) { ok = true; break; }
  }
  assert(ok, 'subiu no bloco: y=' + p.y.toFixed(2));
});

t('raycast: acerta bloco à frente e devolve normal', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  w.setBlock(12, y + 3, 8, B.BRICK);
  var hit = CORE.raycast(w, 8.5, y + 3.5, 8.5, 1, 0, 0, 8);
  assert(hit, 'atingiu');
  assert(hit.x === 12 && hit.y === y + 3 && hit.z === 8, 'bloco certo');
  assert(hit.fx === -1, 'normal -X');
  var miss = CORE.raycast(w, 8.5, y + 3.5, 8.5, 0, 1, 0, 8);
  if (miss) assert(miss.y >= 0, 'para cima só bate topo');
});

t('raycast ignora água', function () {
  var w = new CORE.World(42);
  w.genChunk(0, 0);
  var y = w.surfaceY(8, 8);
  var hit = CORE.raycast(w, 8.5, CORE.CY + 5, 8.5, 0, -1, 0, CORE.CY + 6);
  assert(hit, 'atravessa água até o chão');
  assert(hit.id !== B.WATER, 'não para na água');
});

t('save/load round-trip', function () {
  var w = new CORE.World(9);
  w.genChunk(0, 0);
  var y = w.surfaceY(2, 2);
  w.setBlock(2, y, 2, B.GLASS);
  var p = new CORE.Player(2.5, y + 1, 2.5);
  p.yaw = 1.2;
  var store = {};
  var fake = { setItem: function (k, v) { store[k] = v; }, getItem: function (k) { return store[k] || null; } };
  assert(CORE.saveWorld(w, p, 3, fake), 'salvou');
  var s = CORE.loadWorld(fake);
  assert(s && s.seed === 9, 'seed');
  assert(s.px === 2.5 && s.yaw === 1.2 && s.sel === 3, 'posição/rotação/slot');
  var has = false;
  for (var i = 0; i < s.edits.length; i += 2) if (s.edits[i] === '2,' + y + ',2') has = true;
  assert(has, 'edição presente no save');
});

t('noise estável e em faixa', function () {
  var w = new CORE.World(5);
  for (var i = 0; i < 200; i++) {
    var v = w.heightAt(i * 3.7, i * 1.3);
    assert(v >= 2 && v <= 54, 'altura ' + v + ' fora da faixa');
  }
});

t('superfície nunca acima do limite de altura', function () {
  var w = new CORE.World(2024);
  for (var x = -40; x < 40; x += 7) for (var z = -40; z < 40; z += 7) {
    var h = w.heightAt(x, z);
    assert(h < 64, 'altura < 64');
  }
});

console.log('\n' + pass + ' passaram, ' + fail + ' falharam');
process.exit(fail ? 1 : 0);
