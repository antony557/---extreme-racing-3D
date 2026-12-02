/*
 * render.js — Super Leo 3D: camada Three.js.
 * Constrói cena, biomas, entidades procedurais, câmera cinematográfica e partículas.
 * Todos os recursos visuais são gerados por código (zero assets externos).
 */
'use strict';
const R3D = (function () {
  const T = () => window.CORE.T;
  let renderer, scene, camera, sun, sunTarget, hemi, amb;
  let canvasEl = null;
  let levelGroup = null, fxGroup = null, decorGroup = null;
  let q = null;                       // preset de qualidade atual
  let currentBiome = 'grass';
  let adaptScale = 1.0;               // resolução adaptativa

  // caches globais (limitados; nunca descartados durante a sessão)
  const geoCache = new Map(), matCache = new Map();

  const QUALITY = {
    low:    { pixelRatio: 0.75, shadows: false, shadowSize: 512,  decor: 0.4, particles: 0.4, lambert: true },
    medium: { pixelRatio: 1.0,  shadows: true,  shadowSize: 1024, decor: 0.7, particles: 0.7, lambert: false },
    high:   { pixelRatio: 1.5,  shadows: true,  shadowSize: 2048, decor: 1.0, particles: 1.0, lambert: false },
    ultra:  { pixelRatio: 2.0,  shadows: true,  shadowSize: 2048, decor: 1.35, particles: 1.35, lambert: false }
  };

  const BIOME_VIS = {
    grass:  { sky: 0x7ec8f0, fog: 0xa8dcf5, fogNear: 22, fogFar: 60, sun: 0xfff3d6, hemiSky: 0xbfe8ff, hemiGround: 0x6fae4e,
              top: 0x59b54a, side: 0x8a5a33, platform: 0xb9814b, amb: 0.55 },
    desert: { sky: 0xf6d99a, fog: 0xf0cf90, fogNear: 20, fogFar: 55, sun: 0xffe8b0, hemiSky: 0xffe9c0, hemiGround: 0xc79b53,
              top: 0xe8c56f, side: 0xb98f47, platform: 0xb08a4a, amb: 0.6 },
    cave:   { sky: 0x131629, fog: 0x1a1f38, fogNear: 12, fogFar: 40, sun: 0x8fa2ff, hemiSky: 0x2a3160, hemiGround: 0x14182c,
              top: 0x5a6284, side: 0x3c4260, platform: 0x515a80, amb: 0.35 },
    ice:    { sky: 0xbfe4f7, fog: 0xd8eefc, fogNear: 20, fogFar: 58, sun: 0xeaf6ff, hemiSky: 0xdff2ff, hemiGround: 0x9fc4dd,
              top: 0xeaf6ff, side: 0x9cc8e8, platform: 0xbfe0f0, amb: 0.6 },
    castle: { sky: 0x1c1018, fog: 0x241418, fogNear: 14, fogFar: 44, sun: 0xff9a5a, hemiSky: 0x50303a, hemiGround: 0x1a1014,
              top: 0x5e5e66, side: 0x40404a, platform: 0x6a6a74, amb: 0.4 }
  };

  // ------------------------------------------------------------- utilidades
  function geo(key, make) {
    if (!geoCache.has(key)) geoCache.set(key, make());
    return geoCache.get(key);
  }
  function mat(key, make) {
    if (!matCache.has(key)) matCache.set(key, make());
    return matCache.get(key);
  }
  function stdMat(color, opt) {
    opt = opt || {};
    const key = 'm' + color + (opt.rough || 0) + (opt.metal || 0) + (opt.emissive || 0) + (opt.lambert ? 1 : 0);
    return mat(key, () => {
      if (opt.lambert) {
        const m = new THREE.MeshLambertMaterial({ color });
        if (opt.emissive) m.emissive = new THREE.Color(opt.emissive);
        return m;
      }
      const m = new THREE.MeshStandardMaterial({ color, roughness: opt.rough !== undefined ? opt.rough : 0.85,
        metalness: opt.metal || 0 });
      if (opt.emissive) { m.emissive = new THREE.Color(opt.emissive); m.emissiveIntensity = opt.emissiveI || 0.6; }
      return m;
    });
  }
  function boxMesh(w, h, d, color, opt) {
    const g = geo('box' + w + '_' + h + '_' + d, () => new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(g, stdMat(color, opt));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  // ------------------------------------------------------------- inicialização
  function init(canvas) {
    canvasEl = canvas;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(55, 1, 0.1, 90);
    hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 0.6);
    scene.add(hemi);
    amb = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(amb);
    sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0015;
    scene.add(sun);
    sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    sun.target = sunTarget;
    fxGroup = new THREE.Group();
    scene.add(fxGroup);
    applyQuality('medium');
    resize();
    window.addEventListener('resize', resize);
  }

  function applyQuality(name) {
    q = QUALITY[name] || QUALITY.medium;
    q.name = name;
    if (!renderer) return;
    stdMatUseLambert = q.lambert;
    renderer.shadowMap.enabled = q.shadows;
    sun.castShadow = q.shadows;
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    resize();
  }
  let stdMatUseLambert = false;

  function setAdaptScale(s) {
    adaptScale = Math.max(0.55, Math.min(1, s));
    resize();
  }

  function resize() {
    if (!renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatio) * adaptScale;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------- construção da fase
  function clearLevel() {
    if (levelGroup) {
      scene.remove(levelGroup);
      const cached = new Set(matCache.values());
      levelGroup.traverse(o => {
        if (o.isInstancedMesh) o.dispose && o.dispose();
        if (o.material && !cached.has(o.material)) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (!cached.has(m)) m.dispose();
        }
      });
      levelGroup = null;
    }
    if (decorGroup) { scene.remove(decorGroup); decorGroup = null; }
    entityRoot.clear();
    swaying.length = 0;
    flames.length = 0;
    cloudMeshes.length = 0;
    snowPoints = null;
    clearFx();
    camInit = false;
    rtForShadow = null;
    for (const [k, m] of enemyMeshes) { entityRoot.remove(m); }
    enemyMeshes.clear();
    itemMeshes.clear();
    shotMeshes.clear();
    fireMeshes.clear();
    blockMeshes.clear();
    coinMesh = null; coinTiles = null;
    bossMesh = null;
    playerMesh = null;
    flagMesh = null; checkpointMeshes = [];
    moverMeshes = [];
    pipeMeshes = [];
  }

  const entityRoot = new THREE.Group();
  const enemyMeshes = new Map(), itemMeshes = new Map(), shotMeshes = new Map(), fireMeshes = new Map();
  const blockMeshes = new Map();
  let coinMesh = null, coinTiles = null, bossMesh = null, playerMesh = null;
  let flagMesh = null, checkpointMeshes = [], moverMeshes = [], pipeMeshes = [];
  let lavaMat = null, qblockMats = [];

  function addInstanced(geom, material, transforms, shadows) {
    const im = new THREE.InstancedMesh(geom, material, transforms.length);
    const m4 = new THREE.Matrix4();
    const q4 = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(1, 1, 1);
    transforms.forEach((tr, i) => {
      e.set(tr.rx || 0, tr.ry || 0, tr.rz || 0);
      q4.setFromEuler(e);
      s.set(tr.sx || 1, tr.sy || 1, tr.sz || 1);
      m4.compose(new THREE.Vector3(tr.x, tr.y, tr.z), q4, s);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
    if (shadows) { im.castShadow = true; im.receiveShadow = true; }
    levelGroup.add(im);
    return im;
  }

  function buildLevel(level, rt) {
    clearLevel();
    currentBiome = level.biome;
    const vis = BIOME_VIS[level.biome];
    scene.background = new THREE.Color(vis.sky);
    scene.fog = new THREE.Fog(vis.fog, vis.fogNear, vis.fogFar);
    hemi.color = new THREE.Color(vis.hemiSky);
    hemi.groundColor = new THREE.Color(vis.hemiGround);
    sun.color = new THREE.Color(vis.sun);
    amb.intensity = vis.amb;

    levelGroup = new THREE.Group();
    scene.add(levelGroup);
    levelGroup.add(entityRoot);
    decorGroup = new THREE.Group();
    scene.add(decorGroup);

    const Tt = T();
    const DEPTH = 5.2;
    const lambert = q.lambert;

    // grupos de tiles por tipo
    const groups = new Map(); // tileType -> positions[]
    for (let x = 0; x < level.w; x++) {
      for (let y = 0; y < CORE.LEVEL_H; y++) {
        const t = CORE.getTile(level, x, y);
        if (t === Tt.EMPTY) continue;
        if (!groups.has(t)) groups.set(t, []);
        groups.get(t).push({ x: x + 0.5, y: y + 0.5, z: 0, top: CORE.getTile(level, x, y + 1) === Tt.EMPTY });
      }
    }

    const sideCol = vis.side, topCol = vis.top;
    for (const [type, list] of groups) {
      const tops = list.filter(p => p.top), rest = list.filter(p => !p.top);
      const emit = (arr, topMat) => {
        if (!arr.length) return;
        const g = geo('tilebox' + DEPTH, () => new THREE.BoxGeometry(1, 1, DEPTH));
        const side = stdMat(sideCol, { lambert });
        const mkTop = topMat || stdMat(topCol, { lambert });
        const mats = [side, side, mkTop, side, side, side];
        const im = new THREE.InstancedMesh(g, mats, arr.length);
        const m4 = new THREE.Matrix4();
        arr.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m4); });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true; im.receiveShadow = true;
        levelGroup.add(im);
      };
      if (type === Tt.LAVA) {
        lavaMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3300, emissiveIntensity: 1.2, roughness: 0.5 });
        const g = geo('tilebox' + DEPTH, () => new THREE.BoxGeometry(1, 1, DEPTH));
        const im = new THREE.InstancedMesh(g, lavaMat, list.length);
        const m4 = new THREE.Matrix4();
        list.forEach((p, i) => { m4.makeTranslation(p.x, p.y - 0.15, p.z); im.setMatrixAt(i, m4); });
        im.instanceMatrix.needsUpdate = true;
        levelGroup.add(im);
      } else if (type === Tt.SPIKE) {
        const cone = geo('spike', () => new THREE.ConeGeometry(0.28, 0.6, 5));
        addInstanced(cone, stdMat(0xb9c0cc, { metal: 0.4, rough: 0.4, lambert }),
          list.map(p => ({ x: p.x, y: p.y - 0.2, z: 0 })), true);
      } else if (type === Tt.PLATFORM) {
        const g = geo('plat' + DEPTH, () => new THREE.BoxGeometry(1, 0.3, DEPTH));
        const im = new THREE.InstancedMesh(g, stdMat(vis.platform, { lambert }), list.length);
        const m4 = new THREE.Matrix4();
        list.forEach((p, i) => { m4.makeTranslation(p.x, p.y - 0.35 + 0.85, p.z); im.setMatrixAt(i, m4); });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true; im.receiveShadow = true;
        levelGroup.add(im);
      } else if (type === Tt.COIN) {
        buildCoins(list);
      } else if (type === Tt.QBLOCK) {
        for (const p of list) makeQBlock(p.x, p.y);
      } else if (type === Tt.BRICK) {
        for (const p of list) makeBrick(p.x, p.y);
      } else if (type === Tt.HIDDEN) {
        // invisível até ser revelado
      } else if (type === Tt.PIPE || type === Tt.PIPE_TOP) {
        // canos: criados como meshes individuais (grupos)
      } else {
        emit(list, null);
        if (tops.length && rest.length) emit(rest, null);
      }
    }

    // correção: tipos sólidos precisam de material de topo para a face superior
    // (feito via emit acima; tiles "rest" usam cor lateral — topo só quando exposto)

    buildPipes(level);
    buildFlag(level);
    buildCheckpoints(level);
    buildMovers(rt);
    buildDecor(level);
    buildBossMesh(rt);
    playerMesh = buildLeoMesh();
    entityRoot.add(playerMesh);
  }

  function makeQBlock(x, y) {
    const lambert = q.lambert;
    const m = new THREE.MeshStandardMaterial({ color: 0xf2b53a, roughness: 0.5, metalness: 0.15,
      emissive: 0x7a5200, emissiveIntensity: 0.35 });
    const g = geo('qblock', () => new THREE.BoxGeometry(0.94, 0.94, 0.94));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    levelGroup.add(mesh);
    blockMeshes.set('q' + x + '_' + y, { mesh, mat: m, baseY: y, bumpT: 0 });
    qblockMats.push(m);
  }

  function makeBrick(x, y) {
    const m = stdMat(0xb0563c, { lambert: q.lambert });
    const g = geo('qblock', () => new THREE.BoxGeometry(0.94, 0.94, 0.94));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    levelGroup.add(mesh);
    blockMeshes.set('b' + x + '_' + y, { mesh, mat: m, baseY: y, bumpT: 0 });
  }

  function buildCoins(list) {
    const g = geo('coin', () => new THREE.CylinderGeometry(0.32, 0.32, 0.08, 14));
    const m = new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.7, roughness: 0.25,
      emissive: 0x704d00, emissiveIntensity: 0.4 });
    coinMesh = new THREE.InstancedMesh(g, m, list.length);
    coinMesh.castShadow = true;
    coinTiles = list.map(p => ({ x: p.x, y: p.y, alive: true }));
    levelGroup.add(coinMesh);
  }

  function buildPipes(level) {
    const Tt = T();
    const seen = new Set();
    for (let x = 0; x < level.w; x++) {
      for (let y = CORE.LEVEL_H - 1; y >= 0; y--) {
        const t = CORE.getTile(level, x, y);
        if ((t === Tt.PIPE || t === Tt.PIPE_TOP) && !seen.has(x + '_' + y)) {
          // topo do cluster 2xH
          let topY = y;
          let h = 0;
          while (CORE.getTile(level, x, topY - h) === Tt.PIPE || CORE.getTile(level, x, topY - h) === Tt.PIPE_TOP) h++;
          topY = y; // y já é o topo (varredura de cima para baixo)
          h = 0;
          while ((CORE.getTile(level, x, y - h) === Tt.PIPE || CORE.getTile(level, x, y - h) === Tt.PIPE_TOP)) h++;
          for (let yy = 0; yy < h; yy++) { seen.add(x + '_' + (y - yy)); seen.add((x + 1) + '_' + (y - yy)); }
          const isTop = true;
          const bodyCol = level.biome === 'castle' ? 0x3f7a4a : 0x2fa044;
          const grp = new THREE.Group();
          const lip = new THREE.Mesh(geo('pipelip', () => new THREE.BoxGeometry(2.3, 0.55, 2.6)),
            stdMat(0x37b04c, { lambert: q.lambert }));
          lip.position.set(x + 1, y + 0.5 - 0.225, 0);
          lip.castShadow = true; lip.receiveShadow = true;
          grp.add(lip);
          if (h > 1) {
            const body = new THREE.Mesh(geo('pipebody' + h, () => new THREE.BoxGeometry(2.0, h - 1 + 0.6, 2.3)),
              stdMat(bodyCol, { lambert: q.lambert }));
            body.position.set(x + 1, y - (h - 1) / 2 - 0.2, 0);
            body.castShadow = true; body.receiveShadow = true;
            grp.add(body);
          }
          levelGroup.add(grp);
          pipeMeshes.push(grp);
          break; // próxima coluna de cano
        }
      }
    }
  }

  function buildFlag(level) {
    const grp = new THREE.Group();
    const pole = new THREE.Mesh(geo('pole', () => new THREE.CylinderGeometry(0.07, 0.09, 7, 8)),
      stdMat(0xd8d8e0, { metal: 0.6, rough: 0.3 }));
    pole.position.set(level.goalX + 1, 5.5, 0);
    pole.castShadow = true;
    grp.add(pole);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xff4757, roughness: 0.7, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(geo('flag', () => new THREE.PlaneGeometry(1.5, 0.9, 6, 3)), flagMat);
    flag.position.set(level.goalX + 1 - 0.8, 8.2, 0);
    grp.add(flag);
    const base = new THREE.Mesh(geo('flagbase', () => new THREE.CylinderGeometry(0.5, 0.6, 0.5, 10)),
      stdMat(0xc9a24b, { metal: 0.4, rough: 0.4 }));
    base.position.set(level.goalX + 1, 2.2, 0);
    grp.add(base);
    levelGroup.add(grp);
    flagMesh = { grp, flag, mat: flagMat, x: level.goalX + 1 };
  }

  function buildCheckpoints(level) {
    for (const c of level.checkpoints) {
      const grp = new THREE.Group();
      const pole = new THREE.Mesh(geo('cpole', () => new THREE.CylinderGeometry(0.05, 0.06, 4.2, 6)),
        stdMat(0xcccccc, { metal: 0.5, rough: 0.4 }));
      pole.position.set(c.x, c.y + 2.1, 0);
      grp.add(pole);
      const fmat = new THREE.MeshStandardMaterial({ color: 0x8a8a96, side: THREE.DoubleSide });
      const f = new THREE.Mesh(geo('cflag', () => new THREE.PlaneGeometry(0.9, 0.55, 4, 2)), fmat);
      f.position.set(c.x + 0.5, c.y + 3.6, 0);
      grp.add(f);
      levelGroup.add(grp);
      checkpointMeshes.push({ grp, f, mat: fmat, c });
    }
  }

  function buildMovers(rt) {
    for (const m of rt.movers) {
      const mesh = new THREE.Mesh(geo('mover', () => new THREE.BoxGeometry(1, 0.5, 3.4)),
        stdMat(0xc9974b, { metal: 0.2, rough: 0.6 }));
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.scale.x = m.w;
      entityRoot.add(mesh);
      moverMeshes.push(mesh);
    }
  }

  // ------------------------------------------------------------- decoração por bioma
  function buildDecor(level) {
    const rng = CORE.mulberry32(level.world * 991 + level.stage * 613 + 7);
    const d = q.decor;
    const Tt = T();

    // posiciona decoradores sobre colunas com chão exposto
    const tops = [];
    for (let x = 0; x < level.w; x++) {
      const g = CORE.groundTopAt(level, x);
      if (g > 0) tops.push({ x: x + 0.5, y: g });
    }

    const addTrees = (n, trunkCol, leafCols, scaleMin, scaleMax) => {
      n = Math.round(n * d);
      for (let i = 0; i < n && tops.length; i++) {
        const p = tops[(rng() * tops.length) | 0];
        const s = scaleMin + rng() * (scaleMax - scaleMin);
        const grp = new THREE.Group();
        const trunk = new THREE.Mesh(geo('trunk', () => new THREE.CylinderGeometry(0.14, 0.2, 1.6, 6)),
          stdMat(trunkCol, { lambert: q.lambert }));
        trunk.position.y = 0.8;
        trunk.castShadow = true;
        grp.add(trunk);
        const leafCol = leafCols[(rng() * leafCols.length) | 0];
        const c1 = new THREE.Mesh(geo('canopy', () => new THREE.SphereGeometry(0.85, 8, 6)), stdMat(leafCol, { lambert: q.lambert }));
        c1.position.y = 1.9; c1.castShadow = true;
        grp.add(c1);
        const c2 = new THREE.Mesh(geo('canopy2', () => new THREE.SphereGeometry(0.55, 7, 5)), stdMat(leafCol, { lambert: q.lambert }));
        c2.position.set(0.35, 2.35, 0.15); c2.castShadow = true;
        grp.add(c2);
        grp.position.set(p.x + (rng() - 0.5) * 0.6, p.y, -2.2 + rng() * 1.6);
        grp.scale.setScalar(s);
        decorGroup.add(grp);
        swaying.push({ obj: c1, phase: rng() * 6, amp: 0.02 + rng() * 0.02 });
      }
    };

    const addInstancedScatter = (n, geom, color, opt, yOff, sMin, sMax, zMin, zMax, sway) => {
      n = Math.round(n * d);
      const list = [];
      for (let i = 0; i < n && tops.length; i++) {
        const p = tops[(rng() * tops.length) | 0];
        list.push({ x: p.x + (rng() - 0.5) * 0.8, y: p.y + yOff, z: zMin + rng() * (zMax - zMin),
          s: sMin + rng() * (sMax - sMin), ry: rng() * Math.PI });
      }
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geom, stdMat(color, opt), list.length);
      const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      list.forEach((it, i) => {
        e.set(0, it.ry, 0); q4.setFromEuler(e);
        sc.setScalar(it.s);
        m4.compose(v.set(it.x, it.y, it.z), q4, sc);
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      decorGroup.add(im);
    };

    swaying.length = 0;
    const b = level.biome;
    if (b === 'grass') {
      addTrees(10, 0x7a4a2a, [0x3e9c3a, 0x51b344, 0x2f8a36], 0.8, 1.6);
      addInstancedScatter(60, geo('tuft', () => new THREE.ConeGeometry(0.07, 0.35, 4)), 0x46a83c, { lambert: q.lambert }, 0.16, 0.7, 1.4, -2.4, 2.4, true);
      addInstancedScatter(16, geo('flowerHead', () => new THREE.SphereGeometry(0.09, 6, 5)), 0xff6b81, { emissive: 0x551122, lambert: q.lambert }, 0.32, 0.8, 1.2, -2.4, 2.4);
      addInstancedScatter(14, geo('flowerHead', () => new THREE.SphereGeometry(0.09, 6, 5)), 0xffd93d, { emissive: 0x554400, lambert: q.lambert }, 0.32, 0.8, 1.2, -2.4, 2.4);
      // cogumelos gigantes decorativos
      addTrees(3, 0xe8e0d0, [0xe85a4f, 0xf2b53a], 1.4, 2.2);
      addClouds(rng, 8, 0xffffff);
      addMountains(rng, 0x7fb069, 0x95c98a);
    } else if (b === 'desert') {
      addTrees(6, 0x3f7a3a, [0x4f8f45], 0.9, 1.4);
      addInstancedScatter(18, geo('rock', () => new THREE.DodecahedronGeometry(0.4, 0)), 0x9a8468, { lambert: q.lambert }, 0.18, 0.5, 1.3, -2.4, 2.4);
      addInstancedScatter(8, geo('column', () => new THREE.BoxGeometry(0.5, 2.2, 0.5)), 0xc4b08a, { lambert: q.lambert }, 1.1, 0.7, 1.1, -2.4, 2.4);
      addClouds(rng, 4, 0xfff2d9);
      addMountains(rng, 0xd8b26a, 0xe3c684);
    } else if (b === 'cave') {
      const crystalGeo = geo('crystal', () => {
        const g = new THREE.OctahedronGeometry(0.35, 0);
        g.scale(1, 2.2, 1);
        return g;
      });
      addInstancedScatter(22, crystalGeo, 0x7fd6ff, { emissive: 0x2a7fb0, emissiveI: 1.2, lambert: q.lambert }, 0.5, 0.6, 1.6, -2.2, 2.2);
      addInstancedScatter(10, crystalGeo, 0xd884ff, { emissive: 0x6a2a9a, emissiveI: 1.0, lambert: q.lambert }, 0.5, 0.5, 1.2, -2.2, 2.2);
      // estalactitas (penduradas no alto)
      const st = [];
      for (let i = 0; i < Math.round(24 * d); i++) {
        st.push({ x: rng() * level.w, y: CORE.LEVEL_H - 0.6 - rng() * 1.5, z: -2 + rng() * 4, s: 0.6 + rng(), rx: Math.PI });
      }
      addInstanced(geo('stal', () => new THREE.ConeGeometry(0.22, 1.0, 5)), stdMat(0x3a4260, { lambert: q.lambert }), st, false);
    } else if (b === 'ice') {
      addTrees(8, 0x6a4a3a, [0x3f7a5a, 0x35684d], 0.9, 1.5);
      addInstancedScatter(12, geo('crystal', () => {
        const g = new THREE.OctahedronGeometry(0.35, 0); g.scale(1, 2.2, 1); return g;
      }), 0xcfefff, { emissive: 0x4a7f9a, emissiveI: 0.5, lambert: q.lambert }, 0.5, 0.6, 1.4, -2.2, 2.2);
      buildSnow(rng);
      addMountains(rng, 0xdcecf5, 0xffffff);
    } else if (b === 'castle') {
      addInstancedScatter(14, geo('pillar', () => new THREE.BoxGeometry(0.6, 3.4, 0.6)), 0x565664, { lambert: q.lambert }, 1.7, 0.8, 1.2, -2.3, 2.3);
      // tochas com luz pontual limitada
      const torchN = Math.min(4, Math.round(6 * d));
      for (let i = 0; i < torchN && tops.length; i++) {
        const p = tops[((i + 3) * 7) % tops.length];
        const pole = new THREE.Mesh(geo('torchpole', () => new THREE.CylinderGeometry(0.05, 0.07, 1.4, 5)), stdMat(0x4a3a2a, { lambert: q.lambert }));
        pole.position.set(p.x, p.y + 0.7, 2.3);
        decorGroup.add(pole);
        const flame = new THREE.Mesh(geo('flame', () => new THREE.SphereGeometry(0.14, 6, 5)),
          new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff6a00, emissiveIntensity: 1.6 }));
        flame.position.set(p.x, p.y + 1.5, 2.3);
        decorGroup.add(flame);
        flames.push(flame);
      }
      if (q.decor > 0.6) {
        const l = new THREE.PointLight(0xff7030, 14, 14, 2);
        l.position.set(level.w / 2, 6, 3);
        decorGroup.add(l);
      }
    }
  }

  const swaying = [], flames = [];
  let snowPoints = null, cloudMeshes = [];

  function addClouds(rng, n, color) {
    n = Math.round(n * q.decor);
    for (let i = 0; i < n; i++) {
      const grp = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: color, emissiveIntensity: 0.12 });
      for (let j = 0; j < 3; j++) {
        const s = new THREE.Mesh(geo('cloud' + j, () => new THREE.SphereGeometry(1 - j * 0.2, 7, 5)), m);
        s.position.set(j * 1.1 - 1, (j % 2) * 0.25, 0);
        s.scale.y = 0.55;
        grp.add(s);
      }
      grp.position.set(rng() * 40, 11 + rng() * 3, -8 - rng() * 10);
      grp.scale.setScalar(1 + rng() * 1.2);
      decorGroup.add(grp);
      cloudMeshes.push({ grp, speed: 0.15 + rng() * 0.25 });
    }
  }

  function addMountains(rng, colA, colB) {
    for (let i = 0; i < 4; i++) {
      const h = 8 + rng() * 8;
      const m = new THREE.Mesh(geo('mountain', () => new THREE.ConeGeometry(4, 1, 5)), stdMat(i % 2 ? colA : colB, { lambert: true }));
      m.scale.set(2 + rng() * 2, h, 2);
      m.position.set(rng() * 50, h / 2 - 2, -16 - rng() * 10);
      decorGroup.add(m);
    }
  }

  function buildSnow(rng) {
    const n = Math.round(500 * q.particles);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rng() * 30;
      pos[i * 3 + 1] = rng() * 16;
      pos[i * 3 + 2] = -6 + rng() * 12;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85 });
    snowPoints = new THREE.Points(g, m);
    snowPoints.userData.baseX = 0;
    decorGroup.add(snowPoints);
  }

  // ============================================================= LEO (herói)
  // Modelo procedural: pernas, corpo com macacão, camisa, luvas, cabeça grande,
  // boné, olhos, nariz e bigode. Altura total ~1.2 unidades (escala = pl.h / 1.2).
  const LEO_H = 1.2;

  function buildLeoMesh() {
    const grp = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0b98a, roughness: 0.7 });
    const shirt = new THREE.MeshStandardMaterial({ color: 0xd93a3a, roughness: 0.75 });
    const denim = new THREE.MeshStandardMaterial({ color: 0x2f5fd0, roughness: 0.8 });
    const shoeM = new THREE.MeshStandardMaterial({ color: 0x6b3418, roughness: 0.55 });
    const gloveM = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.5 });
    const capM = new THREE.MeshStandardMaterial({ color: 0xd93a3a, roughness: 0.65 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.6 });
    const whiteM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });

    const mk = (g, m, x, y, z) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      grp.add(mesh);
      return mesh;
    };

    // pernas (pivô no quadril, y=0.30)
    const legG = new THREE.Group();
    legG.add(mk(new THREE.BoxGeometry(0.13, 0.3, 0.15), denim, 0, -0.15, 0));
    legG.add(mk(new THREE.BoxGeometry(0.17, 0.1, 0.24), shoeM, 0, -0.33, 0.04));
    const legL = legG.clone(); legL.position.set(-0.1, 0.3, 0);
    const legR = legG.clone(); legR.position.set(0.1, 0.3, 0);
    grp.add(legL, legR);

    // tronco: macacão + camisa
    const torso = mk(new THREE.BoxGeometry(0.34, 0.34, 0.24), denim, 0, 0.47, 0);
    const chest = mk(new THREE.BoxGeometry(0.36, 0.14, 0.26), shirt, 0, 0.62, 0);
    const strapL = mk(new THREE.BoxGeometry(0.07, 0.2, 0.02), denim, -0.09, 0.6, 0.13);
    const strapR = mk(new THREE.BoxGeometry(0.07, 0.2, 0.02), denim, 0.09, 0.6, 0.13);

    // braços (pivô no ombro, y=0.62)
    const armG = new THREE.Group();
    armG.add(mk(new THREE.BoxGeometry(0.1, 0.26, 0.12), shirt, 0, -0.12, 0));
    armG.add(mk(new THREE.SphereGeometry(0.075, 8, 6), gloveM, 0, -0.28, 0));
    const armL = armG.clone(); armL.position.set(-0.22, 0.62, 0);
    const armR = armG.clone(); armR.position.set(0.22, 0.62, 0);
    grp.add(armL, armR);

    // cabeça grande e expressiva
    const head = new THREE.Group();
    const skull = mk(new THREE.SphereGeometry(0.23, 14, 12), skin, 0, 0, 0);
    head.add(skull);
    head.add(mk(new THREE.SphereGeometry(0.055, 8, 6), skin, 0, -0.03, 0.22));            // nariz
    head.add(mk(new THREE.BoxGeometry(0.2, 0.055, 0.03), darkM, 0, -0.1, 0.2));           // bigode
    const eyeL = mk(new THREE.SphereGeometry(0.055, 8, 6), whiteM, -0.08, 0.05, 0.185);
    const eyeR = mk(new THREE.SphereGeometry(0.055, 8, 6), whiteM, 0.08, 0.05, 0.185);
    mk(new THREE.SphereGeometry(0.025, 6, 5), darkM, -0.08, 0.05, 0.225);
    mk(new THREE.SphereGeometry(0.025, 6, 5), darkM, 0.08, 0.05, 0.225);
    head.add(mk(new THREE.SphereGeometry(0.045, 6, 5), darkM, -0.18, 0.02, 0));           // orelhas
    head.add(mk(new THREE.SphereGeometry(0.045, 6, 5), darkM, 0.18, 0.02, 0));
    head.position.set(0, 0.88, 0);
    grp.add(head);

    // boné: meia esfera + aba
    const cap = mk(new THREE.SphereGeometry(0.245, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), capM, 0, 0.9, 0);
    mk(new THREE.BoxGeometry(0.26, 0.035, 0.18), capM, 0, 0.98, 0.24);
    const badge = mk(new THREE.CircleGeometry(0.06, 10), whiteM, 0, 1.0, 0.22);
    badge.rotation.x = -0.15;

    // sombra de contato (círculo escuro no chão, além da sombra dinâmica)
    const blob = new THREE.Mesh(geo('blobShadow', () => new THREE.CircleGeometry(0.34, 16)),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    grp.add(blob);

    grp.userData = { legL, legR, armL, armR, torso, head, cap, capM, shirt, denim,
      eyeL, eyeR, blob, skin, baseHeadY: 0.88 };
    return grp;
  }

  // ------------------------------------------------- animação procedural do Leo
  let animClock = 0;
  function updatePlayerVisual(pl, dt) {
    if (!playerMesh) return;
    const u = playerMesh.userData;
    const sc = pl.h / LEO_H;
    playerMesh.scale.setScalar(sc);
    playerMesh.position.set(pl.x, pl.y, pl.z);
    playerMesh.rotation.y = pl.facing > 0 ? 0 : Math.PI;

    const t = animClock;
    let legSwing = 0, armSwing = 0, bodyLean = 0, headY = u.baseHeadY;

    if (pl.state === 'walk' || pl.state === 'run') {
      const rate = pl.state === 'run' ? 13 : 9;
      const amp = pl.state === 'run' ? 0.95 : 0.6;
      legSwing = Math.sin(t * rate) * amp;
      armSwing = -Math.sin(t * rate) * amp * 0.8;
      bodyLean = pl.state === 'run' ? 0.14 : 0.06;
      // balanço vertical sutil
      playerMesh.position.y += Math.abs(Math.sin(t * rate)) * 0.03;
    } else if (pl.state === 'idle') {
      legSwing = 0; armSwing = Math.sin(t * 2.2) * 0.06;   // respiração
      headY += Math.sin(t * 2.2) * 0.012;
    } else if (pl.state === 'jump') {
      legSwing = -0.5; armSwing = 2.4; bodyLean = 0.1;      // pernas recolhidas, braços para cima
    } else if (pl.state === 'fall') {
      const flail = Math.sin(t * 16) * 0.35;
      legSwing = 0.35 + flail * 0.4; armSwing = -2.0 + flail; bodyLean = -0.08;
    } else if (pl.state === 'dying') {
      playerMesh.rotation.z = pl.dyingT * 9;
      armSwing = 2.6; legSwing = -0.8;
    } else if (pl.state === 'win') {
      const hop = Math.abs(Math.sin(pl.winT * 7));
      armSwing = -2.6; legSwing = 0.2 * Math.sin(pl.winT * 14);
      playerMesh.position.y += hop * 0.35;
      playerMesh.rotation.y += Math.sin(pl.winT * 3.5) * 0.6;
    }

    if (pl.state !== 'dying') playerMesh.rotation.z *= 0.8;

    // aterrissagem: squash & stretch
    if (pl.landT > 0) {
      const k = pl.landT / 0.16;
      playerMesh.scale.y = sc * (1 - 0.22 * k);
      playerMesh.scale.x = playerMesh.scale.z = sc * (1 + 0.12 * k);
    }
    // pulo: leve stretch
    if (pl.state === 'jump') playerMesh.scale.y = sc * 1.08;

    u.legL.rotation.x = legSwing;
    u.legR.rotation.x = -legSwing;
    u.armL.rotation.x = armSwing;
    u.armR.rotation.x = -armSwing;
    u.torso.rotation.x = bodyLean;
    u.head.position.y = headY;

    // olhar na direção do movimento (cabeça)
    u.head.rotation.y = THREE.MathUtils.clamp(-pl.vx * 0.04, -0.3, 0.3) * (pl.facing > 0 ? 1 : -1);

    // piscar quando invulnerável
    const blink = (pl.invT > 0 && Math.floor(animClock * 12) % 2 === 0) ||
                  (pl.state === 'dying' && Math.floor(animClock * 14) % 2 === 0);
    playerMesh.visible = !blink;

    // formas: fogo (camisa branca), estrela (hue-cycle), velocidade (brilho)
    if (pl.starT > 0) {
      const hue = (animClock * 1.6) % 1;
      u.capM.color.setHSL(hue, 0.85, 0.55);
      u.shirt.color.setHSL((hue + 0.35) % 1, 0.85, 0.55);
    } else if (pl.fire) {
      u.capM.color.setHex(0xf5f5f5); u.shirt.color.setHex(0xf5f5f5);
    } else {
      u.capM.color.setHex(0xd93a3a); u.shirt.color.setHex(0xd93a3a);
    }

    // sombra de contato acompanha o chão
    const gy = CORE.groundTopAt(rtForShadow.lv, Math.floor(pl.x));
    const gyWorld = gy > 0 ? gy : 0;
    u.blob.position.y = (gyWorld - pl.y) / Math.max(sc, 0.001) + 0.02;
    const hDist = THREE.MathUtils.clamp(1 - (pl.y - gyWorld) / 6, 0.15, 1);
    u.blob.scale.setScalar(hDist);
    u.blob.material.opacity = 0.28 * hDist;
  }
  let rtForShadow = null;   // runtime atual, usado só para a sombra de contato

  // ============================================================= INIMIGOS
  function buildEnemyMesh(e) {
    const grp = new THREE.Group();
    const u = {};
    if (e.kind === 'walker') {
      const dome = new THREE.Mesh(geo('walkerdome', () => new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
        new THREE.MeshStandardMaterial({ color: 0x9a4a2a, roughness: 0.6 }));
      dome.position.y = 0.28; dome.castShadow = true; grp.add(dome);
      const face = new THREE.Mesh(geo('ewheel', () => new THREE.SphereGeometry(0.16, 10, 8)),
        new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7 }));
      face.position.set(0, 0.2, 0.22); grp.add(face);
      const eyeG = geo('eeye', () => new THREE.SphereGeometry(0.045, 6, 5));
      const eyeM = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const pM = new THREE.MeshStandardMaterial({ color: 0x111111 });
      [[-0.07], [0.07]].forEach(([ox]) => {
        const ey = new THREE.Mesh(eyeG, eyeM); ey.position.set(ox, 0.24, 0.34); grp.add(ey);
        const pp = new THREE.Mesh(geo('epupil', () => new THREE.SphereGeometry(0.02, 5, 4)), pM);
        pp.position.set(ox, 0.24, 0.38); grp.add(pp);
      });
      const fL = new THREE.Mesh(geo('efeet', () => new THREE.BoxGeometry(0.16, 0.08, 0.2)),
        new THREE.MeshStandardMaterial({ color: 0xf2b53a }));
      fL.position.set(-0.14, 0.04, 0); grp.add(fL);
      const fR = fL.clone(); fR.position.x = 0.14; grp.add(fR);
      u.feet = [fL, fR]; u.body = dome;
    } else if (e.kind === 'armored') {
      const body = new THREE.Mesh(geo('armbody', () => new THREE.SphereGeometry(0.36, 12, 9)),
        new THREE.MeshStandardMaterial({ color: 0x5a6a8a, roughness: 0.5, metalness: 0.3 }));
      body.position.y = 0.36; body.castShadow = true; grp.add(body);
      const helm = new THREE.Mesh(geo('armhelm', () => new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
        new THREE.MeshStandardMaterial({ color: 0xb9c0cc, roughness: 0.35, metalness: 0.55 }));
      helm.position.y = 0.52; grp.add(helm);
      const spike = new THREE.Mesh(geo('armspike', () => new THREE.ConeGeometry(0.08, 0.22, 6)),
        new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.5, roughness: 0.3 }));
      spike.position.y = 0.85; grp.add(spike);
      u.body = body; u.helm = helm;
    } else if (e.kind === 'flyer') {
      const body = new THREE.Mesh(geo('flybody', () => new THREE.SphereGeometry(0.28, 10, 8)),
        new THREE.MeshStandardMaterial({ color: 0x8a4adf, roughness: 0.6 }));
      body.position.y = 0.28; body.castShadow = true; grp.add(body);
      const wingG = geo('wing', () => new THREE.PlaneGeometry(0.5, 0.28));
      const wingM = new THREE.MeshStandardMaterial({ color: 0xf0e6ff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
      const wL = new THREE.Mesh(wingG, wingM); wL.position.set(-0.42, 0.34, 0); grp.add(wL);
      const wR = new THREE.Mesh(wingG, wingM); wR.position.set(0.42, 0.34, 0); grp.add(wR);
      const eyeM = new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0x997700 });
      const eL = new THREE.Mesh(geo('eeye', () => new THREE.SphereGeometry(0.05, 6, 5)), eyeM);
      eL.position.set(-0.1, 0.36, 0.24); grp.add(eL);
      const eR = eL.clone(); eR.position.x = 0.1; grp.add(eR);
      u.wings = [wL, wR]; u.body = body;
    } else if (e.kind === 'chaser') {
      const body = new THREE.Mesh(geo('chasbody', () => new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.26, 0.3, 4, 8) : new THREE.SphereGeometry(0.32, 10, 8)),
        new THREE.MeshStandardMaterial({ color: 0xd84a6a, roughness: 0.55 }));
      body.position.y = 0.42; body.castShadow = true; grp.add(body);
      const brow = new THREE.Mesh(geo('chasbrow', () => new THREE.BoxGeometry(0.34, 0.06, 0.1)),
        new THREE.MeshStandardMaterial({ color: 0x5a1020 }));
      brow.position.set(0, 0.58, 0.22); brow.rotation.z = 0.18; grp.add(brow);
      const eyeM = new THREE.MeshStandardMaterial({ color: 0xffdd44, emissive: 0x664400 });
      const eL = new THREE.Mesh(geo('eeye', () => new THREE.SphereGeometry(0.06, 6, 5)), eyeM);
      eL.position.set(-0.1, 0.5, 0.26); grp.add(eL);
      const eR = eL.clone(); eR.position.x = 0.1; grp.add(eR);
      const tooth = new THREE.Mesh(geo('chastooth', () => new THREE.ConeGeometry(0.04, 0.1, 4)),
        new THREE.MeshStandardMaterial({ color: 0xffffff }));
      tooth.position.set(0, 0.3, 0.26); tooth.rotation.x = Math.PI; grp.add(tooth);
      u.body = body;
    } else { // spitter
      const body = new THREE.Mesh(geo('spitbody', () => new THREE.SphereGeometry(0.34, 11, 9)),
        new THREE.MeshStandardMaterial({ color: 0x3f8a4f, roughness: 0.6 }));
      body.position.y = 0.34; body.castShadow = true; grp.add(body);
      const mouth = new THREE.Mesh(geo('spitmouth', () => new THREE.CylinderGeometry(0.12, 0.16, 0.2, 8)),
        new THREE.MeshStandardMaterial({ color: 0x1c3a22 }));
      mouth.position.set(0, 0.42, 0.28); mouth.rotation.x = Math.PI / 2; grp.add(mouth);
      const eyeM = new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0x776600 });
      const eL = new THREE.Mesh(geo('eeye', () => new THREE.SphereGeometry(0.05, 6, 5)), eyeM);
      eL.position.set(-0.11, 0.52, 0.26); grp.add(eL);
      const eR = eL.clone(); eR.position.x = 0.11; grp.add(eR);
      u.body = body; u.mouth = mouth;
    }
    const blob = new THREE.Mesh(geo('blobShadow', () => new THREE.CircleGeometry(0.3, 12)),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    grp.add(blob);
    u.blob = blob;
    grp.userData = u;
    return grp;
  }

  function updateEnemyVisual(e, grp, dt) {
    const u = grp.userData;
    const dead = e.state === 'dead' || e.state === 'squash';
    if (dead) {
      if (e.how === 'stomp' || e.state === 'squash') {
        grp.scale.y = Math.max(0.12, 1 - e.deadT * 5);
        grp.scale.x = grp.scale.z = 1 + Math.min(0.4, e.deadT * 2);
        grp.position.set(e.x, e.y, e.z);
      } else {
        // flip: voa girando
        grp.position.set(e.x, e.y, e.z);
        grp.rotation.x += dt * 9;
        grp.rotation.z += dt * 4;
        u.blob.visible = false;
      }
      u.blob.visible = e.how === 'stomp';
      return;
    }
    grp.visible = true;
    grp.rotation.set(0, e.dir > 0 ? 0 : Math.PI, 0);
    const t = e.animT;
    if (e.kind === 'walker') {
      const w = Math.sin(t * 11);
      u.feet[0].position.z = w * 0.1;
      u.feet[1].position.z = -w * 0.1;
      grp.position.y = e.y + Math.abs(Math.sin(t * 11)) * 0.04;
    } else if (e.kind === 'flyer') {
      const flap = Math.sin(t * 18) * 0.7;
      u.wings[0].rotation.z = flap;
      u.wings[1].rotation.z = -flap;
      grp.position.y = e.y + Math.sin(t * 4) * 0.06;
    } else if (e.kind === 'chaser') {
      grp.position.y = e.y + Math.abs(Math.sin(t * 9)) * 0.08;
      const lean = e.chasing ? 0.25 : 0;
      u.body.rotation.x = lean;
    } else if (e.kind === 'spitter') {
      u.mouth.scale.y = 1 + Math.max(0, Math.sin(t * 3)) * 0.6;
      grp.position.y = e.y + Math.sin(t * 2.5) * 0.03;
    } else {
      grp.position.y = e.y;
    }
    // flash branco ao ser atingido
    if (u.body && u.body.material.emissive !== undefined) {
      u.body.material.emissive.setScalar(e.hitFlash > 0 ? 0.8 : 0);
    }
    // sombra de contato
    const gy = CORE.groundTopAt(rtForShadow.lv, Math.floor(e.x));
    const gyWorld = gy > 0 ? gy : 0;
    u.blob.position.y = gyWorld - grp.position.y + 0.02;
    const hDist = THREE.MathUtils.clamp(1 - (e.y - gyWorld) / 6, 0.2, 1);
    u.blob.scale.setScalar(hDist);
    u.blob.material.opacity = 0.22 * hDist;
  }

  // ============================================================= CHEFE
  function buildBossMesh(rt) {
    bossMesh = null;
    if (!rt || !rt.boss) return;
    const b = rt.boss;
    const grp = new THREE.Group();
    const c1 = new THREE.MeshStandardMaterial({ color: b.color1, roughness: 0.55 });
    const c2 = new THREE.MeshStandardMaterial({ color: b.color2, roughness: 0.45, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1014, roughness: 0.5 });

    const body = new THREE.Mesh(geo('bossbody', () => new THREE.SphereGeometry(0.95, 16, 12)), c1);
    body.position.y = 0.95; body.scale.y = 1.1; body.castShadow = true; grp.add(body);
    const belly = new THREE.Mesh(geo('bossbelly', () => new THREE.SphereGeometry(0.62, 12, 9)), c2);
    belly.position.set(0, 0.85, 0.55); belly.scale.z = 0.6; grp.add(belly);
    const head = new THREE.Mesh(geo('bosshead', () => new THREE.SphereGeometry(0.52, 14, 11)), c1);
    head.position.y = 2.05; head.castShadow = true; grp.add(head);
    const hornG = geo('bosshorn', () => new THREE.ConeGeometry(0.12, 0.4, 6));
    const hL = new THREE.Mesh(hornG, c2); hL.position.set(-0.32, 2.5, 0); hL.rotation.z = 0.4; grp.add(hL);
    const hR = new THREE.Mesh(hornG, c2); hR.position.set(0.32, 2.5, 0); hR.rotation.z = -0.4; grp.add(hR);
    const eyeW = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const eL = new THREE.Mesh(geo('eeye', () => new THREE.SphereGeometry(0.1, 8, 6)), eyeW);
    eL.position.set(-0.19, 2.14, 0.42); grp.add(eL);
    const eR = eL.clone(); eR.position.x = 0.19; grp.add(eR);
    const pupG = geo('epupil', () => new THREE.SphereGeometry(0.045, 6, 5));
    const pL = new THREE.Mesh(pupG, dark); pL.position.set(-0.19, 2.12, 0.5); grp.add(pL);
    const pR = pL.clone(); pR.position.x = 0.19; grp.add(pR);
    const browG = geo('bossbrow', () => new THREE.BoxGeometry(0.22, 0.06, 0.08));
    const bL = new THREE.Mesh(browG, dark); bL.position.set(-0.2, 2.28, 0.46); bL.rotation.z = -0.45; grp.add(bL);
    const bR = new THREE.Mesh(browG, dark); bR.position.set(0.2, 2.28, 0.46); bR.rotation.z = 0.45; grp.add(bR);
    const footG = geo('bossfoot', () => new THREE.BoxGeometry(0.5, 0.28, 0.6));
    const fL = new THREE.Mesh(footG, c2); fL.position.set(-0.45, 0.14, 0.1); fL.castShadow = true; grp.add(fL);
    const fR = new THREE.Mesh(footG, c2); fR.position.set(0.45, 0.14, 0.1); fR.castShadow = true; grp.add(fR);

    // anel de "estrelas" da vertigem (visível só quando dizzy)
    const dizzy = new THREE.Group();
    const starM = new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0x997700, emissiveIntensity: 1 });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(geo('dizzystar', () => new THREE.OctahedronGeometry(0.1, 0)), starM);
      const a = (i / 4) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      dizzy.add(s);
    }
    dizzy.position.y = 2.8; dizzy.visible = false; grp.add(dizzy);

    entityRoot.add(grp);
    bossMesh = { grp, c1, c2, head, body, dizzy, baseY: b.y };
  }

  function updateBossVisual(b, dt) {
    if (!bossMesh) return;
    const { grp, c1, head, body, dizzy } = bossMesh;
    grp.position.set(b.x, b.y, 0);
    grp.rotation.y = b.dir > 0 ? 0 : Math.PI;
    const t = b.animT;

    if (b.state === 'defeat') {
      // derrota: tomba e afunda
      const k = Math.min(1, b.deadT * 1.4);
      grp.rotation.z = k * Math.PI * 0.5;
      grp.position.y = b.y - k * 1.2;
      dizzy.visible = false;
      return;
    }
    if (b.state === 'intro') {
      // surgimento: emerge do chão
      const k = THREE.MathUtils.clamp(b.t / 1.2, 0, 1);
      grp.position.y = b.y - (1 - k) * 2.2;
    }

    // respiração / ameaça
    const breathe = 1 + Math.sin(t * 3) * 0.03;
    body.scale.set(breathe, 1.1 * (2 - breathe), breathe);
    head.position.y = 2.05 + Math.sin(t * 3) * 0.04;

    if (b.state === 'telegraph') {
      grp.position.x = b.x + Math.sin(t * 40) * 0.06;   // tremor de aviso
      c1.emissive.setHex(0xaa1100); c1.emissiveIntensity = 0.6 + Math.sin(t * 20) * 0.3;
    } else if (b.state === 'dizzy') {
      c1.emissive.setHex(0x334400); c1.emissiveIntensity = 0.4;
      dizzy.visible = true;
      dizzy.rotation.y += dt * 6;
      grp.rotation.z = Math.sin(t * 5) * 0.08;
    } else if (b.state === 'charge') {
      grp.rotation.x = 0.25;                            // inclina para investida
      c1.emissive.setHex(0x000000);
      if (Math.random() < dt * 12) spawnFx('dust', b.x, b.y + 0.1, 1);
    } else {
      c1.emissive.setHex(0x000000);
      dizzy.visible = false;
      grp.rotation.x *= 0.85;
      grp.rotation.z *= 0.85;
    }

    // flash branco ao dano
    const flash = b.hitFlash > 0 ? 1 : 0;
    c1.emissiveIntensity = flash ? 1.4 : (b.state === 'telegraph' ? c1.emissiveIntensity : 0.3);
    if (flash) c1.emissive.setHex(0xffffff);
  }

  // ============================================================= ITENS E PROJÉTEIS
  function buildItemMesh(kind) {
    const grp = new THREE.Group();
    if (kind === 'mushroom') {
      const stem = new THREE.Mesh(geo('mstem', () => new THREE.CylinderGeometry(0.14, 0.17, 0.24, 8)),
        new THREE.MeshStandardMaterial({ color: 0xf5e8d0, roughness: 0.6 }));
      stem.position.y = 0.12; grp.add(stem);
      const capM = new THREE.MeshStandardMaterial({ color: 0xe03a2a, roughness: 0.4 });
      const cap = new THREE.Mesh(geo('mcap', () => new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), capM);
      cap.position.y = 0.22; cap.castShadow = true; grp.add(cap);
      const spotM = new THREE.MeshStandardMaterial({ color: 0xffffff });
      [[0.12, 0.38, 0.14], [-0.13, 0.36, 0.1], [0, 0.42, -0.12]].forEach(p => {
        const s = new THREE.Mesh(geo('mspot', () => new THREE.SphereGeometry(0.06, 6, 5)), spotM);
        s.position.set(p[0], p[1], p[2]); grp.add(s);
      });
    } else if (kind === 'flower') {
      const stem = new THREE.Mesh(geo('mstem', () => new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6)),
        new THREE.MeshStandardMaterial({ color: 0x2f8a36 }));
      stem.position.y = 0.15; grp.add(stem);
      const core = new THREE.Mesh(geo('fcore', () => new THREE.SphereGeometry(0.1, 8, 6)),
        new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0x775500 }));
      core.position.y = 0.4; grp.add(core);
      const petM = new THREE.MeshStandardMaterial({ color: 0xff7030, emissive: 0x772200, roughness: 0.5 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(geo('fpetal', () => new THREE.SphereGeometry(0.09, 7, 5)), petM);
        p.position.set(Math.cos(a) * 0.17, 0.4 + Math.sin(a) * 0.17, 0);
        grp.add(p);
      }
    } else if (kind === 'star') {
      const m = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xaa8800, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4 });
      const body = new THREE.Mesh(geo('starbody', () => new THREE.OctahedronGeometry(0.28, 0)), m);
      body.scale.y = 1.3; body.position.y = 0.3; body.castShadow = true; grp.add(body);
      const eyeM = new THREE.MeshStandardMaterial({ color: 0x111111 });
      const eL = new THREE.Mesh(geo('epupil', () => new THREE.SphereGeometry(0.035, 5, 4)), eyeM);
      eL.position.set(-0.07, 0.34, 0.22); grp.add(eL);
      const eR = eL.clone(); eR.position.x = 0.07; grp.add(eR);
    } else { // speed
      const m = new THREE.MeshStandardMaterial({ color: 0x41e0ff, emissive: 0x116688, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.5 });
      const body = new THREE.Mesh(geo('speedbody', () => new THREE.ConeGeometry(0.18, 0.5, 4)), m);
      body.position.y = 0.3; body.castShadow = true; grp.add(body);
      const ring = new THREE.Mesh(geo('speedring', () => new THREE.TorusGeometry(0.22, 0.035, 6, 14)), m);
      ring.position.y = 0.3; ring.rotation.x = Math.PI / 2; grp.add(ring);
    }
    return grp;
  }

  function updateItemVisual(it, grp, dt) {
    grp.position.set(it.x, it.y + (it.emergeT > 0 ? 0 : 0.06 * Math.sin(animClock * 4)), it.z);
    grp.rotation.y += dt * 2.4;
    if (it.kind === 'star') grp.rotation.x += dt * 3;
    if (it.emergeT > 0) grp.scale.setScalar(0.4 + 0.6 * (1 - it.emergeT / 0.6));
    else grp.scale.setScalar(1);
  }

  function buildShotMesh(s) {
    let m;
    if (s.kind === 'wave') {
      m = new THREE.Mesh(geo('shotwave', () => new THREE.ConeGeometry(0.22, 0.55, 6)),
        new THREE.MeshStandardMaterial({ color: 0xff7030, emissive: 0xaa3300, emissiveIntensity: 1 }));
    } else if (s.kind === 'orb') {
      m = new THREE.Mesh(geo('shotorb', () => new THREE.SphereGeometry(0.2, 8, 6)),
        new THREE.MeshStandardMaterial({ color: 0xb060ff, emissive: 0x5500aa, emissiveIntensity: 1.1 }));
    } else {
      m = new THREE.Mesh(geo('shotspit', () => new THREE.SphereGeometry(0.15, 8, 6)),
        new THREE.MeshStandardMaterial({ color: 0x8adf4f, emissive: 0x2a6600, emissiveIntensity: 0.8 }));
    }
    return m;
  }

  function buildFireMesh() {
    return new THREE.Mesh(geo('fireball', () => new THREE.SphereGeometry(0.17, 8, 6)),
      new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff5500, emissiveIntensity: 1.4 }));
  }

  // ============================================================= PARTÍCULAS (pool limitado)
  const fxPool = [];
  const MAX_FX_BASE = 70;

  function spawnFx(kind, x, y, n) {
    n = Math.max(1, Math.round((n || 6) * q.particles));
    const budget = Math.round(MAX_FX_BASE * q.particles);
    for (let i = 0; i < n; i++) {
      if (fxPool.length >= budget) break;
      let mesh, vx = 0, vy = 0, vz = 0, g = 0, life = 0.5, shrink = true;
      if (kind === 'debris') {
        mesh = new THREE.Mesh(geo('fxdebris', () => new THREE.BoxGeometry(0.16, 0.16, 0.16)),
          stdMat(0xb0563c, { lambert: q.lambert }));
        vx = (Math.random() - 0.5) * 5; vy = 3 + Math.random() * 3; vz = (Math.random() - 0.5) * 2;
        g = 18; life = 0.9;
      } else if (kind === 'sparkle') {
        mesh = new THREE.Mesh(geo('fxspark', () => new THREE.OctahedronGeometry(0.09, 0)),
          stdMat(0xffd23f, { emissive: 0x997700, emissiveI: 1 }));
        vx = (Math.random() - 0.5) * 2.5; vy = 1.5 + Math.random() * 2; vz = (Math.random() - 0.5) * 1.5;
        g = 5; life = 0.5;
      } else if (kind === 'dust') {
        mesh = new THREE.Mesh(geo('fxdust', () => new THREE.SphereGeometry(0.11, 6, 5)),
          stdMat(0xd8cfc0, { lambert: true }));
        vx = (Math.random() - 0.5) * 2.2; vy = 0.8 + Math.random() * 1.2; vz = (Math.random() - 0.5) * 1.2;
        g = -1; life = 0.45;
      } else if (kind === 'coinpop') {
        mesh = new THREE.Mesh(geo('coin', () => new THREE.CylinderGeometry(0.32, 0.32, 0.08, 14)),
          stdMat(0xffd23f, { metal: 0.7, rough: 0.25 }));
        vy = 5.2; g = 16; life = 0.55;
      } else if (kind === 'puff') {
        mesh = new THREE.Mesh(geo('fxdust', () => new THREE.SphereGeometry(0.11, 6, 5)),
          stdMat(0xffffff, { lambert: true }));
        vx = (Math.random() - 0.5) * 3; vy = 1 + Math.random() * 2; vz = (Math.random() - 0.5) * 2;
        g = 2; life = 0.4;
      } else if (kind === 'fireflash') {
        mesh = new THREE.Mesh(geo('fxspark', () => new THREE.OctahedronGeometry(0.09, 0)),
          stdMat(0xffa030, { emissive: 0xff5500, emissiveI: 1.4 }));
        vx = 0; vy = 0; vz = 0; life = 0.18;
      } else if (kind === 'ring') {
        mesh = new THREE.Mesh(geo('fxring', () => new THREE.TorusGeometry(0.3, 0.05, 6, 16)),
          stdMat(0xfff0a0, { emissive: 0x998800, emissiveI: 1.2 }));
        vx = 0; vy = 1.2; vz = 0; life = 0.5;
      }
      mesh.position.set(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3,
        (Math.random() - 0.5) * 0.8);
      fxGroup.add(mesh);
      fxPool.push({ mesh, vx, vy, vz, g, life, maxLife: life });
    }
  }

  function updateFx(dt) {
    for (let i = fxPool.length - 1; i >= 0; i--) {
      const p = fxPool[i];
      p.life -= dt;
      if (p.life <= 0) {
        fxGroup.remove(p.mesh);
        fxPool.splice(i, 1);
        continue;
      }
      p.vy -= p.g * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      const k = p.life / p.maxLife;
      p.mesh.scale.setScalar(0.3 + 0.7 * k);
    }
  }

  function clearFx() {
    for (const p of fxPool) fxGroup.remove(p.mesh);
    fxPool.length = 0;
  }

  // ============================================================= CÂMERA
  // Rig fixo: nunca gira nem inverte controles. Acompanha o herói com suavização,
  // afasta um pouco em alta velocidade e aplica tremor curto em impactos.
  let camInit = false;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function updateCamera(rt, dt) {
    const pl = rt.player;
    const dist = 10.5 + THREE.MathUtils.clamp(Math.abs(pl.vx) * 0.35, 0, 1.6);
    const tx = pl.x + pl.facing * 1.6;
    const ty = pl.y + 1.2;
    const px = pl.x, py = pl.y + 4.3, pz = dist;
    if (!camInit) {
      camPos.set(px, py, pz);
      camLook.set(tx, ty, 0);
      camInit = true;
    } else {
      const k = 1 - Math.pow(0.0001, dt);   // suavização independente de FPS
      camPos.x += (px - camPos.x) * k;
      camPos.y += (py - camPos.y) * (k * 0.8);
      camPos.z += (pz - camPos.z) * (k * 0.5);
      camLook.x += (tx - camLook.x) * (k * 1.1);
      camLook.y += (ty - camLook.y) * (k * 0.9);
    }
    let sx = 0, sy = 0;
    if (rt.shake > 0) {
      sx = (Math.random() - 0.5) * rt.shake * 0.9;
      sy = (Math.random() - 0.5) * rt.shake * 0.9;
    }
    camera.position.set(camPos.x + sx, Math.max(camPos.y + sy, 3.2), camPos.z);
    camera.lookAt(camLook.x + sx * 0.5, camLook.y + sy * 0.5, 0);
    // sol acompanha (sombra estável ao redor do herói)
    sun.position.set(pl.x + 8, pl.y + 14, 9);
    sunTarget.position.set(pl.x, pl.y, 0);
  }

  // ============================================================= SINCRONIZAÇÃO
  function syncMap(map, list, buildFn, updateFn, dt) {
    const seen = new Set();
    for (const ent of list) {
      seen.add(ent);
      let mesh = map.get(ent);
      if (!mesh) {
        mesh = buildFn(ent);
        entityRoot.add(mesh);
        map.set(ent, mesh);
      }
      updateFn(ent, mesh, dt);
    }
    for (const [ent, mesh] of map) {
      if (!seen.has(ent)) {
        entityRoot.remove(mesh);
        map.delete(ent);
      }
    }
  }

  const m4tmp = new THREE.Matrix4();
  const v3tmp = new THREE.Vector3();
  const q4tmp = new THREE.Quaternion();
  const e3tmp = new THREE.Euler();
  const s3tmp = new THREE.Vector3();

  function updateCoins(rt, dt) {
    if (!coinMesh || !coinTiles) return;
    for (let i = 0; i < coinTiles.length; i++) {
      const c = coinTiles[i];
      if (c.alive) {
        e3tmp.set(Math.PI / 2, 0, animClock * 3 + i);
        q4tmp.setFromEuler(e3tmp);
        v3tmp.set(c.x, c.y + Math.sin(animClock * 2.5 + i * 0.7) * 0.07, c.z);
        s3tmp.setScalar(1);
      } else {
        v3tmp.set(0, -50, 0);
        q4tmp.identity();
        s3tmp.setScalar(0.0001);
      }
      m4tmp.compose(v3tmp, q4tmp, s3tmp);
      coinMesh.setMatrixAt(i, m4tmp);
    }
    coinMesh.instanceMatrix.needsUpdate = true;
  }

  function updateBlocks(dt) {
    for (const [, b] of blockMeshes) {
      if (b.bumpT > 0) {
        b.bumpT -= dt;
        const k = Math.max(0, b.bumpT / 0.22);
        b.mesh.position.y = b.baseY + Math.sin(k * Math.PI) * 0.35;
      }
    }
    const pulse = 0.3 + Math.sin(animClock * 3.2) * 0.15;
    for (const m of qblockMats) m.emissiveIntensity = pulse;
    if (lavaMat) lavaMat.emissiveIntensity = 1.05 + Math.sin(animClock * 2.1) * 0.25;
  }

  function updateDecor(rt, dt) {
    for (const s of swaying) {
      s.obj.rotation.z = Math.sin(animClock * 1.4 + s.phase) * s.amp;
      s.obj.rotation.x = Math.cos(animClock * 1.1 + s.phase) * s.amp * 0.6;
    }
    const wrap = (rt ? rt.lv.w : 40) + 20;
    for (const c of cloudMeshes) {
      c.grp.position.x += c.speed * dt;
      if (c.grp.position.x > wrap) c.grp.position.x = -6;
    }
    for (const f of flames) {
      const k = 1 + Math.sin(animClock * 11 + f.position.x) * 0.25;
      f.scale.set(k, 1 + Math.sin(animClock * 13 + f.position.x) * 0.3, k);
    }
    if (snowPoints) {
      const pos = snowPoints.geometry.attributes.position;
      const n = pos.count;
      for (let i = 0; i < n; i++) {
        let y = pos.getY(i) - dt * (1.1 + (i % 5) * 0.22);
        let x = pos.getX(i) + Math.sin(animClock * 1.5 + i) * dt * 0.4;
        if (y < 0) { y = 16; x = (rt ? rt.player.x : 0) - 15 + Math.random() * 30; }
        pos.setY(i, y);
        pos.setX(i, x);
      }
      pos.needsUpdate = true;
    }
  }

  function updateFlagAndChecks(rt, dt) {
    if (flagMesh) {
      flagMesh.flag.rotation.x = Math.sin(animClock * 3) * 0.1;
      if (rt.player.state === 'win' || rt.player.state === 'pipe') {
        flagMesh.flag.position.y = Math.max(3.2, flagMesh.flag.position.y - dt * 3);
      }
    }
    for (const cp of checkpointMeshes) {
      const active = cp.c.taken;
      cp.mat.color.setHex(active ? 0xff4757 : 0x9aa0ac);
      cp.mat.emissive = cp.mat.emissive || new THREE.Color(0);
      cp.f.rotation.y = Math.sin(animClock * 2 + cp.c.x) * 0.2;
    }
    for (let i = 0; i < rt.movers.length && i < moverMeshes.length; i++) {
      const m = rt.movers[i];
      moverMeshes[i].position.set(m.px, m.py, 0);
    }
  }

  // ---------------------------------------------------------------- update principal
  function update(rt, dt) {
    if (!renderer || !rt) return;
    rtForShadow = rt;
    animClock += dt;

    updatePlayerVisual(rt.player, dt);
    syncMap(enemyMeshes, rt.enemies, buildEnemyMesh, updateEnemyVisual, dt);
    syncMap(itemMeshes, rt.items, it => buildItemMesh(it.kind), updateItemVisual, dt);
    syncMap(shotMeshes, rt.shots, s => {
      const m = buildShotMesh(s);
      if (s.kind === 'wave') m.rotation.z = Math.PI / 2;
      return m;
    }, (s, m) => {
      m.position.set(s.x, s.y + 0.1, s.z);
      m.rotation.y += 0.2;
    }, dt);
    syncMap(fireMeshes, rt.fireballs, () => buildFireMesh(), (f, m) => {
      m.position.set(f.x, f.y, f.z);
      m.rotation.x += 0.3; m.rotation.y += 0.25;
      if (Math.random() < 0.35 && fxPool.length < 40) spawnFx('fireflash', f.x, f.y, 1);
    }, dt);
    if (rt.boss) updateBossVisual(rt.boss, dt);

    updateCoins(rt, dt);
    updateBlocks(dt);
    updateFlagAndChecks(rt, dt);
    updateDecor(rt, dt);
    updateFx(dt);
    updateCamera(rt, dt);
    renderer.render(scene, camera);
  }

  // ============================================================= REAÇÕES A EVENTOS
  function blockKey(prefix, tx, ty) {
    return prefix + (tx + 0.5) + '_' + (ty + 0.5);
  }

  function onEvent(ev, rt) {
    if (!renderer) return;
    switch (ev.type) {
      case 'coin': {
        if (coinTiles) {
          for (const c of coinTiles) {
            if (c.alive && Math.abs(c.x - ev.x) < 0.6 && Math.abs(c.y - ev.y) < 0.6) { c.alive = false; break; }
          }
        }
        spawnFx('sparkle', ev.x, ev.y, 5);
        break;
      }
      case 'block-coin':
        spawnFx('coinpop', ev.x, ev.y + 0.4, 1);
        break;
      case 'bump': {
        const b = blockMeshes.get(blockKey('q', ev.x, ev.y)) || blockMeshes.get(blockKey('b', ev.x, ev.y));
        if (b) b.bumpT = 0.22;
        if (ev.tile === 5 && b) {   // virou USADO
          b.mat.color.setHex(0x8a6a4a);
          if (b.mat.emissive) b.mat.emissive.setHex(0);
        }
        spawnFx('dust', ev.x + 0.5, ev.y + 1, 3);
        break;
      }
      case 'break': {
        const b = blockMeshes.get(blockKey('b', ev.x, ev.y));
        if (b) { b.mesh.visible = false; }
        spawnFx('debris', ev.x + 0.5, ev.y + 0.5, 8);
        break;
      }
      case 'stomp': spawnFx('puff', ev.x, ev.y + 0.3, 6); break;
      case 'land': if (ev.hard) spawnFx('dust', rt.player.x, rt.player.y, 5); break;
      case 'jump': spawnFx('dust', rt.player.x, rt.player.y, 2); break;
      case 'powerup': spawnFx('ring', rt.player.x, rt.player.y + 0.5, 2); break;
      case 'checkpoint': {
        for (const cp of checkpointMeshes) {
          if (Math.abs(cp.c.x - ev.x) < 0.6) cp.c.taken = true;
        }
        break;
      }
      case 'goal':
        if (flagMesh) { flagMesh.mat.color.setHex(0x2fbf4f); }
        break;
      case 'fireball': spawnFx('fireflash', ev.x !== undefined ? ev.x : rt.player.x, rt.player.y + 0.5, 2); break;
      case 'pop': spawnFx('puff', ev.x, ev.y, 3); break;
      case 'boss-slam':
        spawnFx('dust', ev.x, ev.y + 0.2, 10);
        break;
      case 'boss-dead':
        spawnFx('sparkle', rt.boss ? rt.boss.x : 0, rt.boss ? rt.boss.y + 1 : 0, 12);
        break;
      case 'player-died':
        break;
    }
  }

  // ============================================================= API PÚBLICA
  function hasWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext &&
        (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }

  return {
    init, applyQuality, setAdaptScale, resize,
    buildLevel, clearLevel, update, onEvent,
    hasWebGL,
    get camera() { return camera; }
  };
})();

if (typeof window !== 'undefined') window.R3D = R3D;
