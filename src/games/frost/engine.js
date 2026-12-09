// 極寒キャンプ: ゲーム本体（three.js）。UI は FrostCamp.svelte、ここは描画とロジック。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAudio } from './audio.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const DAY_LEN = 150, NIGHT_START = 100, NIGHT_END = 146;
const WORLD_R = 50;
export const SAVE_KEY = 'frost-camp-v1';
const TYPES = ['wood', 'coal', 'meat'];
const FUEL = { wood: 8, coal: 25 };
export const ICON = { wood: '🪵', coal: '🪨', meat: '🍖' };
const COAL = { x: 26, z: -22 }; // 石炭の岩場（北東）

// かまどの段階: r=暖かい範囲, max=燃料の上限（秒）, cost=その段階へ上げる費用
const FURN = [null,
  { r: 9, max: 160 },
  { r: 12, max: 260, cost: { wood: 40, coal: 10 } },
  { r: 15, max: 380, cost: { wood: 90, coal: 40 } },
  { r: 18, max: 520, cost: { wood: 160, coal: 90, meat: 20 } },
  { r: 21, max: 680, cost: { wood: 260, coal: 160, meat: 50 } },
  { r: 24, max: 860, cost: { wood: 400, coal: 260, meat: 100 } },
];
const UPS = {
  coat: { name: '毛皮のコート', icon: '🧥', cost: (n) => ({ wood: 10 * n, meat: 8 * n }) },
  axe: { name: '鋼の斧', icon: '🪓', cost: (n) => ({ wood: 10 * n, coal: 8 * n }) },
  boots: { name: 'スノーブーツ', icon: '🥾', cost: (n) => ({ coal: 6 * n, meat: 6 * n }) },
};
const MAX_UP = 5;
const KIND = {
  tent: { name: 'テント', icon: '⛺', r: 1.2 },
  pile: { name: '資材置き場', icon: '📦', r: 0 },
  lumber: { name: '木こり小屋', icon: '🪓', r: 1.5 },
  mine: { name: '炭鉱', icon: '⛏️', r: 1.7 },
  heater: { name: 'ストーブ', icon: '🔥', r: 0.7 },
  furnace: { name: 'かまど', icon: '🔥', r: 0 },
  stoker: { name: '火夫小屋', icon: '🛢️', r: 1.5 },
  hunter: { name: '狩猟小屋', icon: '🏹', r: 1.5 },
  tower: { name: '見張り台', icon: '🗼', r: 1.0 },
  workshop: { name: '工房', icon: '🔨', r: 1.5 },
  up: { name: '', icon: '', r: 0 },
};
const JOBS = ['stoker', 'lumber', 'mine', 'hunter']; // 働き手を割り当てる優先順

const flvOf = (S) => 1 + (S.built.furnace || 0);
const P = (id, kind, x, z, levels, gate, extra = {}) => ({ id, kind, x, z, levels, gate, ...extra });
const PADS = [
  P('tent1', 'tent', -4.5, 4.5, [{ wood: 8 }], (s) => s.q >= 2),
  P('pile', 'pile', 5.2, 3.2, [{ wood: 12 }], (s) => s.q >= 4),
  P('lumber', 'lumber', -11, 3, [{ wood: 18 }, { wood: 45, coal: 10, flv: 2 }, { wood: 100, coal: 40, flv: 4 }], (s) => s.q >= 5),
  P('tent2', 'tent', -7, -0.5, [{ wood: 20 }], (s) => s.q >= 6),
  P('mine', 'mine', 14, -9, [{ wood: 25 }, { wood: 60, coal: 20, flv: 2 }, { wood: 130, coal: 70, flv: 4 }], (s) => s.q >= 7),
  P('heater', 'heater', 21, -16, [{ wood: 20, coal: 6 }], (s) => s.q >= 7),
  P('furnace', 'furnace', 0, -3.9, FURN.slice(2).map((f) => f.cost), (s) => s.q >= 8),
  P('stoker', 'stoker', 4.5, -6.5, [{ wood: 25, coal: 10 }, { wood: 80, coal: 40, flv: 3 }], (s) => s.q >= 9),
  P('tent3', 'tent', -1.5, 7.5, [{ wood: 30, coal: 5 }], (s) => s.q >= 9),
  P('hunter', 'hunter', -10, -8, [{ wood: 35, coal: 10 }, { wood: 90, coal: 30, meat: 10, flv: 3 }], (s) => s.q >= 10),
  P('tower1', 'tower', 8, 9.5, [{ wood: 40, coal: 20 }], (s) => s.q >= 12),
  P('workshop', 'workshop', 10, 1.5, [{ wood: 40, meat: 10 }], (s) => s.q >= 13),
  P('up_coat', 'up', 13.6, 2.2, null, (s) => s.built.workshop > 0, { up: 'coat' }),
  P('up_axe', 'up', 13.6, -0.6, null, (s) => s.built.workshop > 0, { up: 'axe' }),
  P('up_boots', 'up', 13.6, -3.4, null, (s) => s.built.workshop > 0, { up: 'boots' }),
  P('tent4', 'tent', -5, -8, [{ wood: 45, coal: 10 }], (s) => s.q >= 12 && flvOf(s) >= 3),
  P('tent5', 'tent', 2.5, 10.5, [{ wood: 55, coal: 15 }], (s) => s.q >= 12 && flvOf(s) >= 3),
  P('heater2', 'heater', -21, 16, [{ wood: 30, coal: 15 }], (s) => flvOf(s) >= 3),
  P('tent6', 'tent', -8.5, 7.5, [{ wood: 70, coal: 25 }], (s) => flvOf(s) >= 4),
  P('tower2', 'tower', -12.5, 12, [{ wood: 70, coal: 40 }], (s) => flvOf(s) >= 4),
  P('tent7', 'tent', -1, -10.5, [{ wood: 90, coal: 35, meat: 10 }], (s) => flvOf(s) >= 5),
  P('tent8', 'tent', 5.5, 13.5, [{ wood: 110, coal: 45, meat: 15 }], (s) => flvOf(s) >= 5),
  P('tower3', 'tower', 18, -21, [{ wood: 120, coal: 70 }], (s) => flvOf(s) >= 5),
];
const PILE = { wood: { x: 3.6, z: 3.2 }, coal: { x: 5.2, z: 3.2 }, meat: { x: 6.8, z: 3.2 } };

