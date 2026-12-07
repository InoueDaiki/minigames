// メダルプッシャーの物理シミュレーション（Rapier）。DOM / three に依存しないので Node でも回せる。
//
// 座標系: x=右, y=上, z=手前（プレイヤー側）。コイン直径=1。
//   ・盤面レーン（ピン盤）: z∈[-1.3, 0.65] の縦長の隙間。コインはここでは z 方向に固定され、
//     正面向きの円盤として落ちる（ピンやバーに当たる様子が読みやすい）。
//   ・盤面の下をプッシャー(kinematic)が前後し、手前のステージ上のコインを押し出す。
//   ・ステージ前縁から落ちたコインがペイアウト。

export const C = {
  G: -32,
  DT: 1 / 120,

  halfW: 5.15,          // 側壁の内側 x
  laneZ0: -1.3,         // ピン盤の奥ガラス（内側）
  laneZ1: 0.65,         // ピン盤の手前ガラス（内側）
  laneC: -0.325,        // コインを固定する z
  boardTop: 11.4,
  boardBottom: 2.0,     // 手前ガラスの下端 = ステージ上の山の高さ上限
  stageEdge: 7.5,       // ステージ前縁 z
  stageBack: -1.3,

  pusherTop: 0.32,
  pusherC: 0.0, pusherA: 1.5, pusherT: 2.9,   // 前面 z = C + A*sin(...)

  slotX: 0, slotY: 10.35,          // コイン吐き出し位置
  pivotY: 10.5, barOff: 0.8, barLen: 2.2, barSwing: 0.5, barPeriod: 2.7,

  pinRows: [7.0, 5.9, 4.8, 3.7, 2.6],
  pinPitch: 2.1,
  pinR: 0.12,

  coinR: 0.5, coinHH: 0.065,
  ballSmall: 0.55, ballBig: 0.8,

  ballRoll: 7,
  rampZ0: 6.2, rampH: 0.14,   // 前縁手前の上り坂（z0 から前縁まで高さ rampH まで上がる）
  towerZ: 2.71, towerLayers: 12,
  boxRest: 6.55, boxH: 1.95, boxIn: 1.06, boxT: 0.04, boxLift: 2.05,
  doorClosed: 1.2, doorOpen: -1.45,
  alcoveX0: 5.55,
};
const PUSHER_MAX = C.pusherC + C.pusherA;

// 上り坂の板の姿勢（物理と描画で共用）
export function rampPose() {
  const dz = C.stageEdge - C.rampZ0, h = C.rampH, a = Math.atan2(h, dz), hy = 0.2;
  const ny = Math.cos(a), nz = -Math.sin(a); // 坂の上面の法線
  return {
    hy, hz: Math.hypot(dz, h) / 2, angle: -a,
    x: 0, y: h / 2 - hy * ny, z: (C.rampZ0 + C.stageEdge) / 2 - hy * nz,
    q: { x: Math.sin(-a / 2), y: 0, z: 0, w: Math.cos(-a / 2) },
  };
}

const rotX90 = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
const rnd = (a, b) => a + Math.random() * (b - a);

