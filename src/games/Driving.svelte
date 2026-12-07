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

  const BOUND = { x: 104, z: 80 };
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

    // ---------- コース ----------
    const obstacles = []; // {x,z,hx,hz} (AABB) / {x,z,r}
    const roads = [];     // {x,z,w,d}
    const G = new THREE.Mesh(new THREE.PlaneGeometry(BOUND.x * 2 + 40, BOUND.z * 2 + 40), flat(0x7fc46a));
    G.rotation.x = -Math.PI / 2;
    scene.add(G);

    const ASPH = 0x55596a;
    const road = (x, z, w, d, c = ASPH, y = 0.03) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), flat(c));
      m.position.set(x, y, z);
      scene.add(m);
      if (c === ASPH) roads.push({ x, z, w, d });
    };
    // 外周路 + 十字路
    road(0, -40, 139, 9); road(0, 40, 139, 9); road(-65, 0, 9, 89); road(65, 0, 9, 89);
    road(0, 0, 139, 9); road(0, 0, 9, 89);
    // 練習エリア
    road(-36, -20, 52, 24); // クランク
    road(36, -20, 52, 24);  // スラローム
    road(-36, 20, 52, 24);  // 駐車場
    road(36, 20, 52, 24);   // S字

    // 白線 (instanced)
    const dashes = [];
    const junctions = [[-65, -40], [0, -40], [65, -40], [-65, 0], [0, 0], [65, 0], [-65, 40], [0, 40], [65, 40]];
    const dashLine = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1), n = Math.floor(len / 4);
      const a = Math.atan2(x2 - x1, z2 - z1);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        if (junctions.some(([jx, jz]) => Math.abs(x - jx) < 6.5 && Math.abs(z - jz) < 6.5)) continue;
        dashes.push([x, z, a, 1.8]);
      }
    };
    dashLine(-65, -40, 65, -40); dashLine(-65, 40, 65, 40); dashLine(-65, 0, 65, 0);
    dashLine(-65, -40, -65, 40); dashLine(65, -40, 65, 40); dashLine(0, -40, 0, 40);
    // 駐車枠・停止線
    const stripes = [];
    for (let i = 0; i <= 6; i++) stripes.push([-56 + i * 3, 14, 0, 5.2, 0.15]);
    for (let i = 0; i <= 3; i++) stripes.push([-56 + i * 5.5, 27, 0, 5, 0.15]);
    for (const [sx, sz, ry] of [[0, 6, 0], [0, -6, 0], [6, 0, 1], [-6, 0, 1]]) stripes.push([sx, sz, ry ? Math.PI / 2 : 0, 8.6, 0.5]);
    const whiteMat = flat(0xffffff);
    const mkInst = (list, geoFn, mat, y) => {
      const im = new THREE.InstancedMesh(geoFn(), mat, list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
      list.forEach((d, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d[2]);
        m.compose(new THREE.Vector3(d[0], y, d[1]), q, s);
        im.setMatrixAt(i, m);
      });
      scene.add(im);
    };
    mkInst(dashes, () => new THREE.BoxGeometry(0.25, 0.02, 1.8), whiteMat, 0.07);
    for (const s of stripes) mkInst([s], () => new THREE.BoxGeometry(s[4] > 0.3 ? s[3] : 0.15, 0.02, s[4] > 0.3 ? s[4] : s[3]), whiteMat, 0.07);
    // 道路の縁
    for (const [x, z, w, d] of [[0, -44.2, 139, 0.25], [0, 44.2, 139, 0.25], [-69.2, 0, 0.25, 89], [69.2, 0, 0.25, 89]]) box(w, 0.03, d, 0xffffff, x, 0.07, z, scene);

    // コーン
    const cones = [];
    const coneAt = (x, z) => cones.push({ x, z, down: false });
    const coneLine = (x1, z1, x2, z2, step = 3) => {
      const n = Math.max(1, Math.round(Math.hypot(x2 - x1, z2 - z1) / step));
      for (let i = 0; i <= n; i++) coneAt(x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n);
    };
    // スラローム
    for (let i = 0; i < 6; i++) coneAt(18 + i * 7.5, -20);
    // クランク
    coneLine(-60, -14, -48, -14, 3); coneLine(-60, -18, -52, -18, 4); coneLine(-48, -14, -48, -26, 3);
    coneLine(-52, -18, -52, -30, 3); coneLine(-48, -26, -36, -26, 3); coneLine(-52, -30, -40, -30, 3);
    coneLine(-36, -26, -36, -14, 3); coneLine(-40, -30, -40, -18, 3); coneLine(-36, -14, -22, -14, 3); coneLine(-40, -18, -22, -18, 4);
    // S字
    for (let i = 0; i <= 10; i++) {
      const x = 14 + i * 4.8, z = 20 + Math.sin(i * 0.8) * 5;
      coneAt(x, z - 2.2); coneAt(x, z + 2.2);
    }
    // 駐車場のポール
    coneAt(-58, 31); coneAt(-14, 31); coneAt(-14, 9); coneAt(-58, 9);
    const coneGeo = new THREE.ConeGeometry(0.28, 0.75, 6); coneGeo.translate(0, 0.375, 0);
    const coneMesh = new THREE.InstancedMesh(coneGeo, flat(0xff7a2f), cones.length);
    scene.add(coneMesh);
    const stripeMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 6).translate(0, 0.4, 0), whiteMat, cones.length);
    scene.add(stripeMesh);
    const cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), cp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    function placeCone(c, i) {
      if (c.down) {
        cq.setFromEuler(new THREE.Euler(0, c.ry || 0, Math.PI / 2 * 0.95));
        cp.set(c.x, 0.25, c.z);
      } else { cq.identity(); cp.set(c.x, 0.06, c.z); }
      cm.compose(cp, cq, one);
      coneMesh.setMatrixAt(i, cm); stripeMesh.setMatrixAt(i, cm);
    }
    const resetCones = () => { cones.forEach((c, i) => { c.down = false; placeCone(c, i); }); coneMesh.instanceMatrix.needsUpdate = stripeMesh.instanceMatrix.needsUpdate = true; hits = 0; };
    resetCones();

    // 建物
    const building = (x, z, w, d, h, wall, roof) => {
      const g = new THREE.Group(); g.position.set(x, 0, z);
      box(w, h, d, wall, 0, h / 2, 0, g);
      const r = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 + 0.6, h * 0.35, 4), flat(roof));
      r.rotation.y = Math.PI / 4; r.scale.set(w / Math.hypot(w, d) * 1.4, 1, d / Math.hypot(w, d) * 1.4);
      r.position.y = h + h * 0.175; g.add(r);
      for (let i = -Math.floor(w / 6); i <= Math.floor(w / 6); i++) box(2.2, 2, 0.2, 0x7fc8ff, i * 5, h * 0.55, d / 2 + 0.05, g);
      scene.add(g);
      obstacles.push({ x, z, hx: w / 2, hz: d / 2 });
      return g;
    };
    building(0, -62, 44, 12, 9, 0xf3efe2, 0xc8553d);          // 教習所本館
    building(-80, -62, 20, 12, 6, 0xd9e4f0, 0x4f6d8f);        // 車庫
    building(80, -62, 20, 12, 6, 0xd9e4f0, 0x4f6d8f);
    building(-90, 5, 10, 22, 7, 0xf1d9b8, 0x8a5a3c);
    building(90, 10, 10, 26, 7, 0xf1d9b8, 0x8a5a3c);
    building(0, 64, 30, 8, 5, 0xe7e1f5, 0x6a5ca8);
    // 看板
    const sign = box(14, 2.2, 0.4, 0x22a46b, 0, 10.2, -55.7, scene);
    box(12, 1.4, 0.45, 0xffffff, 0, 10.2, -55.65, scene);

    // 木 (instanced)
    const trees = [];
    while (trees.length < 90) {
      const x = (rnd() * 2 - 1) * (BOUND.x - 3), z = (rnd() * 2 - 1) * (BOUND.z - 3);
      if (Math.abs(x) < 76 && Math.abs(z) < 52) continue;
      if (obstacles.some((o) => o.hx && Math.abs(x - o.x) < o.hx + 4 && Math.abs(z - o.z) < o.hz + 4)) continue;
      trees.push({ x, z, s: 0.8 + rnd() * 0.8 });
    }
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 5, 6).translate(0, 4.5, 0), flat(0x2f9e5a), trees.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 2, 5).translate(0, 1, 0), flat(0x8a5a35), trees.length);
    trees.forEach((t, i) => {
      cm.compose(new THREE.Vector3(t.x, 0, t.z), new THREE.Quaternion(), new THREE.Vector3(t.s, t.s, t.s));
      crown.setMatrixAt(i, cm); trunk.setMatrixAt(i, cm);
      obstacles.push({ x: t.x, z: t.z, r: 0.5 * t.s });
    });
    scene.add(crown, trunk);

    // フェンス
    const fenceMat = flat(0xbfc7d1);
    for (const [x, z, w, d] of [[0, -BOUND.z, BOUND.x * 2, 0.3], [0, BOUND.z, BOUND.x * 2, 0.3], [-BOUND.x, 0, 0.3, BOUND.z * 2], [BOUND.x, 0, 0.3, BOUND.z * 2]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), fenceMat); f.position.set(x, 0.8, z); scene.add(f);
    }

    // 信号機
    const lamps = [];
    for (const [x, z, axis] of [[5.5, 5.5, 'z'], [-5.5, -5.5, 'z'], [-5.5, 5.5, 'x'], [5.5, -5.5, 'x']]) {
      box(0.2, 4, 0.2, 0x333333, x, 2, z, scene);
      const head = box(0.5, 0.5, 0.5, 0x222222, x, 4.2, z, scene);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 4), new THREE.MeshBasicMaterial({ color: 0x33ff66 }));
      lamp.position.set(x, 4.2, z); scene.add(lamp);
      lamps.push({ lamp, axis });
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
    const car = { x: -30, z: 40, th: Math.PI / 2, v: 0, steer: 0, lean: 0, id: 'car' };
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
    canvas.addEventListener('wheel', (e) => { look.dist = Math.min(2.2, Math.max(0.5, look.dist + e.deltaY * 0.001)); }, { passive: true });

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
