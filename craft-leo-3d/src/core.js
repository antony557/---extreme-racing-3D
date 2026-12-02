/* Craft Leo 3D — core.js
 * Lógica pura (sem DOM/THREE): noise seeded, chunks voxel, física AABB,
 * raycast DDA, palette de blocos, save. Executa em Node e no navegador.
 */
(function () {
'use strict';

var CH = 16, CY = 64;          // tamanho do chunk (x,z) e altura do mundo
var SEA = 27;                  // nível do mar

// ---------------------------------------------------------------- blocos
// tiles: [top, bottom, side] índices no atlas 8x8
var BLOCKS = [
  { name: 'ar',       solid: false, opaque: false, cross: false, tiles: [0, 0, 0] },
  { name: 'grama',    solid: true,  opaque: true,  cross: false, tiles: [1, 2, 3] },
  { name: 'terra',    solid: true,  opaque: true,  cross: false, tiles: [2, 2, 2] },
  { name: 'pedra',    solid: true,  opaque: true,  cross: false, tiles: [4, 4, 4] },
  { name: 'pedregulho', solid: true, opaque: true, cross: false, tiles: [5, 5, 5] },
  { name: 'areia',    solid: true,  opaque: true,  cross: false, tiles: [6, 6, 6] },
  { name: 'agua',     solid: false, opaque: false, cross: false, tiles: [7, 7, 7], liquid: true },
  { name: 'tronco',   solid: true,  opaque: true,  cross: false, tiles: [9, 9, 8] },
  { name: 'folhas',   solid: true,  opaque: false, cross: false, tiles: [10, 10, 10], leaves: true },
  { name: 'tábuas',   solid: true,  opaque: true,  cross: false, tiles: [11, 11, 11] },
  { name: 'vidro',    solid: true,  opaque: false, cross: false, tiles: [12, 12, 12], glass: true },
  { name: 'tijolos',  solid: true,  opaque: true,  cross: false, tiles: [13, 13, 13] },
  { name: 'carvão',   solid: true,  opaque: true,  cross: false, tiles: [14, 14, 14] },
  { name: 'ferro',    solid: true,  opaque: true,  cross: false, tiles: [15, 15, 15] },
  { name: 'ouro',     solid: true,  opaque: true,  cross: false, tiles: [16, 16, 16] },
  { name: 'diamante', solid: true,  opaque: true,  cross: false, tiles: [17, 17, 17] },
  { name: 'neve',     solid: true,  opaque: true,  cross: false, tiles: [18, 2, 19] },
  { name: 'rocha-mãe', solid: true, opaque: true,  cross: false, tiles: [20, 20, 20] },
  { name: 'cacto',    solid: true,  opaque: false, cross: false, tiles: [22, 22, 21] },
  { name: 'flor vermelha', solid: false, opaque: false, cross: true, tiles: [23, 23, 23] },
  { name: 'flor amarela',  solid: false, opaque: false, cross: true, tiles: [24, 24, 24] },
  { name: 'grama alta',    solid: false, opaque: false, cross: true, tiles: [25, 25, 25] },
  { name: 'lã branca',     solid: true,  opaque: true,  cross: false, tiles: [26, 26, 26] },
  { name: 'lã vermelha',   solid: true,  opaque: true,  cross: false, tiles: [27, 27, 27] },
  { name: 'lã azul',       solid: true,  opaque: true,  cross: false, tiles: [28, 28, 28] }
];
var B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, SAND: 5, WATER: 6,
  LOG: 7, LEAVES: 8, PLANKS: 9, GLASS: 10, BRICK: 11, COAL: 12, IRON: 13,
  GOLD: 14, DIAMOND: 15, SNOW: 16, BEDROCK: 17, CACTUS: 18, FLOWER_R: 19,
  FLOWER_Y: 20, TALLGRASS: 21, WOOL_W: 22, WOOL_R: 23, WOOL_B: 24
};
// blocos da hotbar (criativo — paleta fixa)
var HOTBAR = [B.GRASS, B.DIRT, B.STONE, B.COBBLE, B.PLANKS, B.LOG, B.GLASS, B.BRICK, B.WOOL_R];

function isSolid(id) { return BLOCKS[id].solid; }
function isOpaque(id) { return BLOCKS[id].opaque; }
function isLiquid(id) { return !!BLOCKS[id].liquid; }
function isCross(id) { return BLOCKS[id].cross; }

// ---------------------------------------------------------------- noise
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(seed, x, y) {
  var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function hash3(seed, x, y, z) {
  var h = Math.imul(x, 374761393) + Math.imul(y, 2246822519) + Math.imul(z, 668265263) + Math.imul(seed | 0, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function vnoise2(seed, x, y) {
  var xi = Math.floor(x), yi = Math.floor(y);
  var xf = x - xi, yf = y - yi;
  var u = smooth(xf), v = smooth(yf);
  var a = hash2(seed, xi, yi), b = hash2(seed, xi + 1, yi);
  var c = hash2(seed, xi, yi + 1), d = hash2(seed, xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(seed, x, y, oct) {
  var sum = 0, amp = 1, freq = 1, norm = 0;
  for (var i = 0; i < oct; i++) {
    sum += vnoise2(seed + i * 101, x * freq, y * freq) * amp;
    norm += amp; amp *= 0.5; freq *= 2;
  }
  return sum / norm;
}
function vnoise3(seed, x, y, z) {
  var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  var xf = x - xi, yf = y - yi, zf = z - zi;
  var u = smooth(xf), v = smooth(yf), w = smooth(zf);
  var c000 = hash3(seed, xi, yi, zi),     c100 = hash3(seed, xi + 1, yi, zi);
  var c010 = hash3(seed, xi, yi + 1, zi), c110 = hash3(seed, xi + 1, yi + 1, zi);
  var c001 = hash3(seed, xi, yi, zi + 1), c101 = hash3(seed, xi + 1, yi, zi + 1);
  var c011 = hash3(seed, xi, yi + 1, zi + 1), c111 = hash3(seed, xi + 1, yi + 1, zi + 1);
  var x00 = c000 + (c100 - c000) * u, x10 = c010 + (c110 - c010) * u;
  var x01 = c001 + (c101 - c001) * u, x11 = c011 + (c111 - c011) * u;
  var y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

// ---------------------------------------------------------------- mundo
function World(seed) {
  this.seed = seed | 0;
  this.chunks = new Map();     // "cx,cz" -> { data: Uint8Array, meshed }
  this.edits = new Map();      // "x,y,z" -> id (sobrevive a descarregar chunk)
  this.dirty = new Set();      // chunks a re-meshar
}
World.prototype.key = function (cx, cz) { return cx + ',' + cz; };

World.prototype.heightAt = function (x, z) {
  var base = fbm2(this.seed, x * 0.012, z * 0.012, 4);
  var detail = fbm2(this.seed + 777, x * 0.05, z * 0.05, 2);
  var mount = fbm2(this.seed + 333, x * 0.004, z * 0.004, 3);
  var h = 24 + base * 14 + detail * 4;
  if (mount > 0.62) h += (mount - 0.62) * 90;      // montanhas ocasionais
  return Math.max(2, Math.min(CY - 10, Math.floor(h)));
};
World.prototype.biomeAt = function (x, z) {
  var t = fbm2(this.seed + 555, x * 0.006, z * 0.006, 2);   // temperatura
  var m = fbm2(this.seed + 888, x * 0.007, z * 0.007, 2);   // umidade
  if (t > 0.585 && m < 0.48) return 'desert';
  if (t < 0.375) return 'snow';
  if (m > 0.54) return 'forest';
  return 'plains';
};

World.prototype.genChunk = function (cx, cz) {
  var k = this.key(cx, cz);
  if (this.chunks.has(k)) return this.chunks.get(k);
  var data = new Uint8Array(CH * CY * CH);
  var idx = function (x, y, z) { return (x * CH + z) * CY + y; };
  var x0 = cx * CH, z0 = cz * CH;
  for (var lx = 0; lx < CH; lx++) {
    for (var lz = 0; lz < CH; lz++) {
      var wx = x0 + lx, wz = z0 + lz;
      var h = this.heightAt(wx, wz);
      var biome = this.biomeAt(wx, wz);
      for (var y = 0; y <= Math.max(h, SEA); y++) {
        var id = B.AIR;
        if (y === 0) id = B.BEDROCK;
        else if (y <= h) {
          if (y < h - 3) {
            id = B.STONE;
            // minérios por hash determinístico
            var r = hash3(this.seed + 42, wx, y, wz);
            if (y < 14 && r < 0.004) id = B.DIAMOND;
            else if (y < 24 && r < 0.010) id = B.GOLD;
            else if (r < 0.020) id = B.IRON;
            else if (r < 0.045) id = B.COAL;
            // cavernas (noise 3D)
            var cave = vnoise3(this.seed + 99, wx * 0.08, y * 0.10, wz * 0.08);
            var cave2 = vnoise3(this.seed + 123, wx * 0.05, y * 0.07, wz * 0.05);
            if (y > 2 && y < h - 2 && cave > 0.72 && cave2 > 0.52) id = B.AIR;
          } else if (y < h) {
            id = (biome === 'desert') ? B.SAND : B.DIRT;
          } else { // topo
            if (h < SEA + 2) id = B.SAND;
            else if (biome === 'desert') id = B.SAND;
            else if (biome === 'snow') id = B.SNOW;
            else id = B.GRASS;
          }
        } else if (y <= SEA) id = B.WATER;
        if (id !== B.AIR) data[idx(lx, y, lz)] = id;
      }
      // vegetação (determinística por coluna)
      var top = data[idx(lx, h, lz)];
      if (h > SEA && top !== B.AIR) {
        var vr = hash2(this.seed + 2024, wx, wz);
        if (top === B.GRASS) {
          var treeP = (biome === 'forest') ? 0.035 : 0.006;
          if (vr < treeP && lx >= 2 && lx <= 13 && lz >= 2 && lz <= 13) {
            var th = 4 + ((vr * 1000) | 0) % 2;
            for (var ty = 1; ty <= th; ty++) data[idx(lx, h + ty, lz)] = B.LOG;
            for (var ox = -2; ox <= 2; ox++) for (var oz = -2; oz <= 2; oz++) {
              for (var oy = th - 1; oy <= th + 1; oy++) {
                var dd = Math.abs(ox) + Math.abs(oz) + Math.abs(oy - th);
                if (dd <= 3 && !(ox === 0 && oz === 0 && oy <= th)) {
                  var ii = idx(lx + ox, h + oy, lz + oz);
                  if (ii >= 0 && ii < data.length && data[ii] === B.AIR) data[ii] = B.LEAVES;
                }
              }
            }
            data[idx(lx, h + th + 2, lz)] = B.LEAVES;
          } else if (vr > 0.90) data[idx(lx, h + 1, lz)] = B.TALLGRASS;
          else if (vr > 0.875) data[idx(lx, h + 1, lz)] = (vr > 0.895) ? B.FLOWER_Y : B.FLOWER_R;
        } else if (top === B.SAND && h > SEA + 1 && vr < 0.006) {
          var ch2 = 2 + ((vr * 700) | 0) % 2;
          for (var cy = 1; cy <= ch2; cy++) data[idx(lx, h + cy, lz)] = B.CACTUS;
        }
      }
    }
  }
  // aplica edições salvas deste chunk
  var prefix = cx * CH, prefixZ = cz * CH;
  for (var ek of this.edits) {
    var parts = ek[0].split(',');
    var ex = +parts[0], ey = +parts[1], ez = +parts[2];
    if (ex >= prefix && ex < prefix + CH && ez >= prefixZ && ez < prefixZ + CH) {
      var ly = ey;
      if (ly >= 0 && ly < CY) {
        var idE = ek[1];
        if (idE === B.AIR) data[idx(ex - prefix, ly, ez - prefixZ)] = 0;
        else data[idx(ex - prefix, ly, ez - prefixZ)] = idE;
      }
    }
  }
  var chunk = { cx: cx, cz: cz, data: data, meshed: false };
  this.chunks.set(k, chunk);
  return chunk;
};

World.prototype.getChunk = function (cx, cz) { return this.chunks.get(this.key(cx, cz)); };

World.prototype.getBlock = function (x, y, z) {
  if (y < 0 || y >= CY) return B.AIR;
  var cx = Math.floor(x / CH), cz = Math.floor(z / CH);
  var c = this.chunks.get(this.key(cx, cz));
  if (!c) return B.AIR;
  return c.data[((x - cx * CH) * CH + (z - cz * CH)) * CY + y];
};

World.prototype.setBlock = function (x, y, z, id) {
  if (y < 0 || y >= CY) return false;
  var cx = Math.floor(x / CH), cz = Math.floor(z / CH);
  var c = this.chunks.get(this.key(cx, cz));
  if (!c) return false;
  c.data[((x - cx * CH) * CH + (z - cz * CH)) * CY + y] = id;
  this.edits.set(x + ',' + y + ',' + z, id);
  this.dirty.add(this.key(cx, cz));
  if (x % CH === 0) this.dirty.add(this.key(cx - 1, cz));
  if (x % CH === CH - 1) this.dirty.add(this.key(cx + 1, cz));
  if (z % CH === 0) this.dirty.add(this.key(cx, cz - 1));
  if (z % CH === CH - 1) this.dirty.add(this.key(cx, cz + 1));
  return true;
};

World.prototype.surfaceY = function (x, z) {
  for (var y = CY - 1; y > 0; y--) {
    var id = this.getBlock(x, y, z);
    if (id !== B.AIR && !isCross(id) && id !== B.WATER) return y;
  }
  return SEA;
};

// ---------------------------------------------------------------- física
var GRAV = 28, JUMP_V = 8.4, WALK = 4.3, SPRINT = 5.8, FLY = 9;
var PW = 0.3;   // meia-largura do jogador (0,6 total)

function Player(x, y, z) {
  this.x = x; this.y = y; this.z = z;
  this.vx = 0; this.vy = 0; this.vz = 0;
  this.yaw = 0; this.pitch = 0;
  this.onGround = false; this.flying = false; this.inWater = false;
  this.stepDist = 0;
}
Player.prototype.eyeY = function () { return this.y + 1.62; };

function collides(world, x, y, z) {
  // AABB do jogador em (x,y,z): [x-PW, x+PW] x [y, y+1.8] x [z-PW, z+PW]
  var x0 = Math.floor(x - PW), x1 = Math.floor(x + PW);
  var y0 = Math.floor(y), y1 = Math.floor(y + 1.79);
  var z0 = Math.floor(z - PW), z1 = Math.floor(z + PW);
  for (var bx = x0; bx <= x1; bx++)
    for (var by = y0; by <= y1; by++)
      for (var bz = z0; bz <= z1; bz++)
        if (isSolid(world.getBlock(bx, by, bz))) return true;
  return false;
}

// movimento com resolução eixo-a-eixo (nunca atravessa blocos)
Player.prototype.step = function (world, moveX, moveZ, jump, down, sprint, dt) {
  var p = this;
  var headBlock = world.getBlock(Math.floor(p.x), Math.floor(p.y + 1.4), Math.floor(p.z));
  var feetBlock = world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  p.inWater = isLiquid(feetBlock) || isLiquid(headBlock);

  var speed = p.flying ? FLY : (sprint ? SPRINT : WALK);
  if (p.inWater && !p.flying) speed *= 0.55;

  var len = Math.hypot(moveX, moveZ);
  var wx = 0, wz = 0;
  if (len > 0.001) {
    var nx = moveX / Math.max(1, len), nz = moveZ / Math.max(1, len);
    // direção da câmera (yaw: 0 = -Z frente); right·mx + back·mz
    var sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    wx = (cy * nx + sy * nz) * speed;
    wz = (-sy * nx + cy * nz) * speed;
  }

  var accel = p.onGround || p.flying ? 14 : 6;
  p.vx += (wx - p.vx) * Math.min(1, accel * dt);
  p.vz += (wz - p.vz) * Math.min(1, accel * dt);

  if (p.flying) {
    var target = 0;
    if (jump) target = FLY * 0.8;
    else if (down) target = -FLY * 0.8;
    p.vy += (target - p.vy) * Math.min(1, 10 * dt);
  } else if (p.inWater) {
    p.vy -= GRAV * 0.35 * dt;
    if (jump) p.vy = 4.0;
    p.vy = Math.max(p.vy, -3.2);
  } else {
    p.vy -= GRAV * dt;
    if (jump && p.onGround) { p.vy = JUMP_V; p.onGround = false; }
    p.vy = Math.max(p.vy, -40);
  }

  // integra eixo a eixo
  var nx2 = p.x + p.vx * dt;
  if (!collides(world, nx2, p.y, p.z)) p.x = nx2; else p.vx = 0;
  var nz2 = p.z + p.vz * dt;
  if (!collides(world, p.x, p.y, nz2)) p.z = nz2; else p.vz = 0;
  var ny2 = p.y + p.vy * dt;
  if (!collides(world, p.x, ny2, p.z)) {
    p.y = ny2;
    p.onGround = false;
  } else {
    if (p.vy < 0) p.onGround = true;
    p.vy = 0;
  }
  // sobe degrau de até 0,6 automaticamente (padrão MC)
  if (p.onGround && (Math.abs(p.vx) > 0.1 || Math.abs(p.vz) > 0.1)) {
    var sx = p.x + p.vx * dt * 4, sz = p.z + p.vz * dt * 4;
    if (collides(world, sx, p.y, sz) && !collides(world, sx, p.y + 0.55, sz) && !collides(world, p.x, p.y + 0.55, p.z)) {
      if (!collides(world, sx, p.y + 0.55, sz)) { p.y += 0.55; p.x = sx; p.z = sz; }
    }
  }
  if (p.y < -10) { p.y = CY; p.vy = 0; }   // caiu do mundo

  if (p.onGround) p.stepDist += Math.hypot(p.vx, p.vz) * dt;
};

// ---------------------------------------------------------------- raycast
// DDA voxel: retorna {x,y,z,fx,fy,fz,id} do bloco atingido ou null
function raycast(world, ox, oy, oz, dx, dy, dz, maxDist) {
  var x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  var stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  var tDeltaX = Math.abs(1 / (dx || 1e-9));
  var tDeltaY = Math.abs(1 / (dy || 1e-9));
  var tDeltaZ = Math.abs(1 / (dz || 1e-9));
  var tMaxX = tDeltaX * (dx > 0 ? (x + 1 - ox) : (ox - x));
  var tMaxY = tDeltaY * (dy > 0 ? (y + 1 - oy) : (oy - y));
  var tMaxZ = tDeltaZ * (dz > 0 ? (z + 1 - oz) : (oz - z));
  var fx = 0, fy = 0, fz = 0;
  for (var i = 0; i < 128; i++) {
    var id = world.getBlock(x, y, z);
    if (id !== B.AIR && id !== B.WATER) {
      return { x: x, y: y, z: z, fx: fx, fy: fy, fz: fz, id: id };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      if (tMaxX > maxDist) return null;
      x += stepX; tMaxX += tDeltaX; fx = -stepX; fy = 0; fz = 0;
    } else if (tMaxY < tMaxZ) {
      if (tMaxY > maxDist) return null;
      y += stepY; tMaxY += tDeltaY; fx = 0; fy = -stepY; fz = 0;
    } else {
      if (tMaxZ > maxDist) return null;
      z += stepZ; tMaxZ += tDeltaZ; fx = 0; fy = 0; fz = -stepZ;
    }
  }
  return null;
}

// ---------------------------------------------------------------- save
function saveWorld(world, player, hotbarSel, storage) {
  var edits = [];
  world.edits.forEach(function (v, k) { edits.push(k, v); });
  var obj = {
    v: 1, seed: world.seed,
    px: +player.x.toFixed(2), py: +player.y.toFixed(2), pz: +player.z.toFixed(2),
    yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3),
    fly: player.flying ? 1 : 0, sel: hotbarSel | 0, edits: edits
  };
  try { storage.setItem('craftleo_save', JSON.stringify(obj)); return true; }
  catch (e) { return false; }
}
function loadWorld(storage) {
  try {
    var s = storage.getItem('craftleo_save');
    if (!s) return null;
    return JSON.parse(s);
  } catch (e) { return null; }
}

(typeof window !== 'undefined' ? window : globalThis).CORE = {
  CH: CH, CY: CY, SEA: SEA, B: B, BLOCKS: BLOCKS, HOTBAR: HOTBAR,
  isSolid: isSolid, isOpaque: isOpaque, isLiquid: isLiquid, isCross: isCross,
  World: World, Player: Player, raycast: raycast,
  saveWorld: saveWorld, loadWorld: loadWorld, mulberry32: mulberry32
};
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof window !== 'undefined' ? window : globalThis).CORE;
})();
