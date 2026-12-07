// 描画（three.js）とゲーム進行。物理は physics.js（Rapier）。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { createSim, C, rampPose, chutePose } from './physics.js';
import { createAudio } from './audio.js';

const MAX_COINS = 1400;
const START_CREDITS = 50;
const BEST_KEY = 'medal-best';
const rnd = (a, b) => a + Math.random() * (b - a);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------- テクスチャ（canvas で生成） ----------
function canvasTex(size, draw, { repeat = null, color = true } = {}) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function star(g, cx, cy, r1, r2, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = -Math.PI / 2 + (i * Math.PI) / n;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}
function coinFace(bump) {
  return canvasTex(256, (g, s) => {
    const c = s / 2;
    if (bump) {
      g.fillStyle = '#777'; g.fillRect(0, 0, s, s);
      g.strokeStyle = '#fff'; g.lineWidth = 14; g.beginPath(); g.arc(c, c, s * 0.44, 0, 7); g.stroke();
      g.strokeStyle = '#333'; g.lineWidth = 4; g.beginPath(); g.arc(c, c, s * 0.39, 0, 7); g.stroke();
      g.fillStyle = '#eee'; star(g, c, c, s * 0.26, s * 0.11); g.fill();
      return;
    }
    const grd = g.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
    grd.addColorStop(0, '#fff1b0'); grd.addColorStop(0.55, '#f2c14e'); grd.addColorStop(1, '#b9831d');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#ffe8a0'; g.lineWidth = 12; g.beginPath(); g.arc(c, c, s * 0.44, 0, 7); g.stroke();
    g.strokeStyle = '#a5711a'; g.lineWidth = 4; g.beginPath(); g.arc(c, c, s * 0.39, 0, 7); g.stroke();
    g.fillStyle = '#ffde75'; star(g, c, c, s * 0.26, s * 0.11); g.fill();
    g.strokeStyle = '#b07a1c'; g.lineWidth = 3; g.stroke();
  }, { color: !bump });
}