export function createSim(RAPIER, hooks = {}) {
  const world = new RAPIER.World({ x: 0, y: C.G, z: 0 });
  world.timestep = C.DT;
  world.integrationParameters.numSolverIterations = 6;
  const eq = new RAPIER.EventQueue(true);
  const info = new Map(); // collider handle -> kind

  const sim = {
    world, t: 0, acc: 0,
    coins: [], balls: [],
    pusherZ: C.pusherC, barAngle: 0, doorY: 1.2, boxX: 6.55, boxY: 0.01,
    tower: null,
    bonusQueue: [], bonusTimer: 0,
    impacts: [],
    stats: { payouts: 0, dropped: 0 },
    dispenseCooldown: 0,
    hooks,
  };

  // ---------- static ----------
  function addStatic(kind, hx, hy, hz, cx, cy, cz, o = {}) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const cd = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(o.friction ?? 0.2).setRestitution(o.rest ?? 0.2);
    const col = world.createCollider(cd, body);
    info.set(col.handle, kind);
    return col;
  }
  const W = C.halfW;
  // ステージ床（右の搬入口まで延長）
  addStatic('floor', 6.7, 0.25, 4.5, 1.55, -0.25, 3.0, { friction: 0.6, rest: 0.1 });
  // 前縁手前の上り坂: 傾けた板の上面を坂にする
  {
    const r = rampPose();
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(r.x, r.y, r.z).setRotation(r.q));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(W, r.hy, r.hz).setFriction(0.6).setRestitution(0.1), body);
    info.set(col.handle, 'floor');
  }
  // ステージの前の受け皿
  addStatic('tray', 6.7, 0.25, 2.0, 1.55, -2.7, 8.5, { friction: 0.6, rest: 0.1 });
  // ピン盤の奥壁（床から天井まで）と手前ガラス（下端 boardBottom から）
  addStatic('wall', W, 5.7, 0.05, 0, 5.7, C.laneZ0 - 0.05);
  addStatic('glass', W, (C.boardTop - C.boardBottom) / 2, 0.05, 0, (C.boardTop + C.boardBottom) / 2, C.laneZ1 + 0.05);
  // 左右の壁: ピン盤部分は天井まで、ステージ部分は低い
  addStatic('wall', 0.1, C.boardTop / 2, (C.laneZ1 - C.laneZ0) / 2, -W - 0.1, C.boardTop / 2, C.laneC);
  addStatic('wall', 0.1, C.boardTop / 2, (C.laneZ1 - C.laneZ0) / 2, W + 0.1, C.boardTop / 2, C.laneC);
  const stageLen = C.stageEdge - C.laneZ1;
  addStatic('wall', 0.1, 1.2, stageLen / 2, -W - 0.1, 1.2, C.laneZ1 + stageLen / 2);
  // 右壁はタワー搬入口（z 1.31〜4.11）をあける
  const oz0 = C.towerZ - 1.4, oz1 = C.towerZ + 1.4;
  addStatic('wall', 0.1, 1.2, (oz0 - C.laneZ1) / 2, W + 0.1, 1.2, (oz0 + C.laneZ1) / 2);
  addStatic('wall', 0.1, 1.2, (C.stageEdge - oz1) / 2, W + 0.1, 1.2, (C.stageEdge + oz1) / 2);
  // 搬入口の奥（アルコーブ）
  // 箱を持ち上げたまま出し入れできるよう、アルコーブは背が高い
  addStatic('wall', 1.4, 2.15, 0.1, 6.9, 2.15, oz0 - 0.1);
  addStatic('wall', 1.4, 2.15, 0.1, 6.9, 2.15, oz1 + 0.1);
  addStatic('wall', 0.1, 2.25, 1.5, 8.3, 2.25, C.towerZ);
  addStatic('wall', 1.5, 0.1, 1.5, 6.9, 4.4, C.towerZ); // 天井

  // ピン
  const pins = [];
  C.pinRows.forEach((y, i) => {
    const xs = i % 2 === 0 ? [-1, 0, 1].map((k) => k * C.pinPitch) : [-1.5, -0.5, 0.5, 1.5].map((k) => k * C.pinPitch);
    for (const x of xs) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, C.laneC));
      const col = world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.97, C.pinR).setRotation(rotX90).setRestitution(0.55).setFriction(0.1), body);
      info.set(col.handle, 'pin');
      pins.push({ x, y });
    }
  });
  sim.pins = pins;

  // バー（ピボットから吊られた2本）
  const bars = [-1, 1].map((s) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(s * C.barOff, C.pivotY - C.barLen / 2, C.laneC));
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.12, C.barLen / 2, 0.95).setRestitution(0.35).setFriction(0.1), body);
    info.set(col.handle, 'bar');
    return { body, s };
  });

  // プッシャー
  const pusher = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, C.pusherTop / 2, 0));
  {
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(W - 0.08, C.pusherTop / 2, 3.0).setFriction(0.1).setRestitution(0.1)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), pusher);
    info.set(col.handle, 'pusher');
  }

  // タワー用のドアとプレート
  const door = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(W + 0.1, 1.2, C.towerZ));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 1.2, 1.4).setFriction(0.1), door);
  // タワーを入れて運ぶ箱（上下が開いた4面の枠）。原点は箱の底面中央。
  const tbox = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(C.boxRest, 0.01, C.towerZ));
  {
    const o = C.boxIn + C.boxT, hy = C.boxH / 2, hl = C.boxIn + C.boxT * 2;
    for (const [hx, hz, x, z] of [[C.boxT, hl, o, 0], [C.boxT, hl, -o, 0], [hl, C.boxT, 0, o], [hl, C.boxT, 0, -o]]) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, hy, z).setFriction(0.02).setRestitution(0), tbox);
    }
  }

  // ---------- コイン / ボール ----------
  let nextId = 1;
  function makeCoin(x, y, z, { flat = false, locked = false, rot = null } = {}) {
    const q = rot || (flat ? { x: 0, y: 0, z: 0, w: 1 } : rotX90);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q)
        .setLinearDamping(0.02).setAngularDamping(0.15).setCanSleep(true));
    const col = world.createCollider(
      RAPIER.ColliderDesc.cylinder(C.coinHH, C.coinR).setRestitution(0.3).setFriction(0.3).setDensity(1)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    info.set(col.handle, 'coin');
    const coin = { id: nextId++, body, col, locked: false, pitch: rnd(0.88, 1.15), slow: 0, age: 0, synced: false };
    if (locked) lock(coin);
    sim.coins.push(coin);
    return coin;
  }
  function lock(c) {
    c.locked = true;
    c.body.setEnabledTranslations(true, true, false, true);
    c.body.setEnabledRotations(false, false, true, true);
  }
  function unlock(c) {
    c.locked = false;
    c.body.setEnabledTranslations(true, true, true, true);
    c.body.setEnabledRotations(true, true, true, true);
    // 縁から着地した時にどちらかへ倒れるよう、軽くひねる
    c.body.applyTorqueImpulse({ x: rnd(-0.004, 0.004), y: 0, z: 0 }, true);
  }
  function removeCoin(c) {
    info.delete(c.col.handle);
    world.removeRigidBody(c.body);
    const i = sim.coins.indexOf(c);
    if (i >= 0) sim.coins.splice(i, 1);
  }
  function makeBall(big, x, y) {
    const r = big ? C.ballBig : C.ballSmall;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, C.laneC).setLinearDamping(0.05).setAngularDamping(0.3));
    const col = world.createCollider(
      RAPIER.ColliderDesc.ball(r).setRestitution(0.5).setFriction(0.3).setDensity(big ? 2.2 : 1.6)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    info.set(col.handle, 'ball');
    const ball = { id: nextId++, big, r, body, col, age: 0, slow: 0 };
    sim.balls.push(ball);
    return ball;
  }
  function removeBall(b) {
    info.delete(b.col.handle);
    world.removeRigidBody(b.body);
    sim.balls.splice(sim.balls.indexOf(b), 1);
  }

  // ---------- 公開操作 ----------
  sim.canDrop = () => {
    if (sim.dispenseCooldown > 0) return false;
    // 吐き出し位置にコインが残っていたらダブり不可
    for (const c of sim.coins) {
      if (!c.locked) continue;
      const p = c.body.translation();
      if (p.y > C.slotY - 1.05 && Math.abs(p.x - C.slotX) < 1.1) return false;
    }
    return true;
  };
  sim.dropCoin = () => {
    if (!sim.canDrop()) return false;
    if (!isFree(C.slotX, C.slotY, coinProbe)) return false;
    const c = makeCoin(C.slotX + rnd(-0.03, 0.03), C.slotY, C.laneC, { locked: true });
    c.body.setLinvel({ x: 0, y: -1.5, z: 0 }, true);
    sim.dispenseCooldown = 0.12;
    sim.stats.dropped++;
    hooks.dispense?.();
    return true;
  };
  // ボーナスコイン: ランダムな位置から、間隔を置いて落とす
  sim.queueBonus = (n, interval = 0.11) => { sim.bonusQueue.push(...Array(n).fill(interval)); };
  // 出現位置が空いているか（バー・ピン・他のコインやボールと重なると、押し出されて弾け飛ぶ）。
  // 1ステップで動く分を見込んで、ひと回り大きい形で調べる。
  const coinProbe = new RAPIER.Cylinder(C.coinHH + 0.12, C.coinR + 0.15);
  const isFree = (x, y, shape, rot = rotX90) =>
    !world.intersectionWithShape({ x, y, z: C.laneC }, rot, shape);
  function spawnBonusCoin() {
    for (let i = 0; i < 16; i++) {
      const x = rnd(-4.3, 4.3), y = 8.2 + rnd(0, 0.6);
      if (!isFree(x, y, coinProbe)) continue;
      const c = makeCoin(x, y, C.laneC, { locked: true });
      c.body.setLinvel({ x: rnd(-1.2, 1.2), y: -2, z: 0 }, true);
      c.body.setAngvel({ x: 0, y: 0, z: rnd(-4, 4) }, true);
      hooks.bonusCoin?.(x, y);
      return true;
    }
    return false; // 空きがなければ次のステップで出し直す
  }
  sim.spawnBall = (big) => {
    const probe = new RAPIER.Ball((big ? C.ballBig : C.ballSmall) + 0.15);
    for (let i = 0; i < 12; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side * rnd(1.9, 4.0);
      if (!isFree(x, 9.0, probe, { x: 0, y: 0, z: 0, w: 1 })) continue;
      const b = makeBall(big, x, 9.0);
      b.body.setLinvel({ x: -side * 1.0, y: -1, z: 0 }, true);
      hooks.ballSpawn?.(b);
      return b;
    }
    return null; // 空きがなければ呼び出し側が少し待って出し直す
  };

  // 盤面ではなくステージに初期コインを敷く
  // 初期コイン: ランダムな位置・向き・傾きで何回かに分けてばらまき、物理で落ち着かせる。
  // ところどころに小さな山ができるよう、一部は塊の中心の近くに寄せる。
  // 落ち着く間に前縁から落ちたコインは払い出しに数えない。
  sim.fillStage = (n, settleSec = 2.5) => {
    const saved = hooks.payout;
    hooks.payout = null;
    const heaps = Array.from({ length: 4 }, () => ({ x: rnd(-3.5, 3.5), z: rnd(1.8, 6.0) }));
    const batch = 16;
    for (let k = 0; k < n; k += batch) {
      for (let i = 0; i < batch && k + i < n; i++) {
        let x, z;
        if (Math.random() < 0.35) {
          const h = heaps[(Math.random() * heaps.length) | 0];
          x = h.x + rnd(-0.9, 0.9); z = h.z + rnd(-0.9, 0.9);
        } else {
          x = rnd(-4.5, 4.5); z = rnd(1.0, C.stageEdge - 0.4);
        }
        x = Math.max(-4.55, Math.min(4.55, x));
        z = Math.max(0.95, Math.min(C.stageEdge - 0.45, z));
        // ランダムな軸まわりに少し傾ける
        const ax = rnd(-1, 1), az = rnd(-1, 1), al = Math.hypot(ax, az) || 1, ang = rnd(0, 0.45);
        const yaw = rnd(0, Math.PI);
        const sa = Math.sin(ang / 2), sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
        const qa = { x: (ax / al) * sa, y: 0, z: (az / al) * sa, w: Math.cos(ang / 2) };
        // qa * qyaw
        const rot = { x: qa.x * cy + qa.z * sy, y: qa.w * sy, z: qa.z * cy - qa.x * sy, w: qa.w * cy };
        const c = makeCoin(x, 0.6 + i * 0.32, z, { rot });
        c.body.setAngvel({ x: rnd(-2, 2), y: rnd(-3, 3), z: rnd(-2, 2) }, true);
      }
      for (let s = 0; s < 36; s++) step();
    }
    for (let s = 0; s < settleSec / C.DT; s++) step();
    hooks.payout = saved;
    sim.stats.payouts = 0;
    sim.impacts.length = 0;
  };

  // ---------- タワー ----------
  // 右のアルコーブでコインを積み上げ、ドアを開けてプレートで押し出し、
  // プッシャーが届かないギリギリの位置に据える。
  sim.startTower = () => {
    if (sim.tower) return false;
    const xt = rnd(-1.2, 3.0);
    sim.tower = { phase: 'stack', t: 0, layer: 0, xt, coins: [] };
    hooks.tower?.('start', sim.tower);
    return true;
  };
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  function updateTower(dt) {
    const T = sim.tower;
    if (!T) return;
    T.t += dt;
    if (T.phase === 'stack') {
      // 0.06 秒ごとに1段ずつ積む
      const want = Math.min(C.towerLayers, Math.floor((T.t - 0.9) / 0.06) + 1);
      while (T.layer < want) {
        const y = C.coinHH + 0.004 + T.layer * (C.coinHH * 2 + 0.006);
        for (const dx of [-0.51, 0.51]) for (const dz of [-0.51, 0.51]) {
          const c = makeCoin(C.boxRest + dx, y, C.towerZ + dz, { flat: true });
          c.tower = true;
          T.coins.push(c);
        }
        T.layer++;
        hooks.towerLayer?.(T.layer);
      }
      if (T.layer >= C.towerLayers && T.t > 0.9 + C.towerLayers * 0.06 + 0.9) { T.phase = 'open'; T.t = 0; hooks.tower?.('open', T); }
    } else if (T.phase === 'open') {
      if (!T.cleared) {
        // 通り道のコインは回収（そのまま払い出し扱い）して、タワーが崩れないようにする
        T.cleared = true;
        for (const c of sim.coins.slice()) {
          if (c.tower) continue;
          const p = c.body.translation();
          if (p.x > T.xt - 1.5 && p.x < 8.1 && Math.abs(p.z - C.towerZ) < 1.6 && p.y < 3) {
            sim.stats.payouts++;
            hooks.payout?.(c, p, true);
            removeCoin(c);
          }
        }
      }
      sim.doorY = C.doorClosed + (C.doorOpen - C.doorClosed) * ease(Math.min(1, T.t / 0.8));
      if (T.t > 0.9) { T.phase = 'push'; T.t = 0; hooks.tower?.('push', T); }
    } else if (T.phase === 'push') {
      // 箱ごとゆっくり押し出す
      const D = 6.0;
      sim.boxX = C.boxRest + (T.xt - C.boxRest) * ease(Math.min(1, T.t / D));
      if (T.t > D + 0.5) { T.phase = 'lift'; T.t = 0; hooks.tower?.('lift', T); }
    } else if (T.phase === 'lift') {
      // 箱だけ真上に抜いて、タワーを残す
      sim.boxY = 0.01 + C.boxLift * ease(Math.min(1, T.t / 1.6));
      if (T.t > 1.8) { T.phase = 'retract'; T.t = 0; hooks.tower?.('placed', T); }
    } else if (T.phase === 'retract') {
      sim.boxX = T.xt + (C.boxRest - T.xt) * ease(Math.min(1, T.t / 3.0));
      if (T.t > 3.1) { T.phase = 'lower'; T.t = 0; }
    } else if (T.phase === 'lower') {
      sim.boxY = 0.01 + C.boxLift * (1 - ease(Math.min(1, T.t / 1.0)));
      if (T.t > 1.1) { T.phase = 'close'; T.t = 0; hooks.tower?.('close', T); }
    } else if (T.phase === 'close') {
      sim.doorY = C.doorOpen + (C.doorClosed - C.doorOpen) * ease(Math.min(1, T.t / 0.8));
      if (T.t > 0.9) { sim.tower = null; hooks.tower?.('end'); }
    }
    door.setNextKinematicTranslation({ x: W + 0.1, y: sim.doorY, z: C.towerZ });
    tbox.setNextKinematicTranslation({ x: sim.boxX, y: sim.boxY, z: C.towerZ });
  }

  // ---------- 1ステップ ----------
  function step() {
    const dt = C.DT;
    sim.t += dt;
    sim.dispenseCooldown = Math.max(0, sim.dispenseCooldown - dt);

    // プッシャー
    const pz = C.pusherC + C.pusherA * Math.sin((sim.t / C.pusherT) * Math.PI * 2);
    sim.pusherZ = pz;
    pusher.setNextKinematicTranslation({ x: 0, y: C.pusherTop / 2, z: pz - 3.0 });
    // バー
    const th = C.barSwing * Math.sin((sim.t / C.barPeriod) * Math.PI * 2);
    sim.barAngle = th;
    const cs = Math.cos(th), sn = Math.sin(th);
    const q = { x: 0, y: 0, z: Math.sin(th / 2), w: Math.cos(th / 2) };
    for (const b of bars) {
      const lx = b.s * C.barOff, ly = -C.barLen / 2;
      b.body.setNextKinematicTranslation({ x: lx * cs - ly * sn, y: C.pivotY + lx * sn + ly * cs, z: C.laneC });
      b.body.setNextKinematicRotation(q);
    }
    updateTower(dt);

    // ボーナスコイン投入
    if (sim.bonusQueue.length) {
      sim.bonusTimer -= dt;
      if (sim.bonusTimer <= 0) {
        if (spawnBonusCoin()) sim.bonusTimer = sim.bonusQueue.shift();
        else sim.bonusTimer = 0.03;
      }
    }

    world.step(eq);

    // 衝突音
    let n = 0;
    eq.drainCollisionEvents((h1, h2, started) => {
      if (!started || n > 10) return;
      const k1 = info.get(h1), k2 = info.get(h2);
      if (!k1 || !k2) return;
      const c1 = world.getCollider(h1), c2 = world.getCollider(h2);
      const b1 = c1.parent(), b2 = c2.parent();
      const v1 = b1.isFixed() ? null : b1.linvel(), v2 = b2.isFixed() ? null : b2.linvel();
      let sp;
      if (v1 && v2) sp = Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z);
      else { const v = v1 || v2; sp = v ? Math.hypot(v.x, v.y, v.z) : 0; }
      if (k1 === 'pusher' || k2 === 'pusher') sp = Math.max(sp, 0.9 * Math.abs(Math.cos((sim.t / C.pusherT) * Math.PI * 2)));
      if (sp < 1.2) return;
      const p = (v1 ? b1 : b2).translation();
      n++;
      sim.impacts.push({ a: k1, b: k2, v: sp, x: p.x, y: p.y, z: p.z, big: (b1.mass() > 3 || b2.mass() > 3) });
    });

    // コイン後処理
    for (let i = sim.coins.length - 1; i >= 0; i--) {
      const c = sim.coins[i];
      c.age += dt;
      const p = c.body.translation();
      if (c.locked && (p.y < 1.35 || c.age > 15)) unlock(c);
      // 盤面で引っかかった時のゆすり
      if (c.locked) {
        const v = c.body.linvel();
        if (Math.hypot(v.x, v.y) < 0.15) c.slow += dt; else c.slow = 0;
        if (c.slow > 0.9) {
          c.slow = 0;
          c.body.applyImpulse({ x: (p.x > 0 ? -1 : 1) * rnd(0.08, 0.16), y: 0.06, z: 0 }, true);
        }
      }
      if (p.y < -1.3 && p.z > C.stageEdge) {
        sim.stats.payouts++;
        hooks.payout?.(c, p);
        removeCoin(c);
      } else if (p.y < -6 || Math.abs(p.x) > 12 || p.z < -6 || p.z > 14) {
        removeCoin(c);
      }
    }
    // ボール後処理
    for (let i = sim.balls.length - 1; i >= 0; i--) {
      const b = sim.balls[i];
      b.age += dt;
      const p = b.body.translation();
      const inLane = p.y > 1.4 && p.z < C.laneZ1;
      if (inLane) {
        const v = b.body.linvel();
        if (Math.hypot(v.x, v.y) < 0.25) b.slow += dt; else b.slow = 0;
        if (b.slow > 0.6) {
          b.slow = 0;
          const m = b.body.mass();
          b.body.applyImpulse({ x: (Math.random() < 0.5 ? -1 : 1) * rnd(1.5, 3) * m, y: rnd(2.5, 4) * m, z: 0 }, true);
        }
      }
      // ステージ上では緩い前傾斜があるように転がす（パイルに埋もれて動かないのを防ぐ）
      if (p.z > C.laneZ1 + 0.3 && p.y < 1.6 && p.y > 0) {
        b.body.applyImpulse({ x: 0, y: 0, z: b.body.mass() * C.ballRoll * dt }, true);
      }
      if ((p.y < -1.3 && p.z > C.stageEdge - 0.5) || b.age > 90 || p.y < -6) {
        hooks.ballOut?.(b, p);
        removeBall(b);
      }
    }
  }

  sim.advance = (dtReal) => {
    sim.acc = Math.min(sim.acc + dtReal, 0.05);
    let k = 0;
    while (sim.acc >= C.DT && k < 6) { step(); sim.acc -= C.DT; k++; }
  };
  sim.step = step;
  sim.removeCoin = removeCoin;
  sim.PUSHER_MAX = PUSHER_MAX;
  return sim;
}
