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
  pusherC: 0.6, pusherA: 0.9, pusherT: 4.0,   // 前面 z = C + A*sin(...)。引っ込んでも奥の壁からコイン1枚分残る

  slotX: 0, slotY: 10.35,          // コイン吐き出し位置
  pivotY: 10.5, barOff: 0.8, barLen: 2.2, barSwing: 0.5, barPeriod: 2.7,

  pinRows: [7.0, 5.9, 4.8, 3.7, 2.6],
  pinPitch: 2.1,
  pinR: 0.12,

  coinR: 0.5, coinHH: 0.065,
  ballSmall: 0.55, ballBig: 0.8,

  ballRoll: 7, ballRollBig: 4.5,
  rampZ0: 6.2, rampH: 0.14,   // 前縁手前の上り坂（z0 から前縁まで高さ rampH まで上がる）
  // コインタワー: 中心は空洞で、周囲6列をらせん状にねじって積む。
  towerRigid: false,                     // true: 立っている間は1つの剛体 / false: 1枚ずつ物理で積む
  towerZ: 3.3, towerLayers: 24, towerRing: 1.02, towerTwist: 0.07, towerR: 1.52,
  towerRest: 6.95,                       // アルコーブ内でのタワー中心 x
  cradleH: 1.0, cradleIn: 1.58, cradleT: 0.05,  // 押し出し用のコの字
  openHalf: 1.85,                        // 右壁の搬入口の半幅（z）
  alcoveBack: 8.9,
  doorClosed: 1.2, doorOpen: -1.45,
  towerBreakTilt: 0.93,                  // 上向きベクトルの y がこれ未満になったら崩れる（約22°）
  // BIG ボールは左の壁の外のスロープからテーブルへ転がり込む
  gateZ: 2.0, gateHalf: 1.0, chuteLen: 3.0, chuteH: 1.4,
};
const PUSHER_MAX = C.pusherC + C.pusherA;

// タワーを構成するコインの、タワー中心から見た位置（物理と描画で共用）
export function towerLayout() {
  const pitch = C.coinHH * 2 + 0.004, H = C.towerLayers * pitch, coins = [];
  for (let i = 0; i < C.towerLayers; i++) {
    const y = -H / 2 + pitch / 2 + i * pitch, tw = i * C.towerTwist;
    for (let j = 0; j < 6; j++) {
      const a = tw + (j * Math.PI) / 3;
      coins.push({ x: Math.cos(a) * C.towerRing, y, z: Math.sin(a) * C.towerRing, yaw: tw, layer: i });
    }
  }
  return { coins, H };
}

// 左のスロープ（BIG ボールの入口）の姿勢
export function chutePose() {
  const a = Math.atan2(C.chuteH, C.chuteLen), hy = 0.1;
  const xm = -C.halfW - C.chuteLen / 2, ym = C.chuteH / 2;
  return { a, hx: C.chuteLen / Math.cos(a) / 2, hy, x: xm - hy * Math.sin(a), y: ym - hy * Math.cos(a), q: { x: 0, y: 0, z: Math.sin(-a / 2), w: Math.cos(-a / 2) } };
}