export async function createGame(canvas, ui) {
  await RAPIER.init();

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0f0d2b');
  scene.fog = new THREE.Fog('#0f0d2b', 40, 90);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight('#c9c2ff', '#2a1f55', 0.9));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.position.set(-6, 22, 14);
  sun.target.position.set(0, 0, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 50 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const boardLight = new THREE.PointLight('#ff8fd0', 30, 14, 1.6);
  boardLight.position.set(0, 7, 2.2);
  scene.add(boardLight);
  const stageLight = new THREE.PointLight('#ffd27a', 25, 14, 1.6);
  stageLight.position.set(0, 4, 6);
  scene.add(stageLight);

  // ---------- materials ----------
  const M = {
    gold: new THREE.MeshStandardMaterial({ color: '#f0be4a', metalness: 0.9, roughness: 0.28 }),
    face: new THREE.MeshStandardMaterial({ map: coinFace(false), bumpMap: coinFace(true), bumpScale: 1.4, metalness: 0.85, roughness: 0.3 }),
    felt: new THREE.MeshStandardMaterial({
      map: canvasTex(256, (g, s) => {
        g.fillStyle = '#3a1f73'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
        g.fillStyle = 'rgba(255,210,63,.18)'; star(g, s / 2, s / 2, 34, 14); g.fill();
      }, { repeat: [4, 4] }),
      roughness: 0.95,
    }),
    pusher: new THREE.MeshStandardMaterial({
      map: canvasTex(256, (g, s) => {
        g.fillStyle = '#1d6f8f'; g.fillRect(0, 0, s, s);
        g.strokeStyle = '#5fe1ff'; g.lineWidth = 18;
        for (let k = -1; k < 3; k++) { g.beginPath(); g.moveTo(0, k * 128 + 100); g.lineTo(s / 2, k * 128 + 30); g.lineTo(s, k * 128 + 100); g.stroke(); }
      }, { repeat: [5, 3] }),
      roughness: 0.35, metalness: 0.3,
    }),
    chrome: new THREE.MeshStandardMaterial({ color: '#e8e8f4', metalness: 1, roughness: 0.15 }),
    pinkMetal: new THREE.MeshStandardMaterial({ color: '#ff5d8f', metalness: 0.5, roughness: 0.25, emissive: '#5a0d2a' }),
    cabinet: new THREE.MeshStandardMaterial({ color: '#1e1852', metalness: 0.2, roughness: 0.6, envMapIntensity: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: '#0c0a24', roughness: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.1, metalness: 0.2, roughness: 0.05, depthWrite: false }),
    backdrop: new THREE.MeshStandardMaterial({
      map: canvasTex(512, (g, s) => {
        const grd = g.createLinearGradient(0, 0, 0, s);
        grd.addColorStop(0, '#2a0f5e'); grd.addColorStop(0.6, '#4a1a7a'); grd.addColorStop(1, '#1b1050');
        g.fillStyle = grd; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 160; i++) {
          g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`;
          g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 2.2, 0, 7); g.fill();
        }
        for (let i = 0; i < 7; i++) { g.fillStyle = 'rgba(255,210,63,.25)'; star(g, Math.random() * s, Math.random() * s, 26, 11); g.fill(); }
      }),
      emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.8,
    }),
  };
  M.backdrop.emissiveMap = M.backdrop.map;
  const neon = (c) => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 2.2 });

  const add = (geo, mat, x, y, z, { shadow = false, receive = false, parent = scene } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = receive;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const W = C.halfW;

  // ---------- 筐体 ----------
  // ステージ床
  add(box(W * 2, 0.5, C.stageEdge - C.stageBack + 0.2), M.felt, 0, -0.25, (C.stageEdge + C.stageBack) / 2 - 0.1, { receive: true });
  // 前縁の金属リップ + LED
  {
    const r = rampPose();
    const ramp = add(box(W * 2, r.hy * 2, r.hz * 2), M.felt, r.x, r.y, r.z, { receive: true });
    ramp.rotation.x = r.angle;
  }
  add(box(W * 2 + 0.4, 0.12, 0.25), M.chrome, 0, C.rampH - 0.04, C.stageEdge - 0.08);
  const edgeNeon = add(box(W * 2, 0.06, 0.06), neon('#ffd23f'), 0, -0.2, C.stageEdge + 0.06);
  // 受け皿（暗い穴）とフロントパネル
  add(box(W * 2 + 1.2, 0.3, 2.6), M.dark, 0, -3.0, C.stageEdge + 1.3);
  const fascia = add(box(W * 2 + 1.6, 3.6, 0.4), M.cabinet, 0, -1.6, C.stageEdge + 2.5);
  add(box(W * 2 + 1.6, 0.12, 0.12), neon('#5fe1ff'), 0, 0.22, C.stageEdge + 2.72);
  {
    const t = canvasTex(512, (g, s) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
      g.font = '900 120px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = '#ff5d8f'; g.shadowBlur = 30; g.fillStyle = '#ffd23f';
      g.fillText('PAYOUT', s / 2, s / 2);
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    t.repeat.set(1, 0.3); t.offset.set(0, 0.35);
    plane.position.set(0, -0.6, C.stageEdge + 2.71);
    scene.add(plane);
  }
  // ピン盤の背面
  add(box(W * 2, C.boardTop + 0.2, 0.1), M.backdrop, 0, C.boardTop / 2, C.laneZ0 - 0.06);
  // 手前ガラス
  const glassH = C.boardTop - C.boardBottom;
  add(box(W * 2, glassH, 0.06), M.glass, 0, C.boardBottom + glassH / 2, C.laneZ1 + 0.04);
  add(box(W * 2 + 0.3, 0.14, 0.14), M.chrome, 0, C.boardBottom, C.laneZ1 + 0.08);
  // 左右の柱
  for (const s of [-1, 1]) {
    add(box(0.5, C.boardTop + 1.6, C.laneZ1 - C.laneZ0 + 0.5), M.cabinet, s * (W + 0.25), (C.boardTop + 1.6) / 2 - 0.3, C.laneC, { shadow: true });
    add(box(0.08, C.boardTop, 0.08), neon(s < 0 ? '#ff5d8f' : '#5fe1ff'), s * (W + 0.02), C.boardTop / 2 + 0.3, C.laneZ1 + 0.2);
  }
  // 天井とマーキー
  add(box(W * 2 + 1, 0.5, C.laneZ1 - C.laneZ0 + 0.5), M.cabinet, 0, C.boardTop + 0.25, C.laneC);
  {
    const t = canvasTex(1024, (g, s) => {
      g.clearRect(0, 0, s, s);
      g.font = '900 118px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 14; g.strokeStyle = '#ff5d8f'; g.shadowColor = '#ff5d8f'; g.shadowBlur = 40;
      g.strokeText('MEDAL PUSHER', s / 2, s / 2);
      g.shadowBlur = 0; g.fillStyle = '#fff4c2'; g.fillText('MEDAL PUSHER', s / 2, s / 2);
    });
    t.repeat.set(1, 0.25); t.offset.set(0, 0.375);
    const mq = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 1, 1.3), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    mq.position.set(0, C.boardTop + 1.0, C.laneZ1 + 0.3);
    scene.add(mq);
  }
  // ステージ横のガラス壁（左は BIG ボールの入口、右はタワーの搬入口があく）
  const sideLen = C.stageEdge - C.laneZ1;
  const glassSeg = (x, z0, z1) => add(box(0.08, 2.4, z1 - z0), M.glass, x, 1.2, (z0 + z1) / 2);
  const gz0 = C.gateZ - C.gateHalf, gz1 = C.gateZ + C.gateHalf;
  const oz0 = C.towerZ - C.openHalf, oz1 = C.towerZ + C.openHalf;
  glassSeg(-W - 0.04, C.laneZ1, gz0); glassSeg(-W - 0.04, gz1, C.stageEdge);
  glassSeg(W + 0.04, C.laneZ1, oz0); glassSeg(W + 0.04, oz1, C.stageEdge);
  for (const s of [-1, 1]) add(box(0.14, 0.14, sideLen), M.chrome, s * (W + 0.05), 2.4, C.laneZ1 + sideLen / 2);
  // タワー搬入口（アルコーブ）。高いタワーを積むので背が高い
  const ax0 = W + 0.2, axc = (ax0 + C.alcoveBack) / 2, aw = C.alcoveBack - ax0, ad = (C.openHalf + 0.2) * 2;
  add(box(aw, 0.1, ad), M.cabinet, axc, 5.75, C.towerZ);
  add(box(aw, 0.5, ad), M.felt, axc, -0.25, C.towerZ, { receive: true });
  add(box(aw, 5.6, 0.1), M.glass, axc, 2.8, oz0 - 0.1);
  add(box(aw, 5.6, 0.1), M.glass, axc, 2.8, oz1 + 0.1);
  add(box(0.2, 5.8, ad), M.cabinet, C.alcoveBack + 0.1, 2.9, C.towerZ);
  add(box(aw, 0.06, 0.06), neon('#ffd23f'), axc, 5.68, oz1 + 0.2);
  // 扉は床下に沈む。沈んだ扉を隠す台の下のスカート
  add(box(C.alcoveBack + W + 0.6, 2.8, C.stageEdge - C.stageBack), M.dark, (C.alcoveBack - W) / 2, -1.6, (C.stageEdge + C.stageBack) / 2);
  const doorMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.6, roughness: 0.3, emissive: '#4a3300' });
  const door = add(new RoundedBoxGeometry(0.2, 2.4, C.openHalf * 2 - 0.05, 2, 0.05), doorMat, W + 0.1, 1.2, C.towerZ, { shadow: true });
  const gateDoor = add(new RoundedBoxGeometry(0.2, 2.4, C.gateHalf * 2 - 0.05, 2, 0.05), M.pinkMetal, -W - 0.1, 1.2, C.gateZ, { shadow: true });
  // 左の入口の外のスロープ
  {
    const r = chutePose();
    const g = new THREE.Group();
    g.position.set(r.x, r.y, C.gateZ); g.rotation.z = -r.a;
    add(box(r.hx * 2, r.hy * 2, C.gateHalf * 2 + 0.3), M.pinkMetal, 0, 0, 0, { parent: g, receive: true });
    for (const sz of [-1, 1]) add(box(r.hx * 2, 0.8, 0.12), M.glass, 0, 0.4, sz * (C.gateHalf + 0.06), { parent: g });
    for (const sz of [-1, 1]) add(box(r.hx * 2, 0.08, 0.14), M.chrome, 0, 0.82, sz * (C.gateHalf + 0.06), { parent: g });
    scene.add(g);
  }
  // タワーを押し出すコの字（背板＋前後の腕）。原点はタワー中心の真下
  const cradle = new THREE.Group();
  {
    const H = C.cradleH, o = C.cradleIn + C.cradleT, t = C.cradleT * 2, armL = 2.0;
    const acryl = new THREE.MeshStandardMaterial({ color: '#bff3ff', transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
    add(box(t, H, (o + C.cradleT) * 2), acryl, o, H / 2, 0, { parent: cradle });
    add(box(t + 0.04, 0.1, (o + C.cradleT) * 2 + 0.04), M.chrome, o, H, 0, { parent: cradle });
    for (const sz of [-1, 1]) {
      add(box(armL, H, t), acryl, o - armL / 2, H / 2, sz * o, { parent: cradle });
      add(box(armL + 0.04, 0.1, t + 0.04), M.chrome, o - armL / 2, H, sz * o, { parent: cradle });
    }
    cradle.position.set(C.towerRest, 0, C.towerZ);
    scene.add(cradle);
  }

  // プッシャー
  const pusher = add(box(W * 2 - 0.16, C.pusherTop, 6), [M.cabinet, M.cabinet, M.pusher, M.cabinet, M.chrome, M.cabinet], 0, C.pusherTop / 2, 0, { shadow: true, receive: true });
  const pusherNeon = add(box(W * 2 - 0.2, 0.05, 0.05), neon('#5fe1ff'), 0, C.pusherTop - 0.04, 0);

  // ピン
  {
    const g = new THREE.CylinderGeometry(C.pinR, C.pinR, 1.94, 14);
    g.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(g, M.chrome, sim0Pins().length);
    const m4 = new THREE.Matrix4();
    sim0Pins().forEach((p, i) => im.setMatrixAt(i, m4.makeTranslation(p.x, p.y, C.laneC)));
    im.castShadow = true;
    scene.add(im);
    const cap = new THREE.InstancedMesh(new THREE.SphereGeometry(C.pinR * 1.5, 12, 8), M.pinkMetal, sim0Pins().length);
    sim0Pins().forEach((p, i) => cap.setMatrixAt(i, m4.makeTranslation(p.x, p.y, C.laneZ1 - 0.08)));
    scene.add(cap);
  }
  function sim0Pins() {
    const out = [];
    C.pinRows.forEach((y, i) => {
      const xs = i % 2 === 0 ? [-1, 0, 1] : [-1.5, -0.5, 0.5, 1.5];
      xs.forEach((k) => out.push({ x: k * C.pinPitch, y }));
    });
    return out;
  }
  // 吐き出し口とバー
  add(new RoundedBoxGeometry(2.4, 0.7, 2.0, 2, 0.12), M.cabinet, C.slotX, C.slotY + 1.05, C.laneC);
  const slotGlow = add(box(1.3, 0.08, 0.5), neon('#ffd23f'), C.slotX, C.slotY + 0.68, C.laneZ1 - 0.3);
  const barPivot = new THREE.Group();
  barPivot.position.set(0, C.pivotY, C.laneC);
  scene.add(barPivot);
  for (const s of [-1, 1]) {
    const b = add(new RoundedBoxGeometry(0.24, C.barLen, 1.8, 3, 0.1), M.pinkMetal, s * C.barOff, -C.barLen / 2, 0, { shadow: true, parent: barPivot });
    b.castShadow = true;
  }
  add(new THREE.CylinderGeometry(0.16, 0.16, 2.0, 16).rotateX(Math.PI / 2), M.chrome, 0, C.pivotY, C.laneC);

  // ---------- コイン（InstancedMesh：1ドローコール） ----------
  const coinGeo = new THREE.CylinderGeometry(C.coinR, C.coinR, C.coinHH * 2, 40, 1);
  const coins = new THREE.InstancedMesh(coinGeo, [M.gold, M.face, M.face], MAX_COINS);
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coins.castShadow = true; coins.receiveShadow = true;
  coins.frustumCulled = false;
  coins.count = 0;
  scene.add(coins);

  // ボール
  const ballMeshes = new Map();
  const ballMat = {
    small: new THREE.MeshStandardMaterial({ color: '#5fe1ff', metalness: 0.4, roughness: 0.1, emissive: '#0b4a66' }),
    big: new THREE.MeshStandardMaterial({ color: '#ff3d6e', metalness: 0.5, roughness: 0.1, emissive: '#6a0a24' }),
  };

  // ---------- パーティクル ----------
  const PN = 400;
  const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3);
  const pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pBase = new Float32Array(PN * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  const spark = canvasTex(64, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  });
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.35, map: spark, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  points.frustumCulled = false;
  scene.add(points);
  let pNext = 0;
  function burst(x, y, z, n, color, speed = 4, up = 2) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = pNext; pNext = (pNext + 1) % PN;
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, b = Math.random() * speed;
      pVel[i * 3] = Math.cos(a) * b; pVel[i * 3 + 1] = Math.random() * speed * 0.6 + up; pVel[i * 3 + 2] = Math.sin(a) * b;
      pLife[i] = rnd(0.5, 1.0);
      pBase[i * 3] = c.r; pBase[i * 3 + 1] = c.g; pBase[i * 3 + 2] = c.b;
    }
  }
  function updateParticles(dt) {
    for (let i = 0; i < PN; i++) {
      if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
      pLife[i] -= dt;
      pVel[i * 3 + 1] -= 9 * dt;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      const k = Math.max(0, Math.min(1, pLife[i] * 1.6));
      pCol[i * 3] = pBase[i * 3] * k; pCol[i * 3 + 1] = pBase[i * 3 + 1] * k; pCol[i * 3 + 2] = pBase[i * 3 + 2] * k;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---------- ゲーム状態 ----------
  let audio = null, muted = false;
  const state = {
    credits: START_CREDITS,
    best: Math.max(START_CREDITS, +store.get(BEST_KEY) || 0),
    won: 0,
    over: false,
  };
  let combo = 0, comboT = 0, lastPayoutT = 0, flash = 0;
  let nextBall = 14, hold = false, holdT = 0, simTime = 0;
  const emit = () => ui.update({ ...state });
  const pan = (x) => Math.max(-1, Math.min(1, x / 7));

  const hooks = {
    dispense() { audio?.dispense(); },
    payout(c, p, quiet) {
      state.credits++; state.won++;
      if (state.credits > state.best) { state.best = state.credits; store.set(BEST_KEY, state.best); }
      lastPayoutT = simTime;
      if (!quiet) {
        combo = comboT > 0 ? combo + 1 : 0; comboT = 0.6;
        audio?.payout(combo, pan(p.x));
        burst(p.x, 0.2, C.stageEdge + 0.3, 6, '#ffd23f', 2.5, 2.5);
        navigator.vibrate?.(8);
      } else {
        burst(p.x, p.y + 0.3, p.z, 5, '#ffd23f', 1.5, 3);
      }
      ui.bump?.();
      emit();
    },
    bonusCoin(x, y) {
      burst(x, y, C.laneZ1, 8, '#fff4a0', 2, 1);
      audio?.bonusCoin(pan(x));
    },
    ballSpawn(b) {
      audio?.ballSpawn(b.big);
      ui.banner(b.big ? 'BIG BALL!' : 'BALL!', b.big ? 'big' : 'small');
    },
    ballOut(b, p) {
      const n = b.big ? 30 : 12;
      burst(p.x, 0.5, C.stageEdge + 0.3, b.big ? 80 : 40, b.big ? '#ff5d8f' : '#5fe1ff', 6, 4);
      audio?.bonus(b.big);
      flash = b.big ? 1.5 : 0.8;
      if (b.big) {
        sim.queueBonus(n, 0.09);
        // タワーがもう立っていたら、代わりにボーナスを上乗せ
        if (sim.tower) { ui.banner('JACKPOT!', 'big', `ボーナス +${n + 25}`); sim.queueBonus(25, 0.09); }
        else { ui.banner('JACKPOT!', 'big', `ボーナス +${n} ＆ メダルタワー`); setTimeout(() => sim.startTower() || sim.queueBonus(25, 0.09), 900); }
      } else {
        ui.banner('BONUS!', 'small', `+${n} メダル`);
        sim.queueBonus(n);
      }
      navigator.vibrate?.([30, 40, 30]);
    },
    tower(phase, info) {
      if (phase === 'open') { audio?.door(); }
      if (phase === 'push') { audio?.rumble(8.2); }
      if (phase === 'close') { audio?.door(); }
      if (phase === 'placed') { audio?.clink(10, 1.4); burst(sim.tower.xt, 5, C.towerZ, 40, '#ffd23f', 3, 3); }
      if (phase === 'break') {
        const p = info;
        ui.banner('TOWER BREAK!!', 'big', `${sim.towerLayout.coins.length} 枚のメダルが崩れ落ちる！`);
        audio?.bonus(true); audio?.rumble(1.6);
        for (let i = 0; i < 18; i++) audio?.clink(10, rnd(0.8, 1.4), rnd(-0.6, 0.6), i * 0.04);
        burst(p.x, p.y, p.z, 120, '#ffd23f', 6, 4);
        flash = 2.5;
        navigator.vibrate?.([60, 40, 60, 40, 120]);
      }
    },
    towerLayer(i) { audio?.towerLayer(i); },
  };
  const sim = createSim(RAPIER, hooks);
  sim.fillStage(170);
  sim.stats.payouts = 0;

  // ---------- 入力 ----------
  function ensureAudio() {
    if (!audio) { audio = createAudio(); audio?.setMuted(muted); }
    audio?.resume();
  }
  function drop() {
    ensureAudio();
    if (state.over) return false;
    if (state.credits <= 0) return false;
    if (!sim.dropCoin()) return false;
    state.credits--;
    emit();
    return true;
  }

  // ---------- カメラ ----------
  let vw = 1, vh = 1;
  const camBase = new THREE.Vector3(), camTarget = new THREE.Vector3();
  const fitPts = [];
  for (const sx of [-1, 1]) {
    fitPts.push(new THREE.Vector3(sx * (W + 0.6), C.boardTop + 1.7, C.laneZ0));
    fitPts.push(new THREE.Vector3(sx * (W + 0.6), C.boardTop + 1.7, C.laneZ1));
    fitPts.push(new THREE.Vector3(sx * (W + 0.5), -0.2, C.stageEdge + 2.7));
    fitPts.push(new THREE.Vector3(sx * (W + 0.5), 0, C.laneZ1));
  }
  function fitCamera() {
    const aspect = vw / vh;
    camera.aspect = aspect;
    camera.fov = aspect < 0.8 ? 38 : 34;
    const elev = THREE.MathUtils.degToRad(aspect < 0.8 ? 36 : 31);
    camTarget.set(0, 4.8, 3.2);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const v = new THREE.Vector3();
    camera.clearViewOffset();
    let ext;
    for (let d = 8; d < 140; d += 0.25) {
      camera.position.copy(camTarget).addScaledVector(dir, d);
      camera.lookAt(camTarget);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of fitPts) { v.copy(p).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      ext = { x0, x1, y0, y1 };
      if (x1 - x0 < 1.94 && y1 - y0 < 1.92) break;
    }
    camBase.copy(camera.position);
    // 内容が画面中央に来るようにずらす
    camera.setViewOffset(vw, vh, ((ext.x0 + ext.x1) / 2) * vw / 2, -((ext.y0 + ext.y1) / 2) * vh / 2, vw, vh);
    camera.updateProjectionMatrix();
  }
  function resize(w, h) {
    vw = Math.max(1, w); vh = Math.max(1, h);
    renderer.setSize(vw, vh, false);
    fitCamera();
  }

  // ---------- ループ ----------
  const towerM = new THREE.Matrix4();
  const towerLocal = sim.towerLayout.coins.map((c) => ({
    layer: c.layer,
    m: new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw), new THREE.Vector3(1, 1, 1)),
  }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let last = performance.now(), raf = 0, slowFrames = 0, frames = 0, disposed = false;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    simTime += dt;

    // 品質の自動調整（重い端末では影と解像度を落とす）
    frames++;
    if (dt > 0.03) slowFrames++;
    if (frames === 120) {
      if (slowFrames > 50 && renderer.shadowMap.enabled) {
        renderer.shadowMap.enabled = false;
        pixelRatio = Math.min(pixelRatio, 1.25);
        renderer.setPixelRatio(pixelRatio);
        resize(vw, vh);
        scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
      }
      frames = slowFrames = 0;
    }

    if (hold) { holdT -= dt; if (holdT <= 0 && drop()) holdT = 0.14; }

    // ボール
    nextBall -= dt;
    if (nextBall <= 0 && !state.over) {
      const big = Math.random() < 0.3;
      nextBall = sim.spawnBall(big) ? rnd(22, 40) : 0.3;
    }

    sim.advance(dt);

    // 衝突音（大きいものから数個だけ）
    if (sim.impacts.length) {
      if (audio) {
        sim.impacts.sort((a, b) => b.v - a.v);
        for (const e of sim.impacts.slice(0, 4)) {
          const k = e.a + '|' + e.b, has = (s) => e.a === s || e.b === s, pn = pan(e.x);
          if (has('ball')) audio.ballHit(e.v, e.big, pn);
          else if (has('pin')) audio.pin(e.v, 0.9 + (e.y / 10) * 0.4, pn);
          else if (has('bar')) audio.bar(e.v, pn);
          else if (k === 'coin|coin') audio.clink(e.v, rnd(0.9, 1.15), pn);
          else if (has('floor') || has('pusher') || has('tower')) audio.land(e.v, rnd(0.9, 1.1), pn);
          else if (has('glass') || has('wall')) audio.clink(e.v * 0.5, 1.3, pn);
        }
      }
      sim.impacts.length = 0;
    }
    if (comboT > 0) comboT -= dt;

    // ゲームオーバー判定: クレジット0、盤面に何もない、しばらく払い出しなし
    if (!state.over && state.credits <= 0 && !sim.bonusQueue.length && !sim.balls.length && !sim.towerBusy() && !sim.gate &&
        sim.coins.every((c) => !c.locked) && simTime - lastPayoutT > 8) {
      state.over = true; emit();
    }

    // ---- 描画同期 ----
    let n = 0;
    for (const c of sim.coins) {
      if (n >= MAX_COINS) break;
      const t = c.body.translation(), r = c.body.rotation();
      m4.compose(pv.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), one);
      coins.setMatrixAt(n++, m4);
    }
    // 立っているタワー（剛体）を構成するコイン。積み上げ中は積んだ段まで描く
    const T = sim.tower;
    if (T && T.rigid) {
      const tp = T.body.translation(), tq = T.body.rotation();
      towerM.compose(pv.set(tp.x, tp.y, tp.z), q.set(tq.x, tq.y, tq.z, tq.w), one);
      for (let i = 0; i < towerLocal.length && n < MAX_COINS; i++) {
        if (towerLocal[i].layer >= T.layer) continue;
        coins.setMatrixAt(n++, m4.multiplyMatrices(towerM, towerLocal[i].m));
      }
    }
    coins.count = n;
    coins.instanceMatrix.needsUpdate = true;

    for (const b of sim.balls) {
      let mesh = ballMeshes.get(b.id);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(b.r, 32, 20), b.big ? ballMat.big : ballMat.small);
        mesh.castShadow = true;
        scene.add(mesh); ballMeshes.set(b.id, mesh);
      }
      const t = b.body.translation(), r = b.body.rotation();
      mesh.position.set(t.x, t.y, t.z); mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const [id, mesh] of ballMeshes) {
      if (!sim.balls.some((b) => b.id === id)) { scene.remove(mesh); mesh.geometry.dispose(); ballMeshes.delete(id); }
    }

    pusher.position.z = sim.pusherZ - 3;
    pusherNeon.position.z = sim.pusherZ - 0.02;
    barPivot.rotation.z = sim.barAngle;
    door.position.y = sim.doorY;
    cradle.position.x = sim.cradleX;
    gateDoor.position.y = sim.gateY;
    audio?.motor(Math.abs(Math.cos((sim.t / C.pusherT) * Math.PI * 2)));

    // 光の演出
    const tt = simTime;
    slotGlow.material.emissiveIntensity = sim.canDrop() && state.credits > 0 ? 2.4 : 0.4;
    flash = Math.max(0, flash - dt);
    const strobe = flash > 0 ? (Math.sin(tt * 40) > 0 ? 1 : 0.2) : 0;
    edgeNeon.material.emissive.setHSL((tt * 0.15) % 1, 1, 0.55);
    boardLight.intensity = 30 + strobe * 120;
    boardLight.color.setHSL(flash > 0 ? (tt * 2) % 1 : 0.9, 0.8, 0.65);
    fascia.material.emissive.setRGB(strobe * 0.3, strobe * 0.1, strobe * 0.25);

    camera.position.copy(camBase);
    camera.lookAt(camTarget);

    updateParticles(dt);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);
  emit();

  const api = {
    drop,
    setHold(v) { hold = v; holdT = 0; if (v) ensureAudio(); },
    setMuted(v) { muted = v; audio?.setMuted(v); },
    resize,
    restart() {
      state.credits = START_CREDITS; state.over = false; state.won = 0; lastPayoutT = simTime;
      emit();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      audio?.close();
      renderer.dispose();
      pmrem.dispose();
      sim.world.free();
    },
    sim, state,
    debug: { ball: (big) => sim.spawnBall(big), tower: () => sim.startTower(), bonus: (n) => sim.queueBonus(n) },
  };
  return api;
}
