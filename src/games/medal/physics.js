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
  // コインタワー: 中心は空洞で、周囲6列をらせん状にねじって積む。テーブル下の昇降口からせり上がる。
  towerRigid: false,                     // true: 立っている間は1つの剛体 / false: 1枚ずつ物理で積む
  towerX: 0, towerZ: 3.3,                // 昇降口の位置（プッシャーが届かないギリギリ）
  towerLayers: 24, towerRing: 1.02, towerTwist: 0.07, towerR: 1.52,
  hatchHalf: 1.65,                       // 昇降口（正方形）の半幅
  towerBreakTilt: 0.93,                  // 剛体の時: 上向きベクトルの y がこれ未満になったら崩れる（約22°）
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

// ステージ床を、昇降口の穴を避けて4枚に分けたもの [x0, x1, z0, z1]（物理と描画で共用）
export function floorPieces() {
  const W = C.halfW + 0.2, h = C.hatchHalf, tx = C.towerX, tz = C.towerZ, z0 = C.stageBack - 0.2, z1 = C.stageEdge;
  return [[-W, W, z0, tz - h], [-W, W, tz + h, z1], [-W, tx - h, tz - h, tz + h], [tx + h, W, tz - h, tz + h]];
}
export const towerShaftDepth = () => C.towerLayers * (C.coinHH * 2 + 0.004) + 0.4;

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
    pusherZ: C.pusherC, barAngle: 0,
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
  // ステージ床（昇降口の穴をあけて4枚）
  for (const [x0, x1, z0, z1] of floorPieces()) {
    addStatic('floor', (x1 - x0) / 2, 0.25, (z1 - z0) / 2, (x0 + x1) / 2, -0.25, (z0 + z1) / 2, { friction: 0.6, rest: 0.1 });
  }
  // 昇降口の縦穴
  {
    const h = C.hatchHalf, d = towerShaftDepth() + 0.6, tx = C.towerX, tz = C.towerZ;
    for (const sx of [-1, 1]) addStatic('wall', 0.1, d / 2, h, tx + sx * (h + 0.1), -d / 2, tz);
    for (const sz of [-1, 1]) addStatic('wall', h + 0.2, d / 2, 0.1, tx, -d / 2, tz + sz * (h + 0.1));
    addStatic('wall', h, 0.1, h, tx, -d - 0.1, tz);
  }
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
  addStatic('wall', 0.1, 1.2, stageLen / 2, W + 0.1, 1.2, C.laneZ1 + stageLen / 2);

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

  // 昇降口: エレベーター台と、穴をふさぐ左右2枚のハッチ（閉じると床と面一、開くと床下に引っ込む）
  const h = C.hatchHalf;
  const elevator = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(C.towerX, -0.1, C.towerZ));
  info.set(world.createCollider(RAPIER.ColliderDesc.cuboid(h - 0.02, 0.1, h - 0.02).setFriction(0.6).setRestitution(0.1), elevator).handle, 'floor');
  const hatches = [-1, 1].map((sx) => {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(C.towerX + sx * h * 1.55, -0.1, C.towerZ));
    info.set(world.createCollider(RAPIER.ColliderDesc.cuboid(h / 2 - 0.01, 0.1, h - 0.02).setFriction(0.35).setRestitution(0.1), b).handle, 'floor');
    return { b, sx };
  });
  // sim.elevY: エレベーター台の上面の高さ / sim.hatchOpen: 1 で床下に引っ込み、0 で穴をふさぐ（タワーの節で初期化）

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
      // テーブルの上空のランダムな位置から落とす
      for (let i = 0; i < 16; i++) {
        const x = rnd(-3.8, 3.8), z = rnd(1.5, 6.0), y = 8.5;
        if (!isFree(x, y, probe, { x: 0, y: 0, z: 0, w: 1 }, z)) continue;
        const b = makeBall(true, x, y);
        b.body.setTranslation({ x, y, z }, true);
        b.body.setLinvel({ x: rnd(-1, 1), y: -2, z: rnd(-0.5, 0.5) }, true);
        b.body.setAngvel({ x: rnd(-3, 3), y: rnd(-3, 3), z: rnd(-3, 3) }, true);
        hooks.ballSpawn?.(b);
        return b;
      }
      return null;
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
  // 普段からテーブル下のエレベーター台にタワーを積んで待機させておき（ハッチは閉じて床と面一）、
  // 出す時はハッチを開けてせり上げる。上がりきったら、台の上面と同じ高さにハッチを瞬時に差し込んで床にし、
  // 空になった台だけを下ろして次のタワーを床下で積み直す。コインは1枚も消さない。
  const TL = towerLayout();
  sim.towerLayout = TL;
  const readyY = -0.28 - TL.H;     // 待機中の台の高さ（タワーの頂上がハッチのすぐ下）
  sim.rigidTowers = [];             // 剛体モードで立っているタワー
  const rot0 = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  function makeRigidTower(T) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(C.towerX, sim.elevY + TL.H / 2 + 0.002, C.towerZ)
        .setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(true));
    const vol = Math.PI * C.towerR * C.towerR * TL.H;
    const mass = TL.coins.length * Math.PI * C.coinR * C.coinR * C.coinHH * 2;
    const col = world.createCollider(
      RAPIER.ColliderDesc.cylinder(TL.H / 2, C.towerR).setDensity(mass / vol).setFriction(0.5).setRestitution(0.05)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    info.set(col.handle, 'tower');
    T.body = body; T.col = col;
  }
  // 剛体を使わない時: 1段ずつ実際のコインを置いていく
  function placeTowerLayer(i) {
    for (const c of TL.coins) {
      if (c.layer !== i) continue;
      const coin = makeCoin(C.towerX + c.x, sim.elevY + c.y + TL.H / 2 + 0.002, C.towerZ + c.z, { rot: rot0(c.yaw) });
      coin.tower = true;
    }
  }
  function breakTower(RT) {
    const t = RT.body.translation(), q = RT.body.rotation(), v = RT.body.linvel(), w = RT.body.angvel();
    info.delete(RT.col.handle);
    world.removeRigidBody(RT.body);
    sim.rigidTowers.splice(sim.rigidTowers.indexOf(RT), 1);
    for (const c of TL.coins) {
      const r = qrot(q, c);
      const coin = makeCoin(t.x + r.x, t.y + r.y, t.z + r.z, { rot: qmul(q, rot0(c.yaw)) });
      coin.body.setLinvel({ x: v.x + w.y * r.z - w.z * r.y, y: v.y + w.z * r.x - w.x * r.z, z: v.z + w.x * r.y - w.y * r.x }, true);
      coin.body.setAngvel(w, true);
    }
    hooks.tower?.('break', { x: t.x, y: t.y, z: t.z });
  }
  // 待機中のタワーを床下に作る（最初は一気に、2回目以降は台が下りてから1段ずつ）
  sim.elevY = readyY;
  sim.hatchOpen = 0;
  elevator.setTranslation({ x: C.towerX, y: readyY - 0.1, z: C.towerZ }, true);
  let hatchSnap = true;
  sim.tower = { phase: 'stack', t: 0, layer: 0, body: null, rigid: C.towerRigid };
  if (sim.tower.rigid) makeRigidTower(sim.tower);
  else for (let i = 0; i < C.towerLayers; i++) placeTowerLayer(i);
  sim.tower.layer = C.towerLayers;
  sim.tower.phase = 'ready';

  sim.towerReady = () => sim.tower.phase === 'ready';
  sim.startTower = () => {
    const T = sim.tower;
    if (T.phase !== 'ready') return false;
    T.phase = 'open'; T.t = 0;
    hooks.tower?.('open', T);
    return true;
  };
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  function updateTower(dt) {
    const T = sim.tower;
    T.t += dt;
    if (T.phase === 'open') {
      sim.hatchOpen = ease(Math.min(1, T.t / 0.9));
      if (T.t > 1.0) { T.phase = 'rise'; T.t = 0; hooks.tower?.('rise', T); }
    } else if (T.phase === 'rise') {
      // ゆっくりせり上げる
      const D = 4.5;
      sim.elevY = readyY * (1 - ease(Math.min(1, T.t / D)));
      if (T.t > D + 0.3) {
        sim.elevY = 0;
        hooks.tower?.('placed', T);
        if (T.rigid) { sim.rigidTowers.push({ body: T.body, col: T.col }); T.body = null; }
        // 台の上面と同じ高さにハッチを差し込んで床にする（上のコインはそのままハッチに乗る）
        sim.hatchOpen = 0; hatchSnap = true;
        T.phase = 'lower'; T.t = 0; T.layer = 0;
        hooks.tower?.('end');
      }
    } else if (T.phase === 'lower') {
      sim.elevY = readyY * ease(Math.min(1, T.t / 1.5));
      if (T.t > 1.6) { T.phase = 'stack'; T.t = 0; if (T.rigid) makeRigidTower(T); }
    } else if (T.phase === 'stack') {
      // 床下で次のタワーを積む（見えないので音は出さない）
      const want = Math.min(C.towerLayers, Math.floor(T.t / 0.06) + 1);
      while (T.layer < want) { if (!T.rigid) placeTowerLayer(T.layer); T.layer++; }
      if (T.layer >= C.towerLayers && T.t > C.towerLayers * 0.06 + 0.5) { T.phase = 'ready'; T.t = 0; }
    }
    for (const RT of sim.rigidTowers.slice()) {
      const q = RT.body.rotation(), p = RT.body.translation();
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      if (upY < C.towerBreakTilt || p.y < TL.H / 2 - 0.5) breakTower(RT);
    }
    elevator.setNextKinematicTranslation({ x: C.towerX, y: sim.elevY - 0.1, z: C.towerZ });
    for (const { b, sx } of hatches) {
      const pos = { x: C.towerX + sx * (h / 2 + sim.hatchOpen * h * 1.05), y: -0.1, z: C.towerZ };
      if (hatchSnap) b.setTranslation(pos, true);
      b.setNextKinematicTranslation(pos);
    }
    hatchSnap = false;
  }
  sim.towerBusy = () => sim.tower.phase === 'open' || sim.tower.phase === 'rise';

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