export function createGame({ canvas, root, labelsEl, ui }) {
  const snd = createAudio();
  // 位置つき効果音（プレイヤーから遠いほど小さく、16m 以上は鳴らさない）
  const sAt = (name, x, z, v = 1) => { const d = Math.hypot(x - player.x, z - player.z); if (d < 16) snd.play(name, v * (1 - d / 16)); };
  // =====================================================================
  // セーブデータ
  // =====================================================================
  const fresh = () => ({
    v: 1, q: 0, day: 1, time: 6, fuel: 0, everLit: false, built: {}, paid: {},
    stock: { wood: 0, coal: 0, meat: 0 }, pop: 2, rescued: 0, kills: 0, coalFed: 0,
    blizzDone: 0, nextBlizz: 0, best: 1,
  });
  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.v === 1) return { ...fresh(), ...s, stock: { ...fresh().stock, ...s.stock } };
    } catch {}
    return fresh();
  };
  let S = load();
  const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch {} };
  const flv = () => flvOf(S);
  const heatR = () => FURN[flv()].r;
  const maxFuel = () => FURN[flv()].max;
  const lit = () => S.fuel > 0;
  const up = (k) => S.built['up_' + k] || 0;
  const beds = () => 2 + 3 * PADS.filter((p) => p.kind === 'tent' && S.built[p.id]).length;

  let seed = 20261208;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = Math.random;

  // =====================================================================
  // 描画の土台
  // =====================================================================
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const DAY_SKY = new THREE.Color(0xd3e1ee), NIGHT_SKY = new THREE.Color(0x18213a), BLIZ_SKY = new THREE.Color(0xc9d2dc);
  scene.background = DAY_SKY.clone();
  scene.fog = new THREE.Fog(0xd3e1ee, 30, 90);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 300);
  const hemi = new THREE.HemisphereLight(0xeef4ff, 0x8fa4bd, 1.7);
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 100 });
  sun.shadow.bias = -0.0006;
  scene.add(hemi, sun, sun.target);
  const fireLight = new THREE.PointLight(0xff8a3a, 0, 40, 1);
  fireLight.position.set(0, 4, 0);
  scene.add(fireLight);

  const matCache = new Map();
  const lam = (c) => {
    if (!matCache.has(c)) matCache.set(c, new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
    return matCache.get(c);
  };
  const vc = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  // 部品を色付きで作って merge（1メッシュ=1ドローコール）
  const part = (geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    g.scale(s[0], s[1], s[2]); g.rotateX(r[0]); g.rotateY(r[1]); g.rotateZ(r[2]); g.translate(p[0], p[1], p[2]);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const merged = (parts) => mergeGeometries(parts);
  const meshOf = (geo, mat = vc) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; };
  const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const Cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
  const Cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);
  const Ico = (r) => new THREE.DodecahedronGeometry(r);

  // ---------- 形 ----------
  const SNOW = 0xf3f7fd, WOOD = 0x7a5132, DARK = 0x3b2a1e, PINE = 0x2c5a4c, STONE = 0x6d7584;
  const TREE = merged([
    part(Cyl(0.16, 0.22, 1.0, 6), WOOD, [0, 0.5, 0]),
    part(Cone(1.25, 1.5, 7), PINE, [0, 1.55, 0]),
    part(Cone(0.95, 0.5, 7), SNOW, [0, 2.0, 0]),
    part(Cone(1.0, 1.3, 7), 0x336a58, [0, 2.3, 0]),
    part(Cone(0.72, 0.45, 7), SNOW, [0, 2.75, 0]),
    part(Cone(0.7, 1.1, 7), PINE, [0, 3.0, 0]),
    part(Cone(0.38, 0.5, 7), SNOW, [0, 3.35, 0]),
  ]);
  const STUMP = merged([
    part(Cyl(0.2, 0.25, 0.35, 7), WOOD, [0, 0.17, 0]),
    part(Cyl(0.19, 0.19, 0.04, 7), 0xd2ad78, [0, 0.36, 0]),
    part(Ico(0.35), SNOW, [0.3, 0.05, 0.1], [0, 0, 0], [1, 0.4, 1]),
  ]);
  const coalBits = [[0.55, 0.75, 0.45], [-0.5, 0.6, 0.5], [0.2, 0.45, 0.85], [-0.6, 0.85, -0.3], [0.65, 0.5, -0.4], [0, 1.0, 0.55]];
  const ROCK = merged([
    part(Ico(0.95), STONE, [0, 0.5, 0], [0, 0, 0], [1, 0.75, 1]),
    part(Ico(0.6), 0x5b6270, [0.75, 0.35, 0.35]),
    part(Ico(0.62), SNOW, [0, 1.0, 0], [0, 0, 0], [1, 0.32, 1]),
    ...coalBits.map((p) => part(Ico(0.2), 0x1c1e24, p)),
  ]);
  const PEBBLE = merged([
    part(Ico(0.5), STONE, [0, 0.15, 0], [0, 0, 0], [1, 0.35, 1]),
    part(Ico(0.3), 0x5b6270, [0.5, 0.1, 0.2], [0, 0, 0], [1, 0.5, 1]),
  ]);
  const ITEM_GEO = {
    wood: merged([part(Cyl(0.11, 0.11, 0.62, 6), 0x8a5a36, [0, 0, 0], [0, 0, Math.PI / 2]), part(Cyl(0.1, 0.1, 0.63, 6), 0xd9b27c, [0, 0, 0], [0, 0, Math.PI / 2], [0.6, 1, 0.6])]),
    coal: merged([part(Ico(0.17), 0x24262c), part(Ico(0.12), 0x3a3d45, [0.12, 0.02, 0.05])]),
    meat: merged([part(Ico(0.17), 0xb8473b, [0, 0, 0], [0, 0, 0], [1.3, 0.8, 1]), part(Cyl(0.04, 0.04, 0.3, 5), 0xf4ede0, [0.22, 0, 0], [0, 0, Math.PI / 2])]),
  };
  const makeItem = (t) => { const m = new THREE.Mesh(ITEM_GEO[t], vc); m.castShadow = true; return m; };

  // =====================================================================
  // 地面・背景
  // =====================================================================
  {
    const g = new THREE.PlaneGeometry(200, 200, 100, 100);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      const e = Math.max(0, r - WORLD_R - 2);
      pos.setY(i, e > 0 ? Math.pow(e / 8, 1.6) * (2.2 + Math.sin(x * 0.2) * Math.cos(z * 0.23) * 1.2) : 0);
      const n = Math.sin(x * 0.9 + z * 0.4) * Math.cos(z * 0.7 - x * 0.3) * 0.5 + 0.5;
      c.setHSL(0.58, 0.35, 0.9 + n * 0.07);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ground.receiveShadow = true;
    scene.add(ground);

    // 遠くの山
    const mts = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * TAU + rnd() * 0.15, r = 78 + rnd() * 14, h = 14 + rnd() * 20, w = 10 + rnd() * 9;
      mts.push(part(Cone(w, h, 6), 0x8d9bb0, [Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r], [0, rnd() * 3, 0]));
      mts.push(part(Cone(w * 0.42, h * 0.42, 6), SNOW, [Math.cos(a) * r, h - h * 0.21 - 1 + 0.05, Math.sin(a) * r], [0, rnd() * 3, 0]));
    }
    // 外周の森（飾り。切れない）
    for (let i = 0; i < 110; i++) {
      const a = rnd() * TAU, r = WORLD_R + 3 + rnd() * 16, s = 0.9 + rnd() * 0.8;
      const t = TREE.clone();
      t.scale(s, s, s); t.translate(Math.cos(a) * r, Math.max(0, Math.pow(Math.max(0, r - WORLD_R - 2) / 8, 1.6) * 2) - 0.2, Math.sin(a) * r);
      mts.push(t);
    }
    // 雪だまり
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = 16 + rnd() * 34;
      mts.push(part(Ico(0.4 + rnd() * 0.6), 0xe8eef8, [Math.cos(a) * r, 0, Math.sin(a) * r], [0, rnd() * 3, 0], [1.6, 0.28, 1.2]));
    }
    const deco = meshOf(merged(mts));
    deco.castShadow = false;
    scene.add(deco);
  }

  // 暖かい範囲の表示（雪をオレンジに染める円）
  const radialTex = (stops) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const x = cv.getContext('2d'), gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const heatTex = radialTex([[0, 'rgba(255,170,90,0.55)'], [0.75, 'rgba(255,150,70,0.28)'], [0.97, 'rgba(255,130,60,0.18)'], [1, 'rgba(255,130,60,0)']]);
  const discGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2);
  const heatMat = new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, depthWrite: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.7, depthWrite: false });
  const mkHeat = (y) => {
    const d = new THREE.Mesh(discGeo, heatMat), r = new THREE.Mesh(ringGeo, ringMat);
    d.position.y = y; r.position.y = y + 0.005; d.renderOrder = r.renderOrder = 1;
    scene.add(d, r); return { d, r, cur: 0 };
  };
  const heat = mkHeat(0.02);

  // 雪
  const SNOW_N = 3000;
  const snowPos = new Float32Array(SNOW_N * 3), snowVel = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i++) {
    snowPos[i * 3] = (R() - 0.5) * 50; snowPos[i * 3 + 1] = R() * 18; snowPos[i * 3 + 2] = (R() - 0.5) * 50;
    snowVel[i] = 1.2 + R() * 1.6;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.9, depthWrite: false });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  scene.add(snow);

  // =====================================================================
  // 小物: 飛んでいくアイテム・アニメ・ラベル
  // =====================================================================
  const _a = new V3(), _b = new V3();
  const flights = [];
  function fly(mesh, from, to, dur, done, h = 1.3) {
    scene.add(mesh); mesh.position.copy(from);
    flights.push({ mesh, a: from.clone(), to, t: 0, dur, done, h, spin: (R() - 0.5) * 12 });
  }
  function updFlights(dt) {
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur), to = typeof f.to === 'function' ? f.to() : f.to;
      f.mesh.position.lerpVectors(f.a, to, k);
      f.mesh.position.y += Math.sin(k * Math.PI) * f.h;
      f.mesh.rotation.y += f.spin * dt;
      if (k >= 1) { flights.splice(i, 1); f.done?.(); }
    }
  }
  const tweens = [];
  const tween = (dur, fn, done) => tweens.push({ t: 0, dur, fn, done });
  function updTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i]; w.t += dt;
      const k = Math.min(1, w.t / w.dur); w.fn(k);
      if (k >= 1) { tweens.splice(i, 1); w.done?.(); }
    }
  }
  const backOut = (k) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };
  const popIn = (obj, base = 1) => tween(0.55, (k) => obj.scale.setScalar(Math.max(0.01, backOut(k)) * base));
  const puffGeo = Ico(0.35);
  function burst(x, z, color = 0xffffff, n = 16, y = 0.6) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
      const a = (i / n) * TAU + R() * 0.3, sp = 2.5 + R() * 2;
      m.position.set(x, y, z); scene.add(m);
      tween(0.7, (k) => {
        m.position.set(x + Math.cos(a) * sp * k, y + Math.sin(k * Math.PI) * 1.2, z + Math.sin(a) * sp * k);
        m.scale.setScalar(1 - k * 0.6); m.material.opacity = 1 - k;
      }, () => { scene.remove(m); m.material.dispose(); });
    }
  }

  const labels = [];
  function mkLabel(cls = '') {
    const el = document.createElement('div');
    el.className = 'lbl ' + cls; el.style.display = 'none';
    labelsEl.appendChild(el);
    const L = {
      el, pos: new V3(), show: false, html: null,
      set(h) { if (h !== this.html) { this.html = h; el.innerHTML = h; } },
      kill() { el.remove(); labels.splice(labels.indexOf(L), 1); },
    };
    labels.push(L);
    return L;
  }
  function updLabels() {
    const w = root.clientWidth, h = root.clientHeight;
    for (const L of labels) {
      let vis = L.show;
      if (vis) {
        _a.copy(L.pos).project(camera);
        vis = _a.z < 1 && Math.abs(_a.x) < 1.15 && Math.abs(_a.y) < 1.15;
        if (vis) L.el.style.transform = `translate(${((_a.x + 1) / 2) * w}px,${((1 - _a.y) / 2) * h}px) translate(-50%,-100%)`;
      }
      const d = vis ? '' : 'none';
      if (L.el.style.display !== d) L.el.style.display = d;
    }
  }

  // 背中に積む荷物
  class Carrier {
    constructor(g, cap, y0 = 1.0, bz = -0.34) { this.g = g; this.cap = cap; this.items = []; this.y0 = y0; this.bz = bz; }
    get n() { return this.items.length; }
    space() { return this.cap - this.items.length; }
    count(t) { let c = 0; for (const it of this.items) if (it.type === t) c++; return c; }
    slot(i, v) {
      const n = this.items.length, c = n <= 16 ? 2 : n <= 40 ? 3 : 4; // 多いほど列を増やして高さを抑える
      return v.set(((i % c) - (c - 1) / 2) * 0.3, this.y0 + Math.floor(i / c) * 0.24, this.bz - (c > 3 ? 0.1 : 0));
    }
    add(type, from) {
      const it = { type, mesh: makeItem(type), flying: true, tp: new V3() };
      this.items.push(it);
      const land = () => {
        if (!this.items.includes(it)) { scene.remove(it.mesh); return; }
        this.g.add(it.mesh); it.flying = false; this.layout();
        it.mesh.position.copy(it.tp); it.mesh.rotation.set(0, 0, 0);
      };
      if (!from) return land();
      fly(it.mesh, from, () => this.g.localToWorld(this.slot(Math.max(0, this.items.indexOf(it)), _b)), 0.32, land, 1.0);
    }
    take(pred) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i];
        if (it.flying || !pred(it.type)) continue;
        this.items.splice(i, 1);
        const wp = it.mesh.getWorldPosition(new V3());
        this.g.remove(it.mesh); this.layout();
        return { type: it.type, mesh: it.mesh, wp };
      }
      return null;
    }
    layout() { this.items.forEach((it, i) => { this.slot(i, it.tp); it.mesh.visible = i < 80; }); }
    update(dt) { const k = Math.min(1, dt * 14); for (const it of this.items) if (!it.flying) it.mesh.position.lerp(it.tp, k); }
    clear() { for (const it of this.items) it.mesh.parent?.remove(it.mesh); this.items = []; }
  }

  // =====================================================================
  // 人・オオカミ
  // =====================================================================
  const PG = {
    body: Box(0.52, 0.62, 0.34), leg: Box(0.18, 0.5, 0.2).translate(0, -0.25, 0), arm: Box(0.14, 0.5, 0.16).translate(0, -0.22, 0),
    head: Box(0.36, 0.34, 0.34), hat: Box(0.42, 0.2, 0.42), pom: Ico(0.09), scarf: Box(0.44, 0.1, 0.38), eye: Box(0.06, 0.06, 0.02),
    handle: Box(0.06, 0.62, 0.06).translate(0, -0.5, 0.05), blade: Box(0.04, 0.22, 0.26).translate(0, -0.74, 0.18),
  };
  const COATS = [0x6b8e3a, 0xa0522d, 0x4f6d8f, 0x8e4a6b, 0x7a6a4f, 0x3f7f7a, 0xb07a2a];
  function makePerson(coat, hatC = 0xeee6d8, axe = false) {
    const g = new THREE.Group(), inner = new THREE.Group();
    g.add(inner);
    const m = (geo, mat, x, y, z, par = inner) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    const grp = (x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); inner.add(o); return o; };
    const legL = grp(-0.13, 0.55, 0), legR = grp(0.13, 0.55, 0);
    m(PG.leg, lam(0x33384a), 0, 0, 0, legL); m(PG.leg, lam(0x33384a), 0, 0, 0, legR);
    m(PG.body, lam(coat), 0, 0.86, 0);
    m(PG.scarf, lam(0xc8443c), 0, 1.17, 0);
    m(PG.head, lam(0xf0c9a0), 0, 1.38, 0);
    m(PG.eye, lam(0x222222), -0.08, 1.4, 0.172); m(PG.eye, lam(0x222222), 0.08, 1.4, 0.172);
    m(PG.hat, lam(hatC), 0, 1.6, 0); m(PG.pom, lam(0xffffff), 0, 1.75, 0);
    const armL = grp(-0.33, 1.12, 0), armR = grp(0.33, 1.12, 0);
    m(PG.arm, lam(coat), 0, 0, 0, armL); m(PG.arm, lam(coat), 0, 0, 0, armR);
    if (axe) { m(PG.handle, lam(WOOD), 0, 0, 0, armR); m(PG.blade, lam(0xc8d0da), 0, 0, 0, armR); }
    return { g, inner, legL, legR, armL, armR, phase: R() * 6, swing: 0 };
  }
  function animPerson(p, moving, dt) {
    if (moving) p.phase += dt * 11;
    const s = moving ? Math.sin(p.phase) * 0.7 : 0;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.armL.rotation.x = -s * 0.7;
    if (p.swing > 0) {
      p.swing = Math.max(0, p.swing - dt);
      const k = 1 - p.swing / 0.28;
      p.armR.rotation.x = k < 0.35 ? -2.9 * (k / 0.35) : -2.9 + 2.1 * ((k - 0.35) / 0.65);
    } else p.armR.rotation.x = s * 0.7;
    p.inner.position.y = moving ? Math.abs(Math.sin(p.phase)) * 0.06 : 0;
  }
  const setLying = (p, on) => { p.inner.rotation.x = on ? -Math.PI / 2 : 0; p.inner.position.z = on ? 0.15 : 0; if (on) p.inner.position.y = 0.2; };

  const WG = {
    body: Box(0.5, 0.45, 1.1), head: Box(0.4, 0.38, 0.42), snout: Box(0.2, 0.16, 0.28), ear: Cone(0.08, 0.2, 4),
    tail: Box(0.12, 0.12, 0.55), leg: Box(0.12, 0.45, 0.12).translate(0, -0.22, 0), eye: Box(0.07, 0.05, 0.02),
  };
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd24a });
  function makeWolf() {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const mat = new THREE.MeshLambertMaterial({ color: 0x8b929e, flatShading: true });
    const m = (geo, x, y, z, par = inner, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    m(WG.body, 0, 0.62, 0); m(WG.head, 0, 0.84, 0.66); m(WG.snout, 0, 0.75, 0.95);
    m(WG.ear, -0.12, 1.1, 0.6); m(WG.ear, 0.12, 1.1, 0.6);
    m(WG.tail, 0, 0.72, -0.75).rotation.x = -0.6;
    m(WG.eye, -0.1, 0.9, 0.875, inner, eyeMat); m(WG.eye, 0.1, 0.9, 0.875, inner, eyeMat);
    const legs = [[-0.17, 0.38], [0.17, 0.38], [-0.17, -0.38], [0.17, -0.38]].map(([x, z]) => {
      const l = new THREE.Group(); l.position.set(x, 0.45, z); inner.add(l); m(WG.leg, 0, 0, 0, l); return l;
    });
    return { g, inner, legs, mat, phase: 0 };
  }

  // =====================================================================
  // 建物
  // =====================================================================
  const hutParts = (wall, roof = SNOW) => [
    part(Box(2.2, 1.3, 1.8), wall, [0, 0.65, 0]),
    part(Cone(1.8, 0.95, 4), roof, [0, 1.77, 0], [0, Math.PI / 4, 0]),
    part(Box(0.5, 0.8, 0.06), DARK, [0, 0.4, 0.91]),
    part(Box(0.4, 0.3, 0.06), 0xffd27a, [0.7, 0.8, 0.91]),
  ];
  const logPile = (x, z) => [0, 1, 2].map((i) => part(Cyl(0.15, 0.15, 1.1, 6), 0x8a5a36, [x, 0.15 + (i === 2 ? 0.26 : 0), z + (i === 2 ? 0 : (i - 0.5) * 0.32)], [Math.PI / 2, 0, 0]));
  const BLD = {
    tent: () => merged([
      part(Cone(1.3, 1.9, 4), 0xd98c4a, [0, 0.95, 0], [0, Math.PI / 4, 0]),
      part(Cone(0.5, 0.7, 4), SNOW, [0, 1.58, 0], [0, Math.PI / 4, 0]),
      part(Box(0.55, 0.85, 0.1), DARK, [0, 0.42, 0.62], [-0.33, 0, 0]),
    ]),
    lumber: () => merged([...hutParts(0x8a5d3b), ...logPile(1.55, 0.2), part(Box(0.5, 0.5, 0.5), 0x9c7550, [-1.5, 0.25, 0.4])]),
    stoker: () => merged([...hutParts(0x5f5a55), part(Box(0.8, 0.5, 0.9), 0x3d3f45, [1.55, 0.35, 0.2]), part(Ico(0.32), 0x1c1e24, [1.55, 0.7, 0.2], [0, 0, 0], [1.2, 0.6, 1.2])]),
    hunter: () => merged([...hutParts(0x6e5a44), part(Box(0.1, 1.3, 0.1), WOOD, [1.5, 0.65, -0.4]), part(Box(0.1, 1.3, 0.1), WOOD, [1.5, 0.65, 0.4]), part(Box(0.08, 0.08, 1.0), WOOD, [1.5, 1.25, 0]), part(Box(0.05, 0.7, 0.7), 0xb49a76, [1.5, 0.85, 0])]),
    workshop: () => merged([...hutParts(0x7c4f3a), part(Box(0.4, 1.1, 0.4), STONE, [0.6, 2.1, -0.4]), part(Box(0.5, 0.35, 0.3), 0x2e3138, [1.6, 0.45, 0.3]), part(Box(0.25, 0.25, 0.25), WOOD, [1.6, 0.13, 0.3])]),
    mine: () => merged([
      part(Ico(1.9), STONE, [0, 0.5, -0.3], [0, 0, 0], [1, 0.75, 1]),
      part(Ico(1.0), SNOW, [0, 1.8, -0.4], [0, 0, 0], [1.2, 0.35, 1.1]),
      part(Box(1.1, 1.2, 0.6), 0x15161a, [0, 0.6, 1.15]),
      part(Box(0.15, 1.3, 0.15), WOOD, [-0.6, 0.65, 1.45]), part(Box(0.15, 1.3, 0.15), WOOD, [0.6, 0.65, 1.45]),
      part(Box(1.45, 0.18, 0.18), WOOD, [0, 1.3, 1.45]),
      part(Box(0.7, 0.4, 0.5), 0x4a4d55, [1.3, 0.3, 1.6]), part(Ico(0.25), 0x1c1e24, [1.3, 0.55, 1.6]),
    ]),
    tower: () => merged([
      ...[[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].map(([x, z]) => part(Box(0.16, 3.3, 0.16), WOOD, [x, 1.65, z])),
      part(Box(1.7, 0.16, 1.7), 0x8a5d3b, [0, 3.3, 0]),
      part(Box(1.7, 0.5, 0.08), 0x8a5d3b, [0, 3.6, 0.82]), part(Box(1.7, 0.5, 0.08), 0x8a5d3b, [0, 3.6, -0.82]),
      part(Box(0.08, 0.5, 1.7), 0x8a5d3b, [0.82, 3.6, 0]), part(Box(0.08, 0.5, 1.7), 0x8a5d3b, [-0.82, 3.6, 0]),
      ...[[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].map(([x, z]) => part(Box(0.1, 0.9, 0.1), WOOD, [x, 4.0, z])),
      part(Cone(1.4, 0.9, 4), SNOW, [0, 4.85, 0], [0, Math.PI / 4, 0]),
    ]),
    pile: () => merged([
      ...[-1.6, 0, 1.6].map((x) => part(Box(1.35, 0.14, 1.9), 0x9c7550, [x, 0.07, 0])),
      part(Box(0.12, 0.7, 0.12), WOOD, [-2.35, 0.35, -0.9]), part(Box(0.7, 0.45, 0.06), 0xd8c09a, [-2.35, 0.8, -0.9]),
    ]),
  };
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.92 });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
  const flameMat3 = new THREE.MeshBasicMaterial({ color: 0xffb03a });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  const coldGlow = new THREE.Color(0x2a2522), hotGlow = new THREE.Color(0xff7a2a);
  const flames = []; // {outer, inner, base}
  function makeFlame(scale) {
    const f = new THREE.Group();
    const o = new THREE.Mesh(Cone(0.9, 1.9, 7), flameMat), m = new THREE.Mesh(Cone(0.65, 1.5, 6), flameMat3), i = new THREE.Mesh(Cone(0.42, 1.0, 6), flameMat2);
    o.position.y = 0.95; m.position.set(0.15, 0.85, 0.1); m.rotation.y = 0.5; i.position.y = 0.5;
    const side = [0, 1, 2].map((k) => { const c = new THREE.Mesh(Cone(0.35, 1.0, 5), flameMat); const a = (k / 3) * TAU; c.position.set(Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55); f.add(c); return c; });
    f.add(o, m, i); f.scale.setScalar(scale); f.userData.side = side;
    flames.push({ f, base: scale });
    return f;
  }
  function makeHeater() {
    const g = new THREE.Group();
    g.add(meshOf(merged([part(Cyl(0.55, 0.65, 0.8, 8), 0x3a3f4a, [0, 0.4, 0]), part(Cyl(0.7, 0.55, 0.25, 8), 0x2c3038, [0, 0.9, 0])])));
    const fl = makeFlame(0.45); fl.position.y = 0.95; g.add(fl);
    return g;
  }

  // かまど（中央）
  const furnace = new THREE.Group();
  {
    furnace.add(meshOf(merged([
      part(Cyl(2.0, 2.2, 0.5, 10), STONE, [0, 0.25, 0]),
      part(Cyl(1.4, 1.6, 1.6, 10), 0x3a3f4a, [0, 1.3, 0]),
      part(Cyl(1.47, 1.47, 0.14, 10), 0x9c7a3c, [0, 0.85, 0]),
      part(Cyl(1.43, 1.43, 0.14, 10), 0x9c7a3c, [0, 1.85, 0]),
      part(Cyl(1.75, 1.35, 0.45, 10), 0x2c3038, [0, 2.3, 0]),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => part(Box(0.25, 0.25, 0.25), STONE, [Math.cos((i / 8) * TAU) * 2.05, 0.6, Math.sin((i / 8) * TAU) * 2.05])),
    ])));
    for (let i = 0; i < 4; i++) {
      const grate = new THREE.Mesh(Box(0.7, 0.55, 0.08), glowMat);
      const a = (i / 4) * TAU + Math.PI / 4;
      grate.position.set(Math.sin(a) * 1.5, 1.3, Math.cos(a) * 1.5); grate.rotation.y = a;
      furnace.add(grate);
    }
    const fl = makeFlame(1); fl.position.y = 2.45; furnace.add(fl);
    furnace.userData.flame = fl;
    scene.add(furnace);
  }

  // 火の粉
  const SPARK_N = 60;
  const sparkPos = new Float32Array(SPARK_N * 3), sparkLife = new Float32Array(SPARK_N);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xffb347, size: 0.22, transparent: true, depthWrite: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  for (let i = 0; i < SPARK_N; i++) sparkLife[i] = R() * 2;
  function updSparks(dt, on) {
    sparks.visible = on;
    if (!on) return;
    const s = furnace.scale.x;
    for (let i = 0; i < SPARK_N; i++) {
      const j = i * 3;
      sparkLife[i] -= dt;
      if (sparkLife[i] <= 0) {
        sparkLife[i] = 1.2 + R() * 1.2;
        sparkPos[j] = (R() - 0.5) * 1.6 * s; sparkPos[j + 1] = 3.2 * s; sparkPos[j + 2] = (R() - 0.5) * 1.6 * s;
      }
      sparkPos[j] += Math.sin(i + sparkLife[i] * 3) * dt * 0.8;
      sparkPos[j + 1] += dt * (2.2 + (i % 4) * 0.4);
    }
    sparkGeo.attributes.position.needsUpdate = true;
  }

  // =====================================================================
  // 資源（木・石炭の岩）
  // =====================================================================
  const nodes = [];
  function addNode(type, x, z) {
    const s = type === 'wood' ? 0.85 + rnd() * 0.4 : 0.9 + rnd() * 0.3;
    const n = { type, x, z, r: type === 'wood' ? 0.5 : 0.95, max: type === 'wood' ? 4 : 6, regen: 0, shake: 0, res: null, s };
    n.amt = n.max;
    n.full = meshOf(type === 'wood' ? TREE : ROCK); n.stub = meshOf(type === 'wood' ? STUMP : PEBBLE);
    const ry = rnd() * TAU;
    for (const m of [n.full, n.stub]) { m.position.set(x, 0, z); m.rotation.y = ry; m.scale.setScalar(s); scene.add(m); }
    n.stub.visible = false;
    nodes.push(n);
  }
  {
    const ok = (x, z, gap) => nodes.every((n) => Math.hypot(n.x - x, n.z - z) > gap) && PADS.every((p) => Math.hypot(p.x - x, p.z - z) > 3.4 && Math.hypot(p.x - x, p.z + 2.4 - z) > 3);
    let tries = 0;
    while (nodes.filter((n) => n.type === 'coal').length < 14 && tries++ < 2000) {
      const a = rnd() * TAU, r = 3 + rnd() * 9, x = COAL.x + Math.cos(a) * r, z = COAL.z + Math.sin(a) * r;
      if (Math.hypot(x, z) < WORLD_R - 3 && ok(x, z, 2.9)) addNode('coal', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'coal').length < 21 && tries++ < 2000) {
      const a = rnd() * TAU, r = 32 + rnd() * 14, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (ok(x, z, 6)) addNode('coal', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'wood').length < 95 && tries++ < 6000) {
      const a = rnd() * TAU, r = 13 + Math.sqrt(rnd()) * 35, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - COAL.x, z - COAL.z) > 13 && ok(x, z, 2.5)) addNode('wood', x, z);
    }
  }
  function deplete(n) {
    n.amt = 0; n.regen = n.type === 'wood' ? 35 : 45;
    n.full.visible = false; n.stub.visible = true;
    burst(n.x, n.z, 0xffffff, 8, 0.8);
    rebuildColliders();
  }

  // =====================================================================
  // 当たり判定
  // =====================================================================
  let colliders = [];
  function rebuildColliders() {
    colliders = [{ x: 0, z: 0, r: 2.1 }];
    for (const n of nodes) colliders.push({ x: n.x, z: n.z, r: n.amt > 0 ? (n.type === 'wood' ? 0.45 : 0.9) * n.s : 0.25 });
    for (const p of pads) if (S.built[p.id] && KIND[p.kind].r) colliders.push({ x: p.x, z: p.z, r: KIND[p.kind].r });
  }
  function pushOut(o, rad) {
    for (const c of colliders) {
      const dx = o.x - c.x, dz = o.z - c.z, rr = c.r + rad;
      if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
      const d = Math.hypot(dx, dz);
      if (d < rr && d > 1e-4) { o.x = c.x + (dx / d) * rr; o.z = c.z + (dz / d) * rr; }
    }
    const r = Math.hypot(o.x, o.z);
    if (r > WORLD_R) { o.x *= WORLD_R / r; o.z *= WORLD_R / r; }
  }
  const angLerp = (a, b, k) => { let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * k; };
  // 目的地へ歩く。着いたら true
  function moveTo(o, tx, tz, speed, dt, stop = 0.15) {
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d <= stop) { o.moving = false; return true; }
    const st = Math.min(d, speed * dt);
    o.x += (dx / d) * st; o.z += (dz / d) * st;
    o.face = angLerp(o.face, Math.atan2(dx, dz), Math.min(1, dt * 12));
    o.moving = true;
    pushOut(o, 0.35);
    return false;
  }
  const faceTo = (o, x, z, dt) => { o.face = angLerp(o.face, Math.atan2(x - o.x, z - o.z), Math.min(1, dt * 12)); };

  // =====================================================================
  // 建設マス
  // =====================================================================
  const padTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,0.28)'; x.beginPath(); x.roundRect(8, 8, 112, 112, 18); x.fill();
    x.strokeStyle = '#ffffff'; x.lineWidth = 7; x.setLineDash([16, 10]); x.beginPath(); x.roundRect(8, 8, 112, 112, 18); x.stroke();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const padGeo = new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2);
  const fillGeo = new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2).translate(0, 0, -1.15);
  const pads = PADS.map((d) => {
    const p = { ...d, pend: { wood: 0, coal: 0, meat: 0 }, bld: null };
    p.grp = new THREE.Group();
    p.plate = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ map: padTex, transparent: true, depthWrite: false }));
    p.fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: 0x7cf0a0, transparent: true, opacity: 0.45, depthWrite: false }));
    p.fill.position.set(0, 0.01, 1.15);
    p.grp.add(p.plate, p.fill);
    p.grp.position.y = 0.03; p.grp.renderOrder = 2;
    scene.add(p.grp);
    p.label = mkLabel('pad');
    return p;
  });
  const padById = Object.fromEntries(pads.map((p) => [p.id, p]));
  const padLevel = (p) => S.built[p.id] || 0;
  function padCost(p) {
    const lv = padLevel(p);
    if (p.kind === 'up') return lv >= MAX_UP ? null : UPS[p.up].cost(lv + 1);
    return p.levels[lv] || null;
  }
  function padActive(p) {
    if (!p.gate(S)) return false;
    const c = padCost(p);
    return !!c && !(c.flv && flv() < c.flv);
  }
  function padPos(p) {
    // 建った後の強化マスは建物の手前
    if (padLevel(p) > 0 && p.kind !== 'up' && p.kind !== 'furnace') return { x: p.x, z: p.z + 2.5 };
    return { x: p.x, z: p.z };
  }
  const paidOf = (p) => (S.paid[p.id] ||= {});
  const need = (p, t) => { const c = padCost(p); return c ? (c[t] || 0) - (paidOf(p)[t] || 0) - p.pend[t] : 0; };
  function padProgress(p) {
    const c = padCost(p); if (!c) return 1;
    let tot = 0, got = 0;
    for (const t of TYPES) if (c[t]) { tot += c[t]; got += Math.min(c[t], paidOf(p)[t] || 0); }
    return tot ? got / tot : 1;
  }
  function placeBuilding(p, anim) {
    if (p.bld) return;
    let o;
    if (p.kind === 'heater') o = makeHeater();
    else if (BLD[p.kind]) o = meshOf(BLD[p.kind]());
    else return;
    o.position.set(p.x, 0, p.z);
    scene.add(o);
    p.bld = o;
    if (p.kind === 'heater') p.heat = mkHeat(0.025);
    if (p.kind === 'pile') buildPileItems();
    if (anim) popIn(o);
  }
  function padTitle(p) {
    const lv = padLevel(p);
    if (p.kind === 'up') return `${UPS[p.up].icon} ${UPS[p.up].name} Lv${lv + 1}`;
    if (p.kind === 'furnace') return `🔥 かまど強化 Lv${flv() + 1}`;
    return `${KIND[p.kind].icon} ${KIND[p.kind].name}${lv > 0 ? ` Lv${lv + 1}` : ''}`;
  }
  function padHtml(p) {
    const c = padCost(p), paid = paidOf(p);
    const rows = TYPES.filter((t) => c[t]).map((t) => {
      const left = Math.max(0, c[t] - (paid[t] || 0));
      return `<span class="${left === 0 ? 'ok' : ''}">${ICON[t]}${left === 0 ? '✓' : left}</span>`;
    }).join('');
    return `<b>${padTitle(p)}</b><div class="cost">${rows}</div>`;
  }
  function completePad(p) {
    const lv = padLevel(p) + 1;
    S.built[p.id] = lv;
    delete S.paid[p.id];
    const pp = { x: p.x, z: p.z };
    if (p.kind === 'furnace') {
      say(`🔥 かまどが Lv${flv()} に！暖かい範囲が広がった`); snd.play('level');
      popIn(furnace, 1 + (flv() - 1) * 0.07);
      S.fuel = Math.min(maxFuel(), S.fuel + 40);
      burst(0, 0, 0xffb060, 24, 2);
    } else if (p.kind === 'up') {
      say(`${UPS[p.up].icon} ${UPS[p.up].name} が Lv${lv} になった！`); snd.play('level');
      burst(p.x, p.z, 0xffe27a, 16);
    } else {
      if (lv === 1) placeBuilding(p, true);
      else popIn(p.bld);
      const msg = {
        tent: '⛺ テント完成！寝床が増えた', pile: '📦 資材置き場ができた！仲間の集めた資材がここに貯まる',
        lumber: '🪓 木こり小屋！仲間が木を切ってくれる', mine: '⛏️ 炭鉱！仲間が石炭を掘ってくれる',
        heater: '🔥 ストーブ設置！周りが暖かい', stoker: '🛢️ 火夫小屋！かまどへの燃料補給を任せられる',
        hunter: '🏹 狩猟小屋！仲間が肉を獲ってくる', tower: '🗼 見張り台！オオカミを矢で追い払う', workshop: '🔨 工房！装備を強化できる',
      }[p.kind];
      say(lv > 1 ? `${KIND[p.kind].icon} ${KIND[p.kind].name} Lv${lv}！働き手が増えた` : msg);
      burst(pp.x, pp.z, 0xffffff, 18);
      snd.play('build');
    }
    rebuildColliders();
    save();
  }
  function payPad(p, carrier) {
    const it = carrier.take((t) => need(p, t) > 0);
    if (!it) return false;
    p.pend[it.type]++;
    const pp = padPos(p);
    sAt('put', pp.x, pp.z);
    fly(it.mesh, it.wp, new V3(pp.x, 0.3, pp.z), 0.28, () => {
      scene.remove(it.mesh);
      p.pend[it.type]--;
      const paid = paidOf(p);
      paid[it.type] = (paid[it.type] || 0) + 1;
      const c = padCost(p);
      if (c && TYPES.every((t) => (paid[t] || 0) >= (c[t] || 0))) completePad(p);
    });
    return true;
  }
  const padAt = (x, z) => {
    for (const p of pads) {
      if (!padActive(p)) continue;
      const pp = padPos(p);
      if (Math.abs(x - pp.x) < 1.3 && Math.abs(z - pp.z) < 1.3) return p;
    }
    return null;
  };

  // 資材置き場の山
  const pileItems = { wood: [], coal: [], meat: [] };
  const pileLabels = {};
  function buildPileItems() {
    for (const t of TYPES) {
      for (let i = 0; i < 24; i++) {
        const m = makeItem(t), c = i % 2, r = Math.floor(i / 2) % 3, l = Math.floor(i / 6);
        m.position.set(PILE[t].x + (c - 0.5) * 0.6, 0.25 + l * 0.24, PILE[t].z + (r - 1) * 0.55);
        if (t === 'wood') m.rotation.y = Math.PI / 2;
        m.visible = false; scene.add(m); pileItems[t].push(m);
      }
      pileLabels[t] = mkLabel('pile');
      pileLabels[t].pos.set(PILE[t].x, 1.9, PILE[t].z);
    }
  }
  const pileTop = (t) => new V3(PILE[t].x, 0.4 + Math.min(4, Math.ceil(S.stock[t] / 6)) * 0.24, PILE[t].z);
  function toPile(it) {
    sAt('put', PILE[it.type].x, PILE[it.type].z, 0.6);
    fly(it.mesh, it.wp, pileTop(it.type), 0.3, () => { scene.remove(it.mesh); S.stock[it.type]++; });
  }
  function takeFromPile(t, carrier) {
    if (S.stock[t] <= 0 || carrier.space() <= 0) return false;
    S.stock[t]--;
    carrier.add(t, pileTop(t));
    sAt('pick', PILE[t].x, PILE[t].z, 0.6);
    return true;
  }
  const pileAt = (x, z) => S.built.pile ? TYPES.find((t) => Math.abs(x - PILE[t].x) < 0.75 && Math.abs(z - PILE[t].z) < 1.05) : null;

  // かまどへ燃料
  let furnPend = 0;
  function feedFurnace(carrier, isPlayer) {
    const it = carrier.take((t) => FUEL[t] && S.fuel + furnPend + FUEL[t] <= maxFuel() + FUEL[t] * 0.5);
    if (!it) return false;
    furnPend += FUEL[it.type];
    fly(it.mesh, it.wp, new V3(0, 2.8, 0), 0.32, () => {
      scene.remove(it.mesh);
      furnPend -= FUEL[it.type];
      const was = lit();
      sAt('feed', 0, 0, isPlayer ? 1 : 0.6);
      S.fuel = Math.min(maxFuel(), S.fuel + FUEL[it.type]);
      if (isPlayer && it.type === 'coal') S.coalFed++;
      if (!was) onLit();
    }, 1.6);
    return true;
  }
  function onLit() {
    snd.play('lit');
    burst(0, 0, 0xffb060, 20, 2.5);
    if (!S.everLit) {
      S.everLit = true;
      say('🔥 火がついた！凍えていた仲間が目を覚ました');
      save();
    } else say('🔥 かまどに再び火が灯った');
  }

  // 地面に落ちたアイテム
  const drops = [];
  // mine=true はプレイヤーが降ろした物: 一度離れるまで拾わない・長く残る
  function dropItem(type, x, z, from, mine = false) {
    const m = makeItem(type);
    const a = R() * TAU, r = mine ? 0.7 + R() * 0.8 : R() * 0.7;
    const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    fly(m, from || new V3(x, 0.6, z), new V3(tx, 0.18, tz), 0.4, null, 1.2);
    m.rotation.y = R() * TAU;
    drops.push({ type, m, x: tx, z: tz, t: 0, mine, away: !mine });
  }

  // =====================================================================
  // プレイヤー
  // =====================================================================
  const pl = makePerson(0x2f6fd6, 0xc23b3b, true);
  scene.add(pl.g);
  const player = { x: 0, z: 4, face: Math.PI, moving: false, warmth: 100, hp: 5, swingCd: 0, depCd: 0, p: pl, carrier: new Carrier(pl.g, Infinity), hurt: 0 }; // プレイヤーは無制限に背負える
  const HP_MAX = 5;
  const keys = new Set();
  const joy = { x: 0, z: 0 };

  // =====================================================================
  // 生存者
  // =====================================================================
  const people = [];
  function spawnPerson(state, x, z) {
    const p = makePerson(COATS[Math.floor(R() * COATS.length)], [0xeee6d8, 0x6a7a8a, 0xc8a46a, 0x9a4a3a][Math.floor(R() * 4)]);
    scene.add(p.g);
    const o = { p, g: p.g, x, z, face: R() * TAU, state, job: null, carrier: new Carrier(p.g, 4), t: R() * 2, task: '', tx: x, tz: z, node: null, moving: false };
    if (state === 'wild' || state === 'sleep') setLying(p, true);
    if (state === 'wild') {
      o.label = mkLabel('bubble');
      o.mound = meshOf(merged([part(Ico(0.7), SNOW, [0, 0, 0], [0, 0, 0], [1.5, 0.5, 1.2])]));
      o.mound.position.set(x, 0, z + 0.3); scene.add(o.mound);
    }
    people.push(o);
    return o;
  }
  function initPeople() {
    for (let i = 0; i < S.pop; i++) {
      const a = (i / Math.max(2, S.pop)) * TAU + 0.6, r = 3 + (i % 3) * 0.8;
      spawnPerson(S.everLit ? 'idle' : 'sleep', Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  let wildT = 6;
  function spawnWild() {
    let x, z;
    if (S.rescued === 0) { x = 13; z = 13; }
    else {
      for (let k = 0; k < 30; k++) {
        const a = R() * TAU, r = heatR() + 8 + R() * 22;
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        if (Math.hypot(x, z) < WORLD_R - 2 && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 1)) break;
      }
    }
    spawnPerson('wild', x, z);
  }
  const freeBeds = () => beds() - S.pop - people.filter((o) => o.state === 'follow').length;

  function jobSlots() {
    const slots = [];
    for (const k of JOBS) for (const p of pads) if (p.kind === k) for (let i = 0; i < padLevel(p); i++) slots.push({ kind: k, pad: p, i });
    return slots;
  }
  function assignJobs() {
    if (!lit()) return;
    const slots = jobSlots();
    const workers = people.filter((o) => o.job);
    for (const s of slots) {
      if (workers.some((w) => w.job.pad === s.pad && w.job.i === s.i)) continue;
      const o = people.find((o) => o.state === 'idle' && !o.job);
      if (!o) break;
      o.job = s; o.state = 'work'; o.task = ''; o.t = 0;
    }
  }

  function updPerson(o, dt) {
    const p = o.p;
    if (o.state === 'wild') {
      const d = Math.hypot(player.x - o.x, player.z - o.z);
      o.label.pos.set(o.x, 1.4, o.z); o.label.show = true;
      const fb = freeBeds() > 0;
      o.label.set(fb ? '🥶 たすけて！' : '🛏️ 寝床が足りない');
      if (d < 2.3 && fb) {
        o.state = 'follow'; setLying(p, false); o.label.kill(); o.label = null;
        scene.remove(o.mound); o.mound = null;
        burst(o.x, o.z, 0xffffff, 10);
        say('🙌 生存者を見つけた！かまどまで連れて帰ろう'); snd.play('found');
      } else if (d < 2.3 && !o.warned) { o.warned = true; say('🛏️ 寝床が足りない…テントを建てよう'); }
      else if (d > 4) o.warned = false;
    } else if (o.state === 'follow') {
      const d = Math.hypot(player.x - o.x, player.z - o.z);
      if (d > 1.7) moveTo(o, player.x, player.z, 6.2 * (1 + 0.08 * up('boots')), dt, 1.6); else o.moving = false;
      if (Math.hypot(o.x, o.z) < Math.max(9, heatR()) && (lit() || Math.hypot(o.x, o.z) < 7)) {
        o.state = 'idle'; S.pop++; S.rescued++;
        say(`🎉 仲間が増えた！（${S.pop}人）`); snd.play('rescue');
        burst(o.x, o.z, 0xffe27a, 14);
        save();
      }
    } else if (o.state === 'sleep') {
      o.moving = false;
      if (lit()) { o.state = 'idle'; setLying(p, false); tween(0.6, (k) => { p.inner.position.y = Math.sin(k * Math.PI) * 0.6; }); }
    } else if (o.state === 'stun') {
      o.moving = false; o.t -= dt;
      if (o.t <= 0) { setLying(p, false); o.state = o.job ? 'work' : 'idle'; o.task = ''; }
    } else if (!lit() && S.everLit) {
      // 火が消えた: かまどのそばで震える
      const a = Math.atan2(o.z, o.x);
      if (moveTo(o, Math.cos(a) * 3, Math.sin(a) * 3, 3, dt, 0.4)) { faceTo(o, 0, 0, dt); p.inner.position.x = Math.sin(performance.now() * 0.05) * 0.03; }
    } else if (o.state === 'idle') {
      o.t -= dt;
      if (o.t <= 0) {
        const a = R() * TAU, r = 3 + R() * Math.min(5, heatR() - 4);
        o.tx = Math.cos(a) * r; o.tz = Math.sin(a) * r; o.t = 3 + R() * 5;
      }
      moveTo(o, o.tx, o.tz, 1.6, dt, 0.3);
    } else if (o.state === 'work') {
      work(o, dt);
    }
    p.g.position.set(o.x, 0, o.z);
    p.g.rotation.y = o.face;
    animPerson(p, o.moving, dt);
    o.carrier.update(dt);
  }

  function pickNode(type, o) {
    let best = null, bd = 1e9;
    for (const n of nodes) {
      if (n.type !== type || n.amt <= 0 || (n.res && n.res !== o)) continue;
      const d = Math.hypot(n.x - o.x, n.z - o.z) + Math.hypot(n.x - o.job.pad.x, n.z - o.job.pad.z) * 0.5;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function work(o, dt) {
    const k = o.job.kind;
    if (k === 'lumber' || k === 'mine') {
      const type = k === 'lumber' ? 'wood' : 'coal';
      if (o.task === 'return') {
        if (moveTo(o, PILE[type].x, PILE[type].z + 1.3, 3.6, dt, 0.3)) { o.task = 'drop'; o.t = 0; }
      } else if (o.task === 'drop') {
        o.t -= dt; faceTo(o, PILE[type].x, PILE[type].z, dt);
        if (o.t <= 0) { const it = o.carrier.take(() => true); if (it) { toPile(it); o.t = 0.12; } else o.task = ''; }
      } else {
        let n = o.node;
        if (!n || n.amt <= 0) {
          if (n) n.res = null;
          n = o.node = pickNode(type, o);
          if (!n) { if (o.carrier.n) o.task = 'return'; else moveTo(o, o.job.pad.x, o.job.pad.z + 2, 2, dt, 0.5); return; }
          n.res = o;
        }
        if (Math.hypot(n.x - o.x, n.z - o.z) > n.r * n.s + 0.85) { moveTo(o, n.x, n.z, 3.6, dt, n.r * n.s + 0.8); o.t = 0.6; }
        else {
          o.moving = false; faceTo(o, n.x, n.z, dt);
          o.t -= dt;
          if (o.t <= 0) {
            o.t = 1.1; o.p.swing = 0.28;
            hitNode(n, o.carrier);
            if (n.amt <= 0) { n.res = null; o.node = null; }
            if (o.carrier.space() <= 0) { o.task = 'return'; if (o.node) { o.node.res = null; o.node = null; } }
          }
        }
      }
    } else if (k === 'stoker') {
      const pad = o.job.pad;
      if (o.task === 'fetch') {
        const t = o.fetchType;
        if (moveTo(o, PILE[t].x, PILE[t].z - 1.3, 3.4, dt, 0.3)) { o.task = 'load'; o.t = 0; }
      } else if (o.task === 'load') {
        o.t -= dt; faceTo(o, PILE[o.fetchType].x, PILE[o.fetchType].z, dt);
        if (o.t <= 0) {
          o.t = 0.1;
          if (!(o.carrier.n < 6 && takeFromPile(o.fetchType, o.carrier))) o.task = o.carrier.n ? 'deliver' : '';
        }
      } else if (o.task === 'deliver') {
        const a = Math.atan2(o.z, o.x);
        if (moveTo(o, Math.cos(a) * 2.7, Math.sin(a) * 2.7, 3.4, dt, 0.35)) { o.task = 'feed'; o.t = 0; }
      } else if (o.task === 'feed') {
        o.t -= dt; faceTo(o, 0, 0, dt);
        if (o.t <= 0) { o.t = 0.15; if (!feedFurnace(o.carrier, false)) o.task = ''; }
      } else {
        if (o.carrier.n && S.fuel < maxFuel() - 25) o.task = 'deliver';
        else if (o.carrier.n < 6 && S.fuel < maxFuel() - 30 && S.stock.coal + S.stock.wood > 0 && S.built.pile) {
          o.fetchType = S.stock.coal > 0 ? 'coal' : 'wood'; o.task = 'fetch';
        } else moveTo(o, pad.x - 0.8, pad.z + 2.0, 2, dt, 0.4);
      }
    } else if (k === 'hunter') {
      if (o.task === 'out') {
        if (moveTo(o, o.tx, o.tz, 3.8, dt, 0.5)) { o.task = 'away'; o.t = 14; o.g.visible = false; }
      } else if (o.task === 'away') {
        o.t -= dt;
        if (o.t <= 0) {
          o.g.visible = true; o.task = 'home';
          const n = 2 + padLevel(o.job.pad);
          for (let i = 0; i < n; i++) o.carrier.add('meat');
        }
      } else if (o.task === 'home') {
        if (!S.built.pile) { if (moveTo(o, o.job.pad.x, o.job.pad.z + 2, 3.8, dt, 0.5)) o.task = 'wait'; }
        else if (moveTo(o, PILE.meat.x, PILE.meat.z + 1.3, 3.8, dt, 0.3)) { o.task = 'drop'; o.t = 0; }
      } else if (o.task === 'drop') {
        o.t -= dt;
        if (o.t <= 0) { const it = o.carrier.take(() => true); if (it) { toPile(it); o.t = 0.12; } else o.task = ''; }
      } else if (o.task === 'wait') {
        if (S.built.pile) o.task = 'home';
      } else {
        const a = Math.PI * (0.5 + R()), r = WORLD_R - 3;
        o.tx = Math.cos(a) * r; o.tz = Math.sin(a) * r; o.task = 'out';
      }
    }
  }
  function stunPerson(o) {
    if (o.state === 'stun') return;
    o.carrier.clear();
    if (o.node) { o.node.res = null; o.node = null; }
    o.g.visible = true;
    o.state = 'stun'; o.t = 6; o.task = '';
    setLying(o.p, true);
  }

  // =====================================================================
  // 採取
  // =====================================================================
  function hitNode(n, carrier) {
    n.amt--; n.shake = 0.25;
    sAt(n.type === 'wood' ? 'chop' : 'mine', n.x, n.z, carrier === player.carrier ? 1 : 0.5);
    carrier.add(n.type, new V3(n.x, n.type === 'wood' ? 1.3 : 0.9, n.z));
    if (n.amt <= 0) deplete(n);
  }
  function nodeInReach(o, reach) {
    let best = null, bd = 1e9;
    for (const n of nodes) {
      if (n.amt <= 0) continue;
      const d = Math.hypot(n.x - o.x, n.z - o.z) - n.r * n.s;
      if (d < reach && d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function nearestNode(type, o) {
    let best = null, bd = 1e9;
    for (const n of nodes) {
      if (n.type !== type || n.amt <= 0) continue;
      const d = Math.hypot(n.x - o.x, n.z - o.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // =====================================================================
  // オオカミ
  // =====================================================================
  const wolves = [];
  let wolfT = 3;
  const wolvesOn = () => S.q >= 11;
  function spawnWolf() {
    const w = makeWolf(), a = R() * TAU;
    const o = { w, x: Math.cos(a) * (WORLD_R - 1), z: Math.sin(a) * (WORLD_R - 1), face: a + Math.PI, hp: 4 + S.day * 0.4, atk: 0, flash: 0, ang: a, moving: false };
    scene.add(w.g);
    wolves.push(o);
    if (R() < 0.35) snd.play('howl', 0.45);
  }
  function inHeat(x, z) {
    if (!lit()) return false;
    const r = heat.cur;
    if (x * x + z * z < r * r) return true;
    for (const p of pads) if (p.kind === 'heater' && S.built[p.id] && Math.hypot(x - p.x, z - p.z) < 5) return true;
    return false;
  }
  function hurtWolf(o, dmg, fx, fz) {
    o.hp -= dmg; o.flash = 0.15;
    sAt('hit', o.x, o.z);
    const dx = o.x - fx, dz = o.z - fz, d = Math.hypot(dx, dz) || 1;
    o.x += (dx / d) * 0.9; o.z += (dz / d) * 0.9;
    if (o.hp <= 0) {
      scene.remove(o.w.g); o.w.mat.dispose();
      wolves.splice(wolves.indexOf(o), 1);
      dropItem('meat', o.x, o.z); dropItem('meat', o.x, o.z);
      S.kills++;
      sAt('yelp', o.x, o.z);
      burst(o.x, o.z, 0xdfe6f0, 10);
    }
  }
  function updWolves(dt, night) {
    for (const o of [...wolves]) {
      let moving = true;
      if (!night) {
        // 朝になったら逃げる
        const a = Math.atan2(o.z, o.x);
        moveTo(o, Math.cos(a) * (WORLD_R + 5), Math.sin(a) * (WORLD_R + 5), 5, dt, 0.5);
        if (Math.hypot(o.x, o.z) > WORLD_R - 0.5) { scene.remove(o.w.g); o.w.mat.dispose(); wolves.splice(wolves.indexOf(o), 1); continue; }
      } else {
        let tgt = null, bd = 18;
        const cands = [player, ...people.filter((p) => (p.state === 'work' || p.state === 'follow') && p.g.visible)];
        for (const c of cands) {
          if (c === player && player.down) continue;
          if (inHeat(c.x, c.z)) continue;
          const d = Math.hypot(c.x - o.x, c.z - o.z);
          if (d < bd) { bd = d; tgt = c; }
        }
        o.atk -= dt;
        if (tgt) {
          if (bd > 1.25) moveTo(o, tgt.x, tgt.z, 4.4, dt, 1.2);
          else {
            moving = false; faceTo(o, tgt.x, tgt.z, dt);
            if (o.atk <= 0) {
              o.atk = 1.1;
              if (tgt === player) { player.hp -= 1; player.hurt = 0.3; ui.hit++; snd.play('hurt'); }
              else stunPerson(tgt);
            }
          }
        } else {
          o.ang += dt * 0.12;
          const r = (lit() ? heat.cur : 6) + 4;
          moveTo(o, Math.cos(o.ang) * r, Math.sin(o.ang) * r, 2.6, dt, 0.5);
        }
        // 火を怖がって暖かい範囲には入らない
        if (lit()) {
          const r = Math.hypot(o.x, o.z), lim = heat.cur + 0.6;
          if (r < lim) { o.x *= lim / r; o.z *= lim / r; }
        }
      }
      const w = o.w;
      w.g.position.set(o.x, 0, o.z); w.g.rotation.y = o.face;
      if (moving && o.moving !== false) w.phase += dt * 13;
      w.legs.forEach((l, i) => { l.rotation.x = Math.sin(w.phase + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * 0.6; });
      o.flash = Math.max(0, o.flash - dt);
      w.mat.emissive.setRGB(o.flash > 0 ? 0.8 : 0, 0, 0);
    }
  }
  // 見張り台の矢
  const arrowGeo = Box(0.05, 0.05, 0.7);
  const arrowMat = lam(0x5a3d26);
  function updTowers(dt) {
    for (const p of pads) {
      if (p.kind !== 'tower' || !S.built[p.id]) continue;
      p.cd = (p.cd || 0) - dt;
      if (p.cd > 0) continue;
      let tgt = null, bd = 17;
      for (const w of wolves) { const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bd) { bd = d; tgt = w; } }
      if (!tgt) continue;
      p.cd = 1.1;
      const m = new THREE.Mesh(arrowGeo, arrowMat);
      const from = new V3(p.x, 3.8, p.z);
      sAt('arrow', p.x, p.z, 0.7);
      m.lookAt(tgt.x - p.x, 0, tgt.z - p.z);
      fly(m, from, () => new V3(tgt.x, 0.7, tgt.z), 0.3, () => { scene.remove(m); if (wolves.includes(tgt)) hurtWolf(tgt, 2, p.x, p.z); }, 0.8);
    }
  }

  // =====================================================================
  // クエスト
  // =====================================================================
  const padT = (id) => () => { const p = padById[id]; return padActive(p) ? padPos(p) : null; };
  const wildT_ = () => {
    const f = people.find((o) => o.state === 'follow');
    if (f) return { x: 0, z: 3 };
    let best = null, bd = 1e9;
    for (const o of people) if (o.state === 'wild') { const d = Math.hypot(o.x - player.x, o.z - player.z); if (d < bd) { bd = d; best = o; } }
    return best;
  };
  const QUESTS = [
    { t: '木を切って薪を集めよう', prog: () => [Math.min(5, player.carrier.count('wood')), 5], done: () => player.carrier.count('wood') >= 5 || S.everLit, target: () => nearestNode('wood', player) },
    { t: 'かまどに薪をくべて火をつけよう', done: () => S.everLit, target: () => (player.carrier.count('wood') ? { x: 0, z: 2.6 } : nearestNode('wood', player)) },
    { t: 'テントを建てて寝床を増やそう', done: () => S.built.tent1 > 0, target: padT('tent1') },
    { t: '雪原で凍えている生存者を助けよう', done: () => S.rescued >= 1, target: wildT_ },
    { t: '資材置き場を建てよう', done: () => S.built.pile > 0, target: padT('pile') },
    { t: '木こり小屋を建てて伐採を任せよう', done: () => S.built.lumber > 0, target: padT('lumber') },
    { t: '北東の岩場で石炭を掘り、かまどへ', prog: () => [Math.min(3, S.coalFed), 3], done: () => S.coalFed >= 3, target: () => (player.carrier.count('coal') ? { x: 0, z: 2.6 } : nearestNode('coal', player)) },
    { t: '炭鉱を建てよう', done: () => S.built.mine > 0, target: padT('mine') },
    { t: 'かまどを Lv2 に強化しよう', done: () => flv() >= 2, target: padT('furnace') },
    { t: '火夫小屋で燃料補給を自動化しよう', done: () => S.built.stoker > 0, target: padT('stoker') },
    { t: '狩猟小屋を建てよう', done: () => S.built.hunter > 0, target: padT('hunter') },
    { t: '夜に来るオオカミを3匹たおそう', prog: () => [Math.min(3, S.kills), 3], done: () => S.kills >= 3, target: () => nearestOf(wolves) },
    { t: '見張り台を建てて夜に備えよう', done: () => S.built.tower1 > 0, target: padT('tower1') },
    { t: '工房を建てよう', done: () => S.built.workshop > 0, target: padT('workshop') },
    { t: '工房で装備を強化しよう', done: () => Object.keys(UPS).some((k) => up(k) > 0), target: () => nearestOf(pads.filter((p) => p.kind === 'up' && padActive(p)).map(padPos)) },
    { t: 'かまどを Lv3 に強化しよう', done: () => flv() >= 3, target: padT('furnace') },
    { t: '生存者を10人に増やそう', prog: () => [Math.min(10, S.pop), 10], done: () => S.pop >= 10, target: () => (freeBeds() > 0 ? wildT_() : nearestOf(pads.filter((p) => p.kind === 'tent' && padActive(p)).map(padPos))) },
    { t: 'かまどを Lv4 に強化しよう', done: () => flv() >= 4, target: padT('furnace') },
    { t: '寒波を乗りこえよう', done: () => S.blizzDone >= 1, target: () => null },
    { t: 'かまどを最大 Lv6 にしよう', done: () => flv() >= 6, target: padT('furnace') },
  ];
  function nearestOf(list) {
    let best = null, bd = 1e9;
    for (const o of list) { const d = Math.hypot(o.x - player.x, o.z - player.z); if (d < bd) { bd = d; best = o; } }
    return best;
  }

  // ガイド（足元の矢印 + 目的地のマーカー）
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.6); arrowShape.lineTo(0.45, 0); arrowShape.lineTo(0.16, 0.05); arrowShape.lineTo(0.16, -0.45);
  arrowShape.lineTo(-0.16, -0.45); arrowShape.lineTo(-0.16, 0.05); arrowShape.lineTo(-0.45, 0); arrowShape.closePath();
  const guide = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, depthWrite: false }));
  guide.renderOrder = 3; scene.add(guide);
  const marker = new THREE.Mesh(Cone(0.35, 0.7, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  scene.add(marker);

  // =====================================================================
  // 進行
  // =====================================================================
  let toastT = 0;
  function say(msg, s = 2.8) { ui.toast = msg; toastT = s; }
  let blizz = 0, blizzWarn = false; // blizz: 残り秒
  let wasNight = null;
  let saveT = 5, uiT = 0, jobT = 0, stepT = 0;

  function dropAll() {
    if (!player.carrier.n || player.dump) return;
    const nearPile = S.built.pile && Math.hypot(player.x - PILE.coal.x, player.z - PILE.coal.z) < 4.2;
    player.dump = nearPile ? 'pile' : 'ground';
    player.noPick = true;
    snd.play('drop');
    say(nearPile ? '📦 資材置き場に降ろした' : '🎒 足元に降ろした（離れてから近づくとまた拾える）', 2.2);
  }

  function collapse(why) {
    player.carrier.clear(); player.dump = null;
    player.x = 0; player.z = 3.2; player.warmth = 70; player.hp = HP_MAX;
    ui.faint++;
    snd.play('faint');
    say(why, 3.5);
  }

  function update(dt) {
    // ---- 時間 ----
    S.time += dt;
    if (S.time >= DAY_LEN) {
      S.time -= DAY_LEN; S.day++; S.best = Math.max(S.best, S.day);
      say(`☀️ 朝が来た — ${S.day}日目`); snd.play('morning'); save();
    }
    const night = S.time > NIGHT_START && S.time < NIGHT_END;
    if (wasNight !== null && night && !wasNight && wolvesOn()) { say('🌙 夜が来た…オオカミに気をつけて', 3.5); snd.play('howl'); }
    wasNight = night;
    // 寒波
    if (S.q >= 15) {
      if (!S.nextBlizz) S.nextBlizz = S.day + 1;
      if (!blizz && S.day >= S.nextBlizz && S.time > 14 && S.time < 30 && !blizzWarn) { blizzWarn = true; say('⚠️ 寒波が来る！かまどに燃料を貯めておこう', 4); snd.play('warn'); }
      if (!blizz && blizzWarn && S.time >= 30) { blizz = 50; blizzWarn = false; say('🌨️ 寒波！燃料の減りも寒さも2倍', 4); snd.play('gust'); }
    }
    if (blizz > 0) {
      blizz -= dt;
      if (blizz <= 0) { blizz = 0; S.blizzDone++; S.nextBlizz = S.day + 2 + Math.floor(R() * 2); say('🌤️ 寒波を乗りこえた！'); snd.play('calm'); save(); }
    }
    // ---- かまど ----
    if (S.fuel > 0) {
      S.fuel -= dt * 0.7 * (1 + S.pop * 0.03) * (blizz ? 2 : 1) * (night ? 1.25 : 1);
      if (S.fuel <= 0) { S.fuel = 0; say('⚠️ かまどの火が消えた！みんな凍えている', 4); snd.play('out'); }
    }
    const targetR = lit() ? heatR() : 0;
    heat.cur += (targetR - heat.cur) * Math.min(1, dt * 2.5);

    // ---- プレイヤー ----
    let jx = joy.x, jz = joy.z;
    if (keys.has('a') || keys.has('arrowleft')) jx -= 1;
    if (keys.has('d') || keys.has('arrowright')) jx += 1;
    if (keys.has('w') || keys.has('arrowup')) jz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) jz += 1;
    const jl = Math.hypot(jx, jz);
    if (jl > 1) { jx /= jl; jz /= jl; }
    const cold = player.warmth < 25;
    const spd = 5.6 * (1 + 0.08 * up('boots')) * (cold ? 0.7 : 1);
    player.moving = jl > 0.1;
    if (player.moving) {
      player.x += jx * spd * dt; player.z += jz * spd * dt;
      player.face = angLerp(player.face, Math.atan2(jx, jz), Math.min(1, dt * 14));
      pushOut(player, 0.35);
      stepT -= dt;
      if (stepT <= 0) { stepT = 0.3 / (1 + 0.08 * up('boots')); snd.play('step', 0.8 + R() * 0.4); }
    }
    const warm = inHeat(player.x, player.z);
    if (warm) {
      player.warmth = Math.min(100, player.warmth + 30 * dt);
      player.hp = Math.min(HP_MAX, player.hp + 0.5 * dt);
    } else {
      const shelter = Math.hypot(player.x, player.z) < 9 && !S.everLit ? 0.45 : 1;
      player.warmth -= 2.1 * (night ? 1.3 : 1) * (blizz ? 2.2 : 1) * (1 - 0.13 * up('coat')) * shelter * dt;
    }
    if (player.warmth <= 0) collapse('🥶 凍えて倒れてしまった… かまどのそばで目覚めた');
    if (player.hp <= 0) collapse('🐺 オオカミにやられた… かまどのそばで目覚めた');
    player.hurt = Math.max(0, player.hurt - dt);

    // 攻撃 > 採取
    player.swingCd -= dt;
    if (player.swingCd <= 0) {
      let tgt = null, bd = 2.3;
      for (const w of wolves) { const d = Math.hypot(w.x - player.x, w.z - player.z); if (d < bd) { bd = d; tgt = w; } }
      if (tgt) {
        player.swingCd = 0.45; pl.swing = 0.28;
        if (!player.moving) player.face = Math.atan2(tgt.x - player.x, tgt.z - player.z);
        hurtWolf(tgt, 1 + 0.6 * up('axe'), player.x, player.z);
      } else if (player.carrier.space() > 0) {
        const n = nodeInReach(player, 1.0);
        if (n) {
          player.swingCd = (n.type === 'wood' ? 0.42 : 0.6) / (1 + 0.18 * up('axe'));
          pl.swing = 0.28;
          if (!player.moving) player.face = Math.atan2(n.x - player.x, n.z - player.z);
          hitNode(n, player.carrier);
        }
      }
    }
    // 支払い・燃料投入・受け取り
    player.depCd -= dt;
    if (player.depCd <= 0) {
      let did = false;
      const pad = padAt(player.x, player.z);
      const pileNear = pileAt(player.x, player.z);
      if (!pileNear) player.noPick = false;
      if (player.dump) {
        // 「降ろす」: 資材置き場の近くなら置き場へ、それ以外は足元へ
        const it = player.carrier.take(() => true);
        if (!it) player.dump = null;
        else if (player.dump === 'pile') toPile(it);
        else { scene.remove(it.mesh); dropItem(it.type, player.x, player.z, it.wp, true); }
        did = !!it;
      } else if (pad) did = payPad(pad, player.carrier);
      else if (Math.hypot(player.x, player.z) < 3.2) did = feedFurnace(player.carrier, true);
      else if (pileNear && !player.noPick) did = takeFromPile(pileNear, player.carrier);
      player.depCd = did ? 0.06 : 0.1;
    }
    // 落ちている肉を拾う
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      const dd = Math.hypot(d.x - player.x, d.z - player.z);
      if (!d.away && dd > 3) d.away = true;
      if (d.away && !player.dump && d.t > 0.45 && dd < (d.mine ? 2.4 : 1.8) && player.carrier.space() > 0) {
        scene.remove(d.m); drops.splice(i, 1);
        snd.play('pick');
        player.carrier.add(d.type, d.m.position.clone());
      } else if (d.t > (d.mine ? 600 : 90)) { scene.remove(d.m); drops.splice(i, 1); }
    }
    pl.g.position.set(player.x, 0, player.z);
    pl.g.rotation.y = player.face;
    animPerson(pl, player.moving, dt);
    player.carrier.update(dt);

    // ---- 生存者 ----
    if (S.q >= 3) {
      wildT -= dt;
      if (wildT <= 0) { wildT = 25; if (people.filter((o) => o.state === 'wild').length < 2 && S.pop < 40) spawnWild(); }
    }
    jobT -= dt;
    if (jobT <= 0) { jobT = 1; assignJobs(); }
    for (const o of people) updPerson(o, dt);

    // ---- オオカミ ----
    if (night && wolvesOn()) {
      wolfT -= dt;
      const maxW = Math.min(2 + Math.floor(S.day / 2), 10);
      if (wolfT <= 0 && wolves.length < maxW) { wolfT = 5 + R() * 4; spawnWolf(); }
    } else wolfT = 2;
    updWolves(dt, night);
    updTowers(dt);

    // ---- 資源の再生 ----
    for (const n of nodes) {
      if (n.amt <= 0) {
        n.regen -= dt;
        if (n.regen <= 0 && Math.hypot(n.x - player.x, n.z - player.z) > 2) {
          n.amt = n.max; n.full.visible = true; n.stub.visible = false; popIn(n.full, n.s); rebuildColliders();
        }
      }
      if (n.shake > 0) {
        n.shake = Math.max(0, n.shake - dt);
        n.full.rotation.z = Math.sin(n.shake * 60) * n.shake * 0.4;
      }
    }

    // ---- クエスト ----
    while (S.q < QUESTS.length && QUESTS[S.q].done()) {
      S.q++;
      ui.questDone++;
      snd.play('quest');
      if (S.q < QUESTS.length) say(`✅ 達成！ 次: ${QUESTS[S.q].t}`, 3.5);
      else say('🏆 すべての目標を達成！あとは何日生きのびられるか', 4.5);
      save();
    }

    updFlights(dt);
    updTweens(dt);

    saveT -= dt;
    if (saveT <= 0) { saveT = 5; save(); }
    toastT -= dt;
    if (toastT <= 0 && ui.toast) ui.toast = '';
    return { night };
  }

  // =====================================================================
  // 見た目の更新
  // =====================================================================
  const camPos = new V3(0, 20, 18), camLook = new V3();
  const tmpC = new THREE.Color();
  // 時刻 → 暗さ(0..1)。夕暮れ 84→106、夜明け 136→150 をなめらかにつなぐ
  const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const darkOf = (tm) => (tm < 120 ? smooth(84, 106, tm) : 1 - smooth(136, 150, tm));
  const DUSK_SKY = new THREE.Color(0xe9a88c), DUSK_SUN = new THREE.Color(0xffa860);
  let nightK = -1, blizK = 0;
  function visuals(dt, night, t) {
    const dk = darkOf(S.time);
    nightK = nightK < 0 ? dk : nightK + (dk - nightK) * Math.min(1, dt * 3);
    blizK += ((blizz ? 1 : 0) - blizK) * Math.min(1, dt * 0.7);
    const tw = 4 * nightK * (1 - nightK) * (1 - blizK); // 夕焼け・朝焼けの強さ
    tmpC.copy(DAY_SKY).lerp(NIGHT_SKY, nightK).lerp(BLIZ_SKY.clone().lerp(NIGHT_SKY, nightK * 0.8), blizK).lerp(DUSK_SKY, tw * 0.55);
    scene.background.copy(tmpC); scene.fog.color.copy(tmpC);
    scene.fog.near = 30 - 22 * blizK - 6 * nightK; scene.fog.far = 90 - 55 * blizK - 20 * nightK;
    hemi.intensity = 1.7 - 1.25 * nightK - 0.3 * blizK;
    hemi.color.setHex(0xeef4ff).lerp(tmpC.setHex(0x6070a8), nightK);
    sun.intensity = 1.9 - 1.6 * nightK - 0.9 * blizK;
    sun.color.setHex(0xfff6ea).lerp(tmpC.setHex(0x8fa8ff), nightK).lerp(DUSK_SUN, tw * 0.7);
    // 太陽（夜は月）が東から西へ動き、影の向きと長さが変わる
    const th = TAU * (S.time - 50) / DAY_LEN;
    sun.position.set(player.x - Math.sin(th) * 20, 30 - 11 * (1 - Math.cos(th)) / 2, player.z + 12);
    sun.target.position.set(player.x, 0, player.z);

    // 炎
    const on = lit();
    const fl = Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.05;
    for (const f of flames) {
      const s = on ? f.base * (1 + fl) : 0.001;
      f.f.scale.set(s, on ? s * (1 + Math.sin(t * 9 + f.base * 7) * 0.12) : 0.001, s);
      f.f.visible = on;
      f.f.userData.side.forEach((c, k) => { c.scale.y = 0.8 + Math.sin(t * (8 + k * 3) + k) * 0.3; });
      f.f.rotation.y += dt * 0.8;
    }
    updSparks(dt, on);
    const fuelK = Math.min(1, S.fuel / 60);
    const flame = furnace.userData.flame;
    flame.scale.multiplyScalar(0.6 + 0.4 * fuelK + (flv() - 1) * 0.05);
    glowMat.color.copy(coldGlow).lerp(hotGlow, on ? 0.6 + fl * 3 : 0);
    fireLight.intensity = on ? (14 + 26 * nightK) * (1 + fl) * (0.7 + 0.3 * fuelK) : 0;
    fireLight.distance = heat.cur * 2.4 + 6;
    heat.d.scale.set(heat.cur, 1, heat.cur); heat.r.scale.set(heat.cur, 1, heat.cur);
    heat.d.visible = heat.r.visible = heat.cur > 0.3;
    ringMat.opacity = 0.45 + 0.25 * Math.sin(t * 3);
    for (const p of pads) if (p.heat) {
      const r = on ? 5 : 0;
      p.heat.cur += (r - p.heat.cur) * Math.min(1, dt * 2.5);
      p.heat.d.position.set(p.x, 0.025, p.z); p.heat.r.position.set(p.x, 0.03, p.z);
      p.heat.d.scale.set(p.heat.cur, 1, p.heat.cur); p.heat.r.scale.set(p.heat.cur, 1, p.heat.cur);
      p.heat.d.visible = p.heat.r.visible = p.heat.cur > 0.3;
    }

    // 雪
    const n = blizK > 0.05 ? SNOW_N : 1400;
    snowGeo.setDrawRange(0, n);
    const wind = 1.5 + blizK * 9;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      snowPos[j] += wind * dt * (0.6 + (i % 5) * 0.1);
      snowPos[j + 1] -= snowVel[i] * dt * (1 + blizK);
      snowPos[j + 2] += Math.sin(t + i) * dt * 0.4;
      if (snowPos[j + 1] < 0) snowPos[j + 1] += 18;
      if (snowPos[j] - player.x > 25) snowPos[j] -= 50; else if (snowPos[j] - player.x < -25) snowPos[j] += 50;
      if (snowPos[j + 2] - player.z > 25) snowPos[j + 2] -= 50; else if (snowPos[j + 2] - player.z < -25) snowPos[j + 2] += 50;
    }
    snowGeo.attributes.position.needsUpdate = true;
    snowMat.size = 0.13 + blizK * 0.05;

    // 建設マス
    for (const p of pads) {
      const act = padActive(p);
      p.grp.visible = act;
      p.label.show = act && Math.hypot(p.x - player.x, p.z - player.z) < 26;
      if (!act) continue;
      const pp = padPos(p);
      p.grp.position.set(pp.x, 0.03, pp.z);
      const k = padProgress(p);
      p.fill.scale.set(1, 1, Math.max(0.001, k));
      const onIt = Math.abs(player.x - pp.x) < 1.3 && Math.abs(player.z - pp.z) < 1.3;
      p.plate.material.opacity = onIt ? 1 : 0.75 + Math.sin(t * 4) * 0.15;
      p.label.pos.set(pp.x, 1.3, pp.z);
      p.label.set(padHtml(p));
      p.label.el.classList.toggle('on', onIt);
    }
    if (S.built.pile) {
      for (const t2 of TYPES) {
        const c = S.stock[t2];
        pileItems[t2].forEach((m, i) => { m.visible = i < c; });
        pileLabels[t2].show = Math.hypot(PILE[t2].x - player.x, PILE[t2].z - player.z) < 24;
        pileLabels[t2].set(`${ICON[t2]} ${c}`);
      }
    }

    // ガイド
    const q = QUESTS[S.q];
    const tg = q ? q.target() : null;
    if (tg) {
      const dx = tg.x - player.x, dz = tg.z - player.z, d = Math.hypot(dx, dz);
      marker.visible = true;
      marker.position.set(tg.x, 3.2 + Math.sin(t * 4) * 0.3, tg.z);
      marker.rotation.y = t * 2;
      guide.visible = d > 4;
      guide.position.set(player.x + (dx / d) * 1.7, 0.06, player.z + (dz / d) * 1.7);
      guide.rotation.y = Math.atan2(-dx, -dz); // shape の先端は -z 向き
    } else { marker.visible = false; guide.visible = false; }

    // カメラ
    // 横に ±8m ほど見える距離（縦長画面ほど引く）
    const asp = root.clientWidth / Math.max(1, root.clientHeight);
    const dist = Math.min(30, Math.max(18, 8 / (Math.tan((camera.fov * Math.PI) / 360) * asp)));
    camLook.set(player.x, 0.8, player.z);
    _a.set(player.x, dist * 0.82, player.z + dist * 0.57);
    camPos.lerp(_a, Math.min(1, dt * 5));
    camera.position.copy(camPos);
    camera.lookAt(camLook.x, camLook.y, camLook.z - 0.0);
  }

  function syncUI(night) {
    const q = QUESTS[S.q];
    ui.day = S.day; ui.best = S.best; ui.night = night;
    ui.fuel = Math.round((S.fuel / maxFuel()) * 100); ui.lit = lit(); ui.flv = flv();
    ui.warmth = Math.max(0, Math.round(player.warmth)); ui.hp = Math.ceil(player.hp); ui.hpMax = HP_MAX;
    ui.bag = player.carrier.n; ui.cap = player.carrier.cap;
    ui.pop = S.pop; ui.beds = beds();
    ui.quest = q ? q.t : `${S.day}日目を生きのびよう（最高 ${S.best}日）`;
    const pr = q?.prog?.();
    ui.qprog = pr ? `${pr[0]}/${pr[1]}` : '';
    ui.qn = Math.min(S.q + 1, QUESTS.length); ui.qmax = QUESTS.length;
    ui.temp = inHeat(player.x, player.z) ? 18 : -(22 + Math.round(nightK * 14) + Math.round(blizK * 20));
    ui.blizz = blizz > 0 ? 'on' : blizzWarn ? 'warn' : '';
    ui.cold = Math.max(0, 1 - player.warmth / 60);
    ui.stock = { ...S.stock };
    ui.workers = people.filter((o) => o.job).length;
  }

  // =====================================================================
  // ループ
  // =====================================================================
  let running = false, raf = 0, last = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    let night = S.time > NIGHT_START && S.time < NIGHT_END;
    if (running) night = update(dt).night;
    else { updTweens(dt); updFlights(dt); }
    visuals(dt, night, t);
    scene.updateMatrixWorld();
    updLabels();
    uiT -= dt;
    if (uiT <= 0) {
      uiT = 0.1; syncUI(night);
      const fd = Math.hypot(player.x, player.z);
      snd.set({ night, blizz: blizz > 0, playing: running, fire: lit() ? Math.max(0, 1 - fd / 14) * (0.5 + 0.5 * Math.min(1, S.fuel / 40)) : 0 });
    }
    renderer.render(scene, camera);
  }
  const resize = () => {
    const w = root.clientWidth, h = root.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);
  const kd = (e) => { const k = e.key.toLowerCase(); if (running && (k === 'q' || k === ' ') && !e.repeat) { dropAll(); e.preventDefault(); return; } if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); } };
  const ku = (e) => keys.delete(e.key.toLowerCase());
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const vis = () => { if (document.hidden) save(); snd.suspend(document.hidden); };
  document.addEventListener('visibilitychange', vis);

  function setup() {
    for (const p of pads) if (S.built[p.id] && p.kind !== 'up' && p.kind !== 'furnace') placeBuilding(p, false);
    furnace.scale.setScalar(1 + (flv() - 1) * 0.07);
    heat.cur = lit() ? heatR() : 0;
    initPeople();
    rebuildColliders();
    syncUI(false);
  }
  setup();
  raf = requestAnimationFrame(frame);

  return {
    start() {
      snd.unlock();
      running = true; last = performance.now();
      if (!S.everLit && S.q === 0) say('ドラッグで移動。木のそばに行くと自動で切るよ', 4.5);
    },
    setJoy(x, z) { joy.x = x; joy.z = z; },
    dropAll,
    audio: snd,
    debug: { S, player, people, wolves, pads, nodes, setTime: (v) => (S.time = v), blizzard: () => { blizz = 50; } },
    destroy(wipe) {
      if (wipe) { try { localStorage.removeItem(SAVE_KEY); } catch {} } else save();
      cancelAnimationFrame(raf);
      snd.destroy();
      removeEventListener('resize', resize); removeEventListener('keydown', kd); removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', vis);
      for (const L of [...labels]) L.kill();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      renderer.dispose();
    },
  };
}