// クォータニオンでベクトルを回す
function qrot(q, v) {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z, iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z;
  return { x: ix * w + iw * -x + iy * -z - iz * -y, y: iy * w + iw * -y + iz * -x - ix * -z, z: iz * w + iw * -z + ix * -y - iy * -x };
}
function qmul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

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
    pusherZ: C.pusherC, barAngle: 0, doorY: 1.2, cradleX: C.towerRest, gateY: 1.2, gate: null,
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
  addStatic('floor', (C.alcoveBack + W) / 2, 0.25, 4.5, (C.alcoveBack - W) / 2, -0.25, 3.0, { friction: 0.6, rest: 0.1 });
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
  // 左壁は BIG ボールの入口をあける
  const gz0 = C.gateZ - C.gateHalf, gz1 = C.gateZ + C.gateHalf;
  addStatic('wall', 0.1, 1.2, (gz0 - C.laneZ1) / 2, -W - 0.1, 1.2, (gz0 + C.laneZ1) / 2);
  addStatic('wall', 0.1, 1.2, (C.stageEdge - gz1) / 2, -W - 0.1, 1.2, (C.stageEdge + gz1) / 2);
  {
    // 入口の外のスロープと両脇のレール
    const r = chutePose();
    const mk = (hy, hz, dz, lift) => {
      const nx = Math.sin(r.a) * lift, ny = Math.cos(r.a) * lift;
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(r.x + nx, r.y + ny, C.gateZ + dz).setRotation(r.q));
      const c = world.createCollider(RAPIER.ColliderDesc.cuboid(r.hx, hy, hz).setFriction(0.3).setRestitution(0.2), b);
      info.set(c.handle, 'wall');
    };
    mk(r.hy, C.gateHalf + 0.15, 0, 0);
    for (const s of [-1, 1]) mk(0.4, 0.06, s * (C.gateHalf + 0.06), 0.4);
  }
  // 右壁はタワー搬入口をあける
  const oz0 = C.towerZ - C.openHalf, oz1 = C.towerZ + C.openHalf;
  addStatic('wall', 0.1, 1.2, (oz0 - C.laneZ1) / 2, W + 0.1, 1.2, (oz0 + C.laneZ1) / 2);
  addStatic('wall', 0.1, 1.2, (C.stageEdge - oz1) / 2, W + 0.1, 1.2, (C.stageEdge + oz1) / 2);
  // 搬入口の奥（アルコーブ）
  // 背の高いタワーを積むので、アルコーブも高い
  const ax0 = W + 0.2, axc = (ax0 + C.alcoveBack) / 2, ahx = (C.alcoveBack - ax0) / 2;
  addStatic('wall', ahx, 2.8, 0.1, axc, 2.8, oz0 - 0.1);
  addStatic('wall', ahx, 2.8, 0.1, axc, 2.8, oz1 + 0.1);
  addStatic('wall', 0.1, 2.8, C.openHalf + 0.2, C.alcoveBack + 0.1, 2.8, C.towerZ);
  addStatic('wall', ahx, 0.1, C.openHalf + 0.2, axc, 5.7, C.towerZ); // 天井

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
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 1.2, C.openHalf).setFriction(0.1), door);
  // タワーを押し出すコの字（右の背板＋前後の腕）。原点はタワー中心の真下。
  const cradle = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(C.towerRest, 0, C.towerZ));
  {
    const hy = C.cradleH / 2, o = C.cradleIn + C.cradleT, armL = 1.0;
    const parts = [[C.cradleT, o + C.cradleT, o, 0], [armL, C.cradleT, o - armL, o], [armL, C.cradleT, o - armL, -o]];
    for (const [hx, hz, x, z] of parts) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, hy + 0.01, z).setFriction(0.02).setRestitution(0), cradle);
    }
  }

  // 左の入口の扉（BIG ボールが来る時だけ床下に沈む）
  const gateDoor = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-W - 0.1, 1.2, C.gateZ));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 1.2, C.gateHalf).setFriction(0.1), gateDoor);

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
  const isFree = (x, y, shape, rot = rotX90, z = C.laneC, flags = undefined) =>
    !world.intersectionWithShape({ x, y, z }, rot, shape, flags);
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
    if (big) {
      // 左の入口の扉を開けてから、壁の外のスロープに置いて転がり込ませる
      if (sim.gate) return null;
      sim.gate = { t: 0, ball: null };
      return true;
    }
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
  // 右のアルコーブでコインタワーを積み上げ、扉を開けてコの字でゆっくり押し出し、
  // プッシャーが届かないギリギリの位置に据える。立っている間は1つの剛体なので揺れて崩れない。
  // 押されて大きく傾く（台から落ちかける）と、その瞬間に全部のコインへバラける。
  const TL = towerLayout();
  sim.towerLayout = TL;
  sim.startTower = () => {
    if (sim.tower) return false;
    const xt = rnd(-2.0, 2.5);
    const T = { phase: 'stack', t: 0, layer: 0, xt, body: null, rigid: C.towerRigid };
    if (T.rigid) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(C.towerRest, TL.H / 2 + 0.002, C.towerZ)
          .setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(true));
      const vol = Math.PI * C.towerR * C.towerR * TL.H;
      const mass = TL.coins.length * Math.PI * C.coinR * C.coinR * C.coinHH * 2;
      const col = world.createCollider(
        RAPIER.ColliderDesc.cylinder(TL.H / 2, C.towerR).setDensity(mass / vol).setFriction(0.5).setRestitution(0.05)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
      info.set(col.handle, 'tower');
      T.body = body; T.col = col;
    }
    sim.tower = T;
    hooks.tower?.('start', sim.tower);
    return true;
  };
  // 剛体を使わない時: 1段ずつ実際のコインを置いていく
  function placeTowerLayer(i) {
    for (const c of TL.coins) {
      if (c.layer !== i) continue;
      const rot = { x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) };
      const coin = makeCoin(C.towerRest + c.x, c.y + TL.H / 2, C.towerZ + c.z, { rot });
      coin.tower = true;
    }
  }
  function breakTower() {
    const T = sim.tower;
    const t = T.body.translation(), q = T.body.rotation(), v = T.body.linvel(), w = T.body.angvel();
    info.delete(T.col.handle);
    world.removeRigidBody(T.body);
    sim.tower = null;
    for (const c of TL.coins) {
      const r = qrot(q, c);
      const yaw = { x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) };
      const coin = makeCoin(t.x + r.x, t.y + r.y, t.z + r.z, { rot: qmul(q, yaw) });
      coin.body.setLinvel({ x: v.x + w.y * r.z - w.z * r.y, y: v.y + w.z * r.x - w.x * r.z, z: v.z + w.x * r.y - w.y * r.x }, true);
      coin.body.setAngvel(w, true);
    }
    hooks.tower?.('break', { x: t.x, y: t.y, z: t.z });
  }
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  function updateTower(dt) {
    const T = sim.tower;
    if (!T) return;
    T.t += dt;
    if (T.phase === 'stack') {
      const want = Math.min(C.towerLayers, Math.floor(T.t / 0.045) + 1);
      while (T.layer < want) {
        if (!T.rigid) placeTowerLayer(T.layer);
        T.layer++;
        hooks.towerLayer?.(T.layer);
      }
      if (T.layer >= C.towerLayers && T.t > C.towerLayers * 0.045 + 0.8) { T.phase = 'open'; T.t = 0; hooks.tower?.('open', T); }
    } else if (T.phase === 'open') {
      sim.doorY = C.doorClosed + (C.doorOpen - C.doorClosed) * ease(Math.min(1, T.t / 0.8));
      if (T.t > 0.9) { T.phase = 'push'; T.t = 0; hooks.tower?.('push', T); }
    } else if (T.phase === 'push') {
      // ゆっくり押し出す
      const D = 8.0;
      sim.cradleX = C.towerRest + (T.xt - C.towerRest) * ease(Math.min(1, T.t / D));
      if (T.t > D + 0.4) { T.phase = 'retract'; T.t = 0; hooks.tower?.('placed', T); }
    } else if (T.phase === 'retract') {
      sim.cradleX = T.xt + (C.towerRest - T.xt) * ease(Math.min(1, T.t / 3.0));
      if (T.t > 3.1) { T.phase = 'close'; T.t = 0; hooks.tower?.('close', T); }
    } else if (T.phase === 'close') {
      sim.doorY = C.doorOpen + (C.doorClosed - C.doorOpen) * ease(Math.min(1, T.t / 0.8));
      if (T.t > 0.9) {
        if (T.rigid) T.phase = 'stand';
        else sim.tower = null; // 1枚ずつのコインなので、置いたら後は普通のコインと同じ
        hooks.tower?.('end');
      }
    }
    if (sim.tower && T.rigid && T.phase !== 'stack' && T.phase !== 'open') {
      const q = T.body.rotation(), p = T.body.translation();
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      if (upY < C.towerBreakTilt || p.y < TL.H / 2 - 0.5) breakTower();
    }
    door.setNextKinematicTranslation({ x: W + 0.1, y: sim.doorY, z: C.towerZ });
    cradle.setNextKinematicTranslation({ x: sim.cradleX, y: 0, z: C.towerZ });
  }
  function spawnBigBall() {
    const probe = new RAPIER.Ball(C.ballBig + 0.15);
    const r = chutePose(), x = -W - C.chuteLen + 0.5, y = (C.chuteLen - 0.5) * Math.tan(r.a) + C.ballBig / Math.cos(r.a) + 0.05;
    if (!isFree(x, y, probe, { x: 0, y: 0, z: 0, w: 1 }, C.gateZ, RAPIER.QueryFilterFlags.EXCLUDE_FIXED)) return null;
    const b = makeBall(true, x, y);
    b.body.setTranslation({ x, y, z: C.gateZ }, true);
    b.body.setLinvel({ x: 1.5, y: 0, z: 0 }, true);
    hooks.ballSpawn?.(b);
    return b;
  }
  function updateGate(dt) {
    const G = sim.gate;
    if (G) {
      G.t += dt;
      if (!G.closing) {
        sim.gateY = Math.max(C.doorOpen, sim.gateY - dt * 5);
        if (!G.ball && G.t > 0.6) G.ball = spawnBigBall();
        // ボールがテーブルに入りきったら閉める
        const p = G.ball && sim.balls.includes(G.ball) ? G.ball.body.translation() : null;
        if ((G.ball && (!p || p.x > -W + C.ballBig + 0.6)) || G.t > 10) G.closing = true;
      } else {
        sim.gateY = Math.min(C.doorClosed, sim.gateY + dt * 4);
        if (sim.gateY >= C.doorClosed) sim.gate = null;
      }
    }
    gateDoor.setNextKinematicTranslation({ x: -W - 0.1, y: sim.gateY, z: C.gateZ });
  }
  sim.towerBusy = () => !!sim.tower && sim.tower.phase !== 'stand';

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
    updateGate(dt);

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
      if (!inLane && p.y > 0 && p.x > -W) {
        // ステージ上で止まり続けたら前へ軽く押す
        const v = b.body.linvel();
        if (Math.hypot(v.x, v.z) < 0.2) b.still = (b.still || 0) + dt; else b.still = 0;
        if (b.still > 4) { b.still = 0; const m = b.body.mass(); b.body.applyImpulse({ x: rnd(-0.5, 0.5) * m, y: 2 * m, z: 2.5 * m }, true); }
      }
      // ステージ上では緩い前傾斜があるように転がす（パイルに埋もれて動かないのを防ぐ）
      if (p.z > C.laneZ1 + 0.3 && p.y < 1.6 && p.y > 0) {
        b.body.applyImpulse({ x: 0, y: 0, z: b.body.mass() * (b.big ? C.ballRollBig : C.ballRoll) * dt }, true);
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
  sim.makeCoin = makeCoin;
  sim.PUSHER_MAX = PUSHER_MAX;
  return sim;
}
