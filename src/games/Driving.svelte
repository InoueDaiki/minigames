<script>
  import { onMount } from 'svelte';
  import * as THREE from 'three';

  let { game } = $props();

  // ---------- 状態 ----------
  let root, canvas;
  let speed = $state(0);
  let hits = $state(0);
  let view = $state(0); // 0 運転席 / 1 少し高い所 / 2 真上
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
    car:   { L: 2.6, max: 17, acc: 6.5, brake: 14, steer: 0.55, fall: 14, eye: [-0.4, 1.25, 0.15], dist: 9, r: 0.95, off: [-1.3, 0, 1.4] },
    bike:  { L: 1.3, max: 21, acc: 8.5, brake: 12, steer: 0.75, fall: 10, eye: [0, 1.55, 0.1], dist: 6.5, r: 0.45, off: [-0.7, 0, 0.7] },
    truck: { L: 4.2, max: 13, acc: 3.6, brake: 9, steer: 0.5, fall: 12, eye: [-0.55, 2.35, 1.7], dist: 14, r: 1.3, off: [-2.2, 0, 2.2] },
  };

  const BOUND = { x: 108, z: 66 };
  const flat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });

  onMount(() => {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fd8ff);
    scene.fog = new THREE.Fog(0x9fd8ff, 80, 260);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 400);
    camera.rotation.order = 'YXZ';
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6a8a55, 1.5));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.0);
    sun.position.set(60, 100, 40);
    scene.add(sun);

    // ---------- ユーティリティ ----------
    const box = (w, h, d, c, x = 0, y = 0, z = 0, parent) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(c));
      m.position.set(x, y, z);
      parent?.add(m);
      return m;
    };
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    // ---------- コース（実在の教習所の航空写真を参考） ----------
    // 外周路 + 島状の植え込み(S字/クランク) + 横断歩道 + 信号。x:-100..95, z:-56..54 がアスファルト
    const obstacles = []; // {x,z,hx,hz} (AABB) / {x,z,r}
    const roads = [{ x: -2.5, z: -1, w: 195, d: 110 }];
    const G = new THREE.Mesh(new THREE.PlaneGeometry(BOUND.x * 2 + 120, BOUND.z * 2 + 120), flat(0x7a8f4e));
    G.rotation.x = -Math.PI / 2;
    scene.add(G);
    const lot = new THREE.Mesh(new THREE.BoxGeometry(195, 0.06, 110), flat(0x6d6f78));
    lot.position.set(-2.5, 0.03, -1);
    scene.add(lot);
    const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q = THREE.Quaternion;
    const Y = new V3(0, 1, 0);

    // 白線
    const segs = [];
    const seg = (x1, z1, x2, z2, w = 0.18) => segs.push([(x1 + x2) / 2, (z1 + z2) / 2, Math.atan2(x2 - x1, z2 - z1), Math.hypot(x2 - x1, z2 - z1), w]);
    const poly = (pts, closed) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) seg(...pts[i], ...pts[(i + 1) % pts.length]); };
    const rr = (x0, z0, x1, z1, r, n = 7) => {
      const pts = [];
      for (const [cx, cz, a0] of [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]])
        for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
      return pts;
    };
    const zebra = (cx, z0, z1) => { for (let z = z0; z <= z1; z += 1) seg(cx - 1.8, z, cx + 1.8, z, 0.5); };
    poly(rr(-90, -46, 62, 50, 12), true);
    for (const l of [[-78, 16, -22, 16], [0, 17, 49, 17], [-68, -14, -31, -14], [-9, -23, -9, -4], [-44, 45.5, 8, 45.5], [30, 45.5, 53, 45.5],
      [77, -40, 77, 38], [70, -36, 70, 34], [-17, -35, -9, -35], [-9, -35, -9, -25], [-18, 25, -9, 25], [-9, 25, -9, 38], [-4, 6, 4, 6], [-4, -6, -4, 6]])
      seg(...l);
    zebra(-90, 2, 8); zebra(-21.5, 10, 23); zebra(-1.5, 10, 23);
    const white = flat(0xffffff);
    {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.02, 1), white, segs.length);
      const m = new M4(), q = new Q();
      segs.forEach((s, i) => { q.setFromAxisAngle(Y, s[2]); m.compose(new V3(s[0], 0.07, s[1]), q, new V3(s[4], 1, s[3])); im.setMatrixAt(i, m); });
      scene.add(im);
    }

    // 島（縁石つき植え込み）: 円を連ねて衝突も作る
    const discs = [];
    const island = (pts, r, smooth = true) => {
      const v = pts.map((p) => new V3(p[0], 0, p[1]));
      let list;
      if (smooth && v.length > 2) list = new THREE.CatmullRomCurve3(v).getSpacedPoints(Math.ceil(new THREE.CatmullRomCurve3(v).getLength() / (r * 0.6)));
      else {
        list = [];
        for (let i = 0; i < v.length - 1; i++) { const n = Math.max(1, Math.ceil(v[i].distanceTo(v[i + 1]) / (r * 0.6))); for (let k = 0; k < n; k++) list.push(v[i].clone().lerp(v[i + 1], k / n)); }
        list.push(v[v.length - 1]);
      }
      for (const p of list) { discs.push({ x: p.x, z: p.z, r }); obstacles.push({ x: p.x, z: p.z, r: r * 0.95 }); }
    };
    // 左上 S字
    island([[-70, -34], [-68, -24]], 4.5);
    island([[-52, -38], [-42, -39], [-32, -36], [-24, -31], [-20, -24]], 4);
    island([[-40, -27], [-34, -23], [-28, -22]], 3.2);
    // 左中 S字
    island([[-80, -3], [-80, 6]], 4.5);
    island([[-65, -7], [-52, -7], [-45, -3], [-35, -3], [-32, -6]], 3);
    island([[-60, 5], [-48, 7], [-36, 5], [-27, 1], [-19, -3]], 4);
    // 左下 クランク
    island([[-80, 24], [-80, 32], [-72, 36], [-62, 37]], 4, true);
    island([[-68, 23], [-52, 23], [-52, 37]], 2.6, false);
    island([[-47, 31], [-34, 31], [-34, 38]], 2.6, false);
    island([[-22, 26], [-22, 37]], 3.5);
    // 中央右 クランク
    island([[-3, -33], [-3, -3]], 3, false);
    island([[3, -22], [24, -22]], 2.6, false);
    island([[18, -33], [24, -33], [24, -22]], 2.2, false);
    island([[34, -30], [34, -3], [54, -3]], 3, false);
    island([[44, -31], [55, -25], [55, -12], [46, -12]], 3, true);
    // 右下 S字
    island([[-2, 25], [-2, 35]], 4);
    island([[11, 24], [20, 25], [28, 27], [33, 32]], 3);
    island([[24, 36], [32, 37]], 3);
    island([[40, 24], [50, 30]], 3.5);
    // 小島
    island([[0, 7]], 2.5); island([[11, 7]], 2.5); island([[38, 7], [46, 7]], 2.5);
    {
      const curb = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.3, 12), flat(0xc9c6bd), discs.length);
      const fill = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.1, 12), flat(0x9a7b3e), discs.length);
      const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), flat(0xffffff), discs.length);
      const m = new M4(), q = new Q(), col = new THREE.Color();
      const tones = [0x9c7a38, 0x7f8f45, 0xb0803a, 0x6e7d3a];
      discs.forEach((d, i) => {
        m.compose(new V3(d.x, 0.15, d.z), q, new V3(d.r + 0.35, 1, d.r + 0.35)); curb.setMatrixAt(i, m);
        m.compose(new V3(d.x, 0.32, d.z), q, new V3(d.r, 1, d.r)); fill.setMatrixAt(i, m);
        const s = 0.7 + rnd() * 0.9;
        m.compose(new V3(d.x + (rnd() - 0.5) * d.r, 0.5, d.z + (rnd() - 0.5) * d.r), q, new V3(s, s * 0.7, s)); bush.setMatrixAt(i, m);
        bush.setColorAt(i, col.setHex(tones[(rnd() * 4) | 0]));
      });
      scene.add(curb, fill, bush);
    }

    // コーン（広場のスラローム）
    const cones = [];
    const coneAt = (x, z) => cones.push({ x, z, down: false });
    for (let i = 0; i < 6; i++) coneAt(12 + i * 7, 11.5);
    coneAt(-80, -22); coneAt(-80, -14);
    const coneGeo = new THREE.ConeGeometry(0.28, 0.75, 6); coneGeo.translate(0, 0.375, 0);
    const coneMesh = new THREE.InstancedMesh(coneGeo, flat(0xff7a2f), cones.length);
    scene.add(coneMesh);
    const stripeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 6).translate(0, 0.4, 0), white, cones.length);
    scene.add(stripeMesh);
    const cm = new M4(), cq = new Q(), cp = new V3(), one = new V3(1, 1, 1);
    function placeCone(c, i) {
      if (c.down) { cq.setFromEuler(new THREE.Euler(0, c.ry || 0, Math.PI / 2 * 0.95)); cp.set(c.x, 0.25, c.z); }
      else { cq.identity(); cp.set(c.x, 0.06, c.z); }
      cm.compose(cp, cq, one);
      coneMesh.setMatrixAt(i, cm); stripeMesh.setMatrixAt(i, cm);
    }
    const resetCones = () => { cones.forEach((c, i) => { c.down = false; placeCone(c, i); }); coneMesh.instanceMatrix.needsUpdate = stripeMesh.instanceMatrix.needsUpdate = true; hits = 0; };
    resetCones();

    // 建物・設備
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
      obstacles.push({ x, z, hx: w / 2, hz: d / 2 });
    };
    building(-88, -52, 16, 12, 9, 0xdfe9f2, 0x3f86c9);   // 青い屋根の校舎
    building(-103, -10, 6, 36, 12, 0xe8e6e0, 0x8a8f99);  // 左のマンション
    const solid = (x, z, w, d, h, c) => { box(w, h, d, c, x, h / 2, z, scene); obstacles.push({ x, z, hx: w / 2, hz: d / 2 }); };
    solid(-46, 21, 12, 4.2, 3.2, 0xeef0f2);   // 路上の白いトレーラー
    solid(-35, 51.5, 12, 3, 3, 0xeef0f2);     // 白いコンテナ
    solid(24, -13, 2, 2, 3, 0xd94a4a);        // 赤いブース
    box(3, 3, 3, 0x4f90c9, -70, 1.5, -24, scene);  // 島の上の小屋(青)
    // タイヤの壁
    {
      const tires = [];
      for (let x = -99.5; x < -44; x += 1.1) for (let z = 46; z < 53; z += 1.1) tires.push([x, z]);
      const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.48, 0.48, 0.6, 8), flat(0x3a4a3d), tires.length);
      const m = new M4(), q = new Q();
      tires.forEach((t, i) => { m.compose(new V3(t[0], 0.3, t[1]), q, one); im.setMatrixAt(i, m); });
      scene.add(im);
      obstacles.push({ x: -72, z: 49.5, hx: 28, hz: 3.8 });
    }
    // 信号機と外灯
    const lamps = [];
    for (const [x, z, axis] of [[-16, 10, 'z'], [-6, 22, 'z'], [-6, 10, 'x'], [-16, 22, 'x']]) {
      box(0.2, 4, 0.2, 0x333333, x, 2, z, scene);
      box(0.5, 0.5, 0.5, 0x222222, x, 4.2, z, scene);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 4), new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
      lamp.position.set(x, 4.2, z); scene.add(lamp);
      lamps.push({ lamp, axis });
      obstacles.push({ x, z, r: 0.3 });
    }
    for (const [x, z] of [[-66, -39], [-14, -35], [45, -32], [-78, 8], [-3, 34], [52, 31]]) {
      box(0.25, 9, 0.25, 0x666b73, x, 4.5, z, scene); box(1.4, 0.3, 0.5, 0xfff3b0, x, 9, z, scene);
      obstacles.push({ x, z, r: 0.35 });
    }
    // 外周の茂み・木
    {
      const bushes = [];
      for (let x = -75; x < 102; x += 3.2) bushes.push({ x: x + rnd() * 2, z: -58.5 - rnd() * 4, s: 1.6 + rnd() * 1.6 });
      for (let z = -50; z < 56; z += 4) bushes.push({ x: 98 + rnd() * 5, z: z + rnd() * 2, s: 1.4 + rnd() * 1.4 });
      const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), flat(0xffffff), bushes.length);
      const m = new M4(), col = new THREE.Color(), q = new Q(), tn = [0x8a7a3a, 0x6f8a3f, 0xa57c35, 0x4f7f3a];
      bushes.forEach((b, i) => { m.compose(new V3(b.x, b.s * 0.6, b.z), q, new V3(b.s, b.s * 0.8, b.s)); im.setMatrixAt(i, m); im.setColorAt(i, col.setHex(tn[(rnd() * 4) | 0])); obstacles.push({ x: b.x, z: b.z, r: b.s * 0.8 }); });
      scene.add(im);
      const trees = [];
      for (let i = 0; i < 40; i++) { const x = -100 + rnd() * 200, z = rnd() < 0.5 ? 58 + rnd() * 7 : -66 + rnd() * 5; if (!(Math.abs(z) > 57)) continue; trees.push({ x, z, s: 0.9 + rnd() * 0.7 }); }
      const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 5, 6).translate(0, 4.5, 0), flat(0x2f9e5a), trees.length);
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 2, 5).translate(0, 1, 0), flat(0x8a5a35), trees.length);
      trees.forEach((t, i) => { m.compose(new V3(t.x, 0, t.z), q, new V3(t.s, t.s, t.s)); crown.setMatrixAt(i, m); trunk.setMatrixAt(i, m); obstacles.push({ x: t.x, z: t.z, r: 0.5 * t.s }); });
      scene.add(crown, trunk);
    }
    // フェンス
    const fenceMat = flat(0xbfc7d1);
    for (const [x, z, w, d] of [[0, -BOUND.z, BOUND.x * 2, 0.3], [0, BOUND.z, BOUND.x * 2, 0.3], [-BOUND.x, 0, 0.3, BOUND.z * 2], [BOUND.x, 0, 0.3, BOUND.z * 2]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), fenceMat); f.position.set(x, 0.8, z); scene.add(f);
    }
    // 雲
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + rnd() * 6, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
      c.scale.set(1.8, 0.6, 1); c.position.set((rnd() - 0.5) * 400, 70 + rnd() * 20, (rnd() - 0.5) * 300); scene.add(c);
    }

    // ---------- 車両モデル ----------
    function wheel(r, w, parent, x, y, z) {
      const steerG = new THREE.Group(); steerG.position.set(x, y, z);
      const spin = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 8), flat(0x1c1c22));
      spin.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 6), flat(0xc9ccd4));
      spin.add(hub);
      const pivot = new THREE.Group(); pivot.add(spin); steerG.add(pivot);
      parent.add(steerG);
      return { steerG, pivot };
    }
    const models = {};
    function buildCar() {
      const body = new THREE.Group(), cockpit = new THREE.Group(), wheels = [], tilt = new THREE.Group();
      box(1.8, 0.6, 4.2, 0xf4f4f6, 0, 0.65, 0, body);
      box(1.7, 0.55, 2.2, 0xf4f4f6, 0, 1.2, -0.25, body);
      box(1.72, 0.42, 2.0, 0x2c3e55, 0, 1.22, -0.25, body);
      box(0.9, 0.3, 0.5, 0x22a46b, 0, 1.62, -0.25, body);
      box(1.82, 0.12, 0.2, 0xff4d4d, 0, 0.85, -2.1, body); box(1.82, 0.12, 0.2, 0xffe9a8, 0, 0.8, 2.1, body);
      box(1.84, 0.2, 4.0, 0x22a46b, 0, 0.42, 0, body);
      for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) wheels.push({ ...wheel(0.38, 0.28, body, x, 0.38, z), front: z > 0 });
      // 運転席ビュー用
      box(1.8, 0.1, 1.4, 0xf4f4f6, 0, 0.98, 2.1, cockpit);
      box(1.9, 0.12, 0.45, 0x2a2a33, 0, 0.84, 1.15, cockpit);
      const sw = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 5, 10), flat(0x15151a));
      sw.position.set(-0.4, 0.98, 0.85); sw.rotation.x = -1.1; cockpit.add(sw);
      tilt.add(body, cockpit);
      return { root: tilt, body, cockpit, wheels, sw };
    }
    function buildTruck() {
      const body = new THREE.Group(), cockpit = new THREE.Group(), wheels = [], tilt = new THREE.Group();
      box(2.3, 1.1, 6.2, 0xe9edf2, 0, 1.9, -1.4, body);          // 荷台
      box(2.4, 0.15, 6.3, 0x22a46b, 0, 1.3, -1.4, body);
      box(2.3, 1.7, 2.0, 0x2f7fd1, 0, 1.55, 2.3, body);          // キャブ
      box(2.32, 0.7, 1.2, 0x2c3e55, 0, 2.0, 2.65, body);
      box(2.3, 0.35, 0.6, 0x2f7fd1, 0, 0.95, 3.4, body);
      box(2.3, 0.4, 8.6, 0x30343c, 0, 0.8, 0.3, body);
      box(2.3, 0.12, 0.2, 0xff4d4d, 0, 1.0, -4.5, body);
      for (const [x, z] of [[-1.1, 2.6], [1.1, 2.6], [-1.1, -1.2], [1.1, -1.2], [-1.1, -2.6], [1.1, -2.6]]) wheels.push({ ...wheel(0.55, 0.4, body, x, 0.55, z), front: z > 2 });
      box(2.3, 0.1, 1.5, 0x2f7fd1, 0, 1.45, 3.45, cockpit);
      box(2.3, 0.3, 0.5, 0x2a2a33, 0, 1.6, 2.75, cockpit);
      const sw = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 5, 10), flat(0x15151a));
      sw.position.set(-0.55, 1.95, 2.45); sw.rotation.x = -0.9; cockpit.add(sw);
      tilt.add(body, cockpit);
      return { root: tilt, body, cockpit, wheels, sw };
    }
    function buildBike() {
      const body = new THREE.Group(), cockpit = new THREE.Group(), wheels = [], lean = new THREE.Group(), tilt = new THREE.Group();
      box(0.35, 0.45, 1.1, 0x22a46b, 0, 0.75, 0.0, body);
      box(0.3, 0.2, 0.8, 0x15151a, 0, 0.95, -0.55, body);
      box(0.25, 0.5, 0.25, 0x333844, 0, 0.55, 0.3, body);
      box(0.3, 0.1, 0.5, 0xffe9a8, 0, 1.0, 0.9, body);
      box(0.9, 0.06, 0.06, 0x15151a, 0, 1.1, 0.75, body);
      // ライダー
      box(0.5, 0.7, 0.35, 0x2f7fd1, 0, 1.4, -0.45, body);
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), flat(0xffd23f)); head.position.set(0, 1.95, -0.4); body.add(head);
      box(0.18, 0.18, 0.7, 0x2f7fd1, -0.3, 1.25, 0, body); box(0.18, 0.18, 0.7, 0x2f7fd1, 0.3, 1.25, 0, body);
      wheels.push({ ...wheel(0.38, 0.14, body, 0, 0.38, 0.85), front: true });
      wheels.push({ ...wheel(0.38, 0.14, body, 0, 0.38, -0.85), front: false });
      // 運転席ビュー: ハンドルとタンク
      box(1.0, 0.07, 0.07, 0x15151a, 0, 1.1, 0.5, cockpit);
      box(0.12, 0.12, 0.12, 0x333844, -0.5, 1.15, 0.5, cockpit); box(0.12, 0.12, 0.12, 0x333844, 0.5, 1.15, 0.5, cockpit);
      box(0.4, 0.3, 0.7, 0x22a46b, 0, 0.9, 0.2, cockpit);
      lean.add(body, cockpit); tilt.add(lean);
      return { root: tilt, lean, body, cockpit, wheels, bar: cockpit };
    }
    models.car = buildCar(); models.truck = buildTruck(); models.bike = buildBike();
    const vehicleGroup = new THREE.Group();
    scene.add(vehicleGroup);
    Object.values(models).forEach((m) => { m.root.visible = false; vehicleGroup.add(m.root); });

    // ---------- 車両状態 ----------
    const car = { x: -20, z: 47.5, th: Math.PI / 2, v: 0, steer: 0, lean: 0, id: 'car' };
    const look = { yaw: 0, pitch: 0, dist: 1 };
    const VIEW_DEF = [
      () => ({ pitch: 0, dist: 1 }),
      () => ({ pitch: 0.42, dist: 1 }),
      () => ({ pitch: 1.5, dist: 1 }),
    ];
    function setView(v) { view = v; Object.assign(look, { yaw: 0 }, VIEW_DEF[v]()); }
    function setVehicle(id) {
      car.id = id; vehicleId = id; car.v = 0; car.steer = 0;
      Object.entries(models).forEach(([k, m]) => (m.root.visible = k === id));
      setView(view);
    }
    setVehicle('car'); setView(0);
    root.__setVehicle = setVehicle; root.__setView = setView; root.__resetCones = resetCones;

    // ---------- 入力 ----------
    const keys = new Set();
    const kd = (e) => {
      keys.add(e.code);
      if (e.code === 'KeyV') setView((view + 1) % 3);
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

    // ---------- 物理 ----------
    const onRoad = (x, z) => roads.some((r) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2);
    function collide(sp) {
      const fx = Math.sin(car.th), fz = Math.cos(car.th);
      let hit = false;
      for (const o of sp.off) {
        let cx = car.x + fx * o, cz = car.z + fz * o;
        for (const ob of obstacles) {
          let nx, nz, pen;
          if (ob.r) {
            const dx = cx - ob.x, dz = cz - ob.z, d = Math.hypot(dx, dz) || 1e-3, m = sp.r + ob.r;
            if (d >= m) continue; nx = dx / d; nz = dz / d; pen = m - d;
          } else {
            const qx = Math.max(ob.x - ob.hx, Math.min(cx, ob.x + ob.hx)), qz = Math.max(ob.z - ob.hz, Math.min(cz, ob.z + ob.hz));
            const dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
            if (d >= sp.r) continue;
            if (d < 1e-4) { nx = 0; nz = 1; pen = sp.r; } else { nx = dx / d; nz = dz / d; pen = sp.r - d; }
          }
          car.x += nx * pen; car.z += nz * pen; cx += nx * pen; cz += nz * pen;
          hit = true;
        }
        for (let i = 0; i < cones.length; i++) {
          const c = cones[i]; if (c.down) continue;
          if (Math.hypot(cx - c.x, cz - c.z) < sp.r + 0.3) {
            c.down = true; c.ry = Math.atan2(fx, fz); hits++; placeCone(c, i);
            coneMesh.instanceMatrix.needsUpdate = stripeMesh.instanceMatrix.needsUpdate = true;
            car.v *= 0.9;
          }
        }
      }
      if (hit) car.v *= 0.92;
      const bx = BOUND.x - 1.5, bz = BOUND.z - 1.5;
      if (Math.abs(car.x) > bx) { car.x = Math.sign(car.x) * bx; car.v *= 0.6; }
      if (Math.abs(car.z) > bz) { car.z = Math.sign(car.z) * bz; car.v *= 0.6; }
    }
    function step(dt) {
      const sp = SPEC[car.id];
      const kSteer = (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0) - (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0);
      const kThr = (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('KeyS') || keys.has('Space') ? 1 : 0);
      const sIn = Math.max(-1, Math.min(1, kSteer + steerUI)), tIn = Math.max(-1, Math.min(1, kThr + throttleUI));
      const maxV = sp.max * (onRoad(car.x, car.z) ? 1 : 0.55);
      let a;
      if (tIn > 0) a = sp.acc * Math.max(0, 1 - car.v / maxV) * tIn;
      else if (tIn < 0) a = car.v > 0.3 ? -sp.brake : car.v > -maxV * 0.3 ? -sp.acc * 0.6 : 0;
      else a = -Math.sign(car.v) * Math.min(Math.abs(car.v) / dt, 1.8);
      car.v += a * dt;
      if (car.v > maxV) car.v = Math.max(maxV, car.v - 10 * dt);
      car.v = Math.max(-sp.max * 0.3, car.v);
      const tgt = (sIn * sp.steer) / (1 + Math.abs(car.v) / sp.fall);
      car.steer += (tgt - car.steer) * Math.min(1, dt * 5);
      const yawRate = (car.v / sp.L) * Math.tan(car.steer);
      car.th += yawRate * dt;
      car.x += Math.sin(car.th) * car.v * dt; car.z += Math.cos(car.th) * car.v * dt;
      collide(sp);
      car.lean += ((-yawRate * Math.abs(car.v) * 0.045) - car.lean) * Math.min(1, dt * 6);
      car.yawRate = yawRate;
      speed = Math.round(Math.abs(car.v) * 3.6);
    }

    // ---------- 描画 ----------
    function sync(t) {
      const m = models[car.id], sp = SPEC[car.id];
      m.root.position.set(car.x, 0, car.z);
      m.root.rotation.y = car.th;
      m.body.visible = view !== 0; m.cockpit.visible = view === 0;
      if (m.lean) m.lean.rotation.z = Math.max(-0.6, Math.min(0.6, car.lean));
      for (const w of m.wheels) {
        w.pivot.rotation.x += (car.v / 0.4) * (1 / 60);
        if (w.front) w.steerG.rotation.y = car.steer;
      }
      if (m.sw) m.sw.rotation.z = -car.steer * 4;
      if (m.bar) m.bar.rotation.y = car.steer * 0.8;
      // 信号
      const ph = Math.floor(t / 6000) % 2;
      for (const l of lamps) l.lamp.material.color.set((l.axis === 'z') === (ph === 0) ? 0x33ff66 : 0xff3b3b);

      const f = new THREE.Vector3(Math.sin(car.th), 0, Math.cos(car.th));
      if (view === 0) {
        const [ex, ey, ez] = sp.eye;
        const sn = Math.sin(car.th), cs = Math.cos(car.th);
        camera.position.set(car.x + ex * cs + ez * sn, ey, car.z - ex * sn + ez * cs);
        camera.rotation.set(look.pitch, car.th + Math.PI + look.yaw, 0);
        camera.fov = 75;
      } else {
        const dist = sp.dist * look.dist * (view === 2 ? 3.2 : 1);
        const tx = car.x, ty = view === 2 ? 0 : 1.4, tz = car.z;
        const ang = car.th + Math.PI + look.yaw, cp = Math.cos(look.pitch), sp2 = Math.sin(look.pitch);
        camera.position.set(tx + Math.sin(ang) * dist * cp, ty + dist * sp2, tz + Math.cos(ang) * dist * cp);
        camera.lookAt(tx, ty, tz);
        if (view === 2) camera.rotateZ(0);
        camera.fov = 60;
      }
      scene.fog.near = view === 2 ? 600 : 80; scene.fog.far = view === 2 ? 900 : 260;
      camera.updateProjectionMatrix();
    }
    const resize = () => {
      const w = root.clientWidth, h = root.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    };
    resize(); addEventListener('resize', resize);
    let last = performance.now(), raf;
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      step(dt); sync(t); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('resize', resize);
      renderer.dispose();
    };
  });

  function hold(key, apply) {
    return {
      onpointerdown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); pressed[key] = true; apply(true); },
      onpointerup: () => { pressed[key] = false; apply(false); },
      onpointercancel: () => { pressed[key] = false; apply(false); },
    };
  }
  const L = hold('l', (on) => (steerUI = on ? 1 : steerUI === 1 ? 0 : steerUI));
  const R = hold('r', (on) => (steerUI = on ? -1 : steerUI === -1 ? 0 : steerUI));
  const Gp = hold('g', (on) => (throttleUI = on ? 1 : 0));
  const B = hold('b', (on) => (throttleUI = on ? -1 : 0));
