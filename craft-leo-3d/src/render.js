/* Craft Leo 3D — render.js — Three.js: atlas 16x16 procedural, meshing por
 * chunk com culling de faces + AO por vértice, água, céu, nuvens, highlight. */
(function () {
'use strict';
var THREE = window.THREE, CORE = window.CORE;
var B = CORE.B, CH = CORE.CH, CY = CORE.CY;

var renderer, scene, camera, atlasTex, matSolid, matWater;
var chunkMeshes = new Map();   // "cx,cz" -> {solid, water}
var highlight, clouds, sunLight, hemi;
var rootGroup;
var atlasCanvas = null;

// ------------------------------------------------------------------ atlas
var AW = 128, AH = 64, TS = 16;   // 8x4 tiles de 16px

function tileRect(t) {
  var c = t % 8, r = (t / 8) | 0;
  return { x: c * TS, y: r * TS };
}

function drawAtlas() {
  var cv = document.createElement('canvas');
  cv.width = AW; cv.height = AH;
  var g = cv.getContext('2d');
  function tile(t, fn) {
    var r = tileRect(t);
    var rnd = CORE.mulberry32(1000 + t * 7919);
    fn(function (x, y, col) {
      g.fillStyle = col; g.fillRect(r.x + x, r.y + y, 1, 1);
    }, rnd);
  }
  function noise(px, rnd, base, vary) {
    for (var y = 0; y < TS; y++) for (var x = 0; x < TS; x++) {
      var v = (rnd() - 0.5) * vary;
      px(x, y, 'rgb(' + Math.max(0, Math.min(255, base[0] + v | 0)) + ',' +
        Math.max(0, Math.min(255, base[1] + v | 0)) + ',' +
        Math.max(0, Math.min(255, base[2] + v | 0)) + ')');
    }
  }
  function speckle(px, rnd, colors, chance) {
    for (var y = 0; y < TS; y++) for (var x = 0; x < TS; x++) {
      if (rnd() < chance) px(x, y, colors[(rnd() * colors.length) | 0]);
    }
  }
  tile(1, function (px, rnd) { noise(px, rnd, [96, 168, 62], 36); });          // grama topo
  tile(2, function (px, rnd) { noise(px, rnd, [134, 96, 67], 30); });          // terra
  tile(3, function (px, rnd) {                                                 // grama lado
    noise(px, rnd, [134, 96, 67], 30);
    for (var x = 0; x < TS; x++) {
      var d = 3 + ((rnd() * 3) | 0);
      for (var y = 0; y < d; y++) px(x, y, 'rgb(' + (88 + rnd() * 24 | 0) + ',' + (150 + rnd() * 30 | 0) + ',' + (54 + rnd() * 20 | 0) + ')');
    }
  });
  tile(4, function (px, rnd) { noise(px, rnd, [127, 127, 130], 26); });        // pedra
  tile(5, function (px, rnd) {                                                 // pedregulho
    noise(px, rnd, [118, 118, 120], 20);
    for (var i = 0; i < 26; i++) {
      var x = (rnd() * TS) | 0, y = (rnd() * TS) | 0, s = 2 + (rnd() * 3 | 0);
      for (var a = 0; a < s; a++) for (var b = 0; b < s; b++)
        px((x + a) % TS, (y + b) % TS, 'rgb(' + (90 + rnd() * 60 | 0) + ',' + (90 + rnd() * 60 | 0) + ',' + (92 + rnd() * 60 | 0) + ')');
    }
  });
  tile(6, function (px, rnd) { noise(px, rnd, [219, 206, 160], 22); });        // areia
  tile(7, function (px, rnd) { noise(px, rnd, [50, 108, 196], 18); });         // água
  tile(8, function (px, rnd) {                                                 // tronco lado
    noise(px, rnd, [104, 82, 50], 14);
    for (var x = 0; x < TS; x += 3) for (var y = 0; y < TS; y++) px(x, y, 'rgb(' + (78 + rnd() * 14 | 0) + ',' + (60 + rnd() * 12 | 0) + ',' + (36 + rnd() * 10 | 0) + ')');
  });
  tile(9, function (px, rnd) {                                                 // tronco topo
    noise(px, rnd, [160, 130, 84], 12);
    for (var y = 0; y < TS; y++) for (var x = 0; x < TS; x++) {
      var d = Math.hypot(x - 7.5, y - 7.5);
      if ((d | 0) % 3 === 0) px(x, y, 'rgb(' + (120 + rnd() * 20 | 0) + ',' + (94 + rnd() * 16 | 0) + ',' + (58 + rnd() * 12 | 0) + ')');
    }
  });
  tile(10, function (px, rnd) {                                                // folhas (com buracos)
    g.clearRect(tileRect(10).x, tileRect(10).y, TS, TS);
    for (var y = 0; y < TS; y++) for (var x = 0; x < TS; x++) {
      if (rnd() < 0.12) continue;
      var v = rnd() * 40;
      px(x, y, 'rgb(' + (44 + v * 0.4 | 0) + ',' + (110 + v | 0) + ',' + (38 + v * 0.5 | 0) + ')');
    }
  });
  tile(11, function (px, rnd) {                                                // tábuas
    noise(px, rnd, [176, 140, 88], 14);
    for (var y = 0; y < TS; y += 4) for (var x = 0; x < TS; x++) px(x, y, 'rgb(120,94,56)');
    for (var y2 = 2; y2 < TS; y2 += 8) px(7, y2, 'rgb(120,94,56)');
  });
  tile(12, function (px, rnd) {                                                // vidro
    var r = tileRect(12); g.clearRect(r.x, r.y, TS, TS);
    for (var i = 0; i < TS; i++) { px(i, 0, '#dff3ff'); px(i, 15, '#dff3ff'); px(0, i, '#dff3ff'); px(15, i, '#dff3ff'); }
    px(3, 3, '#ffffff'); px(4, 4, '#ffffff'); px(5, 5, '#dff3ff'); px(11, 9, '#dff3ff'); px(12, 10, '#dff3ff');
  });
  tile(13, function (px, rnd) {                                                // tijolos
    noise(px, rnd, [158, 78, 62], 16);
    for (var y = 0; y < TS; y += 4) for (var x = 0; x < TS; x++) px(x, y, 'rgb(196,188,180)');
    for (var yy = 0; yy < TS; yy++) { var off = (((yy / 4) | 0) % 2) * 4; px((off + 7) % TS, yy, 'rgb(196,188,180)'); px((off + 15) % TS, yy, 'rgb(196,188,180)'); }
  });
  tile(14, function (px, rnd) { noise(px, rnd, [127, 127, 130], 26); speckle(px, rnd, ['#1c1c1e', '#333338'], 0.16); });   // carvão
  tile(15, function (px, rnd) { noise(px, rnd, [127, 127, 130], 26); speckle(px, rnd, ['#d8af93', '#e8c9ae'], 0.14); });   // ferro
  tile(16, function (px, rnd) { noise(px, rnd, [127, 127, 130], 26); speckle(px, rnd, ['#fcee4b', '#e0c521'], 0.14); });   // ouro
  tile(17, function (px, rnd) { noise(px, rnd, [127, 127, 130], 26); speckle(px, rnd, ['#6ae6e0', '#41c9c4'], 0.14); });   // diamante
  tile(18, function (px, rnd) { noise(px, rnd, [238, 244, 248], 12); });       // neve topo
  tile(19, function (px, rnd) {                                                // neve lado
    noise(px, rnd, [134, 96, 67], 30);
    for (var x = 0; x < TS; x++) { var d = 4 + ((rnd() * 2) | 0); for (var y = 0; y < d; y++) px(x, y, 'rgb(' + (232 + rnd() * 20 | 0) + ',' + (238 + rnd() * 16 | 0) + ',246)'); }
  });
  tile(20, function (px, rnd) { noise(px, rnd, [60, 60, 64], 40); });          // rocha-mãe
  tile(21, function (px, rnd) {                                                // cacto lado
    noise(px, rnd, [58, 128, 60], 18);
    for (var y = 0; y < TS; y++) { px(0, y, 'rgb(38,96,40)'); px(15, y, 'rgb(38,96,40)'); }
    for (var i = 0; i < 8; i++) px(3 + ((rnd() * 10) | 0), (rnd() * TS) | 0, '#d9e8b8');
  });
  tile(22, function (px, rnd) { noise(px, rnd, [70, 140, 70], 16); });         // cacto topo
  tile(23, function (px, rnd) {                                                // flor vermelha
    var r = tileRect(23); g.clearRect(r.x, r.y, TS, TS);
    for (var y = 8; y < TS; y++) px(7, y, '#3e8a3a');
    px(7, 8, '#c23a2c'); px(6, 7, '#c23a2c'); px(8, 7, '#c23a2c'); px(7, 6, '#e04a38');
    px(5, 8, '#c23a2c'); px(9, 8, '#c23a2c'); px(7, 5, '#ffd54d'); px(6, 9, '#3e8a3a'); px(8, 10, '#3e8a3a');
  });
  tile(24, function (px, rnd) {                                                // flor amarela
    var r = tileRect(24); g.clearRect(r.x, r.y, TS, TS);
    for (var y = 8; y < TS; y++) px(8, y, '#3e8a3a');
    px(8, 7, '#f2c94c'); px(7, 6, '#f2c94c'); px(9, 6, '#f2c94c'); px(8, 5, '#ffe066');
    px(6, 7, '#f2c94c'); px(10, 7, '#f2c94c'); px(8, 9, '#3e8a3a');
  });
  tile(25, function (px, rnd) {                                                // grama alta
    var r = tileRect(25); g.clearRect(r.x, r.y, TS, TS);
    for (var i = 0; i < 9; i++) {
      var x = 2 + ((rnd() * 12) | 0), h2 = 5 + ((rnd() * 7) | 0);
      for (var y = 0; y < h2; y++) px(x + (y > h2 - 3 ? (rnd() < 0.5 ? 1 : 0) : 0), TS - 1 - y, 'rgb(' + (66 + rnd() * 30 | 0) + ',' + (140 + rnd() * 40 | 0) + ',' + (48 + rnd() * 20 | 0) + ')');
    }
  });
  tile(26, function (px, rnd) { noise(px, rnd, [232, 232, 232], 18); });       // lã branca
  tile(27, function (px, rnd) { noise(px, rnd, [190, 58, 58], 20); });         // lã vermelha
  tile(28, function (px, rnd) { noise(px, rnd, [62, 106, 190], 20); });        // lã azul
  return cv;
}

function makeAtlasTexture() {
  atlasCanvas = drawAtlas();
  var tex = new THREE.CanvasTexture(atlasCanvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------------ faces
// tabela clássica de faces (CCW visto de fora); uv.v=1 é o topo do tile
var FACES = [
  { dir: [-1, 0, 0], shade: 0.80, corners: [[0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]] },
  { dir: [1, 0, 0], shade: 0.80, corners: [[1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.55, corners: [[1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]] },
  { dir: [0, 1, 0], shade: 1.00, corners: [[0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]] },
  { dir: [0, 0, -1], shade: 0.70, corners: [[1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]] },
  { dir: [0, 0, 1], shade: 0.70, corners: [[0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]] }
];
var FACESIDX = { l: 0, r: 1, b: 2, t: 3, bk: 4, f: 5 }; // topo=3, base=2
function tileForFace(def, faceIdx) {
  // def.tiles = [top, bottom, side]
  if (faceIdx === 3) return def.tiles[0];
  if (faceIdx === 2) return def.tiles[1];
  return def.tiles[2];
}
function uvForTile(t, u, v) {
  var c = t % 8, r = (t / 8) | 0;
  var e = 0.02;   // inset em px para evitar sangramento
  var u0 = (c * TS + e) / AW, u1 = ((c + 1) * TS - e) / AW;
  var v1 = 1 - (r * TS + e) / AH, v0 = 1 - ((r + 1) * TS - e) / AH;
  return [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v];
}

function occl(world, x, y, z) { return CORE.isOpaque(world.getBlock(x, y, z)) ? 1 : 0; }

// AO por vértice: cantos do face na direção dir
function vertexAO(world, bx, by, bz, dir, corner) {
  var px = corner[0], py = corner[1], pz = corner[2];
  var dx = dir[0], dy = dir[1], dz = dir[2];
  // eixos tangentes
  var t1, t2;
  if (dx !== 0) { t1 = [0, 1, 0]; t2 = [0, 0, 1]; }
  else if (dy !== 0) { t1 = [1, 0, 0]; t2 = [0, 0, 1]; }
  else { t1 = [1, 0, 0]; t2 = [0, 1, 0]; }
  function s(axisComp, posComp) { return posComp ? 1 : -1; }
  var s1, s2;
  if (dx !== 0) { s1 = s(0, py); s2 = s(2, pz); }
  else if (dy !== 0) { s1 = s(0, px); s2 = s(2, pz); }
  else { s1 = s(0, px); s2 = s(1, py); }
  var nx = bx + dx, ny = by + dy, nz = bz + dz;
  var a1 = occl(world, nx + t1[0] * s1, ny + t1[1] * s1, nz + t1[2] * s1);
  var a2 = occl(world, nx + t2[0] * s2, ny + t2[1] * s2, nz + t2[2] * s2);
  var ac = occl(world, nx + t1[0] * s1 + t2[0] * s2, ny + t1[1] * s1 + t2[1] * s2, nz + t1[2] * s1 + t2[2] * s2);
  var ao = (a1 && a2) ? 0 : 3 - (a1 + a2 + ac);
  return 0.55 + ao * 0.15;   // 0.55..1.0
}

function buildChunkGeometry(world, chunk) {
  var solid = { pos: [], uv: [], col: [], idx: [] };
  var water = { pos: [], uv: [], col: [], idx: [] };
  var x0 = chunk.cx * CH, z0 = chunk.cz * CH;
  var data = chunk.data;

  function pushFace(arr, wx, wy, wz, faceIdx, tileId, brightness, yTop) {
    var f = FACES[faceIdx];
    var base = arr.pos.length / 3;
    for (var i = 0; i < 4; i++) {
      var c = f.corners[i];
      var vy = c[1] === 1 ? (yTop === undefined ? 1 : yTop) : 0;
      arr.pos.push(wx + c[0], wy + vy, wz + c[2]);
      var uv = uvForTile(tileId, c[3], c[4]);
      arr.uv.push(uv[0], uv[1]);
      var b = brightness[i] * f.shade;
      arr.col.push(b, b, b);
    }
    arr.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  function pushCross(wx, wy, wz, tileId) {
    var quads = [
      [[0.15, 0, 0.15], [0.85, 0, 0.85], [0.15, 1, 0.15], [0.85, 1, 0.85]],
      [[0.85, 0, 0.15], [0.15, 0, 0.85], [0.85, 1, 0.15], [0.15, 1, 0.85]]
    ];
    for (var q = 0; q < 2; q++) {
      var Q = quads[q];
      for (var side = 0; side < 2; side++) {
        var base = solid.pos.length / 3;
        var order = side === 0 ? [0, 1, 2, 3] : [1, 0, 3, 2];
        var uvs = [[0, 0], [1, 0], [0, 1], [1, 1]];
        for (var i = 0; i < 4; i++) {
          var c = Q[order[i]];
          solid.pos.push(wx + c[0], wy + c[1], wz + c[2]);
          var uv = uvForTile(tileId, uvs[i][0], uvs[i][1]);
          solid.uv.push(uv[0], uv[1]);
          solid.col.push(1, 1, 1);
        }
        solid.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
      }
    }
  }

  for (var lx = 0; lx < CH; lx++) {
    for (var lz = 0; lz < CH; lz++) {
      for (var y = 0; y < CY; y++) {
        var id = data[(lx * CH + lz) * CY + y];
        if (id === B.AIR) continue;
        var wx = x0 + lx, wz = z0 + lz;
        var def = CORE.BLOCKS[id];
        if (def.cross) { pushCross(wx, y, wz, def.tiles[0]); continue; }
        if (id === B.WATER) {
          var above = world.getBlock(wx, y + 1, wz);
          for (var fi = 0; fi < 6; fi++) {
            var d = FACES[fi].dir;
            var nb = world.getBlock(wx + d[0], y + d[1], wz + d[2]);
            if (nb === B.AIR || (CORE.isCross(nb))) {
              var b1 = [1, 1, 1, 1];
              pushFace(water, wx, y, wz, fi, 7, b1, above === B.WATER ? undefined : 0.88);
            }
          }
          continue;
        }
        // bloco sólido (inclui folhas/vidro/cacto com alphaTest)
        for (var fi2 = 0; fi2 < 6; fi2++) {
          var d2 = FACES[fi2].dir;
          var nb2 = world.getBlock(wx + d2[0], y + d2[1], wz + d2[2]);
          var show;
          if (CORE.isOpaque(id)) show = !CORE.isOpaque(nb2);
          else show = (nb2 !== id) && !CORE.isOpaque(nb2);   // folhas/vidro: mostra contra ar, água, e outro tipo
          if (!show) continue;
          var tl = tileForFace(def, fi2);
          var br = [];
          for (var vi = 0; vi < 4; vi++) {
            br.push(vertexAO(world, wx, y, wz, d2, FACES[fi2].corners[vi]));
          }
          pushFace(solid, wx, y, wz, fi2, tl, br);
        }
      }
    }
  }
  return { solid: solid, water: water };
}

function arraysToGeometry(a) {
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
  geo.setIndex(a.idx);
  geo.computeVertexNormals();
  return geo;
}

// ------------------------------------------------------------------ API
function init(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  scene = new THREE.Scene();
  var skyCol = new THREE.Color(0x8fc7ee);
  scene.background = skyCol;
  scene.fog = new THREE.Fog(skyCol, 30, 90);
  camera = new THREE.PerspectiveCamera(72, 1, 0.1, 260);

  hemi = new THREE.HemisphereLight(0xdfeaff, 0x8a7a5a, 0.9);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xfff3d6, 1.15);
  sunLight.position.set(0.5, 1, 0.35);
  scene.add(sunLight);

  atlasTex = makeAtlasTexture();
  matSolid = new THREE.MeshLambertMaterial({ map: atlasTex, vertexColors: true, alphaTest: 0.5 });
  matWater = new THREE.MeshLambertMaterial({ map: atlasTex, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });

  rootGroup = new THREE.Group();
  scene.add(rootGroup);

  var hlGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
  highlight = new THREE.LineSegments(hlGeo, new THREE.LineBasicMaterial({ color: 0x111111 }));
  highlight.visible = false;
  scene.add(highlight);

  buildClouds();
  resize();
  window.addEventListener('resize', resize);
}

function buildClouds() {
  var geo = new THREE.BoxGeometry(12, 2.4, 8);
  var mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
  clouds = new THREE.InstancedMesh(geo, mat, 26);
  var m = new THREE.Matrix4();
  var rnd = CORE.mulberry32(4242);
  for (var i = 0; i < 26; i++) {
    m.makeTranslation((rnd() - 0.5) * 380, 72 + rnd() * 8, (rnd() - 0.5) * 380);
    clouds.setMatrixAt(i, m);
  }
  clouds.instanceMatrix.needsUpdate = true;
  scene.add(clouds);
}

function resize() {
  if (!renderer) return;
  var w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function setRenderDistance(nChunks) {
  var far = nChunks * CH;
  camera.far = Math.max(120, far * 2.2);
  camera.updateProjectionMatrix();
  scene.fog.near = far * 0.55;
  scene.fog.far = far * 1.05;
}

function setChunkMesh(cx, cz, geoms) {
  var k = cx + ',' + cz;
  removeChunk(cx, cz);
  var entry = {};
  if (geoms.solid) {
    var ms = new THREE.Mesh(geoms.solid, matSolid);
    ms.position.set(cx * CH, 0, cz * CH);
    ms.frustumCulled = true;
    rootGroup.add(ms); entry.solid = ms;
  }
  if (geoms.water) {
    var mw = new THREE.Mesh(geoms.water, matWater);
    mw.position.set(cx * CH, 0, cz * CH);
    rootGroup.add(mw); entry.water = mw;
  }
  chunkMeshes.set(k, entry);
}
function removeChunk(cx, cz) {
  var k = cx + ',' + cz;
  var e = chunkMeshes.get(k);
  if (!e) return;
  if (e.solid) { rootGroup.remove(e.solid); e.solid.geometry.dispose(); }
  if (e.water) { rootGroup.remove(e.water); e.water.geometry.dispose(); }
  chunkMeshes.delete(k);
}
function disposeChunkGeometry(cx, cz) { removeChunk(cx, cz); }

function setHighlight(hit) {
  if (!hit) { highlight.visible = false; return; }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

var camQuat = new THREE.Quaternion();
var euler = new THREE.Euler(0, 0, 0, 'YXZ');
function updateCamera(player) {
  euler.set(player.pitch, player.yaw, 0);
  camQuat.setFromEuler(euler);
  camera.quaternion.copy(camQuat);
  camera.position.set(player.x, player.eyeY(), player.z);
}
function getLookDir() {
  var v = new THREE.Vector3(0, 0, -1);
  v.applyQuaternion(camera.quaternion);
  return v;
}
function setUnderwater(u) {
  if (u) { scene.fog.color.setHex(0x1e4e8c); scene.fog.near = 2; scene.fog.far = 24; scene.background.setHex(0x1e4e8c); }
  else { scene.fog.color.setHex(0x8fc7ee); scene.background.setHex(0x8fc7ee); }
  if (u === false) { var fd = null; }  // distâncias restauradas por setRenderDistance no próximo ajuste
}

function render(dt) {
  if (clouds) clouds.position.x += dt * 0.8;
  renderer.render(scene, camera);
}
function setPixelRatio(r) { if (renderer) renderer.setPixelRatio(r); }

window.R3D = {
  init: init, resize: resize, setRenderDistance: setRenderDistance,
  setChunkMesh: setChunkMesh, removeChunk: removeChunk,
  setHighlight: setHighlight, updateCamera: updateCamera,
  getAtlasCanvas: function () { return atlasCanvas; },
  getLookDir: getLookDir, setUnderwater: setUnderwater,
  render: render, setPixelRatio: setPixelRatio,
  buildChunkGeometry: buildChunkGeometry, arraysToGeometry: arraysToGeometry
};
})();
