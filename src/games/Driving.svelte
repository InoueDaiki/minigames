<script>
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import RAPIER from '@dimforge/rapier3d-compat';

  let { game } = $props();

  // ---------- 状態 ----------
  let root, canvas;
  let speed = $state(0);
  let hits = $state(0);
  let area = $state('発着点');
  let view = $state(0); // 0 運転席 / 1 少し高い所 / 2 真上
  let gear = $state('P');          // P / R / N / D（バイクは N / D）
  let pbrake = $state(true);       // サイドブレーキ
  let winker = $state('');         // '' / 'L' / 'R' / 'H'(ハザード)
  let blink = $state(false);
  let toast = $state('ブレーキを踏みながら D に入れ、サイドブレーキを下ろして発進');
  let toastTimer;
  const say = (msg, ms = 2200) => { toast = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast = ''), ms); };
  setTimeout(() => { if (toast.startsWith('ブレーキを踏みながら')) toast = ''; }, 7000);
  let vehicleId = $state('car');
  let steerUI = 0, throttleUI = 0, pressed = $state({ l: false, r: false, g: false, b: false });
  const VIEWS = ['運転席', '後方（高め）', '真上'];
  const VEHICLES = [
    { id: 'car', name: '乗用車', icon: '🚗' },
    { id: 'bike', name: 'バイク', icon: '🏍️' },
    { id: 'truck', name: 'トラック', icon: '🚚' },
  ];

  // 車両スペック（m, m/s）
  const SPEC = {
    car:   { L: 2.6, max: 17, acc: 6.5, brake: 9, steer: 0.74, fall: 14, eye: [-0.37, 1.2, -0.5], dist: 9, r: 0.9, off: [-1.3, 0, 1.3] },
    bike:  { L: 1.3, max: 21, acc: 8.5, brake: 9, steer: 0.9, fall: 10, eye: [0, 1.56, -0.3], dist: 6.5, r: 0.45, off: [-0.7, 0, 0.7] },
    truck: { L: 4.2, max: 13, acc: 3.6, brake: 7, steer: 0.75, fall: 12, eye: [-0.6, 2.5, 2.35], dist: 14, r: 1.2, off: [-2.2, -1.1, 0, 1.1, 2.2] },
  };

  const BOUND = { x: 108, z: 66 };
  const ROAD_Y = 0.06;
  const CURB_H = 0.16; // 縁石の高さ（乗り越えられる）
  const flat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });

  onMount(() => {
    let cleanup, dead = false;
    RAPIER.init().then(() => { if (!dead) cleanup = setup(); });
    return () => { dead = true; cleanup?.(); };
  });

  function setup() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x6ec3ff);
    scene.fog = new THREE.Fog(0x8fd2ff, 90, 280);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
    camera.rotation.order = 'YXZ';
    scene.add(new THREE.HemisphereLight(0xffffff, 0x4f8f3f, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(60, 100, 40);
    scene.add(sun);

    const box = (w, h, d, c, x = 0, y = 0, z = 0, parent) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'number' ? flat(c) : c);
      m.position.set(x, y, z);
      parent?.add(m);
      return m;
    };
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q = THREE.Quaternion, Y = new V3(0, 1, 0), one = new V3(1, 1, 1);

    // =====================================================================
    // コース: 走れるのは「道路」だけ。道路以外の敷地は縁石で囲まれた植え込み。
    //   外周路 / 構内道路（信号交差点・一時停止）/ S字 / クランク / 縦列駐車 /
    //   方向転換 / 坂道 / 踏切 / 車庫入れ / 急制動の直線 / 発着点
    // 敷地: x -100..95, z -56..54（+z が南）
    // =====================================================================
    const shapes = []; // {k:'r',x0,z0,x1,z1,g} / {k:'c',ax,az,bx,bz,hw,g}
    let gid = 0;
    const rect = (x0, z0, x1, z1, o = {}) => {
      const s = { k: 'r', x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), g: gid++, draw: o.draw !== false };
      shapes.push(s); return s;
    };
    // 中心線つきの2車線道路（矩形）
    const centerLines = [];
    const street = (x0, z0, x1, z1, hw, o) => {
      const s = x0 === x1 ? rect(x0 - hw, z0, x1 + hw, z1, o) : rect(x0, z0 - hw, x1, z1 + hw, o);
      centerLines.push({ pts: [[x0, z0], [x1, z1]], g: s.g });
      return s;
    };
    const path = (pts, hw, smooth, center) => {
      const g = gid++;
      let p = pts;
      if (smooth) {
        const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z)));
        p = c.getSpacedPoints(Math.ceil(c.getLength() / 1.2)).map((v) => [v.x, v.z]);
      }
      const segs = [];
      for (let i = 0; i < p.length - 1; i++) {
        const s = { k: 'c', ax: p[i][0], az: p[i][1], bx: p[i + 1][0], bz: p[i + 1][1], hw, g };
        shapes.push(s); segs.push(s);
      }
      if (center) centerLines.push({ pts: p, g });
      return { g, segs, pts: p, hw };
    };
    const sdShape = (s, x, z) => {
      if (s.k === 'r') {
        const dx = Math.max(s.x0 - x, x - s.x1), dz = Math.max(s.z0 - z, z - s.z1);
        return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
      }
      const vx = s.bx - s.ax, vz = s.bz - s.az, wx = x - s.ax, wz = z - s.az;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz || 1)));
      return Math.hypot(wx - vx * t, wz - vz * t) - s.hw;
    };
    // 道路の符号付き距離（負=道路の中）
    const sdf = (x, z, skipG = -1) => {
      let d = 1e9;
      for (const s of shapes) if (s.g !== skipG) { const v = sdShape(s, x, z); if (v < d) d = v; }
      return d;
    };
    const inGroup = (grp, x, z) => shapes.some((s) => grp.includes(s.g) && sdShape(s, x, z) < 0);

    // 角の丸い長方形の中心線
    const rr = (x0, z0, x1, z1, r, n = 8) => {
      const pts = [];
      for (const [cx, cz, a0] of [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]])
        for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
      pts.push(pts[0]);
      return pts;
    };

    // --- 外周路（2車線, 幅8m）
    const loop = path(rr(-85, -41, 57, 45, 14), 4, false, true);
    // --- 構内道路（幅7m）
    const stA = street(-12, -41, -12, 45, 3.5);  // 南北の幹線
    const stB = street(-85, 16, 57, 16, 3.5);    // 東西の幹線
    const stC = street(-85, -14, -12, -14, 3.5); // 西の東西道路 → 一時停止で幹線へ
    const stD = street(22, -41, 22, 16, 3.5, { draw: false }); // 坂道のある南北道路
    const stE = street(22, -14, 57, -14, 3.5);   // 踏切のある東西道路
    // --- 急制動の直線（外周の東側）
    const brakeLane = rect(70.5, -45, 77.5, 49);
    const bkN = rect(48, -45, 77.5, -37), bkS = rect(48, 41, 77.5, 49);
    // --- 発着点
    const startArea = rect(-99, -32, -88, 8);
    // --- S字（幅5.2m）: 西の道路(C) → 外周の北側へ抜ける
    const sPts = [];
    for (let z = -15; z > -27; z -= 1) sPts.push([-72, z]);
    const arc = (cx, cz, a0, a1) => { const n = Math.ceil(Math.abs(a1 - a0) * 6 / 0.5); for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; sPts.push([cx + 6 * Math.cos(a), cz + 6 * Math.sin(a)]); } };
    arc(-66, -27, Math.PI, 2 * Math.PI);  // 右へ半周（北側を回る）
    arc(-54, -27, Math.PI, 0);            // 左へ半周（南側を回る）
    for (let z = -28; z >= -39; z -= 1) sPts.push([-48, z]);
    const sCurve = path(sPts, 2.6, false);
    // --- クランク（幅5.6m）: 幹線(B) → 外周の南側へ抜ける
    const crankPts = [[-72, 17], [-72, 27], [-58, 27], [-58, 35], [-44, 35], [-44, 42.5]];
    const crank = crankPts.slice(0, -1).map((p, i) => rect(p[0] - 2.8, p[1] - 2.8, crankPts[i + 1][0] + 2.8 * Math.sign(crankPts[i + 1][0] - p[0] || 1), crankPts[i + 1][1] + 2.8 * Math.sign(crankPts[i + 1][1] - p[1] || 1)));
    // 内側の角を少し丸めて、切り返さなくても曲がれるようにする
    for (let i = 1; i < crankPts.length - 1; i++) {
      const [px, pz] = crankPts[i];
      const d1 = [Math.sign(px - crankPts[i - 1][0]), Math.sign(pz - crankPts[i - 1][1])];
      const d2 = [Math.sign(crankPts[i + 1][0] - px), Math.sign(crankPts[i + 1][1] - pz)];
      const tx = px + 2.8 * (d2[0] - d1[0]), tz = pz + 2.8 * (d2[1] - d1[1]);
      const cx = tx + (d1[0] - d2[0]) * 1.1, cz = tz + (d1[1] - d2[1]) * 1.1;
      const c = { k: 'c', ax: cx, az: cz, bx: cx, bz: cz, hw: 2.4, g: crank[i].g };
      shapes.push(c);
    }
    const crankG = crank.map((s) => s.g);
    // --- 縦列駐車の待避スペース（幹線Bの南側）
    const parallel = rect(-40, 19, -18, 22.8);
    // --- 方向転換（幹線Aの東側に袋小路）
    const turnPocket = rect(-9, -31, 2, -24.5);
    // --- 車庫入れ（幹線Bから入る広場 + 6つの車庫）
    const garageDrive = rect(14, 19, 22, 23.5);
    const garagePad = rect(-2, 23, 46, 31.5);
    const garages = [0, 1, 2, 3, 4, 5].map((i) => rect(1 + i * 7.6, 31, 4.6 + i * 7.6, 37.5));
    const garageG = [garageDrive, garagePad, ...garages].map((s) => s.g);

    // 坂道の高さ（道路Dの一部, z -34..-6）
    const RAMP = { x0: 18.5, x1: 25.5 };
    const heightAt = (x, z) => {
      if (x < RAMP.x0 - 0.01 || x > RAMP.x1 + 0.01) return 0;
      if (z <= -6 && z > -16) return (-6 - z) * 0.2;
      if (z <= -16 && z >= -24) return 2;
      if (z < -24 && z >= -34) return (z + 34) * 0.2;
      return 0;
    };

    // ---- 地面 ----
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(BOUND.x * 2 + 160, BOUND.z * 2 + 160), flat(0x5fae4a));
    ground.rotation.x = -Math.PI / 2; scene.add(ground);
    box(195, 0.04, 110, 0x5aa83f, -2.5, 0.0, -1, scene); // 植え込み（夏の芝）
    const ASPH = flat(0x6a6c74);
    for (const s of shapes) if (s.k === 'r' && s.draw) box(s.x1 - s.x0, 0.04, s.z1 - s.z0, ASPH, (s.x0 + s.x1) / 2, ROAD_Y - 0.02, (s.z0 + s.z1) / 2, scene);
    {
      const cs = shapes.filter((s) => s.k === 'c');
      const segM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.04, 1), ASPH, cs.length);
      const jM = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.04, 16), ASPH, cs.length);
      const m = new M4(), q = new Q();
      cs.forEach((s, i) => {
        const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
        q.setFromAxisAngle(Y, Math.atan2(s.bx - s.ax, s.bz - s.az));
        m.compose(new V3((s.ax + s.bx) / 2, ROAD_Y - 0.02, (s.az + s.bz) / 2), q, new V3(s.hw * 2, 1, len)); segM.setMatrixAt(i, m);
        m.compose(new V3(s.bx, ROAD_Y - 0.021, s.bz), q, new V3(s.hw, 1, s.hw)); jM.setMatrixAt(i, m);
      });
      scene.add(segM, jM);
    }
    // 道路D（坂道以外）と坂道
    box(7, 0.04, 7, ASPH, 22, ROAD_Y - 0.02, -37.5, scene);
    box(7, 0.04, 22, ASPH, 22, ROAD_Y - 0.02, 5, scene);
    {
      const sh = new THREE.Shape([[-6, 0], [-16, 2], [-24, 2], [-34, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
      const ramp = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: false }), ASPH);
      ramp.rotation.y = -Math.PI / 2; ramp.position.set(RAMP.x1, ROAD_Y, 0);
      scene.add(ramp);
    }

    // ---- 白線・縁石 ----
    const lines = []; // [x,y,z,ang,len,w,color]
    const seg = (x1, z1, x2, z2, w = 0.15, color = 0xffffff) => {
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, h = heightAt(mx, mz);
      lines.push([mx, ROAD_Y + 0.015 + h + (h ? 0.1 : 0), mz, Math.atan2(x2 - x1, z2 - z1), Math.hypot(x2 - x1, z2 - z1), w, color]);
    };
    // 中央の破線（交差点の中は引かない）
    for (const cl of centerLines) {
      const p = cl.pts;
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], len = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s < len; s += 5) {
          const t0 = s / len, t1 = Math.min(1, (s + 2.5) / len);
          const x = ax + (bx - ax) * (t0 + t1) / 2, z = az + (bz - az) * (t0 + t1) / 2;
          if (sdf(x, z, cl.g) < 0.8) continue;
          seg(ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1);
        }
      }
    }
    // 道路の縁を一周サンプリングして、外が植え込みなら縁石と外側線を置く
    const curbs = [];
    const edge = (ax, az, bx, bz, nx, nz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.9));
      const ang = Math.atan2(bx - ax, bz - az);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (sdf(x + nx * 0.3, z + nz * 0.3) <= 0.05 || sdf(x - nx * 0.3, z - nz * 0.3) > 0) continue;
        curbs.push([x + nx * 0.15, z + nz * 0.15, ang, len / n, heightAt(x - nx * 0.3, z - nz * 0.3)]);
        if (Math.abs(heightAt(x - nx, z - nz)) < 1e-6) seg(x - nx * 0.45 - (bx - ax) / n * 0.45, z - nz * 0.45 - (bz - az) / n * 0.45, x - nx * 0.45 + (bx - ax) / n * 0.45, z - nz * 0.45 + (bz - az) / n * 0.45, 0.12);
      }
    };
    for (const s of shapes) {
      if (s.k === 'r') {
        edge(s.x0, s.z0, s.x1, s.z0, 0, -1); edge(s.x1, s.z0, s.x1, s.z1, 1, 0);
        edge(s.x1, s.z1, s.x0, s.z1, 0, 1); edge(s.x0, s.z1, s.x0, s.z0, -1, 0);
      } else if (s.ax === s.bx && s.az === s.bz) {
        const n = Math.ceil((2 * Math.PI * s.hw) / 0.5);
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI, am = (a0 + a1) / 2;
          edge(s.ax + s.hw * Math.cos(a0), s.az + s.hw * Math.sin(a0), s.ax + s.hw * Math.cos(a1), s.az + s.hw * Math.sin(a1), Math.cos(am), Math.sin(am));
        }
      } else {
        const L = Math.hypot(s.bx - s.ax, s.bz - s.az), px = -(s.bz - s.az) / L, pz = (s.bx - s.ax) / L;
        for (const sg of [1, -1]) edge(s.ax + px * s.hw * sg, s.az + pz * s.hw * sg, s.bx + px * s.hw * sg, s.bz + pz * s.hw * sg, px * sg, pz * sg);
      }
    }
    {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, CURB_H, 1), flat(0xffffff), curbs.length);
      const m = new M4(), q = new Q(), col = new THREE.Color();
      curbs.forEach((c, i) => {
        q.setFromAxisAngle(Y, c[2]); m.compose(new V3(c[0], ROAD_Y + CURB_H / 2 + c[4], c[1]), q, new V3(1, 1, c[3] * 0.98)); im.setMatrixAt(i, m);
        im.setColorAt(i, col.setHex(i % 2 ? 0xd9d6cc : 0xbdb9ae));
      });
      scene.add(im);
    }
    // 停止線・横断歩道など（左側通行: 進行方向の左車線だけに停止線）
    const stopX = (x, z0, z1) => seg(x, z0, x, z1, 0.45);
    const stopZ = (z, x0, x1) => seg(x0, z, x1, z, 0.45);
    const zebraX = (cx, z0, z1) => { for (let z = z0 + 0.5; z < z1; z += 1) seg(cx - 1.5, z, cx + 1.5, z, 0.45); };
    const zebraZ = (cz, x0, x1) => { for (let x = x0 + 0.5; x < x1; x += 1) seg(x, cz - 1.5, x, cz + 1.5, 0.45); };
    // 信号交差点 (-12, 16)
    zebraX(-19, 12.5, 19.5); zebraX(-5, 12.5, 19.5); zebraZ(9, -15.5, -8.5); zebraZ(23, -15.5, -8.5);
    stopX(-21.3, 12.5, 16); stopX(-2.7, 16, 19.5); stopZ(6.7, -12, -8.5); stopZ(25.3, -15.5, -12);
    // 一時停止（道路C→幹線A、道路D→幹線B、S字/クランクの出口、方向転換）
    stopX(-17, -17.5, -14); stopZ(11.5, 22, 25.5); stopX(52.5, -17.5, -14);
    // 踏切の停止線と線路
    stopX(34, -17.5, -14); stopX(46, -14, -10.5);
    // 縦列駐車の枠
    seg(-34, 19.6, -34, 22.6, 0.12); seg(-24, 19.6, -24, 22.6, 0.12);
    // 急制動: 制動開始のライン と 停止目標
    stopZ(0, 70.5, 77.5); seg(70.8, 11, 77.2, 11, 0.3, 0xffd23f);
    // 発着点の駐車枠
    for (const z of [-30, -24, -18, -12]) seg(-99, z, -93, z, 0.12);
    {
      const geo = new THREE.BoxGeometry(1, 0.02, 1), byColor = new Map();
      for (const l of lines) (byColor.get(l[6]) || byColor.set(l[6], []).get(l[6])).push(l);
      for (const [c, list] of byColor) {
        const im = new THREE.InstancedMesh(geo, flat(c), list.length), m = new M4(), q = new Q();
        list.forEach((l, i) => { q.setFromAxisAngle(Y, l[3]); m.compose(new V3(l[0], l[1], l[2]), q, new V3(l[5], 1, l[4])); im.setMatrixAt(i, m); });
        scene.add(im);
      }
    }
    // 線路（踏切）
    for (const dx of [-0.75, 0.75]) box(0.15, 0.12, 50, 0x8a8f99, 40 + dx, 0.1, -12.5, scene);
    {
      const sl = [];
      for (let z = -37; z <= 12; z += 1.2) sl.push(z);
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.08, 0.35), flat(0x6b4d33), sl.length), m = new M4(), q = new Q();
      sl.forEach((z, i) => { m.compose(new V3(40, 0.06, z), q, one); im.setMatrixAt(i, m); });
      scene.add(im);
    }

    // ---- 障害物（道路上の物）と植え込み ----
    const obstacles = []; // {x,z,hx,hz} / {x,z,r}
    // 植え込みの低木
    {
      const bushes = [];
      for (let k = 0; k < 6000 && bushes.length < 260; k++) {
        const x = -99 + rnd() * 193, z = -55 + rnd() * 108;
        const d = sdf(x, z);
        if (d < 4.5 || (Math.abs(x - 40) < 2.2 && z > -38 && z < 13)) continue;
        bushes.push([x, z, Math.min(1.5, 0.5 + rnd() * (d - 4) * 0.4)]);
      }
      const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), flat(0xffffff), bushes.length);
      const m = new M4(), q = new Q(), col = new THREE.Color(), tn = [0x3f8f3a, 0x4fa846, 0x2f7d32, 0x6cbf4f, 0x3a9a48];
      bushes.forEach(([x, z, s], i) => { obstacles.push({ x, z, r: s * 0.7 }); m.compose(new V3(x, s * 0.4, z), q, new V3(s, s * 0.75, s)); im.setMatrixAt(i, m); im.setColorAt(i, col.setHex(rnd() < 0.06 ? [0xff8fc0, 0xfff07a, 0xffffff][(rnd() * 3) | 0] : tn[(rnd() * 5) | 0])); });
      scene.add(im);
    }
    // 外灯（植え込みの中）
    for (const [x, z] of [[-78, -30], [-20, -30], [-78, 30], [-25, 33], [8, -36], [48, -30], [30, 3], [50, 36], [-30, 7], [65, -20], [65, 30]]) {
      box(0.25, 9, 0.25, 0x666b73, x, 4.5, z, scene); obstacles.push({ x, z, r: 0.15 }); box(1.4, 0.3, 0.5, 0xfff3b0, x, 9, z, scene);
    }
    // 信号機（交差点の四隅）
    const lamps = [];
    for (const [x, z, axis] of [[-16.5, 11.5, 'x'], [-7.5, 20.5, 'x'], [-7.5, 11.5, 'z'], [-16.5, 20.5, 'z']]) {
      box(0.2, 4.5, 0.2, 0x333333, x, 2.25, z, scene); obstacles.push({ x, z, r: 0.12 });
      box(0.5, 1.2, 0.5, 0x222222, x, 4.5, z, scene);
      const mk = (c, dy) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: c })); l.position.set(x, 4.5 + dy, z); scene.add(l); return l; };
      lamps.push({ g: mk(0x33ff66, 0.35), r: mk(0xff3b3b, -0.35), axis });
    }
    // 一時停止の標識（赤い逆三角）
    const stopSign = (x, z) => {
      box(0.12, 2.6, 0.12, 0x888888, x, 1.3, z, scene); obstacles.push({ x, z, r: 0.08 });
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 3), flat(0xe0322f));
      t.rotation.set(Math.PI / 2, 0, Math.PI / 2); t.position.set(x, 2.8, z); scene.add(t);
      const t2 = t.clone(); t2.rotation.y = Math.PI / 2; scene.add(t2);
    };
    stopSign(-17.8, -18.5); stopSign(26.5, 11); stopSign(53, -18.5);
    // 踏切（遮断機と警報灯）
    const gates = [], xingLamps = [];
    const gate = (px, pz, dz) => {
      box(0.25, 3.2, 0.25, 0xeeeeee, px, 1.6, pz, scene);
      for (const s of [1, -1]) { const b = box(1.6, 0.15, 0.08, 0xffffff, px, 2.9, pz, scene); b.rotation.z = (s * Math.PI) / 4; }
      for (const dy of [0, 0]) {}
      const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x441111 }));
      const l2 = l1.clone(); l2.material = l1.material.clone();
      l1.position.set(px, 2.3, pz - 0.35); l2.position.set(px, 2.3, pz + 0.35); scene.add(l1, l2); xingLamps.push(l1, l2);
      const pivot = new THREE.Group(); pivot.position.set(px, 1.1, pz);
      for (let i = 0; i < 4; i++) box(0.12, 0.12, 1, i % 2 ? 0x222222 : 0xffd23f, 0, 0, dz * (i + 0.5), pivot);
      scene.add(pivot);
      gates.push({ pivot, dz, ob: { x: px, z: pz + dz * 2, hx: 0.2, hz: 2 } });
    };
    gate(35.5, -18, 1); gate(44.5, -10, -1);
    // 縦列駐車のポール
    for (const x of [-34, -24]) { box(0.2, 1.2, 0.2, 0xff7a2f, x, 0.6, 22.5, scene); obstacles.push({ x, z: 22.5, r: 0.15 }); }

    // 案内看板（地上の看板 + 真上視点用のラベル）
    const labels = [];
    const label = (text, x, z, ry = 0) => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 110;
      const g = c.getContext('2d');
      g.fillStyle = '#1d5fc4'; g.fillRect(0, 0, 320, 110); g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeRect(7, 7, 306, 96);
      g.fillStyle = '#fff'; let fs = 60; g.font = `bold ${fs}px sans-serif`;
      while (g.measureText(text).width > 280) g.font = `bold ${(fs -= 4)}px sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 160, 58);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const grp = new THREE.Group();
      for (const r of [0, Math.PI]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.1), mat); p.position.y = 2.4; p.rotation.y = r; grp.add(p); }
      box(0.1, 2.4, 0.1, 0x888888, -1.2, 1.2, 0, grp); box(0.1, 2.4, 0.1, 0x888888, 1.2, 1.2, 0, grp);
      grp.position.set(x, 0, z); grp.rotation.y = ry; scene.add(grp);
      obstacles.push(ry ? { x, z, hx: 0.1, hz: 1.6 } : { x, z, hx: 1.6, hz: 0.1 });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
      sp.scale.set(11, 3.8, 1); sp.position.set(x, 4, z); sp.renderOrder = 10; sp.visible = false; scene.add(sp);
      labels.push(sp);
    };
    label('S字', -77, -18); label('クランク', -77, 21); label('縦列駐車', -29, 25.5);
    label('方向転換', 6, -28, Math.PI / 2); label('坂道', 15, -20, Math.PI / 2); label('踏切', 31, -20.5);
    label('車庫入れ', -5, 34, Math.PI / 2); label('急制動', 66, -6, Math.PI / 2); label('発着点', -94, -36);
    label('信号交差点', -24, 9);

    // 発着点に停めてある教習車（あとで車両モデルから作る）
    const parkedSpots = [[-96, -27], [-96, -21], [-96, -15]];
    for (const [x, z] of parkedSpots) obstacles.push({ x, z, hx: 2.2, hz: 1 });

    // コーン（急制動の開始位置 / 方向転換の奥）
    const cones = [];
    const coneAt = (x, z) => cones.push({ x, z, down: false });
    coneAt(70.9, 0); coneAt(77.1, 0); coneAt(70.9, -2); coneAt(77.1, -2);
    coneAt(1.5, -30.5); coneAt(1.5, -25);
    const coneGeo = new THREE.ConeGeometry(0.28, 0.75, 6); coneGeo.translate(0, 0.375, 0);
    const coneMesh = new THREE.InstancedMesh(coneGeo, flat(0xff7a2f), cones.length);
    const stripeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 6).translate(0, 0.4, 0), flat(0xffffff), cones.length);
    scene.add(coneMesh, stripeMesh);
    const cm = new M4(), cq = new Q(), cp = new V3();
    function placeCone(c, i) {
      if (c.down) { cq.setFromEuler(new THREE.Euler(0, c.ry || 0, Math.PI / 2 * 0.95)); cp.set(c.x, 0.25, c.z); }
      else { cq.identity(); cp.set(c.x, ROAD_Y, c.z); }
      cm.compose(cp, cq, one);
      coneMesh.setMatrixAt(i, cm); stripeMesh.setMatrixAt(i, cm);
    }
    const resetCones = () => { cones.forEach((c, i) => { c.down = false; placeCone(c, i); }); coneMesh.instanceMatrix.needsUpdate = stripeMesh.instanceMatrix.needsUpdate = true; hits = 0; };
    resetCones();

    // 建物（敷地の外）
    const building = (x, z, w, d, h, wall, roof) => {
      const g = new THREE.Group(); g.position.set(x, 0, z);
      box(w, h, d, wall, 0, h / 2, 0, g);
      if (Math.max(w, d) / Math.min(w, d) > 2) box(w + 0.6, 0.5, d + 0.6, roof, 0, h + 0.25, 0, g);
      else {
        const r = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.6, h * 0.35, 4), flat(roof));
        r.rotation.y = Math.PI / 4; r.scale.set(w / Math.hypot(w, d) * 1.4, 1, d / Math.hypot(w, d) * 1.4);
        r.position.y = h + h * 0.175; g.add(r);
      }
      for (let i = -Math.floor(w / 6); i <= Math.floor(w / 6); i++) box(2.2, 2, 0.2, 0x7fc8ff, i * 5, h * 0.55, d / 2 + 0.05, g);
      scene.add(g);
    };
    building(-78, -61, 34, 8, 9, 0xf3efe2, 0x3f86c9);   // 校舎
    building(-104, 0, 6, 40, 12, 0xe8e6e0, 0x8a8f99);   // 隣のマンション
    building(20, 60, 40, 8, 5, 0xe7e1f5, 0x6a5ca8);
    // 敷地外の木
    {
      const trees = [];
      for (let i = 0; i < 70; i++) {
        const x = -106 + rnd() * 212, z = -64 + rnd() * 128;
        if (x > -101 && x < 96 && z > -57 && z < 55) continue;
        if (Math.abs(x + 78) < 19 && Math.abs(z + 61) < 6) continue;
        if (Math.abs(x + 104) < 5 && Math.abs(z) < 22) continue;
        if (Math.abs(x - 20) < 22 && Math.abs(z - 60) < 6) continue;
        trees.push([x, z, 0.9 + rnd() * 0.7]);
      }
      const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 5, 6).translate(0, 4.5, 0), flat(0x2fae4f), trees.length);
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 2, 5).translate(0, 1, 0), flat(0x8a5a35), trees.length);
      const m = new M4(), q = new Q();
      trees.forEach(([x, z, s], i) => { m.compose(new V3(x, 0, z), q, new V3(s, s, s)); crown.setMatrixAt(i, m); trunk.setMatrixAt(i, m); });
      scene.add(crown, trunk);
    }
    // フェンス
    const fenceMat = flat(0xbfc7d1);
    for (const [x, z, w, d] of [[-2.5, -56.5, 196, 0.2], [-2.5, 54.5, 196, 0.2], [-100.5, -1, 0.2, 111], [95.5, -1, 0.2, 111]]) box(w, 1.8, d, fenceMat, x, 0.9, z, scene);
    // 雲
    const clouds = [];
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + rnd() * 6, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
      c.scale.set(1.6, 1.0, 1.2); c.position.set((rnd() - 0.5) * 400, 70 + rnd() * 20, (rnd() - 0.5) * 300); scene.add(c); clouds.push(c);
    }

    // いまいるエリア名
    const ZONES = [
      ['信号交差点', (x, z) => x > -22 && x < -2 && z > 6 && z < 26],
      ['S字', (x, z) => inGroup([sCurve.g], x, z)],
      ['クランク', (x, z) => inGroup(crankG, x, z)],
      ['縦列駐車', (x, z) => x > -40 && x < -18 && z > 12.5 && z < 23],
      ['方向転換', (x, z) => inGroup([turnPocket.g], x, z)],
      ['坂道', (x, z) => x > 18 && x < 26 && z > -35 && z < -5],
      ['踏切', (x, z) => x > 33 && x < 47 && z > -18 && z < -10],
      ['車庫入れ', (x, z) => inGroup(garageG, x, z)],
      ['急制動', (x, z) => inGroup([brakeLane.g, bkN.g, bkS.g], x, z)],
      ['発着点', (x, z) => inGroup([startArea.g], x, z)],
      ['外周', (x, z) => inGroup([loop.g], x, z)],
    ];
    const areaAt = (x, z) => (ZONES.find(([, f]) => f(x, z)) || ['構内道路'])[0];

    // ---------- 車両モデル ----------
    // 側面のシルエットを押し出して作る（ローポリだけど車らしい形に）
    const ext = (pts, width, color, bevel = 0.03) => {
      const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
      const d = Math.max(0.01, width - 2 * bevel);
      const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
      g.rotateY(-Math.PI / 2); g.translate(d / 2, 0, 0);
      return new THREE.Mesh(g, typeof color === 'number' ? flat(color) : color);
    };
    // 多角形を z0..z1 の範囲で切り取る
    const clipZ = (poly, z0, z1) => {
      const clip = (p, keep, zc) => {
        const out = [];
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length], ia = keep(a[0]), ib = keep(b[0]);
          if (ia) out.push(a);
          if (ia !== ib) { const t = (zc - a[0]) / (b[0] - a[0]); out.push([zc, a[1] + (b[1] - a[1]) * t]); }
        }
        return out;
      };
      return clip(clip(poly, (z) => z >= z0, z0), (z) => z <= z1, z1);
    };
    const beam = (a, b, t, color, parent, t2 = t) => {
      const A = new V3(...a), B = new V3(...b);
      const m = new THREE.Mesh(new THREE.BoxGeometry(t, t2, A.distanceTo(B)), typeof color === 'number' ? flat(color) : color);
      m.position.copy(A).add(B).multiplyScalar(0.5); m.lookAt(B);
      parent?.add(m); return m;
    };
    const lampMat = (off) => new THREE.MeshBasicMaterial({ color: off });
    const lamp = (off, w, h, d, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lampMat(off)); m.position.set(x, y, z); parent.add(m); m.userData.off = off; return m; };
    const cyl = (r, len, color, axis, x, y, z, parent, seg = 10) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), typeof color === 'number' ? flat(color) : color);
      if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2;
      m.position.set(x, y, z); parent?.add(m); return m;
    };
    const TIRE = flat(0x1b1c20), RIM = flat(0xc9ced6), DARKM = flat(0x24262c);
    function wheel(r, w, parent, x, y, z, o = {}) {
      const steerG = new THREE.Group(); steerG.position.set(x, y, z);
      const pivot = new THREE.Group(); steerG.add(pivot);
      const offs = o.dual ? [-w * 0.55, w * 0.55] : [0];
      for (const dx of offs) {
        cyl(r, w, TIRE, 'x', dx, 0, 0, pivot, 14);
        cyl(r * 0.62, w + 0.02, RIM, 'x', dx, 0, 0, pivot, 10);
        cyl(r * 0.2, w + 0.05, DARKM, 'x', dx, 0, 0, pivot, 6);
      }
      if (o.spokes) for (let i = 0; i < 5; i++) { const s = box(0.03, r * 1.15, 0.03, 0x2b2d33, 0, 0, 0, pivot); s.rotation.x = (i / 5) * Math.PI; }
      parent.add(steerG);
      return { steerG, pivot, front: !!o.front };
    }
    // メーター（速度・ギア・ウィンカー・サイドブレーキ）: 全車で共有するテクスチャ
    const meterCanvas = document.createElement('canvas'); meterCanvas.width = 256; meterCanvas.height = 112;
    const meterTex = new THREE.CanvasTexture(meterCanvas); meterTex.colorSpace = THREE.SRGBColorSpace;
    const meterMat = new THREE.MeshBasicMaterial({ map: meterTex });
    function drawMeter(st) {
      const g = meterCanvas.getContext('2d');
      g.fillStyle = '#0d0f14'; g.fillRect(0, 0, 256, 112);
      // 速度計
      const cx = 74, cy = 70, R = 48, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
      g.strokeStyle = '#3a4150'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
      g.strokeStyle = '#cfd6e4'; g.lineWidth = 2;
      for (let k = 0; k <= 12; k++) { const a = a0 + (a1 - a0) * k / 12, r1 = k % 2 ? R - 6 : R - 10; g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
      const sa = a0 + (a1 - a0) * Math.min(1, st.kmh / 120);
      g.strokeStyle = '#ff6a3d'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(sa) * (R - 4), cy + Math.sin(sa) * (R - 4)); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText(String(st.kmh), cx, cy + 30);
      g.font = '9px sans-serif'; g.fillStyle = '#8b93a5'; g.fillText('km/h', cx, cy + 41);
      // ギア
      const gears = st.bike ? ['N', 'D'] : ['P', 'R', 'N', 'D'];
      g.font = 'bold 18px sans-serif';
      gears.forEach((n, i) => { g.fillStyle = n === st.gear ? '#ffd23f' : '#4a5160'; g.fillText(n, 160 + i * 22, 70); });
      // ウィンカー
      g.fillStyle = '#2bff6a';
      const arrow = (x, dir) => { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + 14 * dir, 12); g.lineTo(x + 14 * dir, 32); g.closePath(); g.fill(); };
      if (st.blink && (st.winker === 'L' || st.winker === 'H')) arrow(150, -1);
      if (st.blink && (st.winker === 'R' || st.winker === 'H')) arrow(226, 1);
      // サイドブレーキ
      if (st.pbrake) { g.strokeStyle = '#ff3b3b'; g.lineWidth = 2.5; g.beginPath(); g.arc(193, 96, 11, 0, 7); g.stroke(); g.fillStyle = '#ff3b3b'; g.font = 'bold 13px sans-serif'; g.fillText('P', 193, 101); }
      meterTex.needsUpdate = true;
    }
    const meter = (w, h, pos, eye, parent) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), meterMat); m.position.set(...pos); m.lookAt(new V3(...eye)); parent.add(m); return m; };
    const signTex = (() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 48; const g = c.getContext('2d');
      g.fillStyle = '#1f9d5b'; g.fillRect(0, 0, 128, 48); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText('教習車', 64, 35);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();

    const models = {};
    const WHITE = 0xf2f3f5, GREEN = 0x1f9d5b, INTERIOR = 0x2b2d33;
    function mkLamps() { return { wl: [], wr: [], brake: [], rev: [] }; }

    function buildCar() {
      const root = new THREE.Group(), body = new THREE.Group(), cockpit = new THREE.Group(), hide = [], wheels = [], L = mkLamps();
      root.add(body, cockpit);
      const arch = (c) => { const p = []; for (let i = 0; i <= 6; i++) { const a = Math.PI - (i * Math.PI) / 6; p.push([c + 0.42 * Math.cos(a), 0.34 + 0.42 * Math.sin(a)]); } return p; };
      const lower = [[-2.2, 0.3], ...arch(-1.35), ...arch(1.35), [2.15, 0.3], [2.27, 0.42], [2.27, 0.62], [2.12, 0.79], [1.0, 0.95], [-1.62, 0.97], [-2.15, 0.94], [-2.27, 0.74], [-2.27, 0.42]];
      // ボンネット・トランクは全幅、客室の部分はドアだけ（中が見える）
      body.add(ext(clipZ(lower, 1.0, 3), 1.72, WHITE), ext(clipZ(lower, -3, -1.62), 1.72, WHITE));
      for (const s of [1, -1]) { const d = ext(clipZ(lower, -1.62, 1.0), 0.14, WHITE, 0.02); d.position.x = s * 0.79; body.add(d); }
      box(1.5, 0.1, 2.62, 0x1c1d22, 0, 0.36, -0.31, body);
      // 教習車の緑ライン・ドアの継ぎ目
      for (const s of [1, -1]) {
        box(0.02, 0.07, 4.3, GREEN, s * 0.865, 0.83, 0, body);
        box(0.015, 0.5, 0.02, 0xa9aeb5, s * 0.866, 0.62, -0.45, body); box(0.015, 0.5, 0.02, 0xa9aeb5, s * 0.866, 0.62, 0.98, body);
        box(0.02, 0.04, 0.16, 0xa9aeb5, s * 0.87, 0.78, 0.55, body); box(0.02, 0.04, 0.16, 0xa9aeb5, s * 0.87, 0.78, -0.85, body);
      }
      // キャビン（外から見るガラスと屋根）
      const glass = ext([[1.0, 0.95], [0.12, 1.42], [-1.0, 1.45], [-1.6, 0.97]], 1.5, 0x26394f, 0.03);
      const roof = ext([[0.16, 1.41], [0.1, 1.47], [-1.02, 1.5], [-1.08, 1.44]], 1.46, WHITE, 0.02);
      const sign = new THREE.Group();
      box(0.7, 0.24, 0.3, GREEN, 0, 0, 0, sign);
      for (const r of [0, Math.PI]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.22), new THREE.MeshBasicMaterial({ map: signTex })); p.position.z = r ? -0.152 : 0.152; p.rotation.y = r; sign.add(p); }
      sign.position.set(0, 1.64, -0.45);
      body.add(glass, roof, sign); hide.push(glass, roof, sign);
      // ピラー（外から見ても中から見ても同じもの）
      for (const s of [1, -1]) {
        beam([s * 0.72, 0.95, 1.0], [s * 0.67, 1.43, 0.12], 0.07, WHITE, body, 0.1);
        beam([s * 0.75, 0.97, -0.45], [s * 0.71, 1.46, -0.45], 0.08, WHITE, body, 0.12);
        beam([s * 0.74, 0.97, -1.6], [s * 0.69, 1.46, -1.0], 0.08, WHITE, body, 0.22);
        // ドアミラー
        beam([s * 0.78, 0.98, 0.82], [s * 0.93, 1.02, 0.86], 0.05, WHITE, body);
        box(0.2, 0.14, 0.09, WHITE, s * 0.99, 1.04, 0.86, body);
        box(0.17, 0.11, 0.01, 0x9fb7cc, s * 0.99, 1.04, 0.81, body);
      }
      // 前
      box(1.0, 0.16, 0.05, 0x24262c, 0, 0.57, 2.27, body);
      for (let i = 0; i < 3; i++) box(0.96, 0.015, 0.06, 0x9aa0a8, 0, 0.52 + i * 0.05, 2.275, body);
      box(1.74, 0.14, 0.12, 0xd9dbdf, 0, 0.36, 2.22, body);
      box(0.42, 0.13, 0.02, 0xffffff, 0, 0.42, 2.29, body);
      for (const s of [1, -1]) { box(0.38, 0.12, 0.04, 0xe9f0f8, s * 0.58, 0.67, 2.25, body); L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.14, 0.1, 0.05, s * 0.8, 0.66, 2.22, body), lamp(0x8a5a1a, 0.02, 0.04, 0.1, s * 0.868, 0.72, 1.65, body)); }
      // 後ろ
      box(1.74, 0.14, 0.12, 0xd9dbdf, 0, 0.38, -2.22, body);
      box(0.42, 0.13, 0.02, 0xffffff, 0, 0.55, -2.29, body);
      for (const s of [1, -1]) {
        L.brake.push(lamp(0x6a1616, 0.32, 0.14, 0.04, s * 0.58, 0.78, -2.27, body));
        L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.12, 0.14, 0.04, s * 0.82, 0.78, -2.25, body));
        L.rev.push(lamp(0x9a9a9a, 0.1, 0.08, 0.04, s * 0.32, 0.78, -2.27, body));
      }
      for (const [x, z] of [[-0.78, 1.35], [0.78, 1.35], [-0.78, -1.35], [0.78, -1.35]]) wheels.push(wheel(0.33, 0.22, body, x, 0.33, z, { front: z > 0 }));
      // ---- 車内（運転席ビュー）: 右ハンドル ----
      const EYE = [-0.37, 1.2, -0.5];
      cockpit.add(ext([[1.0, 0.95], [0.52, 0.98], [0.4, 0.88], [0.46, 0.62], [1.0, 0.62]], 1.56, INTERIOR, 0.02));
      box(0.52, 0.06, 0.24, 0x1d1f24, -0.37, 1.1, 0.5, cockpit);           // メーターフード
      box(0.5, 0.14, 0.04, 0x1d1f24, -0.37, 1.02, 0.52, cockpit);
      meter(0.4, 0.17, [-0.37, 1.0, 0.43], EYE, cockpit);
      box(0.28, 0.16, 0.02, 0x10151d, 0.05, 0.9, 0.46, cockpit);            // ナビ画面
      box(0.26, 0.34, 0.62, INTERIOR, 0, 0.6, 0.12, cockpit);               // センターコンソール
      box(0.05, 0.12, 0.05, 0xb8bcc4, 0, 0.82, -0.05, cockpit);             // シフトレバー
      for (const s of [1, -1]) {
        box(0.05, 0.42, 1.7, 0x4a4d55, s * 0.74, 0.72, -0.3, cockpit);      // ドア内張り
        box(0.08, 0.05, 0.5, 0x5a5e66, s * 0.71, 0.86, -0.2, cockpit);
        // シート
        box(0.5, 0.14, 0.52, 0x3a3e48, s * 0.37, 0.52, -0.5, cockpit);
        const back = box(0.5, 0.68, 0.12, 0x3a3e48, s * 0.37, 0.9, -0.8, cockpit); back.rotation.x = -0.18;
        box(0.26, 0.2, 0.1, 0x3a3e48, s * 0.37, 1.32, -0.86, cockpit);
        // サンバイザー
        const v = box(0.42, 0.02, 0.2, 0xcfc8bb, s * 0.38, 1.39, 0.2, cockpit); v.rotation.x = 0.2;
      }
      box(1.4, 0.36, 0.5, 0x3a3e48, 0, 0.55, -1.3, cockpit);                // 後席
      box(1.4, 0.03, 1.4, new THREE.MeshBasicMaterial({ color: 0x8f8b84 }), 0, 1.44, -0.45, cockpit);               // 天井
      box(1.36, 0.08, 0.1, WHITE, 0, 1.42, 0.13, cockpit);
      beam([0, 1.42, 0.2], [0, 1.34, 0.26], 0.03, 0x222222, cockpit);
      box(0.28, 0.08, 0.03, 0x222222, 0, 1.31, 0.26, cockpit);              // ルームミラー
      box(0.26, 0.06, 0.01, 0x9fb7cc, 0, 1.31, 0.245, cockpit);
      // ハンドル
      const tilt = new THREE.Group(); tilt.position.set(-0.37, 0.9, 0.14); tilt.rotation.x = 0.55;
      const sw = new THREE.Group(); tilt.add(sw);
      sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 6, 20), flat(0x16171b)));
      box(0.1, 0.08, 0.05, 0x2a2c31, 0, -0.02, 0, sw);
      box(0.17, 0.035, 0.02, 0x2a2c31, 0.1, 0, 0, sw); box(0.17, 0.035, 0.02, 0x2a2c31, -0.1, 0, 0, sw); box(0.035, 0.17, 0.02, 0x2a2c31, 0, -0.1, 0, sw);
      beam([-0.37, 0.88, 0.2], [-0.37, 0.82, 0.45], 0.06, 0x1d1f24, cockpit);
      cockpit.add(tilt);
      root.userData.eye = EYE;
      return { root, body, cockpit, hide, wheels, sw, L };
    }

    function buildTruck() {
      const root = new THREE.Group(), body = new THREE.Group(), cockpit = new THREE.Group(), hide = [], wheels = [], L = mkLamps();
      root.add(body, cockpit);
      const CAB = 0xf2f3f5;
      box(0.95, 0.24, 8.0, 0x24262c, 0, 0.78, -0.45, body);                 // シャシーフレーム
      // キャブ（下半分＝床まで）
      body.add(ext([[1.85, 0.8], [3.55, 0.8], [3.64, 1.12], [3.6, 1.78], [1.85, 1.78]], 2.32, CAB));
      box(0.02, 0.1, 1.7, GREEN, 1.17, 1.5, 2.7, body); box(0.02, 0.1, 1.7, GREEN, -1.17, 1.5, 2.7, body);
      const glass = ext([[1.85, 1.78], [3.6, 1.78], [3.46, 2.76], [1.95, 2.84]], 2.24, 0x26394f, 0.02);
      const roof = box(2.3, 0.14, 1.72, CAB, 0, 2.88, 2.68, body);
      body.add(glass); hide.push(glass, roof);
      for (const s of [1, -1]) {
        beam([s * 1.11, 1.78, 3.58], [s * 1.08, 2.8, 3.44], 0.1, CAB, body, 0.14);   // Aピラー
        beam([s * 1.12, 1.78, 2.45], [s * 1.12, 2.84, 2.45], 0.08, CAB, body, 0.1); // ドア後端
        beam([s * 1.12, 1.78, 1.9], [s * 1.12, 2.86, 1.9], 0.1, CAB, body, 0.14);
        // 大きなミラー
        beam([s * 1.12, 2.35, 3.42], [s * 1.42, 2.4, 3.62], 0.04, 0x30333a, body);
        box(0.1, 0.48, 0.26, 0x24262c, s * 1.45, 2.22, 3.62, body); box(0.01, 0.44, 0.22, 0x9fb7cc, s * 1.45, 2.22, 3.55, body);
        box(0.5, 0.06, 0.25, 0x5a5e66, s * 0.8, 0.7, 2.0, body);             // ステップ
      }
      // 前面
      box(1.5, 0.42, 0.04, 0x24262c, 0, 1.22, 3.63, body);
      for (let i = 0; i < 4; i++) box(1.46, 0.03, 0.05, 0x9aa0a8, 0, 1.06 + i * 0.1, 3.64, body);
      box(2.34, 0.22, 0.18, 0x5a5e66, 0, 0.74, 3.58, body);
      for (const s of [1, -1]) { box(0.34, 0.16, 0.04, 0xe9f0f8, s * 0.88, 0.98, 3.62, body); L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.14, 0.14, 0.05, s * 1.06, 0.98, 3.6, body), lamp(0x8a5a1a, 0.02, 0.08, 0.14, s * 1.17, 1.1, 3.2, body)); }
      // 荷台（平ボディ＋鳥居）
      box(2.3, 0.14, 5.7, 0x8a8f99, 0, 1.08, -1.55, body);
      for (const s of [1, -1]) box(0.05, 0.42, 5.7, 0xc9ced6, s * 1.13, 1.36, -1.55, body);
      box(2.3, 0.42, 0.05, 0xc9ced6, 0, 1.36, -4.4, body);
      box(2.3, 0.08, 0.1, 0x8a8f99, 0, 2.55, 1.25, body);
      for (const s of [1, -1]) box(0.1, 1.4, 0.1, 0x8a8f99, s * 1.1, 1.85, 1.25, body);
      for (let i = 0; i < 4; i++) box(0.04, 1.3, 0.04, 0x8a8f99, -0.75 + i * 0.5, 1.85, 1.25, body);
      box(2.1, 0.12, 0.1, 0x5a5e66, 0, 0.55, -4.35, body);                  // 突入防止
      for (const s of [1, -1]) {
        L.brake.push(lamp(0x6a1616, 0.22, 0.14, 0.05, s * 0.75, 0.88, -4.43, body));
        L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.14, 0.14, 0.05, s * 1.0, 0.88, -4.43, body));
        L.rev.push(lamp(0x9a9a9a, 0.1, 0.1, 0.05, s * 0.48, 0.88, -4.43, body));
        box(0.5, 0.06, 1.3, 0x24262c, s * 0.95, 1.08, -2.4, body);           // 後輪フェンダー
        box(0.46, 0.05, 1.1, 0x24262c, s * 1.0, 1.1, 2.75, body);
      }
      for (const [x, z, front] of [[-1.0, 2.75, true], [1.0, 2.75, true], [-0.92, -2.4, false], [0.92, -2.4, false]]) wheels.push(wheel(0.5, 0.28, body, x, 0.5, z, { front, dual: !front }));
      // ---- 車内 ----
      const EYE = [-0.6, 2.5, 2.35];
      cockpit.add(ext([[3.52, 1.78], [3.52, 2.02], [3.22, 2.05], [3.1, 1.92], [3.12, 1.78]], 2.16, INTERIOR, 0.02));
      box(0.55, 0.06, 0.26, 0x1d1f24, -0.6, 2.2, 3.22, cockpit);
      meter(0.42, 0.18, [-0.6, 2.1, 3.12], EYE, cockpit);
      for (const s of [1, -1]) {
        box(0.05, 0.5, 1.6, 0x4a4d55, s * 1.08, 2.05, 2.7, cockpit);
        box(0.55, 0.14, 0.5, 0x3a3e48, s * 0.6, 2.0, 2.3, cockpit);
        box(0.55, 0.72, 0.12, 0x3a3e48, s * 0.6, 2.4, 2.0, cockpit);
      }
      box(2.2, 1.0, 0.05, 0x3a3e48, 0, 2.3, 1.93, cockpit);
      box(2.2, 0.03, 1.6, new THREE.MeshBasicMaterial({ color: 0x8f8b84 }), 0, 2.84, 2.7, cockpit);
      box(2.2, 0.1, 0.12, CAB, 0, 2.78, 3.44, cockpit);
      const tilt = new THREE.Group(); tilt.position.set(-0.6, 2.02, 2.92); tilt.rotation.x = 1.1;
      const sw = new THREE.Group(); tilt.add(sw);
      sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.026, 6, 22), flat(0x16171b)));
      box(0.12, 0.1, 0.06, 0x2a2c31, 0, 0, 0, sw);
      for (const a of [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) { const sp = box(0.22, 0.035, 0.02, 0x2a2c31, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0, sw); sp.rotation.z = a; }
      beam([-0.6, 2.1, 3.02], [-0.6, 1.85, 3.3], 0.07, 0x1d1f24, cockpit);
      cockpit.add(tilt);
      return { root, body, cockpit, hide, wheels, sw, L };
    }

    function buildBike() {
      const root = new THREE.Group(), lean = new THREE.Group(), body = new THREE.Group(), cockpit = new THREE.Group(), hide = [], wheels = [], L = mkLamps();
      root.add(lean); lean.add(body, cockpit);
      const FR = 0x2a2c31, CH = 0xb8bcc4, TANK = 0xf2f3f5;
      wheels.push(wheel(0.33, 0.12, body, 0, 0.33, 0.72, { front: true, spokes: true }));
      wheels.push(wheel(0.33, 0.15, body, 0, 0.33, -0.72, { spokes: true }));
      // フレーム・エンジン
      beam([0, 1.02, 0.46], [0, 0.98, -0.3], 0.07, FR, body);
      beam([0, 0.98, -0.3], [0, 0.55, -0.15], 0.07, FR, body);
      beam([0, 1.02, 0.46], [0, 0.55, 0.3], 0.07, FR, body);
      for (const s of [1, -1]) beam([s * 0.08, 0.55, -0.15], [s * 0.08, 0.33, -0.72], 0.05, FR, body);
      box(0.36, 0.34, 0.46, 0x6b7078, 0, 0.6, 0.05, body);
      for (let i = 0; i < 4; i++) box(0.4, 0.02, 0.4, 0x8a8f99, 0, 0.72 + i * 0.05, 0.12, body);
      box(0.3, 0.18, 0.3, 0x50555c, 0, 0.42, -0.05, body);
      // エンジンガード（教習車）
      for (const s of [1, -1]) {
        beam([s * 0.2, 0.92, 0.38], [s * 0.36, 0.7, 0.36], 0.035, CH, body);
        beam([s * 0.36, 0.7, 0.36], [s * 0.34, 0.42, 0.25], 0.035, CH, body);
        beam([s * 0.34, 0.42, 0.25], [s * 0.18, 0.32, 0.05], 0.035, CH, body);
        beam([s * 0.18, 0.85, -0.5], [s * 0.34, 0.7, -0.62], 0.035, CH, body);
        beam([s * 0.34, 0.7, -0.62], [s * 0.3, 0.5, -0.58], 0.035, CH, body);
      }
      // タンク・シート・カウル
      body.add(ext([[0.45, 0.96], [0.36, 1.16], [0.0, 1.2], [-0.2, 1.12], [-0.3, 0.98]], 0.44, TANK, 0.05));
      for (const s of [1, -1]) box(0.01, 0.06, 0.5, GREEN, s * 0.225, 1.06, 0.1, body);
      body.add(ext([[-0.26, 1.0], [-0.32, 1.07], [-0.95, 1.1], [-1.02, 1.02]], 0.3, 0x1d1e22, 0.03));
      body.add(ext([[-0.3, 0.88], [-0.3, 1.0], [-1.1, 1.06], [-1.15, 0.94]], 0.26, TANK, 0.02));
      box(0.22, 0.08, 0.4, FR, 0, 0.85, -1.1, body);
      L.brake.push(lamp(0x6a1616, 0.16, 0.07, 0.04, 0, 0.98, -1.17, body));
      for (const s of [1, -1]) L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.08, 0.05, 0.05, s * 0.2, 0.92, -1.12, body));
      // マフラー
      beam([0.12, 0.45, 0.2], [0.2, 0.42, -0.3], 0.07, CH, body);
      const muf = cyl(0.075, 0.6, CH, 'z', 0.2, 0.52, -0.65, body, 8); muf.rotation.x = Math.PI / 2 - 0.15;
      // ハンドル周り（ハンドルと一緒に回る）
      const steer = new THREE.Group(); steer.position.set(0, 1.02, 0.46); steer.rotation.x = -0.45; body.add(steer);
      const hb = new THREE.Group(); hb.rotation.x = 0.45; steer.add(hb);
      for (const s of [1, -1]) beam([s * 0.1, -0.69, 0.3], [s * 0.1, 0.05, -0.02], 0.045, CH, hb);
      box(0.2, 0.04, 0.32, TANK, 0, -0.27 + 0.0, 0.3, hb).position.set(0, -0.3, 0.29);
      beam([-0.36, 0.17, -0.07], [0.36, 0.17, -0.07], 0.035, 0x1b1c20, hb);
      for (const s of [1, -1]) {
        cyl(0.03, 0.12, 0x1b1c20, 'x', s * 0.33, 0.17, -0.07, hb, 6);
        beam([s * 0.2, 0.17, -0.07], [s * 0.3, 0.38, -0.1], 0.02, 0x1b1c20, hb);
        box(0.13, 0.08, 0.02, 0x1b1c20, s * 0.3, 0.41, -0.1, hb); box(0.11, 0.06, 0.01, 0x9fb7cc, s * 0.3, 0.41, -0.112, hb);
        L[s > 0 ? 'wl' : 'wr'].push(lamp(0x8a5a1a, 0.08, 0.05, 0.06, s * 0.2, -0.05, 0.12, hb));
      }
      cyl(0.11, 0.1, 0x24262c, 'z', 0, -0.05, 0.16, hb, 12);
      lamp(0xe9f0f8, 0.15, 0.12, 0.01, 0, -0.05, 0.215, hb);
      box(0.3, 0.12, 0.08, 0x1d1f24, 0, 0.12, 0.02, hb);
      meter(0.26, 0.11, [0, 0.13, -0.02], [0, 0.55, -0.85], hb);
      // ライダー
      const rider = new THREE.Group(); body.add(rider); hide.push(rider);
      const SUIT = 0x2f5fa8;
      const torso = box(0.42, 0.6, 0.28, SUIT, 0, 1.45, -0.42, rider); torso.rotation.x = 0.35;
      const helmet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), flat(0xf2f3f5)); helmet.position.set(0, 1.86, -0.25); rider.add(helmet);
      box(0.22, 0.08, 0.05, 0x26394f, 0, 1.86, -0.09, rider);
      for (const s of [1, -1]) {
        beam([s * 0.22, 1.66, -0.32], [s * 0.3, 1.32, 0.0], 0.09, SUIT, rider);
        beam([s * 0.3, 1.32, 0.0], [s * 0.33, 1.2, 0.3], 0.08, SUIT, rider);
        beam([s * 0.14, 1.12, -0.5], [s * 0.2, 1.02, 0.02], 0.13, 0x2a2c35, rider);
        beam([s * 0.2, 1.02, 0.02], [s * 0.2, 0.52, -0.12], 0.11, 0x2a2c35, rider);
        box(0.1, 0.09, 0.24, 0x1b1c20, s * 0.2, 0.47, -0.08, rider);
      }
      return { root, lean, body, cockpit, hide, wheels, sw: null, bar: steer, L };
    }

    models.car = buildCar(); models.truck = buildTruck(); models.bike = buildBike();
    for (const [x, z] of parkedSpots) {
      const p = buildCar(); p.cockpit.visible = false; p.root.position.set(x, ROAD_Y, z); p.root.rotation.y = Math.PI / 2; scene.add(p.root);
    }
    Object.values(models).forEach((m) => { m.root.visible = false; scene.add(m.root); });

    // =====================================================================
    // 物理（Rapier）: 地面・縁石・坂道・障害物は固定コライダー、コーンは動く剛体、
    // 車両はレイキャスト車両（車輪ごとのサスペンション）で縁石を乗り越えられる
    // =====================================================================
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const C = RAPIER.ColliderDesc;
    const yawQ = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
    world.createCollider(C.cuboid(400, 0.5, 400).setTranslation(0, ROAD_Y - 0.5, 0).setFriction(1), fixed);
    const curbSet = new Set();
    for (const c of curbs) {
      const col = world.createCollider(C.cuboid(0.15, CURB_H / 2, (c[3] * 0.98) / 2).setTranslation(c[0], ROAD_Y + CURB_H / 2 + c[4], c[1]).setRotation(yawQ(c[2])), fixed);
      curbSet.add(col.handle);
    }
    {
      const v = [];
      for (const x of [RAMP.x0, RAMP.x1]) for (const [z, y] of [[-6, 0], [-16, 2], [-24, 2], [-34, 0]]) v.push(x, ROAD_Y + y, z);
      world.createCollider(C.convexHull(new Float32Array(v)).setFriction(1.2), fixed);
    }
    for (const o of obstacles) {
      if (o.r) world.createCollider(C.cylinder(1.5, o.r).setTranslation(o.x, 1.5, o.z), fixed);
      else world.createCollider(C.cuboid(o.hx, 0.9, o.hz).setTranslation(o.x, 0.9, o.z), fixed);
    }
    for (const [x, z, w, d] of [[-2.5, -56.5, 196, 0.2], [-2.5, 54.5, 196, 0.2], [-100.5, -1, 0.2, 111], [95.5, -1, 0.2, 111]])
      world.createCollider(C.cuboid(w / 2, 1, d / 2).setTranslation(x, 1, z), fixed);
    for (const g of gates) { g.col = world.createCollider(C.cuboid(g.ob.hx, 0.6, g.ob.hz).setTranslation(g.ob.x, 1.1, g.ob.z), fixed); g.col.setEnabled(false); }
    // コーン（倒れる）
    for (const c of cones) {
      c.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, ROAD_Y + 0.375, c.z).setCanSleep(true));
      world.createCollider(C.cone(0.375, 0.28).setDensity(40).setFriction(0.8), c.body);
    }
    const resetConesPhys = () => {
      for (const c of cones) {
        c.body.setTranslation({ x: c.x, y: ROAD_Y + 0.375, z: c.z }, true); c.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        c.body.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true); c.down = false;
      }
      hits = 0;
    };

    // 車両ごとの物理パラメータ（mass kg, 車体の箱, 車輪）
    const PHYS = {
      car:   { mass: 1100, half: [0.85, 0.33, 2.2], cy: 0.85, cz: 0, com: 0.45, radius: 0.33, rest: 0.3, stiff: 32, steerIdx: [0, 1], driveIdx: [0, 1] },
      truck: { mass: 3500, half: [1.15, 0.85, 4.0], cy: 1.8, cz: -0.4, com: 0.8, radius: 0.5, rest: 0.36, stiff: 30, steerIdx: [0, 1], driveIdx: [2, 3] },
      bike:  { mass: 230, half: [0.3, 0.4, 1.0], cy: 1.0, cz: 0, com: 0.35, radius: 0.33, rest: 0.25, stiff: 34, steerIdx: [0, 1], driveIdx: [2, 3],
               wheels: [[-0.28, 0.72], [0.28, 0.72], [-0.28, -0.72], [0.28, -0.72]], visual: [0, 2] },
    };
    let body = null, ctrl = null, phys = null;
    const START = { x: -92, z: -4, th: Math.PI / 2 };
    function spawnVehicle(id, at) {
      if (ctrl) { world.removeVehicleController(ctrl); world.removeRigidBody(body); }
      const P = PHYS[id], m = models[id];
      phys = P;
      body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, ROAD_Y + 0.2, at.z).setRotation(yawQ(at.th))
        .setLinearDamping(0.05).setAngularDamping(0.6).setCanSleep(false));
      const [hx, hy, hz] = P.half;
      world.createCollider(C.cuboid(hx, hy, hz).setTranslation(0, P.cy, P.cz).setFriction(0.4)
        .setMassProperties(P.mass, { x: 0, y: P.com - P.cy, z: 0 }, { x: P.mass * (hy * hy + hz * hz) / 3, y: P.mass * (hx * hx + hz * hz) / 3, z: P.mass * (hx * hx + hy * hy) / 3 }, { x: 0, y: 0, z: 0, w: 1 }), body);
      ctrl = world.createVehicleController(body);
      ctrl.indexUpAxis = 1; ctrl.setIndexForwardAxis = 2;
      const wp = P.wheels || m.wheels.map((w) => [w.steerG.position.x, w.steerG.position.z]);
      P.connY = P.radius + P.rest - 9.81 / (wp.length * P.stiff); // 静止時に設計どおりの車高になるように
      wp.forEach(([x, z], i) => {
        ctrl.addWheel({ x, y: P.connY, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, P.rest, P.radius);
        ctrl.setWheelSuspensionStiffness(i, P.stiff);
        ctrl.setWheelSuspensionCompression(i, 2.3);
        ctrl.setWheelSuspensionRelaxation(i, 3.0);
        ctrl.setWheelMaxSuspensionTravel(i, 0.3);
        ctrl.setWheelMaxSuspensionForce(i, P.mass * 60);
        ctrl.setWheelFrictionSlip(i, 2.2);
        ctrl.setWheelSideFrictionStiffness(i, 1.0);
      });
      P.curbT = 0;
    }

    // ---------- 車両状態 ----------
    const car = { x: START.x, z: START.z, y: ROAD_Y, th: START.th, v: 0, steer: 0, lean: 0, id: 'car', prevV: 0 };
    const look = { yaw: 0, pitch: 0, dist: 1 };
    const VIEW_DEF = [{ pitch: 0, dist: 1 }, { pitch: 0.42, dist: 1 }, { pitch: 1.5, dist: 1 }];
    function setView(v) { view = v; Object.assign(look, { yaw: 0 }, VIEW_DEF[v]); labels.forEach((l) => (l.visible = v === 2)); clouds.forEach((c) => (c.visible = v !== 2)); }
    function setVehicle(id) {
      car.id = id; vehicleId = id; car.steer = 0;
      gear = id === 'bike' ? 'N' : 'P'; pbrake = id !== 'bike'; winker = '';
      Object.entries(models).forEach(([k, m]) => (m.root.visible = k === id));
      spawnVehicle(id, { x: car.x, z: car.z, th: car.th });
      setView(view);
    }
    function respawn() { Object.assign(car, START); spawnVehicle(car.id, START); gear = car.id === 'bike' ? 'N' : 'P'; pbrake = car.id !== 'bike'; winker = ''; }

    // ---------- ギア・サイドブレーキ・ウィンカー ----------
    const brakeHeld = () => keys.has('ArrowDown') || keys.has('Space') || throttleUI < 0;
    function shift(g) {
      if (g === gear) return;
      const kmh = Math.abs(car.v) * 3.6;
      if (car.id === 'bike') { if (g === 'N' || g === 'D') gear = g; else say('バイクにバックギアはありません'); return; }
      if (gear === 'P' && !brakeHeld()) return say('ブレーキを踏みながらシフトしてください');
      if ((g === 'P' || g === 'R' || (gear === 'R' && g === 'D')) && kmh > 2) return say('完全に止まってからシフトしてください');
      gear = g;
    }
    function togglePbrake() { if (car.id === 'bike') return; pbrake = !pbrake; tick(pbrake ? 500 : 380); }
    const wk = { acc: 0, armed: false };
    function setWinker(d) { winker = winker === d ? '' : d; wk.acc = 0; wk.armed = false; }
    // ウィンカーのカチカチ音
    let ac;
    const tick = (f) => {
      try {
        ac ||= new AudioContext(); if (ac.state === 'suspended') ac.resume();
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.04, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.03);
        o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.04);
      } catch {}
    };
    let lastBlink = false, meterFrame = 0;
    function updateLamps(m, t) {
      const on = !!winker && Math.floor(t / 420) % 2 === 0;
      if (on !== lastBlink) { lastBlink = on; blink = on; if (winker) tick(on ? 1700 : 1150); }
      const L = m.L, set = (arr, lit, c) => arr.forEach((l) => l.material.color.set(lit ? c : l.userData.off));
      set(L.wl, on && (winker === 'L' || winker === 'H'), 0xffa21a);
      set(L.wr, on && (winker === 'R' || winker === 'H'), 0xffa21a);
      set(L.brake, car.pedal > 0 || (gear === 'P' && false), 0xff2a2a);
      set(L.rev, gear === 'R', 0xffffff);
      if (view === 0 && ++meterFrame % 4 === 0) drawMeter({ kmh: Math.round(Math.abs(car.v) * 3.6), gear, winker, blink: on, pbrake, bike: car.id === 'bike' });
    }
    // 曲がり終えてハンドルを戻したらウィンカーを自動で消す
    let lastTh = null;
    function winkerAuto() {
      const th = car.th;
      if (lastTh !== null && (winker === 'L' || winker === 'R')) {
        let d = th - lastTh; d = Math.atan2(Math.sin(d), Math.cos(d));
        wk.acc += d;
        if ((winker === 'L' && wk.acc > 0.7) || (winker === 'R' && wk.acc < -0.7)) wk.armed = true;
        if (wk.armed && Math.abs(car.steer) < 0.06) { winker = ''; wk.armed = false; }
      }
      lastTh = th;
    }
    root.__shift = shift; root.__pbrake = togglePbrake; root.__winker = setWinker;
    setVehicle('car'); setView(0);
    root.__setVehicle = setVehicle; root.__setView = setView; root.__resetCones = resetConesPhys; root.__respawn = respawn;
    root.__dbg = { car, sdf, tp: (x, z, th) => { Object.assign(car, { x, z, th }); spawnVehicle(car.id, { x, z, th }); } };

    // ---------- 入力 ----------
    const keys = new Set();
    const kd = (e) => {
      keys.add(e.code);
      if (e.code === 'KeyV') setView((view + 1) % 3);
      if (e.code === 'KeyT') respawn();
      if (e.repeat) return;
      if (['KeyP', 'KeyR', 'KeyN', 'KeyD'].includes(e.code)) shift(e.code[3]);
      if (e.code === 'KeyG') togglePbrake();
      if (e.code === 'KeyQ') setWinker('L'); if (e.code === 'KeyE') setWinker('R'); if (e.code === 'KeyH') setWinker('H');
      if (e.code === 'Digit1') setVehicle('car'); if (e.code === 'Digit2') setVehicle('bike'); if (e.code === 'Digit3') setVehicle('truck');
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    };
    const ku = (e) => keys.delete(e.code);
    addEventListener('keydown', kd); addEventListener('keyup', ku);

    // スワイプで視点変更
    const ptr = new Map();
    const down = (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); };
    const move = (e) => {
      const p = ptr.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      p[0] = e.clientX; p[1] = e.clientY;
      look.yaw -= dx * 0.006;
      const lo = view === 0 ? -1.2 : view === 1 ? 0.08 : 1.1, hi = view === 0 ? 1.0 : view === 1 ? 1.35 : 1.57;
      look.pitch = Math.min(hi, Math.max(lo, look.pitch + (view === 0 ? -dy : dy) * 0.005));
    };
    const up = (e) => ptr.delete(e.pointerId);
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { look.dist = Math.min(6, Math.max(0.5, look.dist + e.deltaY * 0.001)); }, { passive: true });

    // ---------- 運転 ----------
    let gateClosed = false;
    const bq = new Q(), fwd = new V3();
    const DT = 1 / 60;
    let acc = 0, frame = 0;
    function drive(dt) {
      const sp = SPEC[car.id], P = phys;
      const kSteer = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
      const kThr = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('Space') ? 1 : 0);
      const sIn = Math.max(-1, Math.min(1, kSteer + steerUI)), tIn = Math.max(-1, Math.min(1, kThr + throttleUI));
      const r = body.rotation(); bq.set(r.x, r.y, r.z, r.w);
      fwd.set(0, 0, 1).applyQuaternion(bq);
      const lv = body.linvel();
      const v = lv.x * fwd.x + lv.y * fwd.y + lv.z * fwd.z;
      const t = body.translation();
      const onGrass = sdf(t.x, t.z) > 0.2;
      // AT: P/R/N/D。アクセルは選んだギアの方向にしか進まない。ブレーキペダルは減速・停止保持だけ
      const accel = Math.max(0, tIn), pedal = Math.max(0, -tIn);
      car.pedal = pedal;
      const dir = gear === 'D' ? 1 : gear === 'R' ? -1 : 0, HOLD = P.mass * 0.1;
      let force = 0, hold = 0, allWheels = false;
      if (dir) {
        const vmax = dir > 0 ? sp.max : 3.5, vd = v * dir;
        if (accel > 0) force = vd < vmax ? dir * P.mass * sp.acc * accel * Math.max(0.12, 1 - vd / vmax) : 0;
        else if (!pedal && vd < 1.6 && car.id !== 'bike') force = dir * P.mass * 0.9; // クリープ
      }
      if (!accel && Math.abs(v) > 0.3) { force -= Math.sign(v) * P.mass * (dir ? 0.7 : 0.25); allWheels = true; } // エンジンブレーキ・転がり抵抗
      if (pedal) {
        if (Math.abs(v) > 0.4) { force = -Math.sign(v) * P.mass * sp.brake * pedal + (accel ? 0 : 0); allWheels = true; }
        else { force = 0; hold = HOLD; }
      }
      if (gear === 'P') { force = 0; hold = HOLD; }
      if (pbrake) {
        // サイドブレーキ: 後輪を止める。引いたまま走ると強い抵抗
        if (Math.abs(v) > 0.4) { force -= Math.sign(v) * P.mass * 4; allWheels = true; }
        else { force *= 0.1; hold = Math.max(hold, HOLD); }
      }
      if (pbrake && accel && dir && !toast) say('サイドブレーキが引かれたままです');
      if (gear === 'N' && accel && !toast) say('ギアがニュートラルです');
      if (gear === 'P' && accel && !toast) say('ギアがパーキングです');
      if (onGrass) force -= Math.sign(v) * P.mass * 2.5 * Math.min(1, Math.abs(v));
      const nd = P.driveIdx.length;
      for (let i = 0; i < ctrl.numWheels(); i++) {
        ctrl.setWheelEngineForce(i, allWheels ? force / ctrl.numWheels() : P.driveIdx.includes(i) ? force / nd : 0);
        ctrl.setWheelBrake(i, hold);
      }
      const tgt = (sIn * sp.steer) / (1 + Math.abs(v) / sp.fall);
      car.steer += (tgt - car.steer) * Math.min(1, dt * 5);
      for (const i of P.steerIdx) ctrl.setWheelSteering(i, car.steer);
      ctrl.updateVehicle(dt);
      car.v = v;
    }
    function afterStep() {
      const P = phys;
      // 縁石に乗り上げた回数（車輪ごとに、縁石に乗った瞬間を数える）
      let onCurb = false;
      for (let i = 0; i < ctrl.numWheels(); i++) { const g = ctrl.wheelGroundObject(i); if (g && curbSet.has(g.handle)) onCurb = true; }
      if (onCurb) { if (!P.curbT) hits++; P.curbT = 45; } else if (P.curbT) P.curbT--; // 1回の乗り上げを1回と数える
      // 正面衝突（急減速）
      if (Math.abs(car.prevV) - Math.abs(car.v) > 2.5) hits++;
      winkerAuto();
      car.prevV = car.v;
      for (const c of cones) {
        if (c.down) continue;
        const r = c.body.rotation();
        if (1 - 2 * (r.x * r.x + r.z * r.z) < 0.6) { c.down = true; hits++; }
      }
      // ひっくり返ったら起こす
      const r = body.rotation(); bq.set(r.x, r.y, r.z, r.w);
      const upY = new V3(0, 1, 0).applyQuaternion(bq).y;
      if (upY < 0.2) { car.flip = (car.flip || 0) + 1; if (car.flip > 90) { const t = body.translation(); spawnVehicle(car.id, { x: t.x, z: t.z, th: car.th }); car.flip = 0; } }
      else car.flip = 0;
    }

    // ---------- 描画 ----------
    const camQ = new Q(), lookE = new THREE.Euler(0, 0, 0, 'YXZ'), lq = new Q(), eye = new V3();
    function sync(t) {
      const m = models[car.id], sp = SPEC[car.id], P = phys;
      const tr = body.translation(), r = body.rotation();
      bq.set(r.x, r.y, r.z, r.w);
      fwd.set(0, 0, 1).applyQuaternion(bq);
      car.x = tr.x; car.y = tr.y; car.z = tr.z; car.th = Math.atan2(fwd.x, fwd.z);
      m.root.position.set(tr.x, tr.y, tr.z);
      m.root.quaternion.copy(bq);
      m.cockpit.visible = view === 0;
      for (const o of m.hide) o.visible = view !== 0;
      updateLamps(m, t);
      const yawRate = body.angvel().y;
      car.lean += ((-yawRate * Math.abs(car.v) * 0.045) - car.lean) * 0.1;
      if (m.lean) m.lean.rotation.z = Math.max(-0.6, Math.min(0.6, car.lean));
      m.wheels.forEach((w, k) => {
        const i = P.visual ? P.visual[k] : k;
        w.pivot.rotation.x = ctrl.wheelRotation(i) || 0;
        w.steerG.rotation.y = ctrl.wheelSteering(i) || 0;
        const sl = ctrl.wheelSuspensionLength(i);
        if (sl != null) w.steerG.position.y = P.connY - sl;
      });
      if (m.sw) m.sw.rotation.z = -car.steer * 4;
      if (m.bar) m.bar.rotation.y = car.steer * 0.8;
      // コーン
      cones.forEach((c, i) => {
        const p = c.body.translation(), q = c.body.rotation();
        cm.compose(cp.set(p.x, p.y - 0.375 * 0.5, p.z), cq.set(q.x, q.y, q.z, q.w), one);
        coneMesh.setMatrixAt(i, cm); stripeMesh.setMatrixAt(i, cm);
      });
      coneMesh.instanceMatrix.needsUpdate = stripeMesh.instanceMatrix.needsUpdate = true;
      // 信号: 24秒周期（青→黄→赤）
      const ph = (t / 1000) % 24;
      for (const l of lamps) {
        const go = l.axis === 'x' ? ph < 10 : ph >= 12 && ph < 22;
        const yellow = l.axis === 'x' ? ph >= 10 && ph < 12 : ph >= 22;
        l.g.material.color.set(go ? 0x33ff66 : 0x1d3324);
        l.r.material.color.set(go ? 0x3a1414 : yellow ? 0xffc21a : 0xff3b3b);
      }
      // 踏切: 30秒ごとに 警報 → 遮断機が下りる
      const xp = (t / 1000) % 30, warn = xp > 20, blink = warn && Math.floor(t / 400) % 2;
      const closed = xp > 22 && xp < 29;
      if (closed !== gateClosed) { gateClosed = closed; gates.forEach((g) => g.col.setEnabled(closed)); }
      xingLamps.forEach((l, i) => l.material.color.set(warn && (i % 2) === blink ? 0xff2a2a : 0x441111));
      for (const g of gates) {
        const target = gateClosed ? 0 : -g.dz * Math.PI * 0.47;
        g.pivot.rotation.x += (target - g.pivot.rotation.x) * 0.06;
      }

      if (view === 0) {
        // 運転席: 車体にくっついたカメラ（段差で揺れる）
        eye.set(...sp.eye).applyQuaternion(bq).add(m.root.position);
        camera.position.copy(eye);
        lookE.set(look.pitch, Math.PI + look.yaw, 0);
        camera.quaternion.copy(camQ.copy(bq).multiply(lq.setFromEuler(lookE)));
        camera.fov = 68;
      } else {
        const dist = sp.dist * look.dist * (view === 2 ? 3.2 : 1);
        const tx = car.x, ty = car.y + (view === 2 ? 0 : 1.4), tz = car.z;
        const ang = car.th + Math.PI + look.yaw, cpp = Math.cos(look.pitch), sp2 = Math.sin(look.pitch);
        camera.position.set(tx + Math.sin(ang) * dist * cpp, ty + dist * sp2, tz + Math.cos(ang) * dist * cpp);
        camera.lookAt(tx, ty, tz);
        camera.fov = 60;
      }
      scene.fog.near = view === 2 ? 600 : 80; scene.fog.far = view === 2 ? 900 : 260;
      camera.updateProjectionMatrix();
      speed = Math.round(Math.abs(car.v) * 3.6);
      if (++frame % 10 === 0) area = areaAt(car.x, car.z);
    }
    const resize = () => {
      const w = root.clientWidth, h = root.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    };
    resize(); addEventListener('resize', resize);
    let last = performance.now(), raf;
    const loopFn = (t) => {
      raf = requestAnimationFrame(loopFn);
      acc += Math.min(0.1, (t - last) / 1000); last = t;
      let n = 0;
      while (acc >= DT && n < 5) { drive(DT); world.timestep = DT; world.step(); afterStep(); acc -= DT; n++; }
      if (n === 5) acc = 0;
      sync(t); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loopFn);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('resize', resize);
      renderer.dispose(); world.free();
    };
  }

  function hold(key, apply) {
    return {
      onpointerdown: (e) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} pressed[key] = true; apply(true); },
      onpointerup: () => { pressed[key] = false; apply(false); },
      onpointercancel: () => { pressed[key] = false; apply(false); },
      onlostpointercapture: () => { if (pressed[key]) { pressed[key] = false; apply(false); } },
    };
  }
  // ボタンは pointerdown で即反応させる（片手でブレーキを押したまま別の指で押しても click は来ないため）
  const tap = (fn) => ({
    onpointerdown: (e) => { e.preventDefault(); fn(); },
    onclick: (e) => { if (e.detail === 0) fn(); }, // キーボード操作（Enter/Space）
  });
  const L = hold('l', (on) => (steerUI = on ? 1 : steerUI === 1 ? 0 : steerUI));
  const R = hold('r', (on) => (steerUI = on ? -1 : steerUI === -1 ? 0 : steerUI));
  const Gp = hold('g', (on) => (throttleUI = on ? 1 : throttleUI === 1 ? 0 : throttleUI));
  const B = hold('b', (on) => (throttleUI = on ? -1 : throttleUI === -1 ? 0 : throttleUI));
  // 長押しでの文字選択・メニュー（とそのバイブ）を出さない
  function noLongPress(node) {
    const ts = (e) => { if (!e.target.closest('a')) e.preventDefault(); };
    const cm = (e) => e.preventDefault();
    node.addEventListener('touchstart', ts, { passive: false });
    node.addEventListener('contextmenu', cm);
    return { destroy() { node.removeEventListener('touchstart', ts); node.removeEventListener('contextmenu', cm); } };
  }
</script>

<div class="game" bind:this={root} use:noLongPress style="--accent:{game.color}">
  <canvas bind:this={canvas}></canvas>

  <div class="hud">
    <div class="row">
      <a class="btn btn--icon back" href="#/" aria-label="一覧へ戻る">←</a>
      <span class="pill"><b>{speed}</b>km/h</span>
      <span class="pill">接触<b>{hits}</b></span>
      <span class="pill gearpill"><b>{gear}</b>{#if pbrake}<i class="pb">Ⓟ</i>{/if}<i class="wk" class:lit={blink && (winker === 'L' || winker === 'H')}>◀</i><i class="wk" class:lit={blink && (winker === 'R' || winker === 'H')}>▶</i></span>
      <span class="pill area">📍<b>{area}</b></span>
    </div>
    <div class="row end">
      <button class="btn view" {...tap(() => root.__setView((view + 1) % 3))}>👁 {VIEWS[view]}</button>
      {#each VEHICLES as v}
        <button class="vbtn" class:on={vehicleId === v.id} {...tap(() => root.__setVehicle(v.id))} aria-label={v.name}>
          <span>{v.icon}</span><small>{v.name}</small>
        </button>
      {/each}
      <button class="vbtn" {...tap(() => { root.__resetCones(); root.__respawn(); })} aria-label="発着点に戻る"><span>🏁</span><small>発着点へ</small></button>
    </div>
    {#if toast}<div class="toast">{toast}</div>{/if}
  </div>

  <div class="controls">
    <div class="side left">
      <div class="signals">
        <button class="sig" class:on={winker === 'L'} {...tap(() => root.__winker('L'))} aria-label="左ウィンカー">◀</button>
        <button class="sig haz" class:on={winker === 'H'} {...tap(() => root.__winker('H'))} aria-label="ハザード">△</button>
        <button class="sig" class:on={winker === 'R'} {...tap(() => root.__winker('R'))} aria-label="右ウィンカー">▶</button>
      </div>
      <div class="pads">
        <button class="pad" class:on={pressed.l} {...L} aria-label="左">◀</button>
        <button class="pad" class:on={pressed.r} {...R} aria-label="右">▶</button>
      </div>
    </div>
    <div class="side right">
      <div class="shifter">
        {#if vehicleId !== 'bike'}
          <button class="pbk" class:on={pbrake} {...tap(() => root.__pbrake())} aria-label="サイドブレーキ">サイドブレーキ<b>{pbrake ? '引く' : '解除'}</b></button>
        {/if}
        <div class="gears">
          {#each vehicleId === 'bike' ? ['N', 'D'] : ['P', 'R', 'N', 'D'] as g}
            <button class="gbtn" class:on={gear === g} {...tap(() => root.__shift(g))}>{g}</button>
          {/each}
        </div>
      </div>
      <div class="pads">
        <button class="pad tall brake" class:on={pressed.b} {...B} aria-label="ブレーキ">ブレーキ</button>
        <button class="pad tall gas" class:on={pressed.g} {...Gp} aria-label="アクセル">アクセル</button>
      </div>
    </div>
  </div>
  <p class="hint">画面をスワイプで視点移動 ・ キー: ←→ ハンドル / ↑ アクセル / ↓ ブレーキ / P R N D ギア / G サイド / Q E ウィンカー / H ハザード / V 視点 / 1-3 車種 / T 発着点</p>
</div>

<style>
  .game {
    position: fixed; inset: 0; z-index: 10; background: #6ec3ff;
    touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: hidden;
    -webkit-tap-highlight-color: transparent;
  }
  .game :global(*) { -webkit-touch-callout: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
  button { touch-action: none; -webkit-user-select: none; user-select: none; }

  /* ---- 上部: 計器と切り替え（狭い画面では折り返す） ---- */
  .hud {
    position: absolute; top: calc(var(--safe-t) + 8px); left: calc(var(--safe-l) + 8px); right: calc(var(--safe-r) + 8px);
    display: flex; flex-direction: column; gap: 6px; pointer-events: none;
  }
  .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .row.end { justify-content: flex-end; }
  .row > * { pointer-events: auto; }
  .back { width: 40px; min-height: 40px; }
  .pill {
    background: rgba(15, 13, 43, .72); color: #fff; min-height: 36px; padding: 0 12px; gap: 6px;
    white-space: nowrap; font-size: 12px;
  }
  .pill b { color: #fff; font-size: 16px; min-width: 2ch; text-align: right; }
  .area b { text-align: left; }
  .view { min-height: 44px; padding: 0 14px; font-size: 13px; white-space: nowrap; margin-right: auto; }
  .vbtn {
    width: 54px; height: 48px; border: 0; border-radius: var(--r-sm); cursor: pointer;
    background: rgba(15, 13, 43, .65); color: #fff; font: 700 10px/1.1 var(--font);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  }
  .vbtn span { font-size: 19px; line-height: 1; }
  .vbtn.on { background: var(--accent); color: #0f0d2b; }
  .gearpill b { color: #ffd23f; }
  .gearpill i { font-style: normal; font-size: 12px; }
  .gearpill .pb { color: #ff5a5a; font-weight: 900; }
  .wk { color: #2a4a33; }
  .wk.lit { color: #2bff6a; }
  .toast {
    align-self: center; background: rgba(15, 13, 43, .85); color: #fff; padding: 8px 16px; border-radius: 14px;
    font-size: 13px; font-weight: 700; text-align: center; max-width: 100%;
  }

  /* ---- 下部: 左=ウィンカーとハンドル / 右=ギア・サイドブレーキとペダル ---- */
  .controls {
    position: absolute; left: calc(var(--safe-l) + 12px); right: calc(var(--safe-r) + 12px); bottom: calc(var(--safe-b) + 22px);
    display: flex; justify-content: space-between; align-items: flex-end; pointer-events: none;
  }
  .side { display: flex; gap: 10px; align-items: flex-end; pointer-events: none; }
  .side > * { pointer-events: auto; }
  .side.left { flex-direction: column; align-items: flex-start; }
  .pads { display: flex; gap: 10px; align-items: flex-end; }
  .pad {
    width: 80px; height: 80px; border: 0; border-radius: var(--r-md); font: 900 26px/1 var(--font); color: #fff;
    background: rgba(15, 13, 43, .6); box-shadow: 0 0 0 3px rgba(255, 255, 255, .35) inset; cursor: pointer;
  }
  .pad.tall { height: 116px; font-size: 15px; }
  .gas { background: rgba(40, 170, 100, .78); }
  .brake { background: rgba(220, 70, 90, .78); }
  .pad.on { filter: brightness(1.4); transform: scale(.96); }
  .signals { display: flex; gap: 8px; }
  .sig {
    width: 50px; height: 40px; border: 0; border-radius: var(--r-sm); cursor: pointer; font: 900 16px/1 var(--font);
    background: rgba(15, 13, 43, .6); color: #c9a85a; box-shadow: 0 0 0 2px rgba(255, 200, 80, .35) inset;
  }
  .sig.haz { color: #ff7a7a; width: 42px; }
  .sig.on { background: #ffb020; color: #1a1200; }
  .shifter { display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
  .gears { display: flex; flex-direction: column; background: rgba(15, 13, 43, .7); border-radius: var(--r-sm); padding: 4px; gap: 3px; }
  .gbtn {
    width: 52px; height: 34px; border: 0; border-radius: 8px; cursor: pointer; background: transparent; color: #8b93a5;
    font: 900 18px/1 var(--font);
  }
  .gbtn.on { background: #ffd23f; color: #0f0d2b; }
  .pbk {
    width: 60px; border: 0; border-radius: var(--r-sm); cursor: pointer; padding: 6px 4px;
    background: rgba(15, 13, 43, .7); color: #cfd6e4; font: 700 10px/1.2 var(--font);
  }
  .pbk b { display: block; margin-top: 3px; font-size: 12px; color: #8b93a5; }
  .pbk.on { box-shadow: 0 0 0 2px #ff5a5a inset; }
  .pbk.on b { color: #ff5a5a; }
  .hint {
    position: absolute; bottom: calc(var(--safe-b) + 3px); left: 0; right: 0; text-align: center; margin: 0;
    font-size: 10px; color: rgba(15, 13, 43, .7); pointer-events: none;
  }
  /* タッチ端末ではキーボードの説明を出さない */
  @media (pointer: coarse) { .hint { display: none; } }

  /* 縦持ち: 右側はギアを横並びにしてペダルの上へ */
  @media (max-aspect-ratio: 1/1) {
    .side.right { flex-direction: column; align-items: flex-end; }
    .shifter { flex-direction: column; align-items: flex-end; gap: 6px; }
    .gears { flex-direction: row; }
    .gbtn { width: 38px; height: 38px; }
    .pbk { width: auto; white-space: nowrap; padding: 8px 10px; display: flex; gap: 6px; align-items: center; }
    .pbk b { margin-top: 0; }
    .pad { width: 74px; height: 74px; }
    .pad.tall { height: 104px; }
    .controls { bottom: calc(var(--safe-b) + 16px); }
  }
  @media (max-width: 380px) {
    .sig { width: 44px; } .sig.haz { width: 38px; }
    .pad { width: 68px; } .pad.tall { font-size: 13px; } .gbtn { width: 34px; }
  }
</style>