</script>

<div class="game" bind:this={root} style="--accent:{game.color}">
  <canvas bind:this={canvas}></canvas>

  <div class="top">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <span class="pill">🛞 <b>{speed}</b> km/h</span>
    <span class="pill">🔶 <b>{hits}</b></span>
    <button class="btn view" onclick={() => root.__setView((view + 1) % 3)}>👁 {VIEWS[view]}</button>
  </div>

  <div class="vehicles">
    {#each VEHICLES as v}
      <button class="vbtn" class:on={vehicleId === v.id} onclick={() => root.__setVehicle(v.id)} aria-label={v.name}>
        <span>{v.icon}</span><small>{v.name}</small>
      </button>
    {/each}
    <button class="vbtn" onclick={() => root.__resetCones()} aria-label="コーンを戻す"><span>🔶</span><small>戻す</small></button>
  </div>

  <div class="pedals left">
    <button class="pad" class:on={pressed.l} {...L} aria-label="左">◀</button>
    <button class="pad" class:on={pressed.r} {...R} aria-label="右">▶</button>
  </div>
  <div class="pedals right">
    <button class="pad tall brake" class:on={pressed.b} {...B} aria-label="ブレーキ/後退">B</button>
    <button class="pad tall gas" class:on={pressed.g} {...Gp} aria-label="アクセル">▲</button>
  </div>
  <p class="hint">画面をスワイプで視点移動 ・ キー: ←→↑↓ / V 視点 / 1-3 車種</p>
</div>

<style>
  .game {
    position: fixed; inset: 0; z-index: 10; background: #9fd8ff;
    touch-action: none; user-select: none; -webkit-user-select: none; overflow: hidden;
  }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
  .top {
    position: absolute; top: calc(var(--safe-t) + 10px); left: calc(var(--safe-l) + 10px); right: calc(var(--safe-r) + 10px);
    display: flex; gap: var(--s-2); align-items: center; pointer-events: none;
  }
  .top > * { pointer-events: auto; }
  .pill { background: rgba(15, 13, 43, .72); color: #fff; min-height: 40px; padding: 0 var(--s-3); }
  .pill b { color: #fff; font-size: var(--fs-md); min-width: 2ch; text-align: right; }
  .view { margin-left: auto; min-height: 40px; padding: 0 var(--s-4); font-size: var(--fs-sm); }
  .vehicles {
    position: absolute; top: calc(var(--safe-t) + 60px); right: calc(var(--safe-r) + 10px);
    display: flex; gap: 6px;
  }
  .vbtn {
    width: 58px; height: 52px; border: 0; border-radius: var(--r-sm); cursor: pointer;
    background: rgba(15, 13, 43, .65); color: #fff; font: 700 10px/1.1 var(--font);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  }
  .vbtn span { font-size: 20px; line-height: 1; }
  .vbtn.on { background: var(--accent); color: #0f0d2b; }
  .pedals {
    position: absolute; bottom: calc(var(--safe-b) + 24px); display: flex; gap: var(--s-3); align-items: flex-end;
  }
  .pedals.left { left: calc(var(--safe-l) + 16px); }
  .pedals.right { right: calc(var(--safe-r) + 16px); }
  .pad {
    width: 84px; height: 84px; border: 0; border-radius: var(--r-md); font: 900 28px/1 var(--font); color: #fff;
    background: rgba(15, 13, 43, .6); box-shadow: 0 0 0 3px rgba(255, 255, 255, .35) inset; touch-action: none; cursor: pointer;
  }
  .pad.tall { height: 120px; }
  .gas { background: rgba(40, 170, 100, .75); }
  .brake { background: rgba(220, 70, 90, .75); }
  .pad.on { filter: brightness(1.4); transform: scale(.96); }
  .hint {
    position: absolute; bottom: calc(var(--safe-b) + 4px); left: 0; right: 0; text-align: center; margin: 0;
    font-size: 10px; color: rgba(15, 13, 43, .7); pointer-events: none;
  }
</style>
