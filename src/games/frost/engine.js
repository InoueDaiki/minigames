// 極寒キャンプ: ゲーム本体（three.js）。UI は FrostCamp.svelte、ここは描画とロジック。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAudio } from './audio.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const DAY_LEN = 150, NIGHT_START = 100, NIGHT_END = 146;
const WORLD_R = 50; // 村の盆地の半径。外側は森の尾根（峠だけ通れる）
const RIDGE_OUT = 64, OUTER_R = 138; // 尾根の外側〜雪原の果て
export const SAVE_KEY = 'frost-camp-v1';
const TYPES = ['wood', 'coal', 'meat', 'iron', 'crystal', 'obsidian', 'gear', 'star'];
const FUEL = { wood: 8, coal: 25 };
export const ICON = { wood: '🪵', coal: '🪨', meat: '🍖', iron: '🔩', crystal: '💎', obsidian: '⚫', gear: '⚙️', star: '🌟' };
// 資源が使われはじめる章（資材置き場や画面に出すかどうか）
export const UNLOCK = { wood: 1, coal: 1, meat: 1, iron: 2, crystal: 3, obsidian: 4, gear: 6, star: 7 };
// 運んだ数を数える資源（クエスト用）
const IN_KEY = { iron: 'ironIn', crystal: 'crystalIn', obsidian: 'obsidianIn', gear: 'gearIn', star: 'starIn' };
const COAL = { x: 26, z: -22 }; // 石炭の岩場（北東）
// 第2章: 尾根の峠と、その先の雪原の名所
const CH2 = 20; // 第2章の最初のクエスト番号
const PASSES = [
  { id: 'pass_n', name: '北の峠', dx: 0, dz: -1 },
  { id: 'pass_w', name: '西の峠', dx: -1, dz: 0 },
  { id: 'pass_se', name: '南東の峠', dx: Math.SQRT1_2, dz: Math.SQRT1_2 },
];
const PASS_W = 6.5; // 峠の道の半幅
// 第3章〜: 雪原の外側の地方。村から見た方角 ang（atan2(z, x) の度）に、裂け目の道と丸い盆地がある
//  D=盆地の中心までの距離, R=盆地の半径, gap=道をひらく建設マスの id
const DEG = Math.PI / 180, GAP_W = 7;
const mkReg = (o) => { const a = o.ang * DEG, ux = Math.cos(a), uz = Math.sin(a); return { D: 172, R: 30, ...o, ux, uz, cx: ux * (o.D || 172), cz: uz * (o.D || 172) }; };
const REGIONS = [
  mkReg({ id: 'coast', ch: 3, ang: 90, D: 175, R: 34, gap: 'glacier', gapName: '氷河の裂け目', gapTitle: '🧊 氷河の裂け目の氷をくだく', gapMsg: '🧊 氷河の裂け目がひらけた！南へ道が続いている', wall: [0xa9d8ec, 0xc6e8f5], fog: 1, map: '#c9d7e6' }),
  mkReg({ id: 'volcano', ch: 4, ang: 0, gap: 'gap_e', gapName: '東の岩の門', gapTitle: '🪨 東の岩の門をくだく', gapMsg: '🪨 岩の門がくずれた！東から暖かい風が吹いてくる', wall: [0x5a524c, 0x6d6560], ground: 0x6b625c, groundK: 0.85, cliff: 'rock', fog: 0.3, map: '#8a7a70' }),
  mkReg({ id: 'forest', ch: 5, ang: -45, gap: 'gap_ne', gapName: '倒木の道', gapTitle: '🌲 北東の凍った倒木をどかす', gapMsg: '🌲 倒木がどいた！北東に白い森が見える', wall: [0x6e4a2e, 0xe6edf7], ground: 0xe4eef6, groundK: 0.5, fog: 1.3, map: '#b8d4c4' }),
  mkReg({ id: 'ruins', ch: 6, ang: -90, gap: 'gap_n', gapName: '雪崩の跡', gapTitle: '⛏️ 北の雪崩の跡を掘りかえす', gapMsg: '⛏️ 雪崩の跡を抜けた！北に古い砦の影が見える', wall: [0xe6edf7, 0x8d96a3], ground: 0xb4bcc6, groundK: 0.35, fog: 0.5, map: '#b4bcc6' }),
  mkReg({ id: 'aurora', ch: 7, ang: -135, gap: 'gap_nw', gapName: '氷壁の道', gapTitle: '🧊 北西の氷壁に道をひらく', gapMsg: '🧊 氷壁に道ができた！北西の高原は空が近い', wall: [0x9fc6e6, 0xd7e6f6], ground: 0xdcd8ee, groundK: 0.45, fog: 0.4, map: '#cfc6ee' }),
  mkReg({ id: 'yeti', ch: 8, ang: 180, gap: 'gap_w', gapName: '雪の壁の道', gapTitle: '🏔️ 西の雪の壁をくずす', gapMsg: '🏔️ 雪の壁がくずれた！西の山から地鳴りが聞こえる', wall: [0xf3f7fd, 0xdfe8f2], ground: 0xf6f9fd, groundK: 0.3, cliff: 'rock', fog: 0.7, map: '#e8eef6' }),
  mkReg({ id: 'city', ch: 9, ang: 135, gap: 'gap_sw', gapName: '凍った川の橋', gapTitle: '🌉 南西の凍った川に橋をかける', gapMsg: '🌉 橋がかかった！南西に凍った都が見える', wall: [0x7a5536, 0x9fc6e6], ground: 0xa9b0ba, groundK: 0.55, fog: 0.6, map: '#a9b0ba' }),
  mkReg({ id: 'tower', ch: 10, ang: 45, gap: 'gap_se', gapName: '氷の門', gapTitle: '❄️ 南東の氷の門をひらく', gapMsg: '❄️ 氷の門がひらいた！氷の塔が空にそびえている', wall: [0x8fc8e6, 0xbfe3f2], ground: 0xc8e4f2, groundK: 0.6, fog: 0.9, map: '#a9d4e8' }),
];
const REG = Object.fromEntries(REGIONS.map((rg) => [rg.id, rg]));
const alongOf = (rg, x, z) => x * rg.ux + z * rg.uz;
const perpOf = (rg, x, z) => z * rg.ux - x * rg.uz;
// 地方の中の位置: f=奥へ, s=横へ（盆地の中心から）
const W = (rg, f, s) => ({ x: rg.cx + rg.ux * f - rg.uz * s, z: rg.cz + rg.uz * f + rg.ux * s });
const fromAxis = (rg, a, p) => ({ x: rg.ux * a - rg.uz * p, z: rg.uz * a + rg.ux * p });
// 歩ける場所: 裂け目の道 + 盆地
const inReg = (rg, x, z, m = 0) => { const a = alongOf(rg, x, z); return (Math.abs(perpOf(rg, x, z)) < GAP_W - m && a > 124 && a < rg.D) || Math.hypot(x - rg.cx, z - rg.cz) < rg.R - m; };
const deepIn = (rg, x, z) => alongOf(rg, x, z) > 134 && Math.abs(perpOf(rg, x, z)) < 60;
const regAt = (x, z) => { for (const rg of REGIONS) if (deepIn(rg, x, z)) return rg; return null; };
function rDist(rg, x, z) {
  const a = alongOf(rg, x, z), dc = Math.hypot(x - rg.cx, z - rg.cz) - rg.R;
  return Math.min(dc, a > 118 && a < rg.D ? Math.abs(perpOf(rg, x, z)) - GAP_W : 1e9);
}
const regDist = (x, z) => { let d = 1e9; for (const rg of REGIONS) d = Math.min(d, rDist(rg, x, z)); return d; };
const AREAS = {
  mine: { name: '北の廃坑', icon: '⛏️', x: 0, z: -102, r: 16, temp: -14, cold: 1.35 },
  lake: { name: '凍った湖', icon: '🧊', x: -100, z: 8, r: 24, temp: -6, cold: 1.1 },
  spring: { name: '雪原の温泉', icon: '♨️', x: 82, z: 80, r: 12, temp: 0, cold: 1 },
  den: { name: '大狼の巣', icon: '🐺', x: -72, z: -80, r: 14, temp: -8, cold: 1.15 },
  // 第3章: 氷河の裂け目の先の凍った海（小さい名所を先に。最後の coast が全体）
  cave: { name: '氷河の洞窟', icon: '💎', x: -22, z: 160, r: 10, temp: -16, cold: 1.8 },
  wreck: { name: '氷の中の難破船', icon: '⚓', x: -17, z: 191, r: 9, temp: -18, cold: 1.9 },
  cape: { name: '灯台の岬', icon: '🏮', x: 17, z: 192, r: 8, temp: -18, cold: 1.9 },
  coast: { name: '凍った海', icon: '🌊', x: 0, z: 175, r: 34, temp: -16, cold: 1.8 },
  // 第4章〜（それぞれ小さい名所を先に、最後が地方全体）
  lava: { name: '溶岩の池', icon: '🔥', ...W(REG.volcano, 6, -8), r: 8, temp: 45, cold: 0.2 },
  forge: { name: '古い鍛冶場', icon: '⚒️', ...W(REG.volcano, -8, 12), r: 7, temp: 32, cold: 0.3 },
  volcano: { name: '火の谷', icon: '🌋', ...W(REG.volcano, 0, 0), r: 30, temp: 30, cold: 0.35 },
  bigtree: { name: '千年樹', icon: '🌳', ...W(REG.forest, 4, 0), r: 8, temp: -8, cold: 1.5 },
  shrine: { name: '森の祠', icon: '⛩️', ...W(REG.forest, -10, -12), r: 6, temp: -8, cold: 1.5 },
  forest: { name: '樹氷の森', icon: '🌲', ...W(REG.forest, 0, 0), r: 30, temp: -10, cold: 1.6 },
  engine: { name: '古い暖房機関', icon: '⚙️', ...W(REG.ruins, 8, -10), r: 6, temp: -12, cold: 1.8 },
  ruins: { name: '北の古い砦', icon: '🏰', ...W(REG.ruins, 0, 0), r: 30, temp: -14, cold: 1.9 },
  stars: { name: '星見の丘', icon: '🔭', ...W(REG.aurora, 6, 8), r: 7, temp: -18, cold: 2.1 },
  aurora: { name: 'オーロラの高原', icon: '🌌', ...W(REG.aurora, 0, 0), r: 30, temp: -18, cold: 2.1 },
  cavern: { name: '雪男のほら穴', icon: '🕳️', ...W(REG.yeti, 22, 0), r: 7, temp: -20, cold: 2.3 },
  summit: { name: '山頂', icon: '⛰️', ...W(REG.yeti, 10, 16), r: 6, temp: -24, cold: 2.4 },
  yeti: { name: '雪男の山', icon: '🏔️', ...W(REG.yeti, 0, 0), r: 30, temp: -22, cold: 2.3 },
  plaza: { name: '凍った噴水の広場', icon: '⛲', ...W(REG.city, 0, 0), r: 8, temp: -16, cold: 2.0 },
  clock: { name: '時計塔', icon: '🕰️', ...W(REG.city, 12, -12), r: 6, temp: -16, cold: 2.0 },
  city: { name: '凍った都', icon: '🏙️', ...W(REG.city, 0, 0), r: 30, temp: -16, cold: 2.0 },
  gate: { name: '塔の入り口', icon: '🚪', ...W(REG.tower, -8, 0), r: 6, temp: -26, cold: 2.6 },
  tower: { name: '氷の塔', icon: '❄️', ...W(REG.tower, 0, 0), r: 30, temp: -26, cold: 2.7 },
};
const LAKE_R = 21, SPRING_R = 7.5, OUTPOST_R = 6;
// 第3章: 雪原の南の果ての「氷河の裂け目」と、その先の凍った海
const CH3 = 37;
const COAST = { x: 0, z: 175 }, COAST_R = 34, SEA_Z = 181;
const BEAR_HOME = { x: 19, z: 163 };
const inSouthArea = (x, z, m = 0) => inReg(REG.coast, x, z, m);
// 第4章〜第10章の最初のクエスト番号（CH[11] = 全クエスト数）。各章 13 個
const CH = [0, 0, 20, 37, 53, 66, 79, 92, 105, 118, 131, 144];
const CH_NAME = ['', '', '峠の向こうへ', '凍てつく海へ', '火の谷', '樹氷の森', '北の古い砦', 'オーロラの高原', '雪男の山', '凍った都', '氷の塔'];
const CH_ICON = ['', '', '🏔️', '🌊', '🌋', '🌲', '🏰', '🌌', '🏔️', '🏙️', '❄️'];
const CH_INTRO = ['', '', '北の峠の先に、まだ見ぬ雪原が広がっている', '雪原の南の果て、氷河の向こうに海があるという',
  '雪原の東の果て、岩の門の向こうから暖かい風が吹いてくる', '北東の倒木の先に、白く凍った森があるという',
  '北の雪崩の跡の先に、古い砦が眠っている', '北西の氷壁の上に、オーロラの見える高原がある',
  '西の雪の壁の向こうの山に、雪男がすむという', '南西の凍った川の向こうに、むかしの都が凍りついている',
  '南東の果てに氷の塔がそびえる。冬の王をたおし、永遠の灯をともせ'];
const chOf = (q) => { let c = 1; for (let i = 2; i <= 10; i++) if (q >= CH[i]) c = i; return c; };

// かまどの段階: r=暖かい範囲, max=燃料の上限（秒）, cost=その段階へ上げる費用
const FURN = [null,
  { r: 9, max: 160 },
  { r: 12, max: 260, cost: { wood: 40, coal: 10 } },
  { r: 15, max: 380, cost: { wood: 90, coal: 40 } },
  { r: 18, max: 520, cost: { wood: 160, coal: 90, meat: 20 } },
  { r: 21, max: 680, cost: { wood: 260, coal: 160, meat: 50 } },
  { r: 24, max: 860, cost: { wood: 400, coal: 260, meat: 100 } },
  // Lv7 から: 木と石炭を減らして、余りがちな鉄を多めに
  { r: 27, max: 1050, cost: { wood: 340, coal: 220, meat: 120, iron: 40 } },
  { r: 30, max: 1250, cost: { wood: 410, coal: 280, meat: 150, iron: 90 } },
  { r: 33, max: 1500, cost: { wood: 530, coal: 360, meat: 190, iron: 160 } },
  { r: 36, max: 1800, cost: { wood: 680, coal: 450, meat: 240, iron: 260 } },
  { r: 39, max: 2100, cost: { wood: 750, coal: 520, meat: 280, iron: 320, crystal: 20 } },
  { r: 42, max: 2400, cost: { wood: 900, coal: 640, meat: 330, iron: 400, crystal: 45 } },
];
// 第4章〜: Lv13〜26（各章 2 段階）。暖かい範囲は盆地いっぱい（48）まで、燃料の上限は伸び続ける
for (let lv = 13; lv <= 26; lv++) {
  const k = lv - 12, cost = { wood: 900 + 40 * k, coal: 650 + 25 * k, meat: 330 + 15 * k, iron: 350 + 30 * k, crystal: 45 + 5 * k, obsidian: 10 + 5 * (lv - 13) };
  if (lv >= 17) cost.gear = 10 + 5 * (lv - 17);
  if (lv >= 21) cost.star = 8 + 4 * (lv - 21);
  FURN.push({ r: Math.min(48, 42 + k * 0.5), max: 2400 + 250 * k, cost });
}
const FURN_MAX = FURN.length - 1;
// Lv6 からは鉄が要る（かまど Lv7 から）
// Lv11 からは氷晶も要る（かまど Lv11 から）
// Lv13 からは章ごとの資源も（かまどが同じ Lv 以上のとき）
const ironUp = (n) => {
  if (n <= 5) return {};
  const c = { iron: 4 * (n - 5), flv: 7 + Math.floor((n - 6) / 2) };
  if (n > 10) Object.assign(c, { crystal: 6 * (n - 10), flv: 11 });
  if (n > 12) Object.assign(c, { obsidian: 4 * (n - 12), flv: n });
  if (n > 16) c.gear = 4 * (n - 16);
  if (n > 20) c.star = 3 * (n - 20);
  return c;
};
const UPS = {
  coat: { name: '毛皮のコート', icon: '🧥', max: 10, cost: (n) => ({ wood: 10 * n, meat: 8 * n, ...ironUp(n) }) }, // Lv10 で打ち止め（その先はよろい）
  axe: { name: '鋼の斧', icon: '🪓', cost: (n) => ({ wood: 10 * n, coal: 8 * n, ...ironUp(n) }) },
  boots: { name: 'スノーブーツ', icon: '🥾', max: 10, cost: (n) => ({ coal: 6 * n, meat: 6 * n, ...ironUp(n) }) }, // Lv10 で打ち止め（その先は犬ぞり）
  // コート Lv10 のあとに出てくる。Lv ごとにハート +1。材料が解放される章ごとに上げられる（Lv3 第4章、Lv4 第6章、Lv5 第7章）
  armor: { name: '鉄のよろい', icon: '🛡️', max: 5, cost: (n) => ARMOR_COST[n - 1] },
};
const HP_BASE = 5;
const ARMOR_COST = [
  { wood: 120, meat: 60, iron: 30 },
  { wood: 200, meat: 90, iron: 50, crystal: 15 },
  { wood: 300, meat: 120, iron: 70, crystal: 25, obsidian: 15 },
  { wood: 400, meat: 150, iron: 90, crystal: 35, obsidian: 25, gear: 15 },
  { wood: 500, meat: 180, iron: 110, crystal: 45, obsidian: 35, gear: 25, star: 12 },
];
const MAX_UP = 26;
const upMax = (k) => UPS[k].max || MAX_UP;
// 犬ぞり（第3章〜）: 犬小屋の Lv = つなげる犬の数。犬は各地方で見つけて連れ帰る
const SLED_MAX = 6;
const dogK = (n) => 1.9 + 0.2 * (n - 1); // 1匹 1.90（ブーツ Lv10 の 1.80 より少し速い）〜 6匹 2.90
const DOG_EAT = 20; // 1匹が肉を1個食べるまでに走る秒数
const KENNEL = { x: 8.5, z: -5.5 };
// 装備の効き目（コートは Lv5 まで 13%ずつ、その先はゆるやかに 100% に近づく）
const coatK = (lv) => (lv <= 5 ? 0.13 * lv : lv <= 10 ? 0.65 + 0.05 * (lv - 5) : 1 - 0.1 * Math.pow(0.85, lv - 10));
// ブーツの速さ（Lv10 から先はゆるやかに）
const bootK = (lv) => 1 + 0.08 * Math.min(lv, 10) + 0.03 * Math.max(0, lv - 10);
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
  watch: { name: '見張り小屋', icon: '🛡️', r: 1.3 },
  workshop: { name: '工房', icon: '🔨', r: 1.5 },
  lodge: { name: '長屋', icon: '🏠', r: 1.9 },
  pass: { name: '峠の雪かき', icon: '🏔️', r: 0 },
  outpost: { name: '前哨キャンプ', icon: '🔥', r: 0.7 },
  ironmine: { name: '採鉄所', icon: '⚒️', r: 1.6 },
  cart: { name: 'トロッコ', icon: '🛤️', r: 0 },
  glacier: { name: '氷河の裂け目', icon: '🧊', r: 0 },
  beacon: { name: 'のろし台', icon: '🔥', r: 0.6 },
  quarry: { name: '氷晶採掘場', icon: '💎', r: 1.6 },
  lighthouse: { name: '灯台', icon: '🏮', r: 2.0 },
  gap: { name: '道', icon: '🧊', r: 0 },
  manor: { name: '大きな館', icon: '🏛️', r: 2.4 },
  obsmine: { name: '黒曜石の採掘場', icon: '⚫', r: 1.6 },
  gearworks: { name: '歯車工房', icon: '⚙️', r: 1.6 },
  starhut: { name: '星見小屋', icon: '🌟', r: 1.6 },
  landmark: { name: '', icon: '', r: 2.0 },
  kennel: { name: '犬ぞり', icon: '🛷', r: 1.4 },
  up: { name: '', icon: '', r: 0 },
  dyn: { name: '火薬小屋', icon: '🧨', r: 0 },
};
const JOBS = ['stoker', 'lumber', 'mine', 'ironmine', 'quarry', 'obsmine', 'gearworks', 'starhut', 'hunter', 'watch'];
const JOB_RES = { lumber: 'wood', mine: 'coal', ironmine: 'iron', quarry: 'crystal', obsmine: 'obsidian', gearworks: 'gear', starhut: 'star' }; // 働き手を割り当てる優先順

const flvOf = (S) => 1 + (S.built.furnace || 0);
// ダイナマイト
const DYN_CH = 7, DYN_MAX = 5, DYN_COST = { iron: 10, gear: 4, star: 2 }, DYN_PAD = { x: 13.6, z: 7.8 };
const DYN_R = 5, DYN_FUSE = 1.5, DYN_RANGE = 8, DYN_AIM = 10, DYN_BOSS = 0.3, DYN_SELF = 2.5, DYN_CD = 1;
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
  P('up_armor', 'up', 13.6, 5.0, null, (s) => s.built.workshop > 0 && (s.built.up_coat || 0) >= UPS.coat.max, { up: 'armor' }),
  // 火薬小屋: 材料を置き切るたびにダイナマイトが1本できる（第7章〜）
  P('dynamite', 'dyn', DYN_PAD.x, DYN_PAD.z, null, (s) => s.built.workshop > 0 && chOf(s.q) >= DYN_CH),
  P('tent4', 'tent', -5, -8, [{ wood: 45, coal: 10 }], (s) => s.q >= 12 && flvOf(s) >= 3),
  P('tent5', 'tent', 2.5, 10.5, [{ wood: 55, coal: 15 }], (s) => s.q >= 12 && flvOf(s) >= 3),
  P('heater2', 'heater', -21, 16, [{ wood: 30, coal: 15 }], (s) => flvOf(s) >= 3),
  P('tent6', 'tent', -8.5, 7.5, [{ wood: 70, coal: 25 }], (s) => flvOf(s) >= 4),
  P('tower2', 'tower', -12.5, 12, [{ wood: 70, coal: 40 }], (s) => flvOf(s) >= 4),
  P('tent7', 'tent', -1, -10.5, [{ wood: 90, coal: 35, meat: 10 }], (s) => flvOf(s) >= 5),
  P('tent8', 'tent', 5.5, 13.5, [{ wood: 110, coal: 45, meat: 15 }], (s) => flvOf(s) >= 5),
  P('tower3', 'tower', 18, -21, [{ wood: 120, coal: 70 }], (s) => flvOf(s) >= 5),
  // ---- 第2章 ----
  P('pass_n', 'pass', 0, -45, [{ wood: 80, coal: 30 }], (s) => s.q >= CH2, { pass: 0 }),
  P('outpost', 'outpost', -7, -88, [{ wood: 40, coal: 20 }], (s) => s.q >= CH2 + 3),
  P('ironmine', 'ironmine', 7, -90, [{ wood: 80, coal: 30, iron: 10 }, { wood: 150, coal: 60, iron: 30, flv: 7 }, { wood: 250, coal: 120, iron: 60, flv: 9 }], (s) => s.q >= CH2 + 4),
  // 北の廃坑の壊れたトロッコ: 直すと鉄を村まで運んでくれる（採鉄所を建てたあと）
  P('cart', 'cart', -3.4, -103.5, [{ wood: 150, coal: 60, iron: 30, flv: 7 }, { wood: 250, coal: 120, iron: 60, flv: 9 }, { wood: 350, coal: 160, iron: 90, crystal: 20, flv: 11 }], (s) => s.built.ironmine > 0),
  P('lodge1', 'lodge', -16, -3, [{ wood: 90, coal: 30, iron: 8 }], (s) => s.q >= CH2 + 3),
  P('lodge2', 'lodge', 17, 8, [{ wood: 120, coal: 45, iron: 15 }], (s) => s.q >= CH2 + 6),
  P('lodge3', 'lodge', -4, 16, [{ wood: 160, coal: 60, iron: 25 }], (s) => s.q >= CH2 + 6 && flvOf(s) >= 8),
  P('pass_w', 'pass', -45, 0, [{ wood: 120, coal: 50, iron: 10 }], (s) => s.q >= CH2 + 6, { pass: 1 }),
  P('pass_se', 'pass', 31.8, 31.8, [{ wood: 150, coal: 60, iron: 20 }], (s) => s.q >= CH2 + 6, { pass: 2 }),
  // ---- 第3章 ----
  P('glacier', 'gap', 0, 126, [{ wood: 300, coal: 150, iron: 60 }], (s) => s.q >= CH3),
  P('outpost2', 'outpost', 8, 152, [{ wood: 120, coal: 60, iron: 20 }], (s) => s.q >= CH3 + 2, { title: '海岸キャンプ' }),
  P('beacon1', 'beacon', 20, 94, [{ wood: 100, coal: 50, iron: 15 }], (s) => s.q >= CH3 + 4),
  P('beacon2', 'beacon', 6, 114, [{ wood: 100, coal: 50, iron: 15 }], (s) => s.q >= CH3 + 4),
  P('quarry', 'quarry', -11, 166, [{ wood: 150, coal: 60, iron: 30, crystal: 5 }, { wood: 250, coal: 100, iron: 60, crystal: 15, flv: 11 }, { wood: 350, coal: 160, iron: 90, crystal: 30, flv: 12 }], (s) => s.q >= CH3 + 5),
  P('lodge4', 'lodge', -18, 8, [{ wood: 200, coal: 80, iron: 30 }], (s) => s.q >= CH3 + 6),
  P('lodge5', 'lodge', 20, -4, [{ wood: 240, coal: 100, iron: 40, crystal: 5 }], (s) => s.q >= CH3 + 9),
  P('lodge6', 'lodge', 8, 18, [{ wood: 280, coal: 120, iron: 50, crystal: 10 }], (s) => s.q >= CH3 + 9 && flvOf(s) >= 11),
  // 灯台の旅人(5人)を迎える寝床（第3章までの寝床は 62 で、60人＋5人には足りない）
  P('lodge7', 'lodge', -13, -15, [{ wood: 300, coal: 130, iron: 55, crystal: 10 }], (s) => s.q >= CH3 + 14),
  P('kennel', 'kennel', KENNEL.x, KENNEL.z, [
    { wood: 200, iron: 40, crystal: 10, meat: 40, flv: 11 },
    { wood: 260, iron: 60, crystal: 15, obsidian: 10, meat: 60, flv: 13 },
    { wood: 320, iron: 80, crystal: 20, obsidian: 20, meat: 80, flv: 15 },
    { wood: 380, iron: 100, crystal: 25, gear: 10, meat: 100, flv: 17 },
    { wood: 440, iron: 120, crystal: 30, gear: 20, star: 8, meat: 120, flv: 19 },
    { wood: 500, iron: 140, crystal: 40, gear: 25, star: 15, meat: 150, flv: 21 },
  ], (s) => s.q >= CH3 + 2),
  P('lighthouse', 'lighthouse', 17, 191, [{ wood: 250, coal: 100, iron: 50 }, { wood: 350, coal: 150, iron: 90, crystal: 20 }, { coal: 300, iron: 80, crystal: 40, flv: 12 }], (s) => s.q >= CH3 + 8),
];
// 既存の建物は第2章で上の段階を追加（鉄とかまど Lv7 以上が要る）
for (const [id, lv] of [['lumber', { wood: 200, coal: 80, iron: 15, flv: 7 }], ['mine', { wood: 220, coal: 100, iron: 15, flv: 7 }], ['hunter', { wood: 160, coal: 60, meat: 30, iron: 10, flv: 7 }], ['stoker', { wood: 160, coal: 80, iron: 10, flv: 8 }]]) PADS.find((p) => p.id === id).levels.push(lv);
// 木と石炭が足りなくなりやすいので、木こり小屋と炭鉱は第3章・第5章でさらに上げられる（Lv = 働き手の数。余りがちな鉄を多めに使う）
PADS.find((p) => p.id === 'lumber').levels.push({ wood: 300, coal: 120, iron: 80, crystal: 10, flv: 11 }, { wood: 400, coal: 160, iron: 150, crystal: 20, obsidian: 20, flv: 15 });
PADS.find((p) => p.id === 'mine').levels.push({ wood: 320, coal: 100, iron: 80, crystal: 10, flv: 11 }, { wood: 420, coal: 140, iron: 150, crystal: 20, obsidian: 20, flv: 15 });
// ---- 第4章〜第10章: 地方ごとに 道・キャンプ・働き手の建物・名所の建物、村に大きな館 ----
// 章の主な資源と、その章のかまど Lv
const CH_RES = { 4: 'obsidian', 5: 'obsidian', 6: 'gear', 7: 'star', 8: 'star', 9: 'gear', 10: 'star' };
const chFurn = (c) => [2 * c + 5, 2 * c + 6];
// 名所の建物（2段階）。warm=完成後に暖かい範囲
const LANDMARKS = {
  forge: { qs: ['古い鍛冶場に、大鍛冶炉の炉を組もう', '大鍛冶炉に火を入れよう'], ch: 4, rg: 'volcano', at: [-8, 12], names: ['⚒️ 大鍛冶炉の炉を組む', '⚒️ 大鍛冶炉に火を入れる'], msgs: ['⚒️ 大鍛冶炉が組みあがった！', '⚒️ 大鍛冶炉に火が入った！谷じゅうに槌の音がひびく'], warm: 9 },
  shrine: { qs: ['森の祠を建て直そう', '森の祠に灯をともそう'], ch: 5, rg: 'forest', at: [-10, -12], names: ['⛩️ 森の祠を建て直す', '⛩️ 森の祠に灯をともす'], msgs: ['⛩️ 森の祠が建ち直った！', '⛩️ 祠に灯がともった！森の木々がやさしく光る'], warm: 7 },
  engine: { qs: ['砦の古い暖房機関を修理しよう', '暖房機関を動かして、砦を暖めよう'], ch: 6, rg: 'ruins', at: [8, -10], names: ['⚙️ 古い暖房機関を修理する', '⚙️ 暖房機関を動かす'], msgs: ['⚙️ 暖房機関の修理が終わった！', '⚙️ 暖房機関が動きだした！砦じゅうが暖かい'], warm: 17 },
  observatory: { qs: ['星見の丘に星見台を建てよう', '星見台の望遠鏡をのぞこう'], ch: 7, rg: 'aurora', at: [6, 8], names: ['🔭 星見台を建てる', '🔭 星見台の望遠鏡をのぞく'], msgs: ['🔭 星見台が建った！', '🔭 望遠鏡の向こうに、春の星座が見えた'], warm: 7 },
  beaconpk: { qs: ['山頂にのろし台を組もう', '山頂ののろしに火をともそう'], ch: 8, rg: 'yeti', at: [10, 16], names: ['⛰️ 山頂ののろし台を組む', '⛰️ 山頂ののろしに火をともす'], msgs: ['⛰️ 山頂にのろし台を組んだ！', '⛰️ 山頂ののろしが燃えあがった！どの地方からも見える'], warm: 8 },
  clock: { qs: ['時計塔を修理しよう', '時計塔の鐘を鳴らそう'], ch: 9, rg: 'city', at: [12, -12], names: ['🕰️ 時計塔を修理する', '🕰️ 時計塔の鐘を鳴らす'], msgs: ['🕰️ 時計塔の針が動きだした！', '🕰️ 鐘が鳴りひびいた！凍った都がよみがえる'], warm: 9 },
  flame: { qs: ['塔のふもとに永遠の灯の台座を築こう', '永遠の灯をともそう'], ch: 10, rg: 'tower', at: [-8, 0], names: ['🔥 永遠の灯の台座を築く', '🔥 永遠の灯をともす'], msgs: ['🔥 永遠の灯の台座ができた！', '🔥 永遠の灯がともった！'], warm: 14 },
};
{
  const sc = (c) => c - 3; // 1..7
  const res = (c, n) => ({ [CH_RES[c]]: n });
  const add = (id, kind, at, levels, gate, extra) => PADS.push(P(id, kind, at.x, at.z, levels, gate, extra));
  const MANOR = [[36, 14], [-30, 24], [-34, -18], [-14, -32], [10, -34], [14, 36], [-35, 13]];
  const work = { 4: ['obsmine', 'obsmine', [-6, -14]], 5: ['lumber2', 'lumber', [-6, 14]], 6: ['gearworks', 'gearworks', [-10, 10]], 7: ['starhut', 'starhut', [-8, -14]], 9: ['gearworks2', 'gearworks', [-12, 14]] };
  for (const rg of REGIONS) {
    const c = rg.ch, j = sc(c), q0 = CH[c];
    // 見張り小屋: 地方のボスが出てくると建てられる。護衛の仲間が常駐して、働き場に近づくボスを追い払う（Lv = 護衛の人数）
    const rr = c >= 4 ? res(c, 15) : {};
    add('watch_' + rg.id, 'watch', c === 3 ? { x: 15, z: 146 } : W(rg, -22, 6), [
      { wood: 150 + 30 * j, coal: 60 + 10 * j, iron: 30 + 5 * j, crystal: 5 + 3 * j },
      { wood: 250 + 30 * j, coal: 100 + 10 * j, iron: 50 + 5 * j, crystal: 15 + 3 * j },
      { wood: 350 + 30 * j, coal: 150 + 10 * j, iron: 80 + 5 * j, crystal: 25 + 3 * j, ...rr },
    ], (s) => s.q >= (c === 3 ? CH3 + 10 : q0 + 9), { rg: rg.id, title: AREAS[rg.id].name + 'の見張り小屋' });
    if (c < 4) continue;
    const r1 = c === 4 ? {} : res(c - 1, 10 + 2 * j); // 前の章の資源も少し
    add(rg.gap, 'gap', fromAxis(rg, 127, 0), [{ wood: 300 + 60 * j, coal: 150 + 30 * j, iron: 60 + 15 * j, crystal: 10 * j, ...r1 }], (s) => s.q >= q0, { rg: rg.id });
    add('camp_' + rg.id, 'outpost', W(rg, -20, -7), [{ wood: 150 + 20 * j, coal: 70 + 10 * j, iron: 25 + 5 * j, crystal: 5 * j }], (s) => s.q >= q0 + 2, { title: AREAS[rg.id].name + 'のキャンプ' });
    const wk = work[c];
    if (wk) {
      const [f1, f2] = chFurn(c), r = c === 5 ? 'obsidian' : JOB_RES[wk[1]];
      add(wk[0], wk[1], W(rg, wk[2][0], wk[2][1]), [
        { wood: 180 + 20 * j, coal: 70 + 10 * j, iron: 40 + 5 * j, crystal: 10, ...(c === 4 || c === 6 || c === 7 ? { [r]: 5 } : {}) },
        { wood: 280 + 20 * j, coal: 110 + 10 * j, iron: 60 + 5 * j, crystal: 15, [r]: 15, flv: f1 },
        { wood: 380 + 20 * j, coal: 160 + 10 * j, iron: 90 + 5 * j, crystal: 25, [r]: 30, flv: f2 },
      ], (s) => s.q >= q0 + 4);
    }
    add('manor' + j, 'manor', { x: MANOR[j - 1][0], z: MANOR[j - 1][1] }, [{ wood: 300 + 40 * j, coal: 130 + 20 * j, iron: 50 + 10 * j, crystal: 10 + 3 * j, ...res(c, 10) }], (s) => s.q >= q0 + 5);
    const [lmId, lm] = Object.entries(LANDMARKS).find(([, L]) => L.ch === c);
    add(lmId, 'landmark', W(rg, lm.at[0], lm.at[1]), [
      { wood: 300 + 50 * j, coal: 150 + 20 * j, iron: 80 + 10 * j, crystal: 20 + 5 * j, ...res(c, 20) },
      { coal: 300 + 40 * j, iron: 100 + 10 * j, crystal: 40, ...res(c, 40), flv: chFurn(c)[1] },
    ], (s) => s.q >= q0 + 7, { lm: lmId });
  }
  add('yhut', 'lodge', W(REG.yeti, -10, 12), [{ wood: 400, coal: 160, iron: 80, star: 10 }], (s) => s.q >= CH[8] + 4, { title: '山小屋' });
  add('beacon3', 'beacon', W(REG.tower, -14, 12), [{ wood: 400, coal: 200, iron: 80, star: 10 }], (s) => s.q >= CH[10] + 4);
  add('beacon4', 'beacon', W(REG.tower, 10, -16), [{ wood: 400, coal: 200, iron: 80, star: 10 }], (s) => s.q >= CH[10] + 4);
}
// 地形（岩・氷晶・木など）の配置で避ける建設マス。後から足したマスは入れない（遊んでいる世界が変わらないように）
const WPADS = PADS.filter((p) => p.kind !== 'watch' && p.kind !== 'dyn'); // あとから足した台はワールド生成に使わない（ワールドを変えない）
const BOSS_Q = CH2 + 12, BEAR_Q = CH3 + 10;
const CARAVAN = { x: -127, z: 20 }; // 遭難したキャラバン（湖の向こう）
const PILE = {
  wood: { x: 3.6, z: 3.2 }, coal: { x: 5.2, z: 3.2 }, meat: { x: 6.8, z: 3.2 }, iron: { x: 5.2, z: 5.5 }, crystal: { x: 6.8, z: 5.5 },
  obsidian: { x: 3.6, z: 5.5 }, gear: { x: 3.6, z: 7.8 }, star: { x: 5.2, z: 7.8 },
};

// 鉱山トロッコ: 採鉄所そばの積み場から北の峠を通って村の北の終点まで
const RAIL = [[-5.8, -101.5], [-5.8, -97], [-3, -86], [-3, -17]];
const RAIL_SEG = RAIL.slice(1).map(([x, z], i) => Math.hypot(x - RAIL[i][0], z - RAIL[i][1]));
const RAIL_LEN = RAIL_SEG.reduce((a, b) => a + b, 0);
const CART_DOCK = 2.5; // 積み場（線路の始点からの距離）
const CART_DROP = { x: -4.3, z: -99 }; // 荷を降ろす所（積み場の横）
const CART_LV = [null, { cap: 12, v: 6 }, { cap: 24, v: 9 }, { cap: 36, v: 12 }];
const CART_WAIT = 40; // 満杯にならなくても、この秒数たつと出発
function railAt(d) {
  d = Math.max(0, Math.min(RAIL_LEN, d));
  for (let i = 0; i < RAIL_SEG.length; i++) {
    if (d <= RAIL_SEG[i] || i === RAIL_SEG.length - 1) {
      const [ax, az] = RAIL[i], [bx, bz] = RAIL[i + 1], k = Math.min(1, d / RAIL_SEG[i]);
      return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, a: Math.atan2(bx - ax, bz - az) };
    }
    d -= RAIL_SEG[i];
  }
}
const railDist = (x, z) => {
  let m = 1e9;
  for (let i = 0; i < RAIL_SEG.length; i++) {
    const [ax, az] = RAIL[i], [bx, bz] = RAIL[i + 1], dx = bx - ax, dz = bz - az;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    m = Math.min(m, Math.hypot(x - ax - dx * k, z - az - dz * k));
  }
  return m;
};

const sstep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
// 尾根の高さの係数（峠の道の上は 0）
function ridgeMask(x, z) {
  let m = 1;
  for (const p of PASSES) {
    if (x * p.dx + z * p.dz < 30) continue;
    m = Math.min(m, sstep(PASS_W, PASS_W + 5, Math.abs(z * p.dx - x * p.dz)));
  }
  return m;
}
function groundH(x, z) {
  const r = Math.hypot(x, z);
  let h = 0;
  if (r > WORLD_R && r < RIDGE_OUT) {
    const k = (r - WORLD_R) / (RIDGE_OUT - WORLD_R);
    h = Math.pow(Math.sin(k * Math.PI), 0.7) * (5 + Math.sin(x * 0.31) * Math.cos(z * 0.27) * 1.8) * ridgeMask(x, z);
  }
  const e = r - OUTER_R - 3;
  if (e > 0) {
    let o = Math.pow(e / 8, 1.6) * (2.2 + Math.sin(x * 0.2) * Math.cos(z * 0.23) * 1.2) * (1 - sstep(SEA_Z - 8, SEA_Z + 2, z));
    // 地方の盆地と裂け目は平らで、まわりの崖はカメラをさえぎらない高さまで
    const d = regDist(x, z);
    if (d < 60) o = Math.min(o, Math.max(0, d - 0.5) * 0.55);
    h += o;
  }
  return h;
}
const southK = (x, z) => (z < 110 ? 0 : Math.max(sstep(SEA_Z - 8, SEA_Z + 2, z), sstep(6, 0.5, rDist(REG.coast, x, z))));

export function createGame({ canvas, root, labelsEl, ui, map = () => null }) {
  const snd = createAudio();
  // 位置つき効果音（プレイヤーから遠いほど小さく、16m 以上は鳴らさない）
  const sLast = {};
  const sAt = (name, x, z, v = 1) => { const d = Math.hypot(x - player.x, z - player.z), now = performance.now(); if (d < 16 && !(now - (sLast[name] || 0) < 35)) { sLast[name] = now; snd.play(name, v * (1 - d / 16)); } };
  // =====================================================================
  // セーブデータ
  // =====================================================================
  const fresh = () => ({
    v: 1, q: 0, day: 1, time: 6, fuel: 0, everLit: false, built: {}, paid: {},
    stock: Object.fromEntries(TYPES.map((t) => [t, 0])), pop: 2, rescued: 0, kills: 0, coalFed: 0,
    blizzDone: 0, nextBlizz: 0, best: 1,
    // 第2章（古いセーブにはないので、読み込み時にこの初期値で補われる）
    found: {}, ironIn: 0, caravan: 4, bossKills: 0, bossDay: 0, ch2: false,
    // 第3章
    crystalIn: 0, wreck: 6, travel: 5, bearKills: 0, bearDay: 0, ch3: false,
    // 第4章〜: 運んだ資源の数、助けを待つ人たち、ボスの撃破数（k_）と日（d_）、見た章、エンディング
    obsidianIn: 0, gearIn: 0, starIn: 0,
    miners: 5, kids: 5, soldiers: 6, nomads: 5, climbers: 5, citizens: 8, captives: 6,
    chSeen: 1, spring: false,
    // トロッコ: 積み場で待っている荷と、走っている荷（種類ごとの数）
    cartWait: {}, cartRide: {},
    // 犬ぞり: 連れ帰った犬（id → 1）、🛷 をオフにしているか
    dogs: {}, sledOff: false,
    // ダイナマイトの本数
    dyn: 0,
  });
  let upRefund = null; // 打ち止めより上の Lv だった古いセーブに返した装備と材料
  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.v === 1) {
        const o = { ...fresh(), ...s, stock: { ...fresh().stock, ...s.stock } };
        // 古いセーブ: 白熊の記録と見た章を新しい形へ
        if (o.k_bear == null) { o.k_bear = o.bearKills || 0; o.d_bear = o.bearDay || 0; }
        o.chSeen = Math.max(o.chSeen || 1, o.ch3 ? 3 : o.ch2 ? 2 : 1);
        // ブーツとコートは Lv10 で打ち止めになった: Lv11 以上に払った材料を資材置き場へ返す
        o.built = { ...o.built }; o.paid = { ...o.paid }; o.stock = { ...o.stock };
        for (const k of ['boots', 'coat']) {
          const id = 'up_' + k, bl = o.built[id] || 0, bmax = UPS[k].max;
          if (bl < bmax) continue;
          const back = {};
          const addC = (c) => { for (const t of TYPES) if (c[t]) back[t] = (back[t] || 0) + c[t]; };
          for (let n = bmax + 1; n <= bl; n++) addC(UPS[k].cost(n));
          if (o.paid[id]) { addC(o.paid[id]); delete o.paid[id]; }
          o.built[id] = bmax;
          for (const t in back) o.stock[t] = (o.stock[t] || 0) + back[t];
          if (Object.keys(back).length) (upRefund ||= []).push([k, back]);
        }
        return o;
      }
    } catch {}
    return fresh();
  };
  let S = load();
  let carryNow = null; // 背負っている荷を種類ごとに数える（プレイヤーができてから入る）
  const save = () => { if (carryNow) S.carry = carryNow(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch {} };
  const flv = () => flvOf(S);
  const heatR = () => FURN[flv()].r;
  const maxFuel = () => FURN[flv()].max;
  const lit = () => S.fuel > 0;
  const up = (k) => S.built['up_' + k] || 0;
  const beds = () => 2 + PADS.reduce((n, p) => n + (S.built[p.id] ? (p.kind === 'tent' ? 3 : p.kind === 'lodge' ? 6 : p.kind === 'manor' ? 20 : 0) : 0), 0);
  const passOpen = (i) => S.built[PASSES[i].id] > 0;
  const anyPass = () => PASSES.some((_, i) => passOpen(i));
  const regOpen = (rg) => S.built[rg.gap] > 0;
  const southOpen = () => regOpen(REG.coast);
  const rIn = (rg) => fromAxis(rg, OUTER_R - 12, 0), rOut = (rg) => fromAxis(rg, rg.D - rg.R + 3, 0);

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
  const IRON_ROCK = merged([
    part(Ico(0.95), 0x6a6470, [0, 0.5, 0], [0, 0, 0], [1, 0.8, 1]),
    part(Ico(0.6), 0x5a5560, [-0.7, 0.35, 0.3]),
    part(Ico(0.6), SNOW, [0, 1.05, 0], [0, 0, 0], [1, 0.3, 1]),
    ...coalBits.map((p) => part(Ico(0.2), 0xc0602a, p)),
  ]);
  // 氷の釣り穴（full=穴があいている / stub=凍りついた）
  const FISH_HOLE = merged([
    part(Cyl(0.85, 0.95, 0.12, 10), 0xdff3fb, [0, 0.03, 0]),
    part(Cyl(0.55, 0.55, 0.14, 10), 0x1d4a66, [0, 0.04, 0]),
    part(Box(0.06, 0.9, 0.06), WOOD, [0.75, 0.45, 0], [0, 0, -0.35]),
    part(Box(0.02, 0.6, 0.02), 0xdddddd, [0.45, 0.45, 0]),
  ]);
  const FISH_ICE = merged([part(Cyl(0.85, 0.95, 0.12, 10), 0xeaf6fb, [0, 0.03, 0]), part(Cyl(0.55, 0.55, 0.13, 10), 0xc4e2ef, [0, 0.04, 0])]);
  // 氷晶の岩（青い結晶の柱）
  const CRY = 0x8fe3ff, CRY2 = 0xc8f4ff;
  const CRYSTAL_ROCK = merged([
    part(Ico(0.9), 0xb7d6e6, [0, 0.4, 0], [0, 0, 0], [1, 0.6, 1]),
    part(Ico(0.5), SNOW, [0.3, 0.75, -0.2], [0, 0, 0], [1, 0.4, 1]),
    part(Cyl(0.16, 0.24, 1.6, 6), CRY, [0, 1.1, 0], [0.12, 0, 0.1]),
    part(Cyl(0.12, 0.2, 1.1, 6), CRY2, [0.45, 0.8, 0.2], [0.2, 0, -0.5]),
    part(Cyl(0.11, 0.18, 1.0, 6), CRY, [-0.45, 0.75, 0.15], [-0.1, 0, 0.55]),
    part(Cyl(0.1, 0.16, 0.8, 6), CRY2, [0.05, 0.7, 0.5], [0.6, 0, 0]),
  ]);
  const ICE_CHIP = merged([
    part(Ico(0.5), 0xb7d6e6, [0, 0.15, 0], [0, 0, 0], [1, 0.35, 1]),
    part(Cyl(0.08, 0.12, 0.35, 6), CRY, [0.2, 0.2, 0.1], [0.3, 0, 0.2]),
  ]);
  // 黒曜石（黒くつやのある石）・がらくたの山（歯車）・星のかけら（夜だけ光る）
  const OBS = 0x1d1a22, OBS2 = 0x3a3346;
  const OBS_ROCK = merged([
    part(Ico(0.9), 0x4a4440, [0, 0.4, 0], [0, 0, 0], [1, 0.6, 1]),
    part(Cone(0.3, 1.3, 4), OBS, [0, 0.95, 0], [0.15, 0.4, 0.1]), part(Cone(0.24, 1.0, 4), OBS2, [0.4, 0.75, 0.2], [0.3, 0, -0.5]),
    part(Cone(0.22, 0.9, 4), OBS, [-0.45, 0.7, 0.1], [-0.1, 0.9, 0.55]), part(Ico(0.25), 0xff7a2a, [0.2, 0.35, 0.55]),
  ]);
  const gearGeo = (r, c, p, rot = [Math.PI / 2, 0, 0]) => [part(Cyl(r, r, 0.12, 10), c, p, rot), ...[0, 1, 2, 3, 4, 5].map((i) => part(Box(r * 0.45, r * 0.3, 0.12), c, [p[0] + Math.cos(i * 1.05) * r, p[1] + Math.sin(i * 1.05) * r, p[2]], [0, 0, i * 1.05]))];
  const SCRAP = merged([
    part(Ico(0.9), 0x6b5a4a, [0, 0.35, 0], [0, 0, 0], [1.1, 0.55, 1]),
    part(Box(0.9, 0.15, 0.5), 0x7a4a2a, [0.1, 0.7, 0], [0.3, 0.4, 0.2]), part(Box(0.12, 0.9, 0.12), 0x55504a, [-0.4, 0.8, 0.2], [0.4, 0, 0.3]),
    ...gearGeo(0.32, 0xa08a5a, [0.3, 0.85, 0.35], [0.4, 0.3, 0]), ...gearGeo(0.22, 0x8a8f99, [-0.3, 0.65, -0.35], [1.2, 0, 0.4]),
    part(Ico(0.45), SNOW, [-0.2, 0.8, -0.1], [0, 0, 0], [1, 0.35, 1]),
  ]);
  const STAR_ROCK = merged([
    part(Ico(0.7), 0x9a9ab0, [0, 0.3, 0], [0, 0, 0], [1, 0.5, 1]),
    part(Ico(0.32), 0xfff19a, [0, 0.75, 0]), part(Ico(0.2), 0xffe46a, [0.35, 0.55, 0.15]), part(Ico(0.17), 0xfff6c8, [-0.3, 0.6, -0.1]),
  ]);
  const DARK_CHIP = merged([part(Ico(0.45), 0x55524f, [0, 0.12, 0], [0, 0, 0], [1, 0.35, 1])]);
  const PEBBLE = merged([
    part(Ico(0.5), STONE, [0, 0.15, 0], [0, 0, 0], [1, 0.35, 1]),
    part(Ico(0.3), 0x5b6270, [0.5, 0.1, 0.2], [0, 0, 0], [1, 0.5, 1]),
  ]);
  const ITEM_GEO = {
    wood: merged([part(Cyl(0.11, 0.11, 0.62, 6), 0x8a5a36, [0, 0, 0], [0, 0, Math.PI / 2]), part(Cyl(0.1, 0.1, 0.63, 6), 0xd9b27c, [0, 0, 0], [0, 0, Math.PI / 2], [0.6, 1, 0.6])]),
    coal: merged([part(Ico(0.17), 0x24262c), part(Ico(0.12), 0x3a3d45, [0.12, 0.02, 0.05])]),
    meat: merged([part(Ico(0.17), 0xb8473b, [0, 0, 0], [0, 0, 0], [1.3, 0.8, 1]), part(Cyl(0.04, 0.04, 0.3, 5), 0xf4ede0, [0.22, 0, 0], [0, 0, Math.PI / 2])]),
    iron: merged([part(Ico(0.17), 0x6a6470, [0, 0, 0], [0, 0, 0], [1.2, 0.85, 1]), part(Ico(0.09), 0xc0602a, [0.1, 0.07, 0.06]), part(Ico(0.08), 0xc0602a, [-0.09, 0.05, -0.07])]),
    obsidian: merged([part(Cone(0.12, 0.34, 4), OBS, [0, 0, 0], [0, 0.4, 0.3]), part(Cone(0.1, 0.26, 4), OBS2, [0.1, -0.03, 0.05], [0.4, 0, -0.6])]),
    gear: merged(gearGeo(0.13, 0xa08a5a, [0, 0, 0])),
    star: merged([part(Ico(0.13), 0xffe46a), part(Ico(0.08), 0xfff6c8, [0.08, 0.06, 0.04])]),
    crystal: merged([part(Cyl(0.07, 0.1, 0.36, 6), CRY, [0, 0.02, 0], [0, 0, 0.25]), part(Cyl(0.06, 0.08, 0.26, 6), CRY2, [0.1, -0.02, 0.05], [0.3, 0, -0.5]), part(Cyl(0.05, 0.07, 0.22, 6), CRY, [-0.1, -0.03, -0.04], [-0.3, 0, 0.6])]),
  };
  const makeItem = (t) => { const m = new THREE.Mesh(ITEM_GEO[t], vc); m.castShadow = true; return m; };

  // =====================================================================
  // 地面・背景
  // =====================================================================
  {
    const g = new THREE.PlaneGeometry(620, 620, 248, 248);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, 10); // 外側の地方と南の凍った海まで
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const rgCol = Object.fromEntries(REGIONS.map((rg) => [rg.id, new THREE.Color(rg.ground || 0xffffff)]));
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, groundH(x, z));
      const n = Math.sin(x * 0.9 + z * 0.4) * Math.cos(z * 0.7 - x * 0.3) * 0.5 + 0.5;
      c.setHSL(0.58, 0.35, 0.9 + n * 0.07);
      // 凍った湖は青く、温泉のまわりは雪が解けて土が見える
      const dl = Math.hypot(x - AREAS.lake.x, z - AREAS.lake.z);
      if (dl < LAKE_R + 2) c.lerp(new THREE.Color().setHSL(0.54, 0.6, 0.8 + n * 0.06), sstep(LAKE_R + 2, LAKE_R - 1, dl));
      const ds = Math.hypot(x - AREAS.spring.x, z - AREAS.spring.z);
      if (ds < SPRING_R + 6) c.lerp(new THREE.Color(0x8a8a7a), sstep(SPRING_R + 6, SPRING_R + 1, ds) * 0.7);
      // 南の凍った海（青い氷）と灯台の岬の岩場
      if (z > SEA_Z - 4) c.lerp(new THREE.Color().setHSL(0.55, 0.55, 0.78 + n * 0.08), sstep(SEA_Z - 4, SEA_Z + 1, z));
      const dc = Math.hypot(x - AREAS.cape.x, z - AREAS.cape.z);
      if (dc < 7) c.lerp(new THREE.Color(0x7d8794), sstep(7, 4.5, dc) * 0.8);
      // 外側の地方の地面の色
      if (Math.hypot(x, z) > OUTER_R - 4) for (const rg of REGIONS) {
        if (!rg.ground) continue;
        const d = rDist(rg, x, z);
        if (d < 4 && alongOf(rg, x, z) > 132) c.lerp(rgCol[rg.id], sstep(4, -3, d) * rg.groundK * (0.85 + n * 0.3));
      }
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ground.receiveShadow = true;
    scene.add(ground);

    // 飾りは方角ごとにまとめる（見えない方角は描かない）
    const SECT = 10, sect = Array.from({ length: SECT + 1 }, () => []);
    const put = (geo, x, z) => { const r = Math.hypot(x, z); sect[r < 30 ? SECT : Math.floor(((Math.atan2(z, x) + Math.PI) / TAU) * SECT) % SECT].push(geo); };
    // 遠くの山（雪原の果て）
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * TAU + rnd() * 0.12, r = OUTER_R + 26 + rnd() * 18, h = 18 + rnd() * 26, w = 12 + rnd() * 10;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = groundH(x, z);
      if ((z > 112 && Math.abs(x) < 125) || regDist(x, z) < 18) continue; // 南は海へひらけている。地方の盆地もあける
      put(part(Cone(w, h, 6), 0x8d9bb0, [x, y + h / 2 - 1, z], [0, rnd() * 3, 0]), x, z);
      put(part(Cone(w * 0.42, h * 0.42, 6), SNOW, [x, y + h - h * 0.21 - 1 + 0.05, z], [0, rnd() * 3, 0]), x, z);
    }
    const deco = (x, z, s) => { const t = TREE.clone(); t.scale(s, s, s); t.translate(x, groundH(x, z) - 0.2, z); put(t, x, z); };
    // 村を囲む尾根の森（峠の道はあける）
    for (let i = 0, k = 0; i < 300 && k < 4000; k++) {
      const a = rnd() * TAU, r = WORLD_R + 1.5 + rnd() * (RIDGE_OUT - WORLD_R - 3), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (ridgeMask(x, z) < 0.6) continue;
      deco(x, z, 0.9 + rnd() * 0.9); i++;
    }
    // 雪原の果ての森
    for (let i = 0; i < 170; i++) {
      const a = rnd() * TAU, r = OUTER_R + 1 + rnd() * 16, s = 0.9 + rnd() * 0.9, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (southK(x, z) > 0.05 || regDist(x, z) < 3) continue; // 裂け目と地方の盆地はあける
      deco(x, z, s);
    }
    // 裂け目の両側の崖と、地方の盆地を囲む森（岩の地方は岩）
    const crag = (x, z, s) => { const y = groundH(x, z); put(part(Ico(1.4 * s), 0x5b6270, [x, y + 0.3, z], [rnd(), rnd() * 3, 0], [1, 1.3, 1]), x, z); put(part(Ico(0.9 * s), SNOW, [x, y + 1.6 * s, z], [0, rnd() * 3, 0], [1, 0.4, 1]), x, z); };
    for (const rg of REGIONS) {
      for (let i = 0, k = 0; i < (rg.id === 'coast' ? 150 : 130) && k < 3000; k++) {
        const a = 118 + rnd() * (rg.D - 118 + rg.R + 14), p = (rnd() - 0.5) * 2 * (rg.R + 16), s = 0.9 + rnd() * 0.9, { x, z } = fromAxis(rg, a, p);
        if (Math.hypot(x, z) < OUTER_R + 1 || rDist(rg, x, z) < 2.5 || groundH(x, z) < 0.4 || (rg.id === 'coast' && z > SEA_Z - 6)) continue;
        if (rg.cliff === 'rock') crag(x, z, s); else deco(x, z, s);
        i++;
      }
    }
    // 凍った海の氷山と、海岸のふちの氷のかたまり
    for (let i = 0; i < 70; i++) {
      const x = (rnd() - 0.5) * 380, z = SEA_Z + 6 + rnd() * 120, h = 3 + rnd() * 9, w = 3 + rnd() * 6;
      if (Math.hypot(x - COAST.x, z - COAST.z) < COAST_R + 6) continue;
      put(part(Cone(w, h, 5), 0xd6eef8, [x, h / 2 - 0.5, z], [0, rnd() * 3, 0]), x, z);
      put(part(Ico(w * 0.7), 0xeaf7fc, [x + w * 0.3, 0.4, z], [0, rnd() * 3, 0], [1, 0.45, 1]), x, z);
    }
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU, x = COAST.x + Math.cos(a) * (COAST_R + 1.8), z = COAST.z + Math.sin(a) * (COAST_R + 1.8);
      if (z < SEA_Z - 6) continue;
      put(part(Ico(1.2 + rnd() * 1.3), rnd() < 0.5 ? 0xd6eef8 : 0xc2e2f0, [x, 0.4, z], [rnd(), rnd() * 3, 0], [1, 0.8 + rnd() * 0.6, 1]), x, z);
    }
    // 雪だまり（村の中と雪原）
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = 16 + rnd() * 34, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const pt = part(Ico(0.4 + rnd() * 0.6), 0xe8eef8, [x, 0, z], [0, rnd() * 3, 0], [1.6, 0.28, 1.2]);
      if (railDist(x, z) > 2) put(pt, x, z); // トロッコの線路の上には置かない
    }
    for (let i = 0; i < 160; i++) {
      const a = rnd() * TAU, r = RIDGE_OUT + 3 + rnd() * (OUTER_R - RIDGE_OUT - 5), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - AREAS.lake.x, z - AREAS.lake.z) < LAKE_R + 2) continue;
      const pt = part(Ico(0.5 + rnd() * 0.9), 0xe8eef8, [x, 0, z], [0, rnd() * 3, 0], [1.7, 0.3, 1.3]);
      if (railDist(x, z) > 2.4) put(pt, x, z);
    }
    for (const list of sect) {
      if (!list.length) continue;
      const m = meshOf(merged(list));
      m.castShadow = false;
      scene.add(m);
    }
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

  // 章が変わるときの花火: 地面から打ち上がって、空で球状にはじける
  const fwGeo = Ico(0.22);
  const FW_COL = [0xffd24a, 0xff6a8a, 0x7cf0ff, 0x9dff7a, 0xffa04a, 0xc89bff, 0xffffff];
  function firework(x, z, color) {
    const rocket = new THREE.Mesh(fwGeo, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
    const top = 7 + R() * 4;
    scene.add(rocket);
    tween(0.55, (k) => rocket.position.set(x, 0.5 + (top - 0.5) * (1 - (1 - k) ** 2), z), () => {
      scene.remove(rocket); rocket.material.dispose();
      snd.play('pop');
      const n = 30;
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(fwGeo, new THREE.MeshBasicMaterial({ color: R() < 0.2 ? 0xffffff : color, transparent: true, depthWrite: false }));
        // 球面上にほぼ均等に散らす
        const yv = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - yv * yv), a = i * 2.39996;
        const dx = Math.cos(a) * rr, dz = Math.sin(a) * rr, sp = 3.2 + R() * 1.2;
        scene.add(m);
        tween(1.3 + R() * 0.4, (k) => {
          const e = 1 - (1 - k) ** 3;
          m.position.set(x + dx * sp * e, top + yv * sp * e - k * k * 2.2, z + dz * sp * e);
          m.scale.setScalar(1.3 - k); m.material.opacity = 1 - k * k;
        }, () => { scene.remove(m); m.material.dispose(); });
      }
    });
  }
  const wait = (s, fn) => tween(s, () => {}, fn);
  // 章の演出: 花火・カメラの揺れとズーム・ファンファーレ・画面のタイトル（UI 側）
  let camShake = 0, camPulse = 0;
  function chapterFx(n, clear) {
    ui.chapter = { k: (ui.chapter?.k || 0) + 1, n, clear, icon: n > 10 ? '🌸' : CH_ICON[n], name: n > 10 ? '春が来た' : CH_NAME[n], intro: n > 10 ? '永遠の灯がともり、長い冬が終わった' : CH_INTRO[n] };
    snd.play('chapter');
    camShake = 0.6; camPulse = 1;
    const cnt = n > 10 ? 16 : 10;
    for (let i = 0; i < cnt; i++) {
      wait(0.15 + i * 0.32 + R() * 0.1, () => {
        const a = R() * TAU, d = 4 + R() * 7;
        firework(player.x + Math.cos(a) * d, player.z + Math.sin(a) * d - 3, FW_COL[(i + n) % FW_COL.length]);
      });
    }
    burst(player.x, player.z, 0xffe9a8, 28, 0.5);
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
  function makeWolf(boss = false, opt = {}) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    if (boss || opt.scale) inner.scale.setScalar(opt.scale || 2.1);
    const mat = new THREE.MeshLambertMaterial({ color: opt.color || (boss ? 0xf2f6fb : 0x8b929e), flatShading: true });
    const m = (geo, x, y, z, par = inner, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    m(WG.body, 0, 0.62, 0); m(WG.head, 0, 0.84, 0.66); m(WG.snout, 0, 0.75, 0.95);
    m(WG.ear, -0.12, 1.1, 0.6); m(WG.ear, 0.12, 1.1, 0.6);
    const tl = m(WG.tail, 0, 0.72, -0.75); tl.rotation.x = -0.6;
    if (opt.tail) { tl.scale.set(2.6, 2.6, 1.6); tl.position.set(0, 0.85, -0.95); }
    m(WG.eye, -0.1, 0.9, 0.875, inner, eyeMat); m(WG.eye, 0.1, 0.9, 0.875, inner, eyeMat);
    const legs = [[-0.17, 0.38], [0.17, 0.38], [-0.17, -0.38], [0.17, -0.38]].map(([x, z]) => {
      const l = new THREE.Group(); l.position.set(x, 0.45, z); inner.add(l); m(WG.leg, 0, 0, 0, l); return l;
    });
    return { g, inner, legs, mat, phase: 0 };
  }

  // 白熊（第3章のボス）: どっしりした体、黒い鼻
  function makeBear(opt = {}) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    inner.scale.setScalar(opt.scale || 1.55);
    const mat = new THREE.MeshLambertMaterial({ color: opt.color || 0xf3efe2, flatShading: true }), dk = lam(opt.eye || 0x22252b);
    if (opt.tusks) for (const x of [-0.14, 0.14]) { const t = new THREE.Mesh(Cone(0.05, 0.3, 4), lam(0xf1ead8)); t.position.set(x, 1.0, 1.6); t.rotation.x = -1.1; inner.add(t); }
    if (opt.mane) { const mn = new THREE.Mesh(Box(1.0, 0.35, 1.3), lam(opt.mane)); mn.position.set(0, 1.55, 0.1); inner.add(mn); }
    const m = (geo, x, y, z, par = inner, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    m(Box(0.95, 0.85, 1.7), 0, 1.0, 0); m(Box(0.85, 0.5, 0.7), 0, 1.45, -0.25);
    m(Box(0.6, 0.55, 0.6), 0, 1.18, 1.05); m(Box(0.34, 0.26, 0.32), 0, 1.06, 1.45);
    m(Box(0.12, 0.1, 0.06), 0, 1.15, 1.62, inner, dk);
    m(Box(0.07, 0.07, 0.03), -0.16, 1.3, 1.36, inner, dk); m(Box(0.07, 0.07, 0.03), 0.16, 1.3, 1.36, inner, dk);
    m(Box(0.15, 0.15, 0.08), -0.22, 1.5, 0.95); m(Box(0.15, 0.15, 0.08), 0.22, 1.5, 0.95);
    const legs = [[-0.3, 0.55], [0.3, 0.55], [-0.3, -0.55], [0.3, -0.55]].map(([x, z]) => {
      const l = new THREE.Group(); l.position.set(x, 0.72, z); inner.add(l); m(Box(0.3, 0.72, 0.34).translate(0, -0.36, 0), 0, 0, 0, l); return l;
    });
    return { g, inner, legs, mat, phase: 0 };
  }

  // 大ヘラジカ（森の主）: 長い脚と大きな角
  function makeElk() {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.scale.setScalar(1.5);
    const mat = new THREE.MeshLambertMaterial({ color: 0x6e4a2e, flatShading: true }), ant = lam(0xe8dcc0);
    const m = (geo, x, y, z, par = inner, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    m(Box(0.8, 0.8, 1.7), 0, 1.5, 0); m(Box(0.4, 0.8, 0.4), 0, 2.0, 0.85).rotation.x = 0.5; m(Box(0.36, 0.36, 0.7), 0, 2.35, 1.2);
    m(Box(0.07, 0.07, 0.03), -0.12, 2.45, 1.56, inner, eyeMat); m(Box(0.07, 0.07, 0.03), 0.12, 2.45, 1.56, inner, eyeMat);
    for (const sx of [-1, 1]) { m(Box(0.9, 0.08, 0.35), sx * 0.55, 2.7, 1.0, inner, ant).rotation.z = sx * 0.35; for (let i = 0; i < 3; i++) m(Box(0.07, 0.4, 0.07), sx * (0.4 + i * 0.25), 2.95, 1.0, inner, ant); }
    const legs = [[-0.25, 0.6], [0.25, 0.6], [-0.25, -0.6], [0.25, -0.6]].map(([x, z]) => { const l = new THREE.Group(); l.position.set(x, 1.15, z); inner.add(l); m(Box(0.16, 1.15, 0.18).translate(0, -0.57, 0), 0, 0, 0, l); return l; });
    return { g, inner, legs, mat, phase: 0 };
  }
  // 大きな人型（雪男・ゴーレム・番人）
  function makeGiant(opt = {}) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.scale.setScalar(opt.scale || 2.4);
    const mat = new THREE.MeshLambertMaterial({ color: opt.color || 0xf3f6fa, flatShading: true });
    const m = (geo, x, y, z, par = inner, mm = mat) => { const o = new THREE.Mesh(geo, mm); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
    m(opt.rock ? Ico(0.55) : Box(0.9, 0.9, 0.6), 0, 1.25, 0); m(opt.rock ? Ico(0.33) : Box(0.5, 0.45, 0.45), 0, 1.95, 0.05);
    m(Box(0.1, 0.08, 0.03), -0.11, 2.0, 0.29, inner, opt.eye ? new THREE.MeshBasicMaterial({ color: opt.eye }) : eyeMat); m(Box(0.1, 0.08, 0.03), 0.11, 2.0, 0.29, inner, opt.eye ? new THREE.MeshBasicMaterial({ color: opt.eye }) : eyeMat);
    if (opt.face) m(Box(0.36, 0.24, 0.05), 0, 1.92, 0.27, inner, lam(opt.face));
    const limb = (x, y, h) => { const l = new THREE.Group(); l.position.set(x, y, 0); inner.add(l); m(Box(0.3, h, 0.32).translate(0, -h / 2, 0), 0, 0, 0, l); return l; };
    const legs = [limb(-0.25, 0.8, 0.8), limb(0.25, 0.8, 0.8), limb(-0.62, 1.6, 0.95), limb(0.62, 1.6, 0.95)];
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
    // 犬小屋とそり置き場
    kennel: () => merged([
      part(Box(1.5, 0.9, 1.3), 0x8a5d3b, [-0.4, 0.45, 0]),
      part(Cone(1.25, 0.7, 4), 0xb5473a, [-0.4, 1.25, 0], [0, Math.PI / 4, 0]),
      part(Box(0.5, 0.55, 0.06), DARK, [-0.4, 0.3, 0.66]),
      part(Box(0.08, 0.06, 1.6), 0x5a3d26, [0.75, 0.05, 0]), part(Box(0.08, 0.06, 1.6), 0x5a3d26, [1.35, 0.05, 0]),
      part(Box(0.75, 0.06, 1.1), WOOD, [1.05, 0.22, -0.1]),
      part(Box(0.06, 0.7, 0.06), WOOD, [0.75, 0.55, -0.6]), part(Box(0.06, 0.7, 0.06), WOOD, [1.35, 0.55, -0.6]), part(Box(0.66, 0.06, 0.06), WOOD, [1.05, 0.9, -0.6]),
    ]),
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
      // 木・石炭・肉の板（あとから使う資源の板は buildPileItems で別に作り、解放されたら出す）
      ...[-1.6, 0, 1.6].map((x) => part(Box(1.35, 0.14, 1.9), 0x9c7550, [x, 0.07, 0])),
      part(Box(0.12, 0.7, 0.12), WOOD, [-2.35, 0.35, -0.9]), part(Box(0.7, 0.45, 0.06), 0xd8c09a, [-2.35, 0.8, -0.9]),
    ]),
  };
  BLD.lodge = () => merged([
    part(Box(3.6, 1.5, 2.2), 0x7a5536, [0, 0.75, 0]),
    part(Box(3.9, 0.9, 2.6), SNOW, [0, 1.9, 0], [0, 0, 0], [1, 1, 1]),
    part(Cone(1.85, 1.0, 4), SNOW, [-1.0, 2.2, 0], [0, Math.PI / 4, 0], [1, 1, 0.75]),
    part(Cone(1.85, 1.0, 4), SNOW, [1.0, 2.2, 0], [0, Math.PI / 4, 0], [1, 1, 0.75]),
    part(Box(0.6, 0.9, 0.06), DARK, [0, 0.45, 1.11]),
    part(Box(0.45, 0.35, 0.06), 0xffd27a, [-1.1, 0.85, 1.11]), part(Box(0.45, 0.35, 0.06), 0xffd27a, [1.1, 0.85, 1.11]),
    part(Box(0.35, 0.9, 0.35), STONE, [1.3, 2.4, -0.5]),
  ]);
  BLD.ironmine = () => merged([
    part(Ico(2.0), 0x6a6470, [0, 0.5, -0.4], [0, 0, 0], [1.1, 0.8, 1]),
    part(Ico(1.0), SNOW, [0, 1.9, -0.5], [0, 0, 0], [1.3, 0.35, 1.1]),
    part(Box(1.2, 1.3, 0.6), 0x15161a, [0, 0.65, 1.15]),
    part(Box(0.16, 1.4, 0.16), WOOD, [-0.65, 0.7, 1.45]), part(Box(0.16, 1.4, 0.16), WOOD, [0.65, 0.7, 1.45]),
    part(Box(1.55, 0.2, 0.2), WOOD, [0, 1.4, 1.45]),
    part(Box(0.9, 0.5, 0.6), 0x4a4d55, [1.5, 0.35, 1.7]), part(Ico(0.25), 0xc0602a, [1.4, 0.65, 1.7]), part(Ico(0.2), 0x6a6470, [1.65, 0.62, 1.6]),
    part(Box(0.12, 0.06, 3), 0x555a62, [-0.25, 0.03, 2.6]), part(Box(0.12, 0.06, 3), 0x555a62, [0.25, 0.03, 2.6]),
  ]);
  BLD.quarry = () => merged([
    part(Box(2.2, 1.2, 1.8), 0x6d7f8e, [0, 0.6, 0]),
    part(Cone(1.8, 0.9, 4), SNOW, [0, 1.65, 0], [0, Math.PI / 4, 0]),
    part(Box(0.5, 0.8, 0.06), DARK, [0, 0.4, 0.91]), part(Box(0.4, 0.3, 0.06), 0xffd27a, [0.7, 0.8, 0.91]),
    part(Box(0.9, 0.5, 0.6), 0x4a4d55, [1.6, 0.35, 0.5]), part(Cyl(0.08, 0.12, 0.5, 6), CRY, [1.5, 0.75, 0.5], [0.2, 0, 0.3]), part(Cyl(0.07, 0.1, 0.4, 6), CRY2, [1.75, 0.7, 0.4], [-0.2, 0, -0.4]),
    part(Box(0.08, 1.0, 0.08), WOOD, [-1.5, 0.5, 0.6]), part(Box(0.5, 0.08, 0.08), 0xc8d0da, [-1.5, 1.0, 0.6]),
  ]);
  BLD.manor = () => merged([
    part(Box(4.6, 2.4, 2.6), 0x8a5d3b, [0, 1.2, 0]), part(Box(4.9, 0.25, 2.9), 0x5e3c24, [0, 2.45, 0]),
    part(Cone(2.0, 1.4, 4), SNOW, [-1.25, 3.25, 0], [0, Math.PI / 4, 0], [1.2, 1, 0.95]), part(Cone(2.0, 1.4, 4), SNOW, [1.25, 3.25, 0], [0, Math.PI / 4, 0], [1.2, 1, 0.95]),
    part(Box(0.8, 1.1, 0.06), DARK, [0, 0.55, 1.31]),
    ...[-1.6, -0.8, 0.8, 1.6].flatMap((x) => [part(Box(0.45, 0.4, 0.06), 0xffd27a, [x, 0.9, 1.31]), part(Box(0.45, 0.4, 0.06), 0xffd27a, [x, 1.85, 1.31])]),
    part(Box(0.4, 1.2, 0.4), STONE, [1.7, 3.4, -0.6]), part(Box(0.4, 1.2, 0.4), STONE, [-1.7, 3.4, -0.6]),
  ]);
  const workHut = (wall, extra) => merged([...hutParts(wall), ...extra]);
  BLD.obsmine = () => workHut(0x4a4440, [part(Box(0.9, 0.5, 0.6), 0x2c3038, [1.6, 0.35, 0.5]), part(Cone(0.14, 0.4, 4), OBS, [1.5, 0.75, 0.5]), part(Cone(0.12, 0.34, 4), OBS2, [1.75, 0.7, 0.4], [0.3, 0, 0.3]), part(Box(0.08, 1.0, 0.08), WOOD, [-1.5, 0.5, 0.6])]);
  BLD.gearworks = () => workHut(0x6a5a4a, [...gearGeo(0.45, 0xa08a5a, [1.2, 1.1, 0.92], [0, 0, 0]), ...gearGeo(0.3, 0x8a8f99, [-1.2, 1.0, 0.92], [0, 0, 0]), part(Box(0.4, 1.1, 0.4), STONE, [0.6, 2.1, -0.4])]);
  BLD.starhut = () => workHut(0x4f5a7a, [part(Cyl(0.08, 0.1, 1.0, 6), 0x2c3038, [1.3, 1.9, 0], [0, 0, -0.6]), part(Cyl(0.16, 0.12, 0.5, 8), 0xc8d0da, [1.6, 2.3, 0], [0, 0, -0.6]), part(Ico(0.2), 0xffe46a, [-1.5, 0.3, 0.6])]);
  BLD.watch = () => workHut(0x5a4a3a, [part(Cyl(0.06, 0.06, 2.6, 6), WOOD, [1.4, 1.3, 0.7]), part(Box(0.7, 0.45, 0.04), 0xc84a3a, [1.78, 2.35, 0.7]), part(Cone(0.12, 0.35, 4), 0xc8d0da, [-1.4, 1.75, 0.7]), part(Cyl(0.04, 0.04, 1.6, 5), WOOD, [-1.4, 0.8, 0.7])]);
  // 峠をふさぐ雪だまりと倒木
  const DRIFT = merged([
    part(Ico(3.2), SNOW, [0, 0, 0], [0, 0, 0], [2.4, 0.75, 1.1]),
    part(Ico(2.2), 0xe6edf7, [2.8, 0.3, 1.2], [0, 0, 0], [1.4, 0.8, 1]),
    part(Ico(2.0), 0xe6edf7, [-3.2, 0.2, -1], [0, 0, 0], [1.5, 0.8, 1]),
    part(Cyl(0.3, 0.35, 7, 7), 0x6e4a2e, [0.5, 1.6, 1.6], [0, 0.3, Math.PI / 2]),
    part(Cyl(0.28, 0.3, 6, 7), 0x6e4a2e, [-1, 2.2, 0.5], [0, -0.4, Math.PI / 2]),
  ]);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.92 });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
  const flameMat3 = new THREE.MeshBasicMaterial({ color: 0xffb03a });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  const coldGlow = new THREE.Color(0x2a2522), hotGlow = new THREE.Color(0xff7a2a);
  const flames = []; // {outer, inner, base}
  function makeFlame(scale, always = false) {
    const f = new THREE.Group();
    const o = new THREE.Mesh(Cone(0.9, 1.9, 7), flameMat), m = new THREE.Mesh(Cone(0.65, 1.5, 6), flameMat3), i = new THREE.Mesh(Cone(0.42, 1.0, 6), flameMat2);
    o.position.y = 0.95; m.position.set(0.15, 0.85, 0.1); m.rotation.y = 0.5; i.position.y = 0.5;
    const side = [0, 1, 2].map((k) => { const c = new THREE.Mesh(Cone(0.35, 1.0, 5), flameMat); const a = (k / 3) * TAU; c.position.set(Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55); f.add(c); return c; });
    f.add(o, m, i); f.scale.setScalar(scale); f.userData.side = side;
    flames.push({ f, base: scale, always });
    return f;
  }
  function makeHeater(always = false) {
    const g = new THREE.Group();
    g.add(meshOf(merged([part(Cyl(0.55, 0.65, 0.8, 8), 0x3a3f4a, [0, 0.4, 0]), part(Cyl(0.7, 0.55, 0.25, 8), 0x2c3038, [0, 0.9, 0])])));
    const fl = makeFlame(0.45, always); fl.position.y = 0.95; g.add(fl);
    if (always) {
      // 前哨キャンプ: ストーブ + 小さなテントと薪
      g.add(meshOf(merged([
        part(Cone(1.1, 1.6, 4), 0x5f7f9a, [-2.2, 0.8, -1.2], [0, Math.PI / 4, 0]), part(Cone(0.42, 0.6, 4), SNOW, [-2.2, 1.33, -1.2], [0, Math.PI / 4, 0]),
        ...logPile(1.8, -1.2), part(Box(0.12, 1.4, 0.12), WOOD, [1.6, 0.7, 1.4]), part(Box(0.9, 0.5, 0.06), 0xd8c09a, [1.6, 1.25, 1.4]),
      ])));
    }
    return g;
  }

  // のろし台: 石の柱の上で火が燃え続ける
  function makeBeacon() {
    const g = new THREE.Group();
    g.add(meshOf(merged([
      part(Cyl(0.75, 0.95, 0.5, 8), STONE, [0, 0.25, 0]), part(Cyl(0.45, 0.6, 1.6, 8), 0x5b6270, [0, 1.25, 0]),
      part(Cyl(0.85, 0.5, 0.4, 8), 0x2c3038, [0, 2.2, 0]), part(Ico(0.4), SNOW, [0.5, 0.45, 0.4], [0, 0, 0], [1, 0.4, 1]),
    ])));
    const fl = makeFlame(0.55, true); fl.position.y = 2.35; g.add(fl);
    return g;
  }
  // 灯台: 段階ごとに 土台 → 塔 → 灯室と光
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  let beam = null;
  function makeLighthouse() {
    const g = new THREE.Group();
    const base = meshOf(merged([
      part(Cyl(2.3, 2.6, 0.8, 10), STONE, [0, 0.4, 0]), part(Cyl(2.0, 2.0, 0.12, 10), 0x5b6270, [0, 0.85, 0]),
      ...[0, 1, 2, 3, 4, 5].map((i) => part(Box(0.35, 0.35, 0.35), 0x5b6270, [Math.cos(i * 1.05) * 2.3, 1.0, Math.sin(i * 1.05) * 2.3])),
    ]));
    const tower = meshOf(merged([
      ...[0, 1, 2, 3, 4].map((i) => part(Cyl(1.45 - i * 0.12, 1.57 - i * 0.12, 1.4, 10), i % 2 ? 0xc8443c : 0xf3efe6, [0, 1.6 + i * 1.4, 0])),
      part(Box(0.45, 0.8, 0.06), DARK, [0, 1.3, 1.55]),
      part(Cyl(1.3, 1.3, 0.18, 10), 0x2c3038, [0, 8.3, 0]),
    ]));
    const top = new THREE.Group();
    top.add(meshOf(merged([
      ...[0, 1, 2, 3, 4, 5].map((i) => part(Box(0.08, 1.1, 0.08), 0x2c3038, [Math.cos(i * 1.05) * 0.85, 8.95, Math.sin(i * 1.05) * 0.85])),
      part(Cone(1.15, 0.9, 10), 0xc8443c, [0, 9.95, 0]), part(Ico(0.14), 0x2c3038, [0, 10.45, 0]),
    ])));
    const lamp = new THREE.Mesh(Ico(0.45), lampMat); lamp.position.y = 8.9; top.add(lamp);
    beam = new THREE.Group(); beam.position.y = 8.9;
    for (const sgn of [1, -1]) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(2.2, 26, 16, 1, true), beamMat);
      c.rotation.x = sgn * Math.PI / 2; c.position.z = sgn * 13; beam.add(c);
    }
    top.add(beam);
    g.add(base, tower, top);
    g.userData.set = (lv) => { tower.visible = lv >= 2; top.visible = lv >= 3; };
    return g;
  }

  // 名所の建物: 段階 1 で土台、2 で完成（火や光）
  function makeLandmark(id) {
    const g = new THREE.Group(), a = new THREE.Group(), b = new THREE.Group();
    g.add(a, b);
    const A = (...ps) => a.add(meshOf(merged(ps))), B = (...ps) => b.add(meshOf(merged(ps)));
    const fire = (sc, x, y, z) => { const f = makeFlame(sc, true); f.position.set(x, y, z); b.add(f); };
    if (id === 'forge') {
      A(part(Box(3.2, 2.2, 2.4), 0x5b6270, [0, 1.1, 0]), part(Box(1.2, 1.0, 0.2), 0x15161a, [0, 0.8, 1.21]), part(Cyl(0.5, 0.6, 3, 8), STONE, [1, 3.4, -0.5]),
        part(Box(0.9, 0.45, 0.45), 0x2c3038, [-2.2, 0.75, 1]), part(Box(0.4, 0.5, 0.3), 0x2c3038, [-2.2, 0.25, 1]));
      B(part(Box(1.0, 0.8, 0.1), 0xff8a2a, [0, 0.75, 1.25]), part(Box(0.3, 0.2, 0.3), 0xffb03a, [-2.2, 1.05, 1]));
      fire(0.4, 1, 5, -0.5);
    } else if (id === 'shrine') {
      A(part(Box(3, 0.4, 2.6), STONE, [0, 0.2, 0]), part(Box(2, 1.4, 1.6), 0x8a4a2a, [0, 1.1, 0]), part(Cone(1.9, 1.0, 4), SNOW, [0, 2.3, 0], [0, Math.PI / 4, 0], [1, 1, 0.8]),
        part(Box(0.5, 0.8, 0.06), DARK, [0, 0.8, 0.81]),
        ...[-1.6, 1.6].flatMap((x) => [part(Box(0.25, 0.9, 0.25), STONE, [x, 0.45, 1.6]), part(Box(0.5, 0.35, 0.5), STONE, [x, 1.05, 1.6]), part(Cone(0.45, 0.35, 4), STONE, [x, 1.4, 1.6], [0, Math.PI / 4, 0])]));
      B(part(Box(0.3, 0.2, 0.3), 0xffd27a, [-1.6, 1.05, 1.6]), part(Box(0.3, 0.2, 0.3), 0xffd27a, [1.6, 1.05, 1.6]), part(Box(0.4, 0.35, 0.06), 0xffd27a, [0.6, 1.2, 0.81]));
    } else if (id === 'engine') {
      A(part(Box(3.6, 0.4, 2.6), STONE, [0, 0.2, 0]), part(Cyl(1.0, 1.0, 3.2, 10), 0x6d7584, [0, 1.4, 0], [0, 0, Math.PI / 2]),
        part(Cyl(0.3, 0.3, 2.4, 8), 0x55504a, [1.1, 2.6, -0.4]), part(Cyl(0.25, 0.25, 2.0, 8), 0x7a4a2a, [-1.0, 2.4, 0.4]),
        ...gearGeo(0.6, 0xa08a5a, [-1.65, 1.4, 0], [0, Math.PI / 2, 0]), ...gearGeo(0.4, 0x8a8f99, [1.65, 1.6, 0.3], [0, Math.PI / 2, 0]));
      B(part(Box(0.7, 0.5, 0.1), 0xff8a2a, [0, 1.3, 1.0]), part(Ico(0.3), 0xffb03a, [1.1, 3.9, -0.4]));
      fire(0.35, 1.1, 3.8, -0.4);
    } else if (id === 'observatory') {
      A(part(Cyl(2.2, 2.4, 0.6, 12), STONE, [0, 0.3, 0]), part(Cyl(1.7, 1.7, 1.6, 12), 0xe6e0d4, [0, 1.4, 0]),
        part(new THREE.SphereGeometry(1.75, 12, 6, 0, TAU, 0, Math.PI / 2), 0xc8d0da, [0, 2.2, 0]),
        part(Box(0.5, 0.8, 0.06), DARK, [0, 0.9, 1.7]));
      B(part(Cyl(0.18, 0.25, 2.2, 8), 0x2c3038, [0.6, 3.4, 0.4], [0.5, 0, -0.6]), part(Box(0.35, 0.3, 0.06), 0xffd27a, [0.9, 1.5, 1.6]));
    } else if (id === 'beaconpk') {
      A(part(Cyl(1.6, 1.9, 0.6, 8), STONE, [0, 0.3, 0]), ...[0, 1, 2, 3].map((i) => part(Cyl(0.18, 0.18, 2.2, 6), 0x6e4a2e, [0, 1.1, 0], [0.5, i * 0.8, 0])), part(Ico(0.6), 0x6e4a2e, [0, 1.0, 0], [0, 0, 0], [1, 0.6, 1]));
      fire(1.1, 0, 1.2, 0);
    } else if (id === 'clock') {
      A(part(Box(2.6, 5, 2.6), 0x8a8478, [0, 2.5, 0]), part(Box(2.8, 0.3, 2.8), 0x6d6560, [0, 5.1, 0]), part(Box(0.7, 1.2, 0.06), DARK, [0, 0.6, 1.31]));
      B(part(Box(2.2, 2.4, 2.2), 0x8a8478, [0, 6.4, 0]), part(Cone(1.9, 2.0, 4), 0x3f5a7a, [0, 8.6, 0], [0, Math.PI / 4, 0]),
        part(Cyl(0.85, 0.85, 0.08, 16), 0xf3efe6, [0, 6.4, 1.12], [Math.PI / 2, 0, 0]), part(Box(0.08, 0.6, 0.04), 0x22252b, [0, 6.6, 1.18]), part(Box(0.45, 0.08, 0.04), 0x22252b, [0.18, 6.4, 1.18]),
        part(Cyl(0.35, 0.5, 0.6, 8), 0xc0a040, [0, 7.4, 0]));
    } else if (id === 'flame') {
      A(part(Cyl(2.6, 2.9, 0.5, 8), 0x9fc6e6, [0, 0.25, 0]), part(Cyl(2.0, 2.3, 0.5, 8), 0xbfe3f2, [0, 0.75, 0]), part(Cyl(0.7, 1.0, 1.6, 8), 0xdff2fa, [0, 1.8, 0]), part(Cyl(1.1, 0.7, 0.4, 8), 0x8fc8e6, [0, 2.7, 0]));
      fire(1.3, 0, 2.8, 0);
    }
    g.userData.set = (lv) => { a.visible = lv >= 1; b.visible = lv >= 2; };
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
  // かまどの大きさ: Lv が上がると主に上へ伸びる（横に広がると資材置き場や強化の台にかぶるため）
  const setFurnScale = (k = 1) => furnace.scale.set((1 + (flv() - 1) * 0.012) * k, (1 + (flv() - 1) * 0.03) * k, (1 + (flv() - 1) * 0.012) * k);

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
    const s = furnace.scale.x, sy = furnace.scale.y;
    for (let i = 0; i < SPARK_N; i++) {
      const j = i * 3;
      sparkLife[i] -= dt;
      if (sparkLife[i] <= 0) {
        sparkLife[i] = 1.2 + R() * 1.2;
        sparkPos[j] = (R() - 0.5) * 1.6 * s; sparkPos[j + 1] = 3.2 * sy; sparkPos[j + 2] = (R() - 0.5) * 1.6 * s;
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
  const NODE = {
    wood: { r: 0.5, max: 4, regen: 35, full: TREE, stub: STUMP, col: 0.45 },
    coal: { r: 0.95, max: 6, regen: 45, full: ROCK, stub: PEBBLE, col: 0.9 },
    iron: { r: 0.95, max: 5, regen: 55, full: IRON_ROCK, stub: PEBBLE, col: 0.9 },
    fish: { r: 0.7, max: 3, regen: 40, full: FISH_HOLE, stub: FISH_ICE, col: 0, give: 'meat' },
    crystal: { r: 0.9, max: 4, regen: 70, full: CRYSTAL_ROCK, stub: ICE_CHIP, col: 0.85 },
    obsidian: { r: 0.9, max: 4, regen: 60, full: OBS_ROCK, stub: DARK_CHIP, col: 0.85 },
    scrap: { r: 0.9, max: 4, regen: 60, full: SCRAP, stub: PEBBLE, col: 0.85, give: 'gear' },
    star: { r: 0.7, max: 3, regen: 25, full: STAR_ROCK, stub: PEBBLE, col: 0.6 },
  };
  function addNode(type, x, z) {
    const D = NODE[type];
    const s = type === 'wood' ? 0.85 + rnd() * 0.4 : type === 'fish' ? 1 : 0.9 + rnd() * 0.3;
    const n = { type, give: D.give || type, x, z, r: D.r, max: D.max, regen: 0, shake: 0, res: null, s, inner: Math.hypot(x, z) < WORLD_R };
    n.amt = n.max;
    n.full = meshOf(D.full); n.stub = meshOf(D.stub);
    if (type === 'fish') n.full.castShadow = n.stub.castShadow = false;
    const ry = rnd() * TAU;
    for (const m of [n.full, n.stub]) { m.position.set(x, 0, z); m.rotation.y = ry; m.scale.setScalar(s); scene.add(m); }
    n.stub.visible = false;
    nodes.push(n);
  }
  const ROCKFIELDS = []; // 雪原の岩場の中心（ミニマップに出す）
  {
    const ok = (x, z, gap) => nodes.every((n) => Math.hypot(n.x - x, n.z - z) > gap) && WPADS.every((p) => p.id === 'kennel' || p.id === 'up_armor' || (Math.hypot(p.x - x, p.z - z) > 3.4 && Math.hypot(p.x - x, p.z + 2.4 - z) > 3));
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
    // ---- 尾根の外の雪原 ----
    const M = AREAS.mine, L = AREAS.lake;
    const nearArea = (x, z, gap) => Object.values(AREAS).some((A) => Math.hypot(x - A.x, z - A.z) < (A === L ? LAKE_R : A.r * 0.6) + gap) || Math.hypot(x - CARAVAN.x, z - CARAVAN.z) < 7;
    const outer = (x, z) => { const r = Math.hypot(x, z); return r > RIDGE_OUT + 3 && r < OUTER_R - 3; };
    tries = 0;
    while (nodes.filter((n) => n.type === 'iron').length < 16 && tries++ < 3000) {
      const a = rnd() * TAU, r = 4 + rnd() * 12, x = M.x + Math.cos(a) * r, z = M.z - 4 + Math.sin(a) * r;
      if (outer(x, z) && ok(x, z, 2.9) && Math.hypot(x - 0, z + 90) > 4) addNode('iron', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'fish').length < 9 && tries++ < 2000) {
      const a = rnd() * TAU, r = 3 + rnd() * (LAKE_R - 6), x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r;
      if (ok(x, z, 4)) addNode('fish', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'coal').length < 29 && tries++ < 3000) {
      const a = rnd() * TAU, r = RIDGE_OUT + 5 + rnd() * 60, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (outer(x, z) && !nearArea(x, z, 4) && ok(x, z, 8)) addNode('coal', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'wood').length < 215 && tries++ < 8000) {
      // 雪原の林: いくつかの塊にまとめる
      const c = Math.floor(rnd() * 9), ca = c * 0.7 + 0.4, cr = 80 + (c % 3) * 18;
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 13, x = Math.cos(ca) * cr + Math.cos(a) * r, z = Math.sin(ca) * cr + Math.sin(a) * r;
      if (outer(x, z) && !nearArea(x, z, 5) && ok(x, z, 2.6)) addNode('wood', x, z);
    }
    // 雪原の岩場: 林と林のあいだに、石の岩をまとめて置く（石材をまとめて掘れる場所）
    for (let c = 0; c < 9; c += 2) {
      const ca = c * 0.7 + 0.75, cr = 86 + (c % 4) * 8, cx = Math.cos(ca) * cr, cz = Math.sin(ca) * cr, want = nodes.length + 7;
      ROCKFIELDS.push({ x: cx, z: cz });
      tries = 0;
      while (nodes.length < want && tries++ < 600) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * 9, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (outer(x, z) && !nearArea(x, z, 4) && ok(x, z, 3.1)) addNode('coal', x, z);
      }
    }
    // トロッコの線路の上にあるものは横へよける（線路はほぼ南北なので東西へずらす）
    for (const n of nodes) {
      const need = (n.type === 'wood' ? 1.9 : 1.2) + n.r * n.s;
      if (railDist(n.x, n.z) >= need) continue;
      const sx = n.x < -4.4 ? -1 : 1;
      for (let i = 0; i < 40 && railDist(n.x, n.z) < need; i++) n.x += sx * 0.2;
      for (const m of [n.full, n.stub]) m.position.x = n.x;
    }
  }
  function deplete(n) {
    n.amt = 0; n.regen = NODE[n.type].regen;
    n.full.visible = false; n.stub.visible = true;
    burst(n.x, n.z, 0xffffff, 8, 0.8);
    rebuildColliders();
  }

  // =====================================================================
  // 当たり判定
  // =====================================================================
  let colliders = [];
  const extraCol = []; // 名所の岩など

  // =====================================================================
  // 雪原の名所
  // =====================================================================
  const steam = [];
  let wreckM = null;
  {
    const parts = [];
    const at = (A, dx, dz) => [A.x + dx, A.z + dz];
    const rock = (x, z, r, col = true) => { parts.push(part(Ico(r), STONE, [x, r * 0.3, z], [0, rnd() * 3, 0], [1, 0.7, 1]), part(Ico(r * 0.62), SNOW, [x, r * 0.78, z], [0, 0, 0], [1, 0.35, 1])); if (col) extraCol.push({ x, z, r: r * 0.9 }); };
    // 北の廃坑: 古いやぐら・線路・壊れたトロッコ
    {
      const [x, z] = at(AREAS.mine, -6, -9);
      parts.push(
        ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => part(Box(0.22, 5, 0.22), 0x4a3524, [x + a, 2.5, z + b], [0, 0, a * b * 0.05])),
        part(Box(2.4, 0.2, 2.4), 0x4a3524, [x, 4.9, z]), part(Cyl(0.7, 0.7, 0.2, 10), 0x3a3d45, [x, 5.4, z], [Math.PI / 2, 0, 0]),
        part(Box(2.6, 0.18, 0.18), 0x4a3524, [x, 2.6, z + 1], [0, 0, 0.5]),
        part(Ico(1.6), 0x5a5560, [x, 0.6, z - 2.4], [0, 0, 0], [1.6, 0.9, 1]), part(Box(1.3, 1.4, 0.5), 0x111216, [x, 0.7, z - 1.2]),
      );
      extraCol.push({ x, z, r: 1.6 }, { x, z: z - 2.4, r: 2.2 });
      for (let i = 0; i < 9; i++) parts.push(part(Box(1.4, 0.06, 0.18), 0x4a3524, [x + 0.2, 0.03, z + 2 + i * 0.9]));
      parts.push(part(Box(0.08, 0.08, 8), 0x555a62, [x - 0.3, 0.09, z + 5.6]), part(Box(0.08, 0.08, 8), 0x555a62, [x + 0.7, 0.09, z + 5.6]));
      // 壊れたトロッコ（直すと消えて、線路の上に新しいトロッコが出る）
      wreckM = meshOf(merged([part(Box(1.0, 0.6, 0.7), 0x6a4a3a, [x + 2.6, 0.35, z + 7.5], [0.2, 0.5, 1.3]), part(Ico(0.3), 0xc0602a, [x + 2.9, 0.2, z + 8.2])]));
      scene.add(wreckM);
    }
    // 温泉: 湯気の立つ池と岩
    {
      const { x, z } = AREAS.spring;
      const water = new THREE.Mesh(new THREE.CircleGeometry(SPRING_R, 28).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6fc6d8, emissive: 0x1a4a55 }));
      water.position.set(x, 0.04, z); water.receiveShadow = true; scene.add(water);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + rnd() * 0.2; rock(x + Math.cos(a) * (SPRING_R + 0.6), z + Math.sin(a) * (SPRING_R + 0.6), 0.6 + rnd() * 0.5, false); }
      const sm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(Ico(0.35 + rnd() * 0.3), sm.clone());
        const a = rnd() * TAU, r = rnd() * (SPRING_R - 1.5);
        m.userData = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, ph: rnd() * 4 };
        scene.add(m); steam.push(m);
      }
    }
    // 大狼の巣: 岩に囲まれたくぼ地と骨
    {
      const { x, z } = AREAS.den;
      for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU * 0.78 + 1.6; rock(x + Math.cos(a) * 11, z + Math.sin(a) * 11, 1.4 + rnd() * 1.2); }
      for (let i = 0; i < 10; i++) {
        const a = rnd() * TAU, r = 1 + rnd() * 6;
        parts.push(part(Cyl(0.07, 0.07, 0.8, 5), 0xf1ead8, [x + Math.cos(a) * r, 0.06, z + Math.sin(a) * r], [Math.PI / 2, rnd() * 3, 0]));
      }
      parts.push(part(Ico(0.4), 0xf1ead8, [x + 2, 0.2, z - 1], [0, 0, 0], [1.2, 0.8, 1]));
    }
    // 遭難キャラバン: 壊れたそりと荷箱、消えたたき火
    {
      const { x, z } = CARAVAN;
      parts.push(
        part(Box(1.4, 0.5, 2.6), 0x8a5d3b, [x - 4, 0.45, z - 2], [0.1, 0.4, 0.25]), part(Box(0.12, 0.12, 3.0), 0x3a2a1e, [x - 4.5, 0.12, z - 2], [0, 0.4, 0]),
        part(Box(1.2, 0.5, 2.4), 0x7a5536, [x + 4, 0.3, z + 1], [0, -0.6, -0.4]),
        part(Box(0.7, 0.6, 0.7), 0xa07a4a, [x + 1.5, 0.3, z - 3.5], [0, 0.3, 0]), part(Box(0.6, 0.5, 0.6), 0xa07a4a, [x - 1.5, 0.25, z + 3.8], [0, 0.8, 0]),
        part(Cyl(0.6, 0.7, 0.15, 8), 0x2a2522, [x, 0.07, z]),
      );
      extraCol.push({ x: x - 4, z: z - 2, r: 1.2 }, { x: x + 4, z: z + 1, r: 1.2 });
    }
    // 凍った湖の氷
    {
      const ice = new THREE.Mesh(new THREE.CircleGeometry(LAKE_R, 40).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0xcdeaf6, shininess: 90, specular: 0xffffff, transparent: true, opacity: 0.75 }));
      ice.position.set(AREAS.lake.x, 0.012, AREAS.lake.z); ice.receiveShadow = true; scene.add(ice);
      for (let i = 0; i < 12; i++) {
        const a = rnd() * TAU, r = rnd() * (LAKE_R - 3), x = AREAS.lake.x + Math.cos(a) * r, z = AREAS.lake.z + Math.sin(a) * r;
        parts.push(part(Box(2 + rnd() * 3, 0.01, 0.05), 0xffffff, [x, 0.02, z], [0, rnd() * 3, 0]));
      }
    }
    // ---- 第3章 ----
    const ice = (x, z, r, c = 0xbfe3f2, sy = 1.4) => parts.push(part(Ico(r), c, [x, r * 0.45 * sy, z], [rnd(), rnd() * 3, 0], [1, sy, 1]));
    // 氷河の洞窟: 青い氷の崖にあいた暗い穴
    {
      const { x, z } = AREAS.cave;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.55 + i * 0.13), r = 7 + rnd() * 1.5, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        ice(px, pz, 2.2 + rnd() * 1.4, i % 2 ? 0xa9d8ec : 0xc6e8f5, 1.6); extraCol.push({ x: px, z: pz, r: 2.2 });
      }
      parts.push(part(Ico(3.2), 0x9fd0e6, [x - 5, 1.6, z - 1], [0, 0.4, 0], [1, 1.3, 1.2]), part(Box(2.2, 2.4, 0.6), 0x0f2433, [x - 2.6, 1.2, z - 0.6], [0, 1.2, 0]));
      extraCol.push({ x: x - 5, z: z - 1, r: 3.2 });
      for (let i = 0; i < 6; i++) parts.push(part(Cone(0.25, 1.2, 5), 0xe6f7fd, [x - 4 + rnd() * 3, 2.6 + rnd(), z - 2 + rnd() * 2.5], [Math.PI, 0, 0]));
    }
    // 氷に閉ざされた難破船
    {
      const { x, z } = AREAS.wreck, rot = 0.5;
      const P2 = (dx, dz) => [x + Math.cos(rot) * dx + Math.sin(rot) * dz, z - Math.sin(rot) * dx + Math.cos(rot) * dz];
      const P3 = (dx, y, dz) => { const [a, b] = P2(dx, dz); return [a, y, b]; };
      const [hx, hz] = P2(0, 0);
      parts.push(
        part(Box(3.2, 1.8, 9), 0x5e3c24, [hx, 0.6, hz], [0.05, rot, 0.18]),
        part(Box(2.8, 0.2, 8.4), 0x8a5d3b, [hx, 1.55, hz], [0.05, rot, 0.18]),
        part(Cone(1.6, 2.4, 4), 0x5e3c24, P3(0, 0.6, 5.4), [Math.PI / 2, rot, Math.PI / 4]),
        part(Cyl(0.18, 0.22, 7, 7), 0x4a3524, P3(0, 4.6, -0.6), [0, 0, 0.32]),
        part(Box(2.6, 0.12, 0.12), 0x4a3524, P3(-0.6, 6, -0.6), [0, rot, 0.32]),
        part(Box(1.6, 1.8, 0.04), 0xd8cfb8, P3(-0.5, 5.2, -0.4), [0, rot, 0.5]),
      );
      for (const [dx, dz] of [[0, -3], [0, 2]]) { const [cx, cz] = P2(dx, dz); extraCol.push({ x: cx, z: cz, r: 2.3 }); }
      for (let i = 0; i < 8; i++) { const [ix, iz] = P2((rnd() - 0.5) * 6, (rnd() - 0.5) * 10); ice(ix, iz, 0.8 + rnd() * 0.6, 0xdff2fa, 0.7); }
    }
    // 灯台の岬の岩
    {
      const { x, z } = AREAS.cape;
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.3; if (Math.sin(a) < -0.3 && Math.abs(Math.cos(a)) < 0.6) continue; rock(x + Math.cos(a) * 5.2, z + Math.sin(a) * 5.2, 0.9 + rnd() * 0.6, false); }
    }
    const m = meshOf(merged(parts)); m.castShadow = true; scene.add(m);
  }
  // 地方への道をふさぐ壁（ひらくまで）
  const walls = Object.fromEntries(REGIONS.map((rg) => {
    const ps = [], [c1, c2] = rg.wall;
    for (let i = 0; i < 7; i++) ps.push(part(Ico(2 + (i % 3) * 0.5), i % 2 ? c1 : c2, [-7.5 + i * 2.5, 1.8, (i % 2) * 0.8], [i, i * 0.7, 0], [1, 1.7, 0.9]));
    ps.push(part(Ico(2.4), SNOW, [0, 4.2, 0.3], [0, 0, 0], [3.2, 0.4, 1]));
    const m = meshOf(merged(ps)), p = fromAxis(rg, OUTER_R + 1.5, 0);
    m.position.set(p.x, 0, p.z); m.rotation.y = Math.atan2(rg.ux, rg.uz); m.castShadow = false; scene.add(m);
    return [rg.id, m];
  }));

  // ---- 第4章〜第10章の地方の景色と仕掛け ----
  const lavaPools = [], vents = [], ribbons = [];
  const avalanche = { list: [], t: 4 };
  const ballGeo = Ico(1), ballMat = lam(0xf3f7fd);
  {
    const parts = [];
    const rock = (x, z, r, col = true, c = STONE) => { parts.push(part(Ico(r), c, [x, r * 0.3, z], [0, rnd() * 3, 0], [1, 0.7, 1]), part(Ico(r * 0.62), SNOW, [x, r * 0.78, z], [0, 0, 0], [1, 0.35, 1])); if (col) extraCol.push({ x, z, r: r * 0.9 }); };
    const at = (rg, f, s2) => W(rg, f, s2);
    // 火の谷: 溶岩の池・湯気の噴き出し口・黒い岩
    {
      const rg = REG.volcano;
      const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff5a1a }), lavaMat2 = new THREE.MeshBasicMaterial({ color: 0xffc04a });
      for (const [f, s2, r] of [[6, -8, 4.5], [14, 6, 3.5], [-2, -18, 3]]) {
        const { x, z } = at(rg, f, s2);
        const d1 = new THREE.Mesh(new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2), lavaMat), d2 = new THREE.Mesh(new THREE.CircleGeometry(r * 0.55, 16).rotateX(-Math.PI / 2), lavaMat2);
        d1.position.set(x, 0.05, z); d2.position.set(x + 0.4, 0.07, z - 0.3); scene.add(d1, d2);
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; parts.push(part(Ico(0.7 + rnd() * 0.4), 0x2a2522, [x + Math.cos(a) * (r + 0.4), 0.2, z + Math.sin(a) * (r + 0.4)], [rnd(), rnd() * 3, 0], [1, 0.6, 1])); }
        extraCol.push({ x, z, r: r + 0.3 }); lavaPools.push({ x, z, r, m: d2 });
      }
      for (const [f, s2] of [[-14, -2], [-4, 4], [4, 14], [12, -4], [20, -12], [-2, -6]]) {
        const { x, z } = at(rg, f, s2);
        parts.push(part(Cyl(0.9, 1.2, 0.35, 8), 0x3a3330, [x, 0.17, z]), part(Cyl(0.5, 0.5, 0.37, 8), 0x15161a, [x, 0.18, z]));
        const col = new THREE.Mesh(Cyl(0.6, 1.1, 1, 8).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
        col.position.set(x, 0.2, z); col.visible = false; scene.add(col);
        vents.push({ x, z, ph: rnd() * 9, col, hit: false });
      }
      for (let i = 0; i < 14; i++) {
        const a = rnd() * TAU, r = 10 + rnd() * 17, { x, z } = at(rg, Math.cos(a) * r, Math.sin(a) * r);
        if (extraCol.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 3) && WPADS.every((q) => Math.hypot(q.x - x, q.z - z) > 5)) rock(x, z, 1 + rnd() * 0.8, true, 0x3a3330);
      }
    }
    // 樹氷の森: 千年樹と、ふちの白い木
    {
      const rg = REG.forest, { x, z } = AREAS.bigtree;
      const big = TREE.clone(); big.scale(4.2, 4.6, 4.2); big.translate(x, -0.6, z); parts.push(big);
      parts.push(part(Ico(2), SNOW, [x + 1.5, 0.2, z + 1], [0, 0, 0], [1.6, 0.4, 1.3]));
      extraCol.push({ x, z, r: 2.6 });
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * TAU + rnd() * 0.1, r = 25 + rnd() * 4, q = at(rg, Math.cos(a) * r, Math.sin(a) * r);
        if (Math.abs(perpOf(rg, q.x, q.z)) < GAP_W + 2 && alongOf(rg, q.x, q.z) < rg.D) continue;
        const t = TREE.clone(), sc = 1.1 + rnd() * 0.7; t.scale(sc, sc * 1.2, sc); t.translate(q.x, -0.2, q.z); parts.push(t);
        extraCol.push({ x: q.x, z: q.z, r: 0.6 });
      }
    }
    // 北の古い砦: くずれた石の壁と見張り塔の跡
    {
      const rg = REG.ruins, c0 = at(rg, 0, 0);
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU, la = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(la - Math.PI) < 0.4 || Math.abs(la) < 0.25 || Math.abs(Math.abs(la) - Math.PI / 2) < 0.2) continue; // 門と抜け道
        const q = at(rg, Math.cos(a) * 19, Math.sin(a) * 19), h = 1.2 + rnd() * 2.2;
        parts.push(part(Box(4.4, h, 1.2), 0x8a8478, [q.x, h / 2, q.z], [0, -Math.atan2(q.z - c0.z, q.x - c0.x) + Math.PI / 2, 0]), part(Box(4.5, 0.3, 1.3), SNOW, [q.x, h + 0.1, q.z], [0, -Math.atan2(q.z - c0.z, q.x - c0.x) + Math.PI / 2, 0]));
        extraCol.push({ x: q.x, z: q.z, r: 1.6 });
      }
      for (const [f, s2] of [[13, 13], [13, -13], [-13, 13], [-13, -13]]) {
        const q = at(rg, f * 1.05, s2 * 1.05);
        parts.push(part(Cyl(2, 2.3, 4 + rnd() * 2, 8), 0x7d776c, [q.x, 2.4, q.z]), part(Cyl(2.1, 2.1, 0.3, 8), SNOW, [q.x, 5.2, q.z]));
        extraCol.push({ x: q.x, z: q.z, r: 2.4 });
      }
    }
    // オーロラの高原: 立ち石の輪と、夜空のオーロラ
    {
      const rg = REG.aurora;
      for (let i = 0; i < 9; i++) { const q = at(rg, 6 + Math.cos((i / 9) * TAU) * 9, 8 + Math.sin((i / 9) * TAU) * 9); parts.push(part(Box(0.9, 2.6 + rnd(), 0.6), 0x7d8794, [q.x, 1.3, q.z], [0, rnd() * 3, 0.1])); extraCol.push({ x: q.x, z: q.z, r: 0.7 }); }
      const cols = [[0x4affb0, 0x2a7aff], [0x9a6aff, 0x4affd0], [0x4ad8ff, 0xc06aff]];
      cols.forEach(([c1, c2], k) => {
        const g = new THREE.PlaneGeometry(90, 26, 30, 1), cc = new Float32Array(g.attributes.position.count * 3), A = new THREE.Color(c1), B = new THREE.Color(c2);
        for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i), x = g.attributes.position.getX(i); const t = new THREE.Color().copy(A).lerp(B, (x / 90 + 0.5)).multiplyScalar(y > 0 ? 0.15 : 1); cc.set([t.r, t.g, t.b], i * 3); }
        g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        const q = at(rg, -10 + k * 14, -12 + k * 10);
        m.position.set(q.x, 42 + k * 6, q.z); m.rotation.set(-0.5, k * 0.9 + 0.3, 0);
        m.userData.base = g.attributes.position.array.slice(); m.frustumCulled = false;
        scene.add(m); ribbons.push(m);
      });
    }
    // 雪男の山: 大岩とほら穴
    {
      const rg = REG.yeti, cv = AREAS.cavern;
      parts.push(part(Ico(4.5), 0x6d7584, [cv.x - rg.ux * 3, 1.5, cv.z - rg.uz * 3], [0, 0.5, 0], [1.3, 1.1, 1.3]), part(Ico(3), SNOW, [cv.x - rg.ux * 3, 4.6, cv.z - rg.uz * 3], [0, 0, 0], [1.4, 0.4, 1.3]));
      const mouth = W(rg, 20, 0);
      parts.push(part(Box(3, 2.6, 0.5), 0x101418, [mouth.x, 1.3, mouth.z], [0, Math.atan2(rg.ux, rg.uz), 0]));
      extraCol.push({ x: cv.x - rg.ux * 3, z: cv.z - rg.uz * 3, r: 4.8 });
      for (let i = 0; i < 12; i++) {
        const a = rnd() * TAU, r = 8 + rnd() * 18, { x, z } = at(rg, Math.cos(a) * r, Math.sin(a) * r);
        if (extraCol.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 3) && WPADS.every((q) => Math.hypot(q.x - x, q.z - z) > 5) && Math.abs(perpOf(rg, x, z)) > 4) rock(x, z, 1.2 + rnd() * 1.3);
      }
    }
    // 凍った都: 家並みと凍った噴水
    {
      const rg = REG.city, pl = AREAS.plaza;
      const ice = new THREE.Mesh(new THREE.CircleGeometry(7.5, 28).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0xcdeaf6, shininess: 90, specular: 0xffffff, transparent: true, opacity: 0.8 }));
      ice.position.set(pl.x, 0.015, pl.z); ice.receiveShadow = true; scene.add(ice);
      parts.push(part(Cyl(1.8, 2, 0.6, 12), 0x8a8478, [pl.x, 0.3, pl.z]), part(Cyl(0.3, 0.4, 1.6, 8), 0x8a8478, [pl.x, 1.1, pl.z]), part(Cone(0.9, 1.4, 8), 0xdff2fa, [pl.x, 2.3, pl.z], [Math.PI, 0, 0]));
      extraCol.push({ x: pl.x, z: pl.z, r: 2 });
      const houses = [[-6, -20], [3, -21], [-16, -14], [20, 4], [16, 18], [4, 22], [-16, 4], [-22, -6], [24, -8], [-4, 20], [10, -24]];
      for (const [f, s2] of houses) {
        const q = at(rg, f, s2); if (WPADS.some((p2) => Math.hypot(p2.x - q.x, p2.z - q.z) < 5.5) || Math.abs(perpOf(rg, q.x, q.z)) < GAP_W + 1 && f < 0) continue;
        const h = 2.4 + rnd() * 1.6, ry = rnd() * 0.4 - 0.2 + Math.atan2(rg.ux, rg.uz);
        parts.push(part(Box(4, h, 3.4), rnd() < 0.5 ? 0x8a7a6a : 0x7a6a5a, [q.x, h / 2, q.z], [0, ry, 0]), part(Cone(2.9, 1.4, 4), SNOW, [q.x, h + 0.7, q.z], [0, ry + Math.PI / 4, 0], [1, 1, 0.85]),
          part(Box(0.4, 0.4, 3.5), 0xffd27a, [q.x, h * 0.6, q.z], [0, ry, 0], [1, 1, 1.01]));
        extraCol.push({ x: q.x, z: q.z, r: 2.4 });
      }
    }
    // 氷の塔: 空へのびる氷の塔と、まわりの氷柱
    {
      const rg = REG.tower, c0 = at(rg, 6, 0);
      for (let i = 0; i < 7; i++) parts.push(part(Cyl(5 - i * 0.65, 5.4 - i * 0.65, 7, 6), i % 2 ? 0xbfe3f2 : 0xa9d4e8, [c0.x, 3.5 + i * 7, c0.z], [0, i * 0.4, 0]));
      parts.push(part(Cone(1.2, 8, 6), 0xdff2fa, [c0.x, 53, c0.z]));
      extraCol.push({ x: c0.x, z: c0.z, r: 5.6 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + 0.2, r = 12 + rnd() * 12, { x, z } = at(rg, 6 + Math.cos(a) * r, Math.sin(a) * r), h = 3 + rnd() * 5;
        if (WPADS.some((p2) => Math.hypot(p2.x - x, p2.z - z) < 5) || Math.abs(perpOf(rg, x, z)) < GAP_W && alongOf(rg, x, z) < rg.D) continue;
        parts.push(part(Cone(0.9, h, 5), 0xcfeaf6, [x, h / 2, z], [0.1, rnd() * 3, 0.08])); extraCol.push({ x, z, r: 0.9 });
      }
    }
    const m = meshOf(merged(parts)); scene.add(m);
  }
  {
    // ---- 第3章: 氷河の洞窟の氷晶と、凍った海の釣り穴 ----
    let tries = 0;
    const ok = (x, z, gap) => nodes.every((n) => Math.hypot(n.x - x, n.z - z) > gap) && WPADS.every((p) => p.id === 'kennel' || p.id === 'up_armor' || (Math.hypot(p.x - x, p.z - z) > 3.4 && Math.hypot(p.x - x, p.z + 2.4 - z) > 3));
    const C = AREAS.cave, clear = (x, z, g) => extraCol.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + g);
    while (nodes.filter((n) => n.type === 'crystal').length < 12 && tries++ < 3000) {
      const a = rnd() * TAU, r = 2 + rnd() * 9, x = C.x + 4 + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
      if (inSouthArea(x, z, 3) && z < SEA_Z - 2 && clear(x, z, 1.5) && ok(x, z, 2.6)) addNode('crystal', x, z);
    }
    tries = 0;
    while (nodes.filter((n) => n.type === 'fish').length < 15 && tries++ < 2000) {
      const x = (rnd() - 0.5) * 50, z = SEA_Z + 3 + rnd() * 22;
      if (inSouthArea(x, z, 3) && clear(x, z, 2) && Math.hypot(x - AREAS.cape.x, z - AREAS.cape.z) > 8 && ok(x, z, 4)) addNode('fish', x, z);
    }
    // ---- 第4章〜: 地方ごとの資源 ----
    const scatter = (rg, type, n, f0, s0, r0, r1, gap) => {
      const want = nodes.filter((q) => q.type === type).length + n;
      for (let k = 0; k < 3000 && nodes.filter((q) => q.type === type).length < want; k++) {
        const a = rnd() * TAU, r = r0 + rnd() * (r1 - r0), { x, z } = W(rg, f0 + Math.cos(a) * r, s0 + Math.sin(a) * r);
        if (inReg(rg, x, z, 3) && Math.abs(perpOf(rg, x, z)) > 3 && clear(x, z, 1.5) && ok(x, z, gap)) addNode(type, x, z);
      }
    };
    scatter(REG.volcano, 'obsidian', 7, 6, -8, 6, 11, 2.6);
    scatter(REG.volcano, 'obsidian', 6, 10, 8, 4, 12, 2.6);
    scatter(REG.forest, 'wood', 50, 0, 0, 5, 24, 2.4);
    scatter(REG.ruins, 'scrap', 12, 0, 0, 4, 16, 2.8);
    scatter(REG.aurora, 'star', 12, 0, 0, 4, 25, 3);
    scatter(REG.city, 'scrap', 10, 0, 0, 9, 24, 2.8);
    scatter(REG.tower, 'crystal', 7, 0, 0, 12, 26, 3);
    scatter(REG.yeti, 'coal', 6, 0, 0, 6, 24, 4);
  }
  function rebuildColliders() {
    colliders = [{ x: 0, z: 0, r: 2.1 }];
    for (const n of nodes) if (NODE[n.type].col) colliders.push({ x: n.x, z: n.z, r: n.amt > 0 ? NODE[n.type].col * n.s : 0.25 });
    for (const c of extraCol) colliders.push(c);
    for (const p of pads) if (S.built[p.id] && KIND[p.kind].r) colliders.push({ x: p.x, z: p.z, r: KIND[p.kind].r });
  }
  function pushOut(o, rad) {
    for (const c of colliders) {
      const dx = o.x - c.x, dz = o.z - c.z, rr = c.r + rad;
      if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
      const d = Math.hypot(dx, dz);
      if (d < rr && d > 1e-4) { o.x = c.x + (dx / d) * rr; o.z = c.z + (dz / d) * rr; }
    }
    clampWorld(o, rad);
  }
  // 歩ける範囲: 村の盆地 + ひらいた峠の道 + 尾根の外の雪原
  function clampWorld(o, rad = 0.35) {
    let r = Math.hypot(o.x, o.z);
    if (r > OUTER_R) {
      // 外側の地方（ひらいた道と盆地）: 一番近い歩ける場所へ
      const cl = (v, a, b) => Math.max(a, Math.min(b, v));
      const cands = [{ x: o.x * OUTER_R / r, z: o.z * OUTER_R / r }];
      for (const rg of REGIONS) {
        if (!regOpen(rg) || alongOf(rg, o.x, o.z) < 100) continue;
        if (inReg(rg, o.x, o.z, rad)) return;
        cands.push(fromAxis(rg, cl(alongOf(rg, o.x, o.z), 125, rg.D), cl(perpOf(rg, o.x, o.z), -(GAP_W - rad), GAP_W - rad)));
        const dc = Math.hypot(o.x - rg.cx, o.z - rg.cz) || 1, kc = (rg.R - rad) / dc;
        cands.push({ x: rg.cx + (o.x - rg.cx) * kc, z: rg.cz + (o.z - rg.cz) * kc });
      }
      let best = cands[0], bd = 1e9;
      for (const c of cands) { const d = Math.hypot(c.x - o.x, c.z - o.z); if (d < bd) { bd = d; best = c; } }
      o.x = best.x; o.z = best.z; return;
    }
    if (r <= WORLD_R || r >= RIDGE_OUT) return;
    // 尾根の帯の中: 一番近い「出口」へ押し出す（峠の壁 / 盆地側 / 雪原側）
    const toIn = r - WORLD_R, toOut = RIDGE_OUT - r;
    let best = Math.min(toIn, toOut), fix = null;
    for (let i = 0; i < PASSES.length; i++) {
      if (!passOpen(i)) continue;
      const p = PASSES[i], along = o.x * p.dx + o.z * p.dz;
      if (along < 30) continue;
      const perp = o.z * p.dx - o.x * p.dz, w = PASS_W - rad, out = Math.abs(perp) - w;
      if (out <= 0) return; // 道の上
      if (out < best) { best = out; fix = { p, along, perp: Math.sign(perp) * w }; }
    }
    if (fix) { o.x = fix.p.dx * fix.along - fix.p.dz * fix.perp; o.z = fix.p.dz * fix.along + fix.p.dx * fix.perp; return; }
    const k = (toIn < toOut ? WORLD_R : RIDGE_OUT) / r;
    o.x *= k; o.z *= k;
  }
  // 0=村の盆地, 1=峠の道, 2=雪原
  const zoneOf = (x, z) => { const r = Math.hypot(x, z); return r <= WORLD_R + 0.5 ? 0 : r >= RIDGE_OUT - 0.5 ? 2 : 1; };
  // 尾根をまたぐ移動は峠を経由する（次に向かう地点を返す）
  function waypoint(o, tx, tz) {
    const a = zoneOf(o.x, o.z), b = zoneOf(tx, tz);
    if (a === 2 && b === 2) {
      // 雪原どうし: まっすぐ行くと尾根をかすめる（尾根のふちで押し戻されて進めない）なら、尾根の外側をまわる
      const ro = Math.hypot(o.x, o.z), dx = tx - o.x, dz = tz - o.z, L2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, -(o.x * dx + o.z * dz) / L2));
      if (Math.hypot(o.x + dx * k, o.z + dz * k) >= Math.min(RIDGE_OUT + 0.5, Math.hypot(tx, tz) - 0.2)) return null;
      if (ro < RIDGE_OUT + 0.5) return { x: o.x / ro * (RIDGE_OUT + 3), z: o.z / ro * (RIDGE_OUT + 3) }; // 尾根のふち: まず雪原側へ出る
      const ao = Math.atan2(o.z, o.x), df = ((Math.atan2(tz, tx) - ao + Math.PI) % TAU + TAU) % TAU - Math.PI;
      const a2 = ao + Math.sign(df) * Math.min(Math.abs(df), 0.3), r2 = Math.max(RIDGE_OUT + 4, Math.min(ro, Math.hypot(tx, tz)));
      return { x: Math.cos(a2) * r2, z: Math.sin(a2) * r2 };
    }
    if (a === b && a !== 1) return null;
    const open = PASSES.filter((_, i) => passOpen(i));
    if (!open.length) return null;
    const mouth = (p, side) => { const r = side ? RIDGE_OUT + 3 : WORLD_R - 3; return { x: p.dx * r, z: p.dz * r }; };
    if (a === 1) {
      // 峠の道の中: 目的地の側の出口へ
      let p = open[0], bd = 1e9;
      for (const q of open) { const d = Math.abs(o.z * q.dx - o.x * q.dz) + (o.x * q.dx + o.z * q.dz < 30 ? 1e6 : 0); if (d < bd) { bd = d; p = q; } }
      if (b === 1) return null;
      const m = mouth(p, b === 2);
      return Math.hypot(m.x - o.x, m.z - o.z) < 1.2 ? null : m;
    }
    // 峠の道の延長線上（入口の手前）にいれば、そのまま反対側の出口へ
    for (const q of open) {
      const along = o.x * q.dx + o.z * q.dz, perp = Math.abs(o.z * q.dx - o.x * q.dz);
      if (perp < PASS_W - 0.3 && (a === 0 ? along >= WORLD_R - 4 : along > 30 && along <= RIDGE_OUT + 4)) return mouth(q, a !== 2);
    }
    let p = open[0], bd = 1e9;
    for (const q of open) {
      const m1 = mouth(q, a === 2), m2 = mouth(q, a !== 2);
      const d = Math.hypot(m1.x - o.x, m1.z - o.z) + Math.hypot(m2.x - tx, m2.z - tz);
      if (d < bd) { bd = d; p = q; }
    }
    return mouth(p, a === 2);
  }
  // 裂け目の南と北をまたぐ移動は、裂け目の道（x=0）を通る
  // 地方の中と外をまたぐ移動は、裂け目の道（地方の軸の上）を通る
  function southWay(o, tx, tz) {
    const ra = regAt(o.x, o.z), rb = regAt(tx, tz);
    if (ra === rb) return null;
    if (ra) {
      if (!regOpen(ra)) return null;
      const out = rOut(ra);
      return alongOf(ra, o.x, o.z) > alongOf(ra, out.x, out.z) + 1 && Math.abs(perpOf(ra, o.x, o.z)) > GAP_W - 1.5 ? out : rIn(ra);
    }
    if (!regOpen(rb)) return null;
    // すでに裂け目の道に入っていれば奥へ（入口へ戻ろうとして入口で行ったり来たりしないように）
    if (alongOf(rb, o.x, o.z) > OUTER_R - 13 && Math.abs(perpOf(rb, o.x, o.z)) < GAP_W) return rOut(rb);
    const i = rIn(rb);
    return Math.hypot(o.x - i.x, o.z - i.z) > 1.5 ? i : rOut(rb);
  }
  // 峠・裂け目を経由して歩く。着いたら true
  //  働き手には見張りがつく: 目的地へ近づかないまま STUCK_WALK m 歩くか STUCK_T 秒たったら（道の判定の不具合で行ったり来たり・
  //  壁に引っかかる等）、目的地まで「近道」して着いたことにする。経路探索に何か不具合があっても、仕事（資材運び）は止まらない
  const WATCH_SCARE = [0, 45, 75, 120]; // 見張り小屋 Lv ごとの、ボスが働き場に近づかない秒数
  const STUCK_T = 25, STUCK_WALK = 90, stuckLog = [], delivered = {}; // delivered: 働き場ごとに運んだ数（確認用）
  function go(o, tx, tz, speed, dt, stop = 0.15) {
    const s = southWay(o, tx, tz);
    const w = waypoint(o, s ? s.x : tx, s ? s.z : tz) || s;
    const ox = o.x, oz = o.z;
    const arrived = w ? (moveTo(o, w.x, w.z, speed, dt, 0.3), false) : moveTo(o, tx, tz, speed, dt, stop);
    if (!o.job || arrived) { o.stuck = null; return arrived; }
    const d = Math.hypot(tx - o.x, tz - o.z);
    // 別の目的地になった・しばらく歩いていなかった（掘っていた等）なら、見張りをやり直す
    const now = S.day * DAY_LEN + S.time;
    let k = o.stuck;
    if (!k || Math.hypot(k.tx - tx, k.tz - tz) > 2 || now - k.at > 0.5) k = o.stuck = { tx, tz, best: d, t: 0, walk: 0 };
    k.at = now;
    if (d < k.best - 0.5) { k.best = d; k.t = 0; k.walk = 0; } else { k.t += dt; k.walk += Math.hypot(o.x - ox, o.z - oz); }
    if (k.t < STUCK_T && k.walk < STUCK_WALK) return false;
    // 近道: 目的地へ移す
    o.stuck = null;
    stuckLog.push({ kind: o.job.kind, pad: o.job.pad.id, task: o.task, from: [Math.round(o.x), Math.round(o.z)], to: [Math.round(tx), Math.round(tz)], day: S.day, time: Math.round(S.time) });
    if (stuckLog.length > 50) stuckLog.shift();
    if (o.g.visible) burst(o.x, o.z, 0xffffff, 8, 0.5);
    o.x = tx; o.z = tz; o.moving = false;
    pushOut(o, 0.35);
    return true;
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
    // 働き手: 建物や岩に正面からぶつかって進めないときは、横へよけて回り込む
    if (o.job && st > 1e-3 && d - Math.hypot(tx - o.x, tz - o.z) < st * 0.25) {
      const sd = o.side || (o.side = R() < 0.5 ? 1 : -1);
      o.x += (-dz / d) * st * sd; o.z += (dx / d) * st * sd;
      pushOut(o, 0.35);
    }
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
    const p = { ...d, pend: Object.fromEntries(TYPES.map((t) => [t, 0])), bld: null, inner: Math.hypot(d.x, d.z) < WORLD_R };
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
  const warmPads = pads.filter((p) => p.kind === 'outpost' || p.kind === 'beacon' || p.kind === 'lighthouse' || p.kind === 'landmark');
  const padLevel = (p) => S.built[p.id] || 0;
  function padCost(p) {
    const lv = padLevel(p);
    if (p.kind === 'up') return lv >= upMax(p.up) ? null : UPS[p.up].cost(lv + 1);
    if (p.kind === 'dyn') return (S.dyn || 0) >= DYN_MAX ? null : DYN_COST;
    return p.levels[lv] || null;
  }
  function padActive(p) {
    if (!p.gate(S)) return false;
    const c = padCost(p);
    // まだ解放されていない資源が要る段階は出さない（例: 第3章でかまど Lv13 の黒曜石）
    return !!c && !(c.flv && flv() < c.flv) && !TYPES.some((t) => c[t] && chOf(S.q) < UNLOCK[t]);
  }
  function padPos(p) {
    // 建った後の強化マスは建物の手前
    if (padLevel(p) > 0 && p.kind !== 'up' && p.kind !== 'furnace' && p.kind !== 'cart') return { x: p.x, z: p.z + 2.5 };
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
    if (p.kind === 'pass') { openPass(p, anim); return; }
    if (p.kind === 'gap') { openGap(REG[p.rg || 'coast'], anim); return; }
    if (p.kind === 'cart') { p.bld = buildCart(anim); return; }
    if (p.kind === 'heater' || p.kind === 'outpost') o = makeHeater(p.kind === 'outpost');
    else if (p.kind === 'beacon') o = makeBeacon();
    else if (p.kind === 'lighthouse') { o = makeLighthouse(); o.userData.set(padLevel(p)); }
    else if (p.kind === 'landmark') { o = makeLandmark(p.lm); o.userData.set(padLevel(p)); }
    else if (BLD[p.kind]) o = meshOf(BLD[p.kind]());
    else return;
    o.position.set(p.x, 0, p.z);
    scene.add(o);
    p.bld = o;
    if (p.kind === 'heater' || p.kind === 'outpost' || p.kind === 'beacon' || p.kind === 'lighthouse' || p.kind === 'landmark') p.heat = mkHeat(0.025);
    if (p.kind === 'pile') buildPileItems();
    if (anim) popIn(o);
  }
  // 峠の雪だまり（ひらくまで道をふさぐ）
  const drifts = PASSES.map((q) => {
    const m = meshOf(DRIFT);
    m.position.set(q.dx * 56, 0, q.dz * 56);
    m.rotation.y = Math.atan2(-q.dx, -q.dz);
    m.castShadow = false;
    scene.add(m);
    return m;
  });
  function openPass(p, anim) {
    const m = drifts[p.pass];
    if (!m.visible) return;
    if (!anim) { m.visible = false; return; }
    const q = PASSES[p.pass];
    for (let i = 0; i < 4; i++) burst(q.dx * (52 + i * 2.5), q.dz * (52 + i * 2.5), 0xffffff, 14, 1.2);
    snd.play('gust');
    tween(1.2, (k) => { m.scale.set(1 - k * 0.6, Math.max(0.01, 1 - k), 1 - k * 0.6); }, () => { m.visible = false; });
  }
  function openGap(rg, anim) {
    const m = walls[rg.id];
    if (!m.visible) return;
    if (!anim) { m.visible = false; return; }
    for (let i = 0; i < 5; i++) { const q = fromAxis(rg, OUTER_R + 1.5, -6 + i * 3); burst(q.x, q.z, rg.wall[1], 14, 1.5); }
    snd.play('gust');
    tween(1.2, (k) => { m.scale.set(1 - k * 0.5, Math.max(0.01, 1 - k), 1); }, () => { m.visible = false; });
  }
  // 暖かい範囲（いつも燃えている火）: 前哨キャンプ・のろし台・灯台
  const warmR = (p) => {
    const lv = S.built[p.id] || 0;
    if (!lv) return 0;
    return p.kind === 'outpost' ? OUTPOST_R : p.kind === 'beacon' ? 4.5 : p.kind === 'lighthouse' && lv >= 3 ? 9 : p.kind === 'landmark' && lv >= 2 ? LANDMARKS[p.lm].warm : 0;
  };
  function padTitle(p) {
    const lv = padLevel(p);
    if (p.kind === 'gap') return REG[p.rg || 'coast'].gapTitle;
    if (p.kind === 'landmark') return LANDMARKS[p.lm].names[Math.min(lv, 1)];
    if (p.kind === 'lighthouse') return ['', '🏮 灯台の土台', '🏮 灯台の塔', '🏮 灯台に火をともす'][lv + 1];
    if (p.title) return `${KIND[p.kind].icon} ${p.title}${p.kind === 'watch' && lv ? ` Lv${lv + 1}` : ''}`;
    if (p.kind === 'up') return `${UPS[p.up].icon} ${UPS[p.up].name} ${lv ? `Lv${lv}→${lv + 1}` : `Lv${lv + 1}`}`;
    if (p.kind === 'dyn') return `🧨 ダイナマイトを作る（${S.dyn || 0}/${DYN_MAX}本）`;
    if (p.kind === 'kennel') return lv ? `🛷 犬ぞり Lv${lv + 1}（犬 ${Math.min(dogCount(), lv + 1)}/${lv + 1}）` : '🛷 犬ぞりを作る';
    if (p.kind === 'furnace') return `🔥 かまど強化 Lv${flv() + 1}`;
    if (p.kind === 'pass') return `🏔️ ${PASSES[p.pass].name}の雪をどかす`;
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
    if (p.kind === 'dyn') {
      // レベルは上がらず、置き切るたびに1本できて台は空に戻る
      delete S.paid[p.id];
      S.dyn = Math.min(DYN_MAX, (S.dyn || 0) + 1);
      say(S.dyn === 1 && !S.dynHelp ? '🧨 ダイナマイトができた！村の外で「投げる」ボタン（F キー）を押すと投げられる' : `🧨 ダイナマイトができた！（${S.dyn}/${DYN_MAX}本）`, 4);
      S.dynHelp = 1;
      snd.play('level'); burst(p.x, p.z, 0xff6a3a, 16);
      save();
      return;
    }
    const lv = padLevel(p) + 1;
    S.built[p.id] = lv;
    delete S.paid[p.id];
    const pp = { x: p.x, z: p.z };
    if (p.kind === 'furnace') {
      say(`🔥 かまどが Lv${flv()} に！暖かい範囲が広がった`); snd.play('level');
      tween(0.55, (k) => setFurnScale(Math.max(0.01, backOut(k))));
      S.fuel = Math.min(maxFuel(), S.fuel + 40);
      burst(0, 0, 0xffb060, 24, 2);
    } else if (p.kind === 'up') {
      const top = lv >= upMax(p.up);
      if (p.up === 'armor') player.hp = Math.min(hpMax(), player.hp + 1);
      say(top && p.up === 'boots' ? '🥾 スノーブーツが最大 Lv10 に！この先は犬ぞりで速くなろう（第3章〜）'
        : top && p.up === 'coat' ? '🧥 毛皮のコートが最大 Lv10 に！次は工房の🛡️鉄のよろいでハートを増やそう'
        : p.up === 'armor' ? `🛡️ 鉄のよろいが Lv${lv} に！ハートが ${hpMax()} 個になった${top ? '（最大）' : ''}`
        : `${UPS[p.up].icon} ${UPS[p.up].name} が Lv${lv} になった！`, 3.5); snd.play('level');
      burst(p.x, p.z, 0xffe27a, 16);
    } else {
      if (lv === 1) placeBuilding(p, true);
      else { p.bld.userData.set?.(lv); popIn(p.bld); }
      const msg = {
        tent: '⛺ テント完成！寝床が増えた', pile: '📦 資材置き場ができた！仲間の集めた資材がここに貯まる',
        lumber: '🪓 木こり小屋！仲間が木を切ってくれる', mine: '⛏️ 炭鉱！仲間が石炭を掘ってくれる',
        heater: '🔥 ストーブ設置！周りが暖かい', stoker: '🛢️ 火夫小屋！かまどへの燃料補給を任せられる',
        hunter: '🏹 狩猟小屋！仲間が肉を獲ってくる', tower: '🗼 見張り台！オオカミを矢で追い払う', workshop: '🔨 工房！装備を強化できる',
        lodge: '🏠 長屋完成！寝床が6つ増えた', outpost: '🔥 前哨キャンプ！村の火が消えてもここは暖かい',
        ironmine: '⚒️ 採鉄所！仲間が鉄を掘って村まで運ぶ', pass: `🏔️ ${PASSES[p.pass]?.name}がひらけた！`,
        gap: REG[p.rg || 'coast'].gapMsg, beacon: '🔥 のろし台に火が灯った！そばは暖かい',
        quarry: '💎 氷晶採掘場！仲間が氷晶を掘って村まで運ぶ', lighthouse: '🏮 灯台の土台ができた！',
        manor: '🏛️ 大きな館が建った！寝床が20増えた', obsmine: '⚫ 黒曜石の採掘場！仲間が黒曜石を村まで運ぶ',
        gearworks: '⚙️ 歯車工房！仲間ががらくたから歯車を集めて運ぶ', starhut: '🌟 星見小屋！夜になると仲間が星のかけらを拾ってくる',
        landmark: p.lm && LANDMARKS[p.lm].msgs[0],
      }[p.kind];
      const lhMsg = ['', '', '🏮 灯台の塔が建った！あとは火をともすだけ', '🏮 灯台に火がともった！光が凍てつく海を照らす'];
      if (p.kind === 'landmark' && lv > 1) { say(LANDMARKS[p.lm].msgs[1], 4); snd.play('level'); }
      else if (p.kind === 'cart') { say(['', '🛤️ トロッコが直った！採鉄所の鉄を線路で村まで運ぶ', '🛤️ トロッコ Lv2！たくさん積めて速くなった。積み場で荷を降ろせる', '🛤️ トロッコ Lv3！もっと速く、採鉄所の働き手が1人増えた'][lv], 4); if (lv > 1) snd.play('level'); }
      else if (p.kind === 'watch') { say(`🛡️ ${p.title}${lv > 1 ? ` Lv${lv}` : ''}！護衛の仲間${lv}人が、働き場に近づくボスを追い払う（${WATCH_SCARE[lv]}秒）`, 4); if (lv > 1) snd.play('level'); }
      else if (p.kind === 'kennel') say(lv > 1 ? `🛷 犬ぞり Lv${lv}！犬を${lv}匹までつなげる` : dogCount() ? '🛷 犬ぞりができた！村の外では犬が引いてくれる。肉を背中に積んでおこう' : '🛷 犬ぞりができた！各地の迷い犬を探して連れ帰ろう', 4);
      else if (p.kind === 'outpost' && p.title) say(`🔥 ${p.title}！ここで暖まれる。倒れてもここで目覚める`);
      else say(p.kind === 'lighthouse' ? lhMsg[lv] || msg : lv > 1 ? `${KIND[p.kind].icon} ${KIND[p.kind].name} Lv${lv}！働き手が増えた` : msg);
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
    if (IN_KEY[it.type]) S[IN_KEY[it.type]]++;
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
  const pileItems = Object.fromEntries(TYPES.map((t) => [t, []]));
  const pileLabels = {}, pileBoards = {};
  const BOARD_COL = { iron: 0x7d7680, crystal: 0x8fb8d0, obsidian: 0x3a3346, gear: 0x8a7a5a, star: 0xd8c87a };
  // その資源の板を出すか（章で解放済み、またはすでに置いてある）
  const pileOpen = (t) => S.stock[t] > 0 || chOf(S.q) >= UNLOCK[t];
  function buildPileItems() {
    for (const t of TYPES) {
      if (BOARD_COL[t]) {
        const b = meshOf(part(Box(1.35, 0.14, 1.9), BOARD_COL[t], [PILE[t].x, 0.07, PILE[t].z]));
        b.visible = pileOpen(t); scene.add(b); pileBoards[t] = b;
      }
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
    fly(it.mesh, it.wp, pileTop(it.type), 0.3, () => { scene.remove(it.mesh); S.stock[it.type]++; if (IN_KEY[it.type]) S[IN_KEY[it.type]]++; });
  }
  function takeFromPile(t, carrier) {
    if (S.stock[t] <= 0 || carrier.space() <= 0) return false;
    S.stock[t]--;
    carrier.add(t, pileTop(t));
    sAt('pick', PILE[t].x, PILE[t].z, 0.6);
    return true;
  }
  const pileAt = (x, z) => S.built.pile ? TYPES.find((t) => pileOpen(t) && Math.abs(x - PILE[t].x) < 0.75 && Math.abs(z - PILE[t].z) < 1.05) : null;
  // 「降ろす」で置き場に置かれる範囲: 出ている板のどれかから 2.6 以内
  const nearPileArea = (x, z) => S.built.pile && TYPES.some((t) => pileOpen(t)
    && Math.hypot(Math.max(0, Math.abs(x - PILE[t].x) - 0.68), Math.max(0, Math.abs(z - PILE[t].z) - 0.95)) < 2.6);

  // =====================================================================
  // 鉱山トロッコ: 積み場にたまった荷を、線路で村の終点まで運んで資材置き場に入れる
  // =====================================================================
  const cart = { d: CART_DOCK, mode: 'dock', t: 0, g: null, ore: null, label: null };
  const dropStack = [];
  const cartLv = () => S.built.cart || 0;
  const sumOf = (o) => { let n = 0; for (const t in o) n += o[t] || 0; return n; };
  // 走っている途中でセーブされた荷は、積み場に戻しておく（読み込み時はトロッコが積み場にいる）
  for (const t in S.cartRide) S.cartWait[t] = (S.cartWait[t] || 0) + S.cartRide[t];
  S.cartRide = {};
  // Lv2 からはプレイヤーも積み場で荷を降ろせる
  const nearCart = (x, z) => cartLv() >= 2 && Math.hypot(x - CART_DROP.x, z - CART_DROP.z) < 2.4;
  function buildCart(anim) {
    if (wreckM) wreckM.visible = false;
    // 線路（枕木とレール）、積み場の台、終点の車止め
    const parts = [];
    let d = 0.4;
    while (d < RAIL_LEN) { const r = railAt(d); parts.push(part(Box(1.4, 0.06, 0.18), 0x4a3524, [r.x, 0.03, r.z], [0, r.a, 0])); d += 0.9; }
    RAIL_SEG.forEach((len, i) => {
      const [ax, az] = RAIL[i], [bx, bz] = RAIL[i + 1], a = Math.atan2(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      for (const o of [-0.5, 0.5]) parts.push(part(Box(0.08, 0.08, len + 0.1), 0x555a62, [mx + Math.cos(a) * o, 0.09, mz - Math.sin(a) * o], [0, a, 0]));
    });
    parts.push(part(Box(1.5, 0.16, 1.5), 0x6a4a30, [CART_DROP.x, 0.08, CART_DROP.z]));
    const [ex, ez] = RAIL[RAIL.length - 1];
    parts.push(part(Box(1.6, 0.5, 0.3), 0x7a5536, [ex, 0.25, ez + 0.6]), part(Box(0.2, 0.7, 0.2), 0x4a3524, [ex - 0.7, 0.35, ez + 0.75]), part(Box(0.2, 0.7, 0.2), 0x4a3524, [ex + 0.7, 0.35, ez + 0.75]));
    const rails = meshOf(merged(parts)); rails.castShadow = false; scene.add(rails);
    // トロッコ本体
    const g = new THREE.Group();
    g.add(meshOf(merged([
      part(Box(1.0, 0.55, 1.4), 0x6a4a3a, [0, 0.55, 0]),
      part(Box(1.06, 0.1, 1.46), 0x3a3d45, [0, 0.8, 0]), part(Box(1.06, 0.1, 1.46), 0x3a3d45, [0, 0.35, 0]),
      ...[[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.45], [0.5, 0.45]].map(([x, z]) => part(Cyl(0.2, 0.2, 0.1, 10), 0x2a2b30, [x, 0.2, z], [0, 0, Math.PI / 2])),
    ])));
    cart.ore = meshOf(merged([part(Ico(0.36), 0x6a6470, [-0.15, 0.85, -0.25], [0, 0, 0], [1.2, 0.6, 1]), part(Ico(0.32), 0x6a6470, [0.18, 0.85, 0.25], [0, 0, 0], [1.1, 0.6, 1]), part(Ico(0.12), 0xc0602a, [0.05, 1.02, 0])]));
    cart.ore.visible = false; g.add(cart.ore);
    scene.add(g);
    cart.g = g;
    cart.label = mkLabel('pile');
    // 積み場の台の上の荷（トロッコが出ているあいだは、ここに貯めておく）
    for (let i = 0; i < 27; i++) {
      const m = makeItem('iron'), c = i % 3, r = Math.floor(i / 3) % 3, l = Math.floor(i / 9);
      m.position.set(CART_DROP.x + (c - 1) * 0.42, 0.3 + l * 0.22, CART_DROP.z + (r - 1) * 0.42);
      m.visible = false; scene.add(m); dropStack.push(m);
    }
    placeCart();
    if (anim) burst(g.position.x, g.position.z, 0xffffff, 18);
    return g;
  }
  // トロッコが積み場にいて、まだ積めるか
  const cartRoom = () => cart.mode === 'dock' && sumOf(S.cartWait) < CART_LV[cartLv()].cap;
  // 台の上に見せる荷: トロッコが積み場にいるときは、積みきれない分だけ
  function showDropStack() {
    let skip = cart.mode === 'dock' ? CART_LV[cartLv()].cap : 0, i = 0;
    for (const t of TYPES) {
      for (let n = S.cartWait[t] || 0; n > 0 && i < dropStack.length; n--) {
        if (skip > 0) { skip--; continue; }
        const m = dropStack[i++];
        if (m.geometry !== ITEM_GEO[t]) m.geometry = ITEM_GEO[t];
        m.visible = true;
      }
    }
    for (; i < dropStack.length; i++) dropStack[i].visible = false;
  }
  const dropTop = () => {
    const n = Math.min(dropStack.length - 1, Math.max(0, sumOf(S.cartWait) - (cart.mode === 'dock' ? CART_LV[cartLv()].cap : 0)));
    return new V3(CART_DROP.x, 0.45 + Math.floor(n / 9) * 0.22, CART_DROP.z);
  };
  function placeCart() {
    const r = railAt(cart.d);
    cart.g.position.set(r.x, 0, r.z); cart.g.rotation.y = r.a;
  }
  // 荷を積み場へ（仲間もプレイヤーも）
  function toCart(it) {
    sAt('put', CART_DROP.x, CART_DROP.z, 0.6);
    // トロッコがいなければ（または満杯なら）、手前の台の上に置いておく
    const r = railAt(CART_DOCK), to = cartRoom() ? new V3(r.x, 0.9, r.z) : dropTop();
    S.cartWait[it.type] = (S.cartWait[it.type] || 0) + 1;
    fly(it.mesh, it.wp, to, 0.3, () => scene.remove(it.mesh));
  }
  function updCart(dt) {
    const lv = cartLv();
    if (!lv || !cart.g) return;
    const L = CART_LV[lv];
    if (cart.mode === 'dock') {
      const w = sumOf(S.cartWait);
      if (w > 0) cart.t += dt;
      if (w >= L.cap || (w > 0 && cart.t >= CART_WAIT)) {
        let k = L.cap;
        for (const t of TYPES) {
          const m = Math.min(k, S.cartWait[t] || 0);
          if (m) { S.cartRide[t] = (S.cartRide[t] || 0) + m; S.cartWait[t] -= m; k -= m; }
        }
        cart.mode = 'go'; cart.t = 0;
        sAt('pick', cart.g.position.x, cart.g.position.z, 0.8);
      }
    } else if (cart.mode === 'go') {
      cart.d += L.v * dt;
      if (cart.d >= RAIL_LEN) {
        cart.d = RAIL_LEN;
        for (const t in S.cartRide) { const m = S.cartRide[t]; S.stock[t] += m; if (IN_KEY[t]) S[IN_KEY[t]] += m; }
        S.cartRide = {};
        cart.mode = 'back';
        sAt('put', cart.g.position.x, cart.g.position.z, 0.8);
      }
    } else {
      cart.d -= L.v * dt;
      if (cart.d <= CART_DOCK) { cart.d = CART_DOCK; cart.mode = 'dock'; cart.t = 0; }
    }
    placeCart();
    const ride = sumOf(S.cartRide), wait = sumOf(S.cartWait);
    cart.ore.visible = ride > 0 || (cart.mode === 'dock' && wait > 0);
    if (cart.mode !== 'dock') cart.g.position.y = Math.abs(Math.sin(cart.d * 3)) * 0.03;
    showDropStack();
    const near = Math.hypot(cart.g.position.x - player.x, cart.g.position.z - player.z) < 20;
    cart.label.show = near;
    if (near) {
      cart.label.pos.set(cart.g.position.x, 2.0, cart.g.position.z);
      cart.label.set(cart.mode === 'dock' ? `🛤️ ${Math.min(wait, L.cap)}/${L.cap}` : (cart.mode === 'go' ? `🛤️ 村へ ${ride}` : '🛤️ もどり中') + (wait ? ` ・台に ${wait}` : ''));
    }
  }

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
  function dropItem(type, x, z, from, mine = false, spread = 0) {
    const m = makeItem(type);
    const a = R() * TAU, r = (mine ? 0.7 + R() * 0.8 : R() * 0.7) + R() * spread;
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
  const hpMax = () => HP_BASE + up('armor');
  player.hp = hpMax();
  // 背負っていた荷はセーブに残し、次に開いたときに背負い直す（古いセーブには carry がない）
  carryNow = () => { const c = {}; for (const it of player.carrier.items) c[it.type] = (c[it.type] || 0) + 1; return c; };
  if (S.carry) for (const t in S.carry) if (TYPES.includes(t)) for (let i = 0; i < Math.min(S.carry[t] | 0, 999); i++) player.carrier.add(t);
  const keys = new Set();
  const joy = { x: 0, z: 0 };

  // =====================================================================
  // 生存者
  // =====================================================================
  const people = [];
  function spawnPerson(state, x, z) {
    const p = makePerson(COATS[Math.floor(R() * COATS.length)], [0xeee6d8, 0x6a7a8a, 0xc8a46a, 0x9a4a3a][Math.floor(R() * 4)]);
    scene.add(p.g);
    const o = { p, g: p.g, x, z, face: R() * TAU, state, job: null, carrier: new Carrier(p.g, 4), t: R() * 2, task: '', tx: x, tz: z, node: null, moving: false, pers: pick(PERS_K), act: null, mate: null };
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
    // 火が入っている村では、みんな家（テント・長屋・館）で寝ていた想定で、順に出てくる
    const hs = S.everLit ? homes() : [];
    for (let i = 0; i < S.pop; i++) {
      const a = (i / Math.max(2, S.pop)) * TAU + 0.6, r = 3 + (i % 3) * 0.8;
      const o = spawnPerson(S.everLit ? 'idle' : 'sleep', Math.cos(a) * r, Math.sin(a) * r);
      if (hs.length) {
        const b = hs[i % hs.length], d = doorAt(b, (R() - 0.5) * 0.3);
        o.x = d.x; o.z = d.z; o.g.visible = false;
        o.door = { b, dir: 'wait', t: 0.6 + Math.floor(i / hs.length) * 0.9 + R() * 0.8 };
      }
    }
  }
  // ---- 家の出入り: 戸口から入って小さくなって消える／戸口から小さく出てきて歩き出す ----
  const DOOR_Z = { tent: 0.62, lodge: 1.11, manor: 1.31 };
  // 戸口（建物の中）と、その少し外
  const doorAt = (b, dx = 0) => ({ x: b.x + dx, z: b.z + (DOOR_Z[b.kind] || KIND[b.kind].r) - 0.25 });
  const doorOut = (b, dx = 0) => ({ x: b.x + dx, z: b.z + KIND[b.kind].r + 0.5 });
  function enterDoor(o, b) {
    const dx = Math.max(-0.25, Math.min(0.25, o.x - b.x));
    o.door = { b, dir: 'in', t: 0, x0: o.x, z0: o.z, ...(({ x, z }) => ({ x1: x, z1: z }))(doorAt(b, dx)) };
  }
  function exitDoor(o, b) {
    const dx = (R() - 0.5) * 0.3, a = doorAt(b, dx), c = doorOut(b, dx + (R() - 0.5) * 0.6);
    o.x = a.x; o.z = a.z; o.face = 0;
    o.door = { b, dir: 'out', t: 0, x0: a.x, z0: a.z, x1: c.x, z1: c.z };
  }
  const DOOR_T = 0.7;
  function updDoor(o, dt) {
    const d = o.door, g = o.g;
    if (d.dir === 'wait') {
      d.t -= dt; o.moving = false;
      if (d.t <= 0) exitDoor(o, d.b);
      return;
    }
    d.t += dt;
    const k = Math.min(1, d.t / DOOR_T), e = k * k * (3 - 2 * k);
    o.x = d.x0 + (d.x1 - d.x0) * e; o.z = d.z0 + (d.z1 - d.z0) * e;
    o.face = d.dir === 'in' ? Math.PI : 0;
    o.moving = true;
    // 入るときは小さくなって沈み、出るときは小さいところから大きく
    const sc = d.dir === 'in' ? 1 - 0.75 * e : 0.25 + 0.75 * e;
    g.visible = true; g.scale.setScalar(sc);
    if (k >= 1) {
      g.scale.setScalar(1);
      if (d.dir === 'in') { g.visible = false; o.moving = false; }
      if (d.dir === 'out') sAt('step', o.x, o.z, 0.3);
      o.door = null;
    }
  }
  let wildT = 6;
  function spawnWild() {
    let x = 13, z = 13;
    if (S.rescued > 0) {
      // 尾根の外がひらけたら、半分以上は雪原で見つかる
      const far = anyPass() && (R() < 0.6 || heatR() > WORLD_R - 10);
      for (let k = 0; k < 40; k++) {
        const a = R() * TAU, r = far ? RIDGE_OUT + 6 + R() * (OUTER_R - RIDGE_OUT - 12) : Math.min(heatR() + 6, WORLD_R - 6) + R() * Math.max(2, WORLD_R - 3 - Math.min(heatR() + 6, WORLD_R - 6));
        x = Math.cos(a) * r; z = Math.sin(a) * r;
        if (Math.hypot(x - AREAS.lake.x, z - AREAS.lake.z) > LAKE_R && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 1)) break;
      }
    }
    spawnPerson('wild', x, z);
  }
  // まとまって助けを待つ人たち（助けるまで毎回そこにいる）
  //  caravan=湖の向こうのキャラバン / wreck=難破船 / travel=灯台の光で来た旅人
  const GROUPS = {
    caravan: { at: CARAVAN, n: 4, r: 2.6, on: () => S.q >= CH2 + 8 },
    wreck: { at: { x: AREAS.wreck.x + 5, z: AREAS.wreck.z - 6 }, n: 6, r: 2.4, on: () => S.q >= CH3 + 1 },
    travel: { at: { x: 0, z: 202 }, n: 5, r: 2.4, on: () => S.built.lighthouse >= 3, msg: '🚶 灯台の光をたよりに、氷の海を人が渡ってきた！' },
    // 第4章〜（spread: ばらばらの場所にいる）
    miners: { at: W(REG.volcano, 16, 14), n: 5, r: 2.4, on: () => S.q >= CH[4] + 1, name: '鉱夫' },
    kids: { spread: [[18, -12], [10, 20], [-2, -22], [22, 8], [-14, 20]].map(([f, s2]) => W(REG.forest, f, s2)), n: 5, on: () => S.q >= CH[5] + 1, name: '迷子の子どもたち' },
    soldiers: { at: W(REG.ruins, 10, 8), n: 6, r: 2.4, on: () => S.q >= CH[6] + 1, name: '砦の兵士' },
    nomads: { at: W(REG.aurora, 16, -14), n: 5, r: 2.4, on: () => S.q >= CH[7] + 1, name: '遊牧の民' },
    climbers: { at: W(REG.yeti, 6, -16), n: 5, r: 2.4, on: () => S.q >= CH[8] + 1, name: '登山隊' },
    citizens: { at: W(REG.city, 14, 12), n: 8, r: 2.8, on: () => S.q >= CH[9] + 1, name: '都の人' },
    captives: { at: W(REG.tower, 14, 14), n: 6, r: 2.4, on: () => S.q >= CH[10] + 1, name: '塔の旅人' },
  };
  function spawnCaravan() {
    for (const k in GROUPS) {
      const G = GROUPS[k];
      if (S[k] <= 0 || !G.on() || people.some((o) => o.caravan === k)) continue;
      for (let i = 0; i < S[k]; i++) {
        const a = (i / G.n) * TAU + 0.4, sp = G.spread && G.spread[(G.n - S[k] + i) % G.spread.length];
        const o = spawnPerson('wild', sp ? sp.x : G.at.x + Math.cos(a) * G.r, sp ? sp.z : G.at.z + Math.sin(a) * G.r);
        o.caravan = k;
      }
      if (G.msg && running) { say(G.msg, 4.5); snd.play('found'); }
    }
  }
  const freeBeds = () => beds() - S.pop - people.filter((o) => o.state === 'follow').length;
  const groupReserve = () => {
    const g = QUESTS[S.q]?.grp;
    return g ? Math.max(0, S[g] - people.filter((o) => o.state === 'follow' && o.caravan === g).length) : 0;
  };

  function jobSlots() {
    const slots = [];
    for (const k of JOBS) for (const p of pads) if (p.kind === k) for (let i = 0; i < padLevel(p) + (k === 'ironmine' && padLevel(p) && cartLv() >= 3 ? 1 : 0); i++) slots.push({ kind: k, pad: p, i });
    return slots;
  }
  // 仲間が足りないときも、どの働き場にもまず1人ずつ入る（村を出た働き場ほど後回しで 0 人、にならないように）
  function assignJobs() {
    if (!lit()) return;
    const slots = jobSlots().sort((a, b) => a.i - b.i); // 1人目の枠を全部 → 2人目の枠を全部 → …
    const workers = people.filter((o) => o.job);
    const has = (s) => workers.find((w) => w.job.pad === s.pad && w.job.i === s.i);
    for (const s of slots) {
      if (has(s)) continue;
      let o = people.find((o) => o.state === 'idle' && !o.job);
      if (!o && s.i === 0) {
        // 暇な人がいない: 2人目以降で働いている人を、まだ誰もいない働き場へ回す
        for (let j = slots.length - 1; j >= 0 && !o; j--) {
          const w = slots[j].i > 0 && has(slots[j]);
          if (w && w.state === 'work') o = w;
        }
        if (!o) break;
        if (o.node) { o.node.res = null; o.node = null; }
        o.job = s; o.task = o.carrier.n && JOB_RES[s.kind] ? 'return' : ''; o.t = 0; o.stuck = null; o.g.visible = true;
        continue;
      }
      if (!o) break;
      endIdle(o);
      o.job = s; o.state = 'work'; o.task = ''; o.t = 0;
      workers.push(o);
    }
  }

  // =====================================================================
  // 暇な村人: 一人ひとりの個性で、暖かい範囲のあちこちで思い思いに過ごす
  // =====================================================================
  // 個性ごとの「やりたいことの重み」
  const PERS = {
    cozy: { warm: 4, coffee: 4, nap: 2, lap: 2, chat: 1, sit: 1 }, // 寒がり
    kid: { snowball: 4, sled: 4, snowman: 3, chase: 3, angel: 2, dance: 1 }, // やんちゃ
    chatty: { chat: 5, coffee: 2, lap: 2, dance: 1, stroll: 1 }, // おしゃべり
    artist: { guitar: 5, snowman: 3, watch: 2, sit: 1 }, // 職人肌
    walker: { stroll: 5, watch: 2, sled: 1, sit: 1 }, // 散歩好き
    sporty: { sled: 3, snowball: 3, exercise: 3, chase: 2, shovel: 1 }, // 体育会系
    dreamer: { sit: 3, lap: 3, guitar: 2, angel: 2, stroll: 1 }, // 夢見がち
    tidy: { shovel: 4, coffee: 3, watch: 2, warm: 1 }, // きれい好き
  };
  const PERS_K = Object.keys(PERS);
  // 夜は暖まる・眠る・弾き語り・コーヒーが増え、寒波の間はみんなかまどに寄る
  const NIGHT_W = { warm: 2, nap: 1.5, sit: 1.5, guitar: 1.5, coffee: 1.5, lap: 1.5, dance: 0.6, exercise: 0.3, snowman: 0.5, snowball: 0.5, chase: 0.5, shovel: 0.4, sled: 0.5 };
  const CAP = { guitar: 2, coffee: 3, sled: 4, warm: 5 }; // 同時にやれる人数（warm はかまど Lv を足す）
  const pick = (a) => a[Math.floor(R() * a.length)];
  const isNight = () => S.time > NIGHT_START && S.time < NIGHT_END;
  const idleR = () => Math.max(5, Math.min(heatR(), WORLD_R - 2) - 2);
  const fwd = (f) => ({ x: Math.sin(f), z: Math.cos(f) });
  const blocked = (x, z, m = 0.9) => Math.hypot(x, z) > idleR() || colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + m);
  // 暖かい範囲の中で、建物にかぶらない場所（面積に比例して散らばる）
  function freeSpot(r0 = 4, r1 = idleR(), cx = 0, cz = 0) {
    let s = null;
    for (let k = 0; k < 10; k++) {
      const a = R() * TAU, r = Math.sqrt(r0 * r0 + R() * (r1 * r1 - r0 * r0));
      s = { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
      if (!blocked(s.x, s.z)) return s;
    }
    return s;
  }

  // ---- 小道具 ----
  const GUITAR = merged([
    part(Box(0.36, 0.34, 0.1), 0xc8783a, [0, -0.12, 0]), part(Box(0.27, 0.24, 0.1), 0xc8783a, [0, 0.15, 0]),
    part(Box(0.1, 0.1, 0.02), DARK, [0, 0.04, 0.055]), part(Box(0.07, 0.56, 0.05), DARK, [0, 0.55, 0]),
    part(Box(0.11, 0.15, 0.05), DARK, [0, 0.9, 0]),
  ]);
  const MUG = merged([part(Cyl(0.075, 0.065, 0.15, 8), 0xd8483c, [0, 0, 0]), part(Cyl(0.06, 0.06, 0.01, 8), 0x5a3820, [0, 0.07, 0])]);
  const KETTLE = merged([
    ...[0, 1, 2, 3, 4, 5].map((i) => part(Ico(0.11), STONE, [Math.cos(i * 1.05) * 0.26, 0.06, Math.sin(i * 1.05) * 0.26])),
    part(Cone(0.13, 0.28, 6), 0xff8a2a, [0, 0.16, 0]),
    part(Box(0.5, 0.04, 0.06), DARK, [0, 0.3, 0]),
    part(Cyl(0.15, 0.19, 0.24, 8), 0x4a5060, [0, 0.44, 0]), part(Cyl(0.06, 0.08, 0.06, 8), 0x2e323c, [0, 0.59, 0]),
    part(Box(0.05, 0.05, 0.2), 0x4a5060, [0, 0.48, 0.2], [0.6, 0, 0]),
  ]);
  const SLED = merged([
    part(Box(0.6, 0.07, 1.05), 0xb0462e, [0, 0.2, 0]),
    part(Box(0.06, 0.06, 1.2), DARK, [-0.25, 0.05, 0]), part(Box(0.06, 0.06, 1.2), DARK, [0.25, 0.05, 0]),
    part(Box(0.05, 0.16, 0.05), DARK, [-0.25, 0.12, 0.3]), part(Box(0.05, 0.16, 0.05), DARK, [0.25, 0.12, 0.3]),
    part(Box(0.05, 0.16, 0.05), DARK, [-0.25, 0.12, -0.3]), part(Box(0.05, 0.16, 0.05), DARK, [0.25, 0.12, -0.3]),
    part(Box(0.6, 0.07, 0.28), 0xb0462e, [0, 0.3, 0.6], [-0.9, 0, 0]),
  ]);
  function addProp(a, geo, par = scene) {
    const m = meshOf(geo); par.add(m);
    (a.props ||= []).push(m);
    return m;
  }
  const puffGeo2 = Ico(0.09);
  function puffSteam(x, y, z) {
    const m = new THREE.Mesh(puffGeo2, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    const dx = (R() - 0.5) * 0.3, dz = (R() - 0.5) * 0.3;
    m.position.set(x, y, z); scene.add(m);
    tween(1.6, (k) => { m.position.set(x + dx * k, y + k * 1.1, z + dz * k); m.scale.setScalar(1 + k * 1.5); m.material.opacity = 0.6 * (1 - k); },
      () => { scene.remove(m); m.material.dispose(); });
  }

  function resetPose(p) {
    p.inner.rotation.set(0, 0, 0); p.inner.position.set(0, 0, 0);
    p.armL.rotation.z = p.armR.rotation.z = p.legL.rotation.z = p.legR.rotation.z = 0;
    p.legL.rotation.x = p.legR.rotation.x = 0; p.swing = 0;
  }
  const PAIR = ['chat', 'chase', 'lap'];
  const homes = () => pads.filter((p) => padLevel(p) > 0 && (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && Math.hypot(p.x, p.z) < idleR() + 1);
  // 一番近くで弾き語りしている人の音量
  function guitarVol() {
    let v = 0;
    for (const o of people) if (o.state === 'idle' && o.act?.k === 'guitar' && o.act.ph === 'do') v = Math.max(v, 1 - Math.hypot(o.x - player.x, o.z - player.z) / 18);
    return v;
  }
  function endIdle(o) {
    const a = o.act;
    if (!a) return;
    o.act = null; o.t = 0.5 + R() * 2;
    resetPose(o.p);
    // 家から出てくる（入りかけなら引き返す）
    if (a.inside && a.b) {
      if (o.door?.dir === 'in') { const d = o.door; o.door = { ...d, dir: 'out', t: DOOR_T * (1 - Math.min(1, d.t / DOOR_T)), x0: d.x1, z0: d.z1, x1: d.x0, z1: d.z0 }; }
      else if (!o.door) exitDoor(o, a.b);
    } else o.g.visible = true;
    for (const m of a.props || []) m.parent?.remove(m);
    // いっしょに遊んでいた相手も切り上げる
    const w = a.with;
    if (w && PAIR.includes(a.k) && w.act && w.act.with === o) endIdle(w);
  }
  // 相手を探す（暇で、手のはなせる人）
  const FREE = ['stroll', 'sit', 'watch', 'warm', 'shovel', 'dance', 'exercise'];
  const freeNow = (q) => q.state === 'idle' && !q.job && (!q.act || FREE.includes(q.act.k));
  function partner(o, maxD = 16, pred = () => true) {
    let best = null, bd = maxD;
    for (const q of people) {
      if (q === o || !freeNow(q) || !pred(q)) continue;
      const d = Math.hypot(q.x - o.x, q.z - o.z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  // 近くで弾き語り・コーヒーをしている人（まだ輪に入れる）
  function hostNear(o, k, maxD, maxG, ready = () => true) {
    let best = null, bd = maxD;
    for (const h of people) {
      const a = h.act;
      if (!a || a.k !== k || a.ph !== 'do' || !ready(a) || h.state !== 'idle') continue;
      const d = Math.hypot(h.x - o.x, h.z - o.z);
      if (d < bd && people.filter((q) => q.act?.host === h).length < maxG) { bd = d; best = h; }
    }
    return best;
  }

  const snowmen = [];
  const SNOWMAN = merged([
    part(Ico(0.46), SNOW, [0, 0.4, 0]), part(Ico(0.34), SNOW, [0, 0.98, 0]), part(Ico(0.25), SNOW, [0, 1.44, 0]),
    part(Cone(0.06, 0.26, 5), 0xff8a3a, [0, 1.42, 0.32], [Math.PI / 2, 0, 0]),
    part(Box(0.06, 0.06, 0.03), 0x222222, [-0.09, 1.52, 0.22]), part(Box(0.06, 0.06, 0.03), 0x222222, [0.09, 1.52, 0.22]),
    part(Box(0.05, 0.05, 0.03), 0x222222, [0, 1.06, 0.33]), part(Box(0.05, 0.05, 0.03), 0x222222, [0, 0.9, 0.33]),
    part(Box(0.05, 0.5, 0.05), WOOD, [-0.48, 1.1, 0], [0, 0, 0.9]), part(Box(0.05, 0.5, 0.05), WOOD, [0.48, 1.1, 0], [0, 0, -0.9]),
    part(Cyl(0.17, 0.19, 0.06, 8), DARK, [0, 1.64, 0]), part(Cyl(0.12, 0.13, 0.24, 8), DARK, [0, 1.78, 0]),
  ]);
  function addSnowman(x, z, face) {
    if (snowmen.length >= 8) snowmen[0].life = Math.min(snowmen[0].life, 1);
    const m = meshOf(SNOWMAN);
    m.position.set(x, 0, z); m.rotation.y = face; m.scale.setScalar(0.05);
    scene.add(m);
    const s = { m, life: 150 + R() * 90, k: 0.05 };
    snowmen.push(s);
    return s;
  }
  function updSnowmen(dt) {
    for (let i = snowmen.length - 1; i >= 0; i--) {
      const s = snowmen[i];
      s.life -= dt * (lit() ? 1 : 0.3);
      if (s.life < 1) {
        // とけて消える
        s.m.scale.set(s.k, s.k * Math.max(0.05, s.life), s.k);
        if (s.life <= 0) { scene.remove(s.m); snowmen.splice(i, 1); }
      } else s.m.scale.setScalar(s.k);
    }
  }
  const sballGeo = Ico(0.13);
  function throwBall(o, t) {
    const m = new THREE.Mesh(sballGeo, lam(SNOW));
    const to = new V3();
    o.p.swing = 0.28;
    fly(m, new V3(o.x, 1.4, o.z), () => to.set(t.x, 1.1, t.z), 0.5, () => {
      scene.remove(m);
      burst(t.x, t.z, 0xffffff, 5, 1.1);
      if (t.state !== 'idle') return;
      tween(0.3, (k) => { t.p.inner.position.y = Math.sin(k * Math.PI) * 0.2; }); // 当たってぴょん
      // 当てられたら、やり返すこともある
      if ((!t.act || FREE.includes(t.act.k)) && R() < (t.pers === 'kid' || t.pers === 'sporty' ? 0.8 : 0.35)) {
        endIdle(t); t.act = { k: 'snowball', ph: 'do', t: 4 + R() * 2, n: 1 + Math.floor(R() * 3), with: o, cd: 0.6 };
      }
    }, 0.9);
  }
  // そりの道: まっすぐ滑れる場所と向き
  function sledRun() {
    for (let k = 0; k < 14; k++) {
      const s = freeSpot(), f = R() * TAU, d = fwd(f);
      let ok = true;
      for (let i = 0; i <= 12 && ok; i += 1.5) ok = !blocked(s.x + d.x * i, s.z + d.z * i, 1.1);
      if (ok) return { s, f };
    }
    return null;
  }

  function startIdle(o) {
    const w = PERS[o.pers], night = isNight(), cnt = (k) => people.filter((q) => q.act?.k === k).length;
    const opts = [];
    for (const k in w) {
      let v = w[k] * (night ? NIGHT_W[k] ?? 1 : 1);
      if (blizz) v *= k === 'warm' ? 6 : k === 'coffee' || k === 'nap' || k === 'lap' ? 1 : 0.2;
      if (CAP[k] && cnt(k) >= CAP[k] + (k === 'warm' ? flv() : 0)) v = 0;
      if (o.lastK === k && k !== 'stroll') v *= 0.4; // 同じことばかりは続けない
      if (v > 0) opts.push([k, v]);
    }
    // ときどき家（テント・長屋・館）に帰る。夜と寒波の間はぐっと増える
    if (homes().length) opts.push(['home', 1.2 * (o.pers === 'cozy' ? 1.5 : 1) * (night ? 5 : 1) * (blizz ? 6 : 1)]);
    // 近くで弾き語りやコーヒーをしていたら、輪に入りたくなる
    const gh = hostNear(o, 'guitar', 16, 5), ch = hostNear(o, 'coffee', 12, 2, (a) => a.sub === 'drink');
    if (gh && !blizz) opts.push(['listen', 4]);
    if (ch) opts.push(['cafe', o.pers === 'cozy' || o.pers === 'chatty' || o.pers === 'tidy' ? 6 : 3]);
    let r = R() * opts.reduce((n, [, v]) => n + v, 0), k = 'stroll';
    for (const [kk, v] of opts) if ((r -= v) <= 0) { k = kk; break; }
    o.lastK = k;
    const A = (extra) => { o.act = { k, ph: 'go', walk: 0, ...extra }; o.act.t = o.act.ph === 'do' ? o.act.dur : 0; };
    const spot = freeSpot();
    switch (k) {
      case 'warm': {
        const a = R() * TAU, r = 2.8 + R() * 0.8;
        return A({ tx: Math.cos(a) * r, tz: Math.sin(a) * r, dur: 10 + R() * 14 });
      }
      case 'listen': case 'cafe': {
        const h = k === 'listen' ? gh : ch, c = k === 'listen' ? h : h.act.st, a = R() * TAU, rr = k === 'listen' ? 1.8 + R() * 1.2 : 1.1 + R() * 0.3;
        const tx = c.x + Math.cos(a) * rr, tz = c.z + Math.sin(a) * rr;
        if (blocked(tx, tz, 0.5)) break;
        // 弾き語りは、座って聴く人と踊りだす人がいる
        return A({ host: h, hostAct: h.act, tx, tz, fx: c.x, fz: c.z, dance: k === 'listen' && (o.pers === 'kid' || o.pers === 'chatty' || R() < 0.25), dur: 25 + R() * 30 });
      }
      case 'chat': case 'chase': {
        const q = partner(o, k === 'chase' ? 12 : 18, (q) => k !== 'chase' || q.pers === 'kid' || q.pers === 'sporty' || R() < 0.3);
        if (!q) break;
        endIdle(q);
        if (k === 'chat') {
          const mx = (o.x + q.x) / 2, mz = (o.z + q.z) / 2, d = Math.hypot(o.x - q.x, o.z - q.z) || 1;
          const ux = (o.x - q.x) / d, uz = (o.z - q.z) / d, dur = 9 + R() * 10;
          A({ with: q, tx: mx + ux * 0.65, tz: mz + uz * 0.65, dur });
          q.act = { k, ph: 'go', t: 0, walk: 0, with: o, tx: mx - ux * 0.65, tz: mz - uz * 0.65, dur };
        } else {
          A({ with: q, ph: 'do', it: true, dur: 12 + R() * 8 });
          q.act = { k, ph: 'do', t: o.act.dur, walk: 0, with: o, it: false, dur: o.act.dur };
        }
        return;
      }
      case 'lap': {
        // 膝枕: 恋人（いなければ、相手のいない人と仲良くなる）
        let q = o.mate;
        if (q && (!people.includes(q) || !freeNow(q))) break;
        if (!q) { q = partner(o, 20, (q) => !q.mate); if (!q) break; o.mate = q; q.mate = o; }
        endIdle(q);
        const f = R() * TAU, lap = { x: spot.x + fwd(f).x * 0.32, z: spot.z + fwd(f).z * 0.32 }, g = f + (R() < 0.5 ? 1 : -1) * Math.PI / 2;
        const L = { x: lap.x + fwd(g).x * 1.23, z: lap.z + fwd(g).z * 1.23 };
        if (blocked(L.x, L.z, 0.6)) break;
        const dur = 20 + R() * 15;
        A({ with: q, role: 'sit', tx: spot.x, tz: spot.z, f, dur });
        q.act = { k, ph: 'go', t: 0, walk: 0, with: o, role: 'lie', tx: L.x, tz: L.z, f: g, dur };
        return;
      }
      case 'snowball': {
        const q = partner(o, 12);
        if (!q) break;
        return A({ with: q, ph: 'do', n: 2 + Math.floor(R() * 3), cd: 0.3, dur: 12 });
      }
      case 'sled': {
        const run = sledRun();
        if (!run) break;
        return A({ tx: run.s.x, tz: run.s.z, sx: run.s.x, sz: run.s.z, f: run.f, runs: 2 + Math.floor(R() * 2), dur: 60 });
      }
      case 'watch': {
        const bs = pads.filter((p) => padLevel(p) > 0 && KIND[p.kind].r && p.kind !== 'up' && Math.hypot(p.x, p.z) < idleR() - 1);
        if (!bs.length) break;
        const b = pick(bs), a = R() * TAU, r = KIND[b.kind].r + 1.6 + R();
        const tx = b.x + Math.cos(a) * r, tz = b.z + Math.sin(a) * r;
        if (Math.hypot(tx, tz) > idleR()) break;
        return A({ tx, tz, fx: b.x, fz: b.z, dur: 5 + R() * 6 });
      }
      case 'home': {
        // 戸口（建物の手前）まで歩いて、中に入る
        const b = pick(homes()), { x: tx, z: tz } = doorOut(b, (R() - 0.5) * 0.6);
        return A({ tx, tz, fx: b.x, fz: b.z, b, dur: (night ? 50 : 20) + R() * 30 });
      }
      case 'nap': {
        const bs = homes();
        const b = bs.length ? pick(bs) : null, r0 = b ? KIND[b.kind].r + 1.2 : 0;
        const s = b ? freeSpot(r0, r0 + 1.8, b.x, b.z) : spot;
        return A({ tx: s.x, tz: s.z, dur: 15 + R() * 20 });
      }
      case 'stroll':
        return A({ tx: spot.x, tz: spot.z, legs: 2 + Math.floor(R() * 3), dur: 1 + R() * 3 });
      default: // その場でやること（雪だるま・弾き語り・コーヒー・踊り・体操・座る・寝転ぶ・雪かき）
        return A({ tx: spot.x, tz: spot.z, dur: { snowman: 9, guitar: 35, coffee: 30, dance: 8, exercise: 10, sit: 14, angel: 9, shovel: 10 }[k] * (0.8 + R() * 0.6) });
    }
    // 相手や場所が見つからなければ散歩
    o.lastK = 'stroll';
    o.act = { k: 'stroll', ph: 'go', t: 0, walk: 0, tx: spot.x, tz: spot.z, legs: 2, dur: 1 + R() * 2 };
  }

  // 着いたときの支度
  function arrive(o, a) {
    const f = fwd(o.face);
    if (a.k === 'snowman') a.sm = addSnowman(o.x + f.x * 0.9, o.z + f.z * 0.9, o.face + Math.PI);
    else if (a.k === 'guitar') { const g = addProp(a, GUITAR, o.p.inner); g.position.set(0.05, 0.82, 0.27); g.rotation.z = 1.1; }
    else if (a.k === 'coffee') {
      const st = addProp(a, KETTLE); st.position.set(o.x + f.x * 0.85, 0, o.z + f.z * 0.85);
      a.st = { x: st.position.x, z: st.position.z }; a.sub = 'brew'; a.c = 4;
    } else if (a.k === 'sled') {
      a.sled = addProp(a, SLED); a.sub = 'push'; a.c = 0; a.v = 0; o.face = a.f;
    }
    if (a.k === 'cafe') addMug(o, a);
  }
  function addMug(o, a) { const m = addProp(a, MUG, o.p.armR); m.position.set(0, -0.5, 0.1); }

  function updIdle(o, dt) {
    if (!o.act) { o.t -= dt; o.moving = false; if (o.t <= 0) startIdle(o); return; }
    const a = o.act, p = o.p, w = a.with;
    // 二人でやること（おしゃべり・鬼ごっこ・膝枕）は、相手が抜けたら終わり。雪合戦は相手がその場にいればよい
    if (w && (w.state !== 'idle' || (a.k !== 'snowball' && (!w.act || w.act.with !== o)))) { endIdle(o); return; }
    // 輪に入っている人は、主がやめたら散る
    if (a.host && (a.host.state !== 'idle' || a.host.act !== a.hostAct)) { endIdle(o); return; }
    if (a.ph === 'go') {
      a.walk += dt;
      const sp = a.k === 'stroll' || a.k === 'nap' ? 1.5 : a.k === 'warm' || a.k === 'lap' ? 1.8 : 2.4;
      if (moveTo(o, a.tx, a.tz, sp, dt, 0.3)) { a.ph = 'do'; a.t = a.dur; arrive(o, a); }
      else if (a.walk > 18) endIdle(o); // 引っかかったらあきらめる
      return;
    }
    o.moving = false;
    a.t -= dt;
    switch (a.k) {
      case 'stroll':
        o.face += Math.sin(performance.now() * 0.001 + p.phase) * dt * 0.6; // きょろきょろ
        if (a.t <= 0) {
          if (--a.legs <= 0) return endIdle(o);
          const s = freeSpot(2, 10, o.x, o.z);
          a.tx = s.x; a.tz = s.z; a.ph = 'go'; a.walk = 0; a.dur = 1 + R() * 3;
        }
        return;
      case 'warm': faceTo(o, 0, 0, dt); break;
      case 'home':
        if (!a.inside) { a.inside = true; enterDoor(o, a.b); }
        // 夜や寒波の間は、なかなか出てこない
        if (a.t <= 0 && (blizz || isNight()) && R() < 0.8) a.t = 10 + R() * 15;
        break;
      case 'watch': case 'listen': case 'cafe': faceTo(o, a.fx, a.fz, dt); break;
      case 'chat': faceTo(o, w.x, w.z, dt); break;
      case 'lap':
        o.face = angLerp(o.face, a.f, Math.min(1, dt * 8));
        if (a.role === 'lie') { const s = w.act; a.down = s.ph === 'do'; if (!a.down) a.t = Math.max(a.t, 1); } // 相手が座ってから横になる
        break;
      case 'snowman': {
        const s = a.sm;
        if (s && s.k < 1) { s.k = Math.min(1, 0.05 + (1 - a.t / a.dur) * 1.6); faceTo(o, s.m.position.x, s.m.position.z, dt); if (p.swing <= 0 && R() < dt * 2.5) p.swing = 0.28; }
        else if (s && !a.done) { a.done = true; burst(s.m.position.x, s.m.position.z, 0xffffff, 6, 1); }
        break;
      }
      case 'coffee':
        faceTo(o, a.st.x, a.st.z, dt);
        if ((a.puff = (a.puff || 0) - dt) <= 0) { a.puff = 0.5 + R() * 0.4; puffSteam(a.st.x, 0.65, a.st.z); }
        if (a.sub === 'brew' && (a.c -= dt) <= 0) { a.sub = 'drink'; addMug(o, a); }
        break;
      case 'sled': {
        const d = fwd(a.f);
        if (a.sub === 'push') {
          // 助走してから飛び乗る
          o.face = a.f; a.v = Math.min(4.5, a.v + dt * 6); a.c += a.v * dt;
          o.x += d.x * a.v * dt; o.z += d.z * a.v * dt; o.moving = true;
          a.sled.position.set(o.x + d.x * 1.0, 0, o.z + d.z * 1.0); a.sled.rotation.y = a.f;
          if (a.c > 2.2) { a.sub = 'glide'; a.v = 6.5; o.x += d.x * 1.0; o.z += d.z * 1.0; }
        } else if (a.sub === 'glide') {
          a.v = Math.max(0, a.v - dt * 2.2);
          o.x += d.x * a.v * dt; o.z += d.z * a.v * dt; pushOut(o, 0.35);
          a.sled.position.set(o.x, 0, o.z);
          if ((a.sp = (a.sp || 0) - dt) <= 0 && a.v > 1) { a.sp = 0.12; burst(o.x - d.x * 0.6, o.z - d.z * 0.6, 0xffffff, 2, 0.15); }
          if (a.v <= 0) { a.sub = 'back'; a.c = 0.6; }
        } else {
          // そりを引いて、スタート地点へもどる
          if (a.c > 0) { a.c -= dt; break; }
          const there = moveTo(o, a.sx, a.sz, 2.2, dt, 0.3), b = fwd(o.face);
          a.sled.position.set(o.x - b.x * 1.3, 0, o.z - b.z * 1.3); a.sled.rotation.y = o.face;
          if (there) { if (--a.runs <= 0) return endIdle(o); a.sub = 'push'; a.c = 0; a.v = 0; o.face = a.f; }
        }
        return;
      }
      case 'shovel':
        if (p.swing <= 0 && (a.c = (a.c || 0) - dt) <= 0) {
          a.c = 0.8 + R() * 0.4; p.swing = 0.28;
          burst(o.x + Math.sin(o.face) * 0.9, o.z + Math.cos(o.face) * 0.9, 0xffffff, 3, 0.3);
          if (R() < 0.3) o.face += (R() - 0.5) * 1.5;
        }
        break;
      case 'snowball': {
        faceTo(o, w.x, w.z, dt);
        if ((a.cd -= dt) <= 0) {
          if (a.n-- <= 0) return endIdle(o);
          throwBall(o, w); a.cd = 1.1 + R() * 1.2;
        }
        // 投げるあいだ、少しずつ距離をとる
        if (Math.hypot(w.x - o.x, w.z - o.z) < 4) { const d = Math.hypot(o.x - w.x, o.z - w.z) || 1; moveTo(o, o.x + (o.x - w.x) / d, o.z + (o.z - w.z) / d, 2.2, dt, 0); }
        if (a.t <= 0) return endIdle(o);
        return;
      }
      case 'chase': {
        // 鬼ごっこ: 鬼は追いかけ、もう一人は逃げる。つかまえたら交代
        const d = Math.hypot(w.x - o.x, w.z - o.z) || 1;
        if (a.it) {
          moveTo(o, w.x, w.z, 3.9, dt, 0);
          if (d < 0.8 && !(a.cool > 0)) { a.it = false; w.act.it = true; w.act.cool = 1.2; }
        } else {
          let tx = o.x + ((o.x - w.x) / d) * 3, tz = o.z + ((o.z - w.z) / d) * 3;
          const r = Math.hypot(tx, tz), R0 = idleR();
          if (r > R0) { tx = (tx / r) * R0 - (o.z / r) * 3; tz = (tz / r) * R0 + (o.x / r) * 3; } // 端では回りこむ
          moveTo(o, tx, tz, a.cool > 0 ? 1 : 3.5, dt, 0);
        }
        a.cool = (a.cool || 0) - dt;
        if (a.t <= 0) return endIdle(o);
        return;
      }
    }
    if (a.t <= 0) endIdle(o);
  }
  // その場の格好（animPerson のあとで上書きする）
  const sitPose = (p, y = -0.42) => {
    p.inner.position.y = y; p.legL.rotation.x = p.legR.rotation.x = -Math.PI / 2;
    p.armL.rotation.x = p.armR.rotation.x = -0.6;
  };
  const liePose = (p, tilt = 0) => { p.inner.rotation.x = -Math.PI / 2 + tilt; p.inner.position.y = 0.2 + tilt; p.inner.position.z = 0.15; };
  function poseIdle(o) {
    const a = o.act, p = o.p;
    if (!a || a.ph !== 'do') return;
    const t = performance.now() * 0.001 + p.phase;
    switch (a.k) {
      case 'warm': {
        const k = Math.sin(t * 6) * 0.12;
        p.armL.rotation.x = -1.25 + k; p.armR.rotation.x = -1.25 - k; break; // 手をかざす
      }
      case 'chat': // 身ぶり手ぶり、ときどきうなずく
        p.armR.rotation.x = -0.5 - Math.max(0, Math.sin(t * 3)) * 0.6;
        p.inner.rotation.x = Math.max(0, Math.sin(t * 1.7)) * 0.12; break;
      case 'guitar': // 座ってかき鳴らす
        sitPose(p);
        p.armL.rotation.x = -1.35; p.armL.rotation.z = -0.35;
        p.armR.rotation.x = -0.75 + Math.sin(t * 14) * 0.22; p.armR.rotation.z = 0.25;
        p.inner.rotation.z = Math.sin(t * 2.2) * 0.06; break;
      case 'listen':
        if (a.dance) { dance(o, p, t); break; }
        sitPose(p); p.inner.rotation.z = Math.sin(t * 2.2) * 0.1; // 体をゆらして聴く
        if (Math.sin(t * 0.7) > 0.6) { p.armL.rotation.x = p.armR.rotation.x = -1.2; p.armL.rotation.z = -0.25 + Math.abs(Math.sin(t * 9)) * 0.2; p.armR.rotation.z = -p.armL.rotation.z; } // 手拍子
        else p.armL.rotation.z = p.armR.rotation.z = 0;
        break;
      case 'coffee': case 'cafe':
        if (a.k === 'coffee' && a.sub === 'brew') { p.armR.rotation.x = -1.0 + Math.sin(t * 3) * 0.25; p.inner.rotation.x = 0.25; break; } // 湯をわかす
        sitPose(p);
        // ときどきマグを口へ
        p.armR.rotation.x = Math.sin(t * 0.9) > 0.75 ? -2.3 : -0.9; break;
      case 'lap':
        if (a.role === 'sit') { sitPose(p); p.armR.rotation.x = -0.75 + Math.sin(t * 1.6) * 0.12; p.armR.rotation.z = 0.2; p.armL.rotation.x = -0.3; }
        else if (a.down) { liePose(p, 0.13); p.armL.rotation.z = -0.15; p.armR.rotation.z = 0.15; p.legL.rotation.x = Math.sin(t * 0.8) * 0.15; }
        break;
      case 'sled':
        if (a.sub === 'glide') { sitPose(p, -0.22); p.armL.rotation.x = p.armR.rotation.x = -1.4; } // そりにつかまる
        else if (a.sub === 'push') { p.armL.rotation.x = p.armR.rotation.x = -1.3; p.inner.rotation.x = 0.3; }
        else p.armR.rotation.x = 0.4; // ひもを引く
        break;
      case 'dance': dance(o, p, t); break;
      case 'exercise': {
        // ジャンピングジャック
        const k = (Math.sin(t * 6) + 1) / 2;
        p.armL.rotation.z = -k * 2.7; p.armR.rotation.z = k * 2.7;
        p.legL.rotation.z = -k * 0.3; p.legR.rotation.z = k * 0.3;
        p.inner.position.y = Math.abs(Math.cos(t * 6)) * 0.12; break;
      }
      case 'sit': sitPose(p); p.inner.rotation.x = isNight() ? -0.35 : 0; break; // 夜は星を見上げる
      case 'angel': case 'nap': {
        liePose(p);
        const k = a.k === 'angel' ? 0.3 + Math.abs(Math.sin(t * 3)) * 1.2 : 0.15;
        p.armL.rotation.z = -k; p.armR.rotation.z = k;
        p.legL.rotation.z = a.k === 'angel' ? -k * 0.3 : 0; p.legR.rotation.z = -p.legL.rotation.z; break;
      }
    }
  }
  function dance(o, p, t) {
    o.face += 0.05; p.inner.position.y = Math.abs(Math.sin(t * 7)) * 0.25;
    p.armL.rotation.x = -2.6 + Math.sin(t * 7) * 0.5; p.armR.rotation.x = -2.6 - Math.sin(t * 7) * 0.5;
    p.legL.rotation.x = Math.sin(t * 7) * 0.4; p.legR.rotation.x = -Math.sin(t * 7) * 0.4;
  }

  function updPerson(o, dt) {
    const p = o.p;
    if (o.door) {
      updDoor(o, dt);
      p.g.position.set(o.x, 0, o.z); p.g.rotation.y = o.face;
      animPerson(p, o.moving, dt);
      return;
    }
    if (o.state === 'wild') {
      const d = Math.hypot(player.x - o.x, player.z - o.z);
      o.label.pos.set(o.x, 1.4, o.z); o.label.show = true;
      // 団体を迎える課題の間は、その人数ぶんの寝床をとっておく（通りすがりの生存者で埋まらないように）
      // 課題で迎える団体は、寝床が足りなくても詰め合って受け入れる（課題が進められなくならないように）
      const fb = o.caravan ? true : freeBeds() - groupReserve() > 0;
      o.label.set(fb ? '🥶 たすけて！' : '🛏️ 寝床が足りない');
      if (d < 2.3 && fb) {
        // 団体はみんなでついてくる
        const group = o.caravan && !GROUPS[o.caravan].spread ? people.filter((q) => q.caravan === o.caravan && q.state === 'wild') : [o];
        for (const q of o.caravan ? group : group.slice(0, Math.max(1, freeBeds()))) {
          q.state = 'follow'; setLying(q.p, false); q.label.kill(); q.label = null;
          scene.remove(q.mound); q.mound = null;
          burst(q.x, q.z, 0xffffff, 10);
        }
        const gn = o.caravan && (GROUPS[o.caravan].name || { caravan: 'キャラバンの人', wreck: '難破船の人', travel: '旅の人' }[o.caravan]);
        say(o.caravan ? `🙌 ${gn}${GROUPS[o.caravan].spread ? 'を見つけた！' : 'たちを見つけた！'}村まで連れて帰ろう` : '🙌 生存者を見つけた！かまどまで連れて帰ろう'); snd.play('found');
      } else if (d < 2.3 && !o.warned) { o.warned = true; say(freeBeds() > 0 ? '🛏️ 空いた寝床は、助けを待つ人たちのためにとってある' : '🛏️ 寝床が足りない…テントを建てよう'); }
      else if (d > 4) o.warned = false;
    } else if (o.state === 'follow') {
      const d = Math.hypot(player.x - o.x, player.z - o.z);
      if (d > 1.7) go(o, player.x, player.z, 6.2 * bootK(up('boots')), dt, 1.6); else o.moving = false;
      if (Math.hypot(o.x, o.z) < Math.max(9, heatR()) && (lit() || Math.hypot(o.x, o.z) < 7)) {
        o.state = 'idle'; S.pop++; S.rescued++;
        if (o.caravan) { S[o.caravan] = Math.max(0, S[o.caravan] - 1); o.caravan = false; }
        say(`🎉 仲間が増えた！（${S.pop}人）`); snd.play('rescue');
        burst(o.x, o.z, 0xffe27a, 14);
        save();
      }
    } else if (o.state === 'sleep') {
      o.moving = false;
      if (lit()) { o.state = 'idle'; setLying(p, false); tween(0.6, (k) => { p.inner.position.y = Math.sin(k * Math.PI) * 0.6; }); }
    } else if (o.state === 'stun') {
      o.moving = false; o.t -= dt;
      if (o.t <= 0) { setLying(p, false); o.state = o.prev === 'follow' ? 'follow' : o.job ? 'work' : 'idle'; o.task = ''; }
    } else if (!lit() && S.everLit) {
      // 火が消えた: かまどのそばで震える
      endIdle(o);
      const a = Math.atan2(o.z, o.x);
      if (go(o, Math.cos(a) * 3, Math.sin(a) * 3, 3, dt, 0.4)) { faceTo(o, 0, 0, dt); p.inner.position.x = Math.sin(performance.now() * 0.05) * 0.03; }
    } else if (o.state === 'idle') {
      updIdle(o, dt);
    } else if (o.state === 'work') {
      work(o, dt);
    }
    p.g.position.set(o.x, 0, o.z);
    p.g.rotation.y = o.face;
    animPerson(p, o.moving, dt);
    if (o.state === 'idle') poseIdle(o);
    o.carrier.update(dt);
  }

  function pickNode(type, o) {
    let best = null, bd = 1e9;
    for (const n of nodes) {
      if (n.give !== type || n.amt <= 0 || (n.res && n.res !== o) || n.inner !== o.job.pad.inner) continue;
      const d = Math.hypot(n.x - o.x, n.z - o.z) + Math.hypot(n.x - o.job.pad.x, n.z - o.job.pad.z) * 0.5;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  function work(o, dt) {
    const k = o.job.kind;
    if (JOB_RES[k]) {
      const type = JOB_RES[k], far = !o.job.pad.inner;
      // トロッコが直っていれば、採鉄所の仲間は鉄を積み場に降ろす
      const viaCart = k === 'ironmine' && cartLv() > 0;
      if (o.task === 'return') {
        const ok = viaCart ? go(o, CART_DROP.x, CART_DROP.z, 3.6, dt, 0.5) : go(o, PILE[type].x, PILE[type].z + 1.3, far ? (k === 'ironmine' ? 4.4 : 5.2) : 3.6, dt, 0.3);
        if (ok) { o.task = 'drop'; o.t = 0; }
      } else if (o.task === 'drop') {
        o.t -= dt;
        if (viaCart) { const r = cartRoom() ? railAt(CART_DOCK) : CART_DROP; faceTo(o, r.x, r.z, dt); } else faceTo(o, PILE[type].x, PILE[type].z, dt);
        if (o.t <= 0) { const it = o.carrier.take(() => true); if (it) { (viaCart ? toCart : toPile)(it); delivered[o.job.pad.id] = (delivered[o.job.pad.id] || 0) + 1; o.t = 0.12; } else o.task = ''; }
      } else {
        let n = o.node;
        if (!n || n.amt <= 0) {
          if (n) n.res = null;
          n = o.node = pickNode(type, o);
          if (!n) { if (o.carrier.n) o.task = 'return'; else go(o, o.job.pad.x, o.job.pad.z + 2.5, 2.5, dt, 0.5); return; }
          n.res = o;
        }
        if (Math.hypot(n.x - o.x, n.z - o.z) > n.r * n.s + 0.85) { go(o, n.x, n.z, far ? (k === 'ironmine' ? 4.4 : 5.2) : 3.6, dt, n.r * n.s + 0.8); o.t = 0.6; }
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
    } else if (k === 'watch') {
      // 見張り小屋の護衛: ふだんは小屋の前に立ち、ボスが働き場の仲間を襲う・小屋に近づくと駆けつけて追い払う
      const pad = o.job.pad, lv = padLevel(pad);
      const boss = wolves.find((w) => w.boss && w.bid && BOSSES[w.bid].rg === pad.rg);
      // ボスが仲間を襲った・仲間（働き手）や小屋のそば 20m に来たら出動
      //  一度出動したら、追い払うまで（またはボスが遠くへ行くまで）追いかける
      if (boss && !(boss.scared > 0) && (boss.hitWorker || Math.hypot(boss.x - pad.x, boss.z - pad.z) < 20
        || people.some((q) => q.job && q.job.kind !== 'watch' && (q.state === 'work' || q.state === 'stun') && Math.hypot(q.x - boss.x, q.z - boss.z) < 20))) o.alarmT = 15;
      else o.alarmT = (o.alarmT || 0) - dt;
      const alarm = boss && !(boss.scared > 0) && o.alarmT > 0;
      if (alarm) {
        if (Math.hypot(boss.x - o.x, boss.z - o.z) > 3.2) go(o, boss.x, boss.z, 5.6, dt, 3);
        else {
          boss.scared = WATCH_SCARE[lv] || WATCH_SCARE[1]; boss.hitWorker = false;
          o.p.swing = 0.28; faceTo(o, boss.x, boss.z, dt);
          burst(boss.x, boss.z, 0xffe27a, 12, 1.2); sAt('hit', boss.x, boss.z, 0.8);
          if (Math.hypot(player.x - boss.x, player.z - boss.z) < 30) say(`🛡️ 見張りの仲間が${boss.name}を追い払った！`, 3);
        }
      } else go(o, pad.x + (o.job.i - 1) * 1.3, pad.z + 2.3, 2.5, dt, 0.4);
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
    o.prev = o.state;
    o.state = 'stun'; o.t = 6; o.task = '';
    setLying(o.p, true);
  }

  // =====================================================================
  // 採取
  // =====================================================================
  function hitNode(n, carrier) {
    n.amt--; n.shake = 0.25;
    sAt(n.type === 'wood' ? 'chop' : n.type === 'fish' ? 'pick' : 'mine', n.x, n.z, carrier === player.carrier ? 1 : 0.5);
    carrier.add(n.give, new V3(n.x, n.type === 'wood' ? 1.3 : n.type === 'fish' ? 0.5 : 0.9, n.z));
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
  function nearestNode(type, o, any = false) {
    let best = null, bd = 1e9;
    for (const n of nodes) {
      if (n.type !== type || n.amt <= 0 || (!any && n.inner !== Math.hypot(o.x, o.z) < WORLD_R + 7)) continue;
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
  // kind: 'den'=村を囲む（従来）/ 'wild'=雪原でプレイヤーを狙う / 'boss'=大狼 / 'bear'=海岸の白熊
  // 地方のボス（昼も夜も縄張りをうろつく）。q=出てくるクエスト番号, hp=体力（たおすたびに hpK ずつ増える）
  const BOSSES = {
    bear: { name: '🐻‍❄️ 白熊', home: BEAR_HOME, rg: 'coast', q: BEAR_Q, hp: 120, hpK: 50, drop: 'crystal', make: () => makeBear() },
    boar: { name: '🐗 溶岩の大猪', home: W(REG.volcano, 12, 2), rg: 'volcano', q: CH[4] + 9, hp: 220, hpK: 60, drop: 'obsidian', speed: 4.7, make: () => makeBear({ color: 0x3a2e2a, tusks: true, eye: 0xff6a2a, mane: 0x5a3a2a, scale: 1.6 }) },
    elk: { name: '🦌 森の主・大ヘラジカ', home: W(REG.forest, 14, -6), rg: 'forest', q: CH[5] + 9, hp: 260, hpK: 60, drop: 'wood', speed: 5.4, make: makeElk },
    golem: { name: '🗿 氷のゴーレム', home: W(REG.ruins, 6, 4), rg: 'ruins', q: CH[6] + 9, hp: 360, hpK: 80, drop: 'gear', speed: 3.4, cd: 2, make: () => makeGiant({ color: 0xa9d8ec, rock: true, scale: 2.6, eye: 0x4ad8ff }) },
    fox: { name: '🦊 オーロラの白狐', home: W(REG.aurora, 10, -4), rg: 'aurora', q: CH[7] + 9, hp: 300, hpK: 70, drop: 'star', speed: 6.2, cd: 1.1, make: () => makeWolf(false, { color: 0xfafcff, scale: 1.9, tail: true }) },
    yeti: { name: '❄️ 雪男', home: W(REG.yeti, 16, -4), rg: 'yeti', q: CH[8] + 9, hp: 420, hpK: 90, drop: 'star', speed: 4.6, make: () => makeGiant({ color: 0xf3f6fa, scale: 2.5, face: 0x8a9aa8 }) },
    warden: { name: '⚙️ 鋼の番人', home: W(REG.city, 4, 12), rg: 'city', q: CH[9] + 9, hp: 480, hpK: 100, drop: 'gear', speed: 3.8, make: () => makeGiant({ color: 0x6d7584, scale: 2.6, eye: 0xff5a3a, face: 0x2c3038 }) },
    king: { name: '👑 冬の王', home: W(REG.tower, 10, -10), rg: 'tower', q: CH[10] + 9, hp: 600, hpK: 120, drop: 'star', speed: 5, cd: 1.2, summon: true, make: () => makeWolf(false, { color: 0xdfeaff, scale: 3.2 }) },
  };
  function spawnWolf(kind = 'den', px, pz) {
    if (BOSSES[kind]) {
      const B = BOSSES[kind], w = B.make(), hp = B.hp + (S['k_' + kind] || 0) * B.hpK, { x, z } = B.home;
      const o = { w, kind: 'beast', bid: kind, boss: true, name: B.name, x, z, face: 0, hp, hp0: hp, atk: 0, flash: 0, ang: 0, moving: false, home: { x, z } };
      if (kind === 'king') w.mat.emissive.setRGB(0.15, 0.25, 0.4);
      w.g.position.set(x, 0, z); scene.add(w.g); wolves.push(o);
      return o;
    }
    const boss = kind === 'boss', w = makeWolf(boss);
    let a = R() * TAU, x = Math.cos(a) * (WORLD_R - 1), z = Math.sin(a) * (WORLD_R - 1);
    if (kind === 'wild') {
      for (let k = 0; k < 12; k++) {
        a = R() * TAU; x = player.x + Math.cos(a) * 22; z = player.z + Math.sin(a) * 22;
        if (zoneOf(x, z) === 2 && Math.hypot(x, z) < OUTER_R) break;
      }
      if (px != null) { x = px + (R() - 0.5) * 4; z = pz + (R() - 0.5) * 4; }
    } else if (boss) { x = AREAS.den.x; z = AREAS.den.z; }
    const hp = boss ? 45 + S.bossKills * 20 : (4 + S.day * 0.4) * (kind === 'wild' ? 1.3 : 1);
    const o = { w, kind, boss, name: '🐺 白い大狼', x, z, face: a + Math.PI, hp, hp0: hp, atk: 0, flash: 0, ang: a, moving: false, home: boss ? { x, z } : null };
    w.g.position.set(x, 0, z);
    scene.add(w.g);
    wolves.push(o);
    if (boss) { snd.play('howl', 1); }
    else if (R() < 0.35) snd.play('howl', 0.45);
    return o;
  }
  // かまど・ストーブ・前哨キャンプ・温泉のそば
  function inHeat(x, z) {
    if (Math.hypot(x - AREAS.spring.x, z - AREAS.spring.z) < SPRING_R + 1) return true;
    for (const p of warmPads) { const r = warmR(p); if (r && Math.hypot(x - p.x, z - p.z) < r) return true; }
    for (const L of lavaPools) if (Math.hypot(x - L.x, z - L.z) < L.r + 3.5) return true;
    if (!lit()) return false;
    const r = heat.cur;
    if (x * x + z * z < r * r) return true;
    for (const p of pads) if (p.kind === 'heater' && S.built[p.id] && Math.hypot(x - p.x, z - p.z) < 5) return true;
    return false;
  }
  function removeWolf(o) { scene.remove(o.w.g); o.w.mat.dispose(); wolves.splice(wolves.indexOf(o), 1); if (o.label) o.label.kill(); }
  function hurtWolf(o, dmg, fx, fz) {
    o.hp -= dmg; o.flash = 0.15;
    sAt('hit', o.x, o.z);
    const dx = o.x - fx, dz = o.z - fz, d = Math.hypot(dx, dz) || 1, kb = o.boss ? 0.25 : 0.9;
    o.x += (dx / d) * kb; o.z += (dz / d) * kb;
    if (o.hp <= 0) {
      removeWolf(o);
      for (let i = 0; i < (o.boss ? 10 : 2); i++) dropItem('meat', o.x, o.z);
      if (o.kind === 'beast') {
        for (let i = 0; i < 10; i++) dropItem(BOSSES[o.bid].drop, o.x, o.z);
        S['k_' + o.bid] = (S['k_' + o.bid] || 0) + 1; S['d_' + o.bid] = S.day;
        say(`🏆 ${o.name.split(' ')[1]}をたおした！${AREAS[BOSSES[o.bid].rg].name}に静けさが戻った`, 4.5); snd.play('level');
        burst(o.x, o.z, 0xffe27a, 30, 1.5);
        save();
      } else if (o.boss) {
        for (let i = 0; i < 8; i++) dropItem('iron', o.x, o.z);
        S.bossKills++; S.bossDay = S.day;
        say('🏆 白い大狼をたおした！雪原に静けさが戻った', 4.5); snd.play('level');
        burst(o.x, o.z, 0xffe27a, 30, 1.5);
        save();
      }
      S.kills++;
      sAt('yelp', o.x, o.z);
      burst(o.x, o.z, 0xdfe6f0, 10);
    }
  }
  // =====================================================================
  // ダイナマイト: 村の外で投げると、1.5秒後に爆発して敵に大ダメージ・木や岩を資材ごとばらまく
  // =====================================================================
  const DYN_GEO = merged([
    part(Cyl(0.09, 0.09, 0.46, 8), 0xc8342a, [0, 0, 0], [0, 0, Math.PI / 2]),
    part(Cyl(0.095, 0.095, 0.06, 8), 0xf2e2b0, [0.12, 0, 0], [0, 0, Math.PI / 2]),
    part(Cyl(0.095, 0.095, 0.06, 8), 0xf2e2b0, [-0.12, 0, 0], [0, 0, Math.PI / 2]),
    part(Cyl(0.014, 0.014, 0.16, 4), 0x3a3030, [0.29, 0.05, 0], [0, 0, 1.1]),
  ]);
  const flashGeo = new THREE.SphereGeometry(1, 16, 10);
  const bombs = [];
  let dynCd = 0;
  // キャンプ（村の盆地・前哨キャンプ・地方のキャンプ・のろし台の暖かい範囲）の中は投げられない
  const inCamp = (x, z) => zoneOf(x, z) !== 2 || warmPads.some((p) => (p.kind === 'outpost' || p.kind === 'beacon') && warmR(p) && Math.hypot(x - p.x, z - p.z) < warmR(p) + 1.5);
  function dynTarget() {
    let best = null, bd = DYN_AIM;
    for (const w of wolves) { const d = Math.hypot(w.x - player.x, w.z - player.z); if (d < bd) { bd = d; best = w; } }
    if (best) return { x: best.x, z: best.z };
    return { x: player.x + Math.sin(player.face) * DYN_RANGE, z: player.z + Math.cos(player.face) * DYN_RANGE };
  }
  const canThrow = () => (S.dyn || 0) > 0 && !player.down && !inCamp(player.x, player.z);
  function throwDyn() {
    if (!running || !(S.dyn > 0) || player.down || dynCd > 0) return false;
    const t = dynTarget();
    if (inCamp(player.x, player.z) || inCamp(t.x, t.z)) { say('🧨 キャンプの中はあぶないので投げられない', 2.5); snd.play('tap'); return false; }
    S.dyn--; dynCd = DYN_CD; save();
    player.face = Math.atan2(t.x - player.x, t.z - player.z); pl.swing = 0.28;
    const m = meshOf(DYN_GEO);
    const b = { x: t.x, z: t.z, m, t: -1, spark: 0 };
    bombs.push(b);
    snd.play('drop');
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    fly(m, new V3(player.x, 1.4, player.z), new V3(t.x, 0.12, t.z), 0.45 + d * 0.03, () => { b.t = DYN_FUSE; snd.play('fuse'); }, 1.8 + d * 0.15);
    return true;
  }
  function explode(b) {
    const { x, z } = b;
    scene.remove(b.m);
    snd.play('boom');
    camShake = Math.max(camShake, Math.max(0.25, 0.8 - Math.hypot(x - player.x, z - player.z) * 0.03));
    // 火の玉と煙
    const fm = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, depthWrite: false }));
    fm.position.set(x, 0.5, z); scene.add(fm);
    tween(0.45, (k) => { fm.scale.setScalar(0.5 + k * DYN_R); fm.material.opacity = 0.85 * (1 - k); fm.material.color.setRGB(1, 0.7 - k * 0.4, 0.25 - k * 0.2); }, () => { scene.remove(fm); fm.material.dispose(); });
    burst(x, z, 0xffd060, 18, 0.5); burst(x, z, 0xff6a2a, 14, 1.0); burst(x, z, 0x6a6470, 14, 1.4);
    // 敵: ふつうのオオカミは1発、ボス（白い大狼・地方のボス）は最大体力の30%
    for (const o of [...wolves]) {
      if (!wolves.includes(o)) continue;
      if (Math.hypot(o.x - x, o.z - z) - (o.boss ? 1.3 : 0) > DYN_R) continue;
      o.atk = Math.max(o.atk, 0.8);
      hurtWolf(o, o.boss ? Math.ceil(o.hp0 * DYN_BOSS) : o.hp + 1, x, z);
    }
    // 木・岩: 残っている分を全部地面にばらまく（落ちた資材は歩いて拾う）
    let hit = 0;
    for (const n of nodes) {
      if (n.amt <= 0 || n.type === 'fish' || Math.hypot(n.x - x, n.z - z) - n.r * n.s > DYN_R) continue;
      for (let i = 0; i < n.amt; i++) dropItem(n.give, n.x, n.z, new V3(n.x, 0.9, n.z), true, 1.6);
      n.amt = 0; n.regen = NODE[n.type].regen; n.full.visible = false; n.stub.visible = true;
      hit++;
    }
    if (hit) rebuildColliders();
    // 自分と仲間も巻き込まれる
    const pd = Math.hypot(player.x - x, player.z - z);
    if (pd < DYN_SELF && !player.down) { player.hp -= 1; player.hurt = 0.3; ui.hit++; snd.play('hurt'); knock(player, x, z, 3); }
    for (const o of people) if ((o.state === 'work' || o.state === 'follow') && o.g.visible && Math.hypot(o.x - x, o.z - z) < DYN_R) stunPerson(o);
  }
  function updBombs(dt) {
    dynCd = Math.max(0, dynCd - dt);
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      if (b.t < 0) continue; // まだ飛んでいる
      b.t -= dt; b.spark -= dt;
      if (b.spark <= 0) { b.spark = 0.12; burst(b.x, b.z, R() < 0.5 ? 0xffe27a : 0xff8a3a, 2, 0.25); }
      b.m.position.y = 0.12 + Math.abs(Math.sin(b.t * 18)) * 0.03;
      if (b.t <= 0) { bombs.splice(i, 1); explode(b); }
    }
  }
  function updWolves(dt, night) {
    for (const o of [...wolves]) {
      let moving = true;
      const pd = Math.hypot(o.x - player.x, o.z - player.z);
      if (o.kind === 'wild' && (pd > 48 || (!night && !o.ice && pd > 26))) { removeWolf(o); continue; }
      if (o.kind === 'boss' && !night) { burst(o.x, o.z, 0xffffff, 14, 1); removeWolf(o); continue; } // 朝には吹雪に消える
      if (o.kind === 'beast') {
        // 地方のボス: 昼も夜も縄張りをうろつき、入ってきた者を襲う（火のそばには来ない）
        const B = BOSSES[o.bid];
        // 見張り小屋の護衛に追い払われている間は、働き場の仲間を襲わない（護衛自身はいつも襲わない）
        if (o.scared > 0) o.scared -= dt;
        let tgt = null, bd = 15;
        for (const c of [player, ...people.filter((p) => ((p.state === 'work' && !(o.scared > 0) && p.job.kind !== 'watch') || p.state === 'follow') && p.g.visible)]) {
          if ((c === player && player.down) || inHeat(c.x, c.z) || Math.hypot(c.x - o.home.x, c.z - o.home.z) > 26) continue;
          const d = Math.hypot(c.x - o.x, c.z - o.z);
          if (d < bd) { bd = d; tgt = c; }
        }
        o.hitWorker = !!tgt && tgt !== player && tgt.state === 'work';
        o.atk -= dt;
        if (tgt && bd > 2.6) moveTo(o, tgt.x, tgt.z, B.speed || 4.3, dt, 2.55);
        else if (tgt) {
          moving = false; faceTo(o, tgt.x, tgt.z, dt);
          if (o.atk <= 0) {
            o.atk = B.cd || 1.6;
            if (tgt === player) { player.hp -= 1; player.hurt = 0.3; ui.hit++; snd.play('hurt'); } else stunPerson(tgt);
            // 冬の王は手下のオオカミを呼ぶ
            if (B.summon && R() < 0.3 && wolves.filter((w) => w.kind === 'wild').length < 6) { snd.play('howl', 0.8); spawnWolf('wild', o.x, o.z).ice = true; }
          }
        } else {
          o.ang += dt * 0.2;
          moveTo(o, o.home.x + Math.cos(o.ang) * 6, o.home.z + Math.sin(o.ang) * 6, 1.8, dt, 0.5);
        }
        if (!o.growl && pd < 18) { o.growl = true; snd.play('howl', 0.7); say(`${o.name}だ！火のそばまで逃げれば追ってこない`, 3.5); }
        else if (pd > 30) o.growl = false;
      } else if (!night && o.kind === 'wild' && !o.ice) {
        // 朝になったら雪原の奥へ去る
        const dx = o.x - player.x, dz = o.z - player.z;
        moveTo(o, o.x + dx, o.z + dz, 5, dt, 0.5);
      } else if (!night) {
        // 朝になったら逃げる
        const a = Math.atan2(o.z, o.x);
        moveTo(o, Math.cos(a) * (WORLD_R + 5), Math.sin(a) * (WORLD_R + 5), 5, dt, 0.5);
        if (Math.hypot(o.x, o.z) > WORLD_R - 0.5) { removeWolf(o); continue; }
      } else {
        let tgt = null, bd = o.boss ? 15 : 18;
        const cands = [player, ...people.filter((p) => (p.state === 'work' || p.state === 'follow') && p.g.visible)];
        for (const c of cands) {
          if (c === player && player.down) continue;
          if (inHeat(c.x, c.z)) continue;
          const d = Math.hypot(c.x - o.x, c.z - o.z);
          if (d < bd) { bd = d; tgt = c; }
        }
        // 大狼は巣から離れすぎない
        if (o.boss && tgt && Math.hypot(tgt.x - o.home.x, tgt.z - o.home.z) > 30) tgt = null;
        o.atk -= dt;
        const reach = o.boss ? 2.4 : 1.25;
        if (tgt) {
          if (bd > reach) moveTo(o, tgt.x, tgt.z, o.boss ? 4.8 : 4.4, dt, reach - 0.05);
          else {
            moving = false; faceTo(o, tgt.x, tgt.z, dt);
            if (o.atk <= 0) {
              o.atk = o.boss ? 1.4 : 1.1;
              if (tgt === player) { player.hp -= 1; player.hurt = 0.3; ui.hit++; snd.play('hurt'); }
              else stunPerson(tgt);
              // 大狼はときどき遠吠えで手下を呼ぶ
              if (o.boss && R() < 0.25 && wolves.length < 8) { snd.play('howl', 0.8); spawnWolf('wild'); }
            }
          }
        } else if (o.boss) {
          o.ang += dt * 0.25;
          moveTo(o, o.home.x + Math.cos(o.ang) * 7, o.home.z + Math.sin(o.ang) * 7, 2.4, dt, 0.5);
        } else if (o.kind === 'wild') {
          o.ang += dt * 0.3;
          moveTo(o, player.x + Math.cos(o.ang) * 11, player.z + Math.sin(o.ang) * 11, 3, dt, 0.5);
        } else {
          o.ang += dt * 0.12;
          const r = (lit() ? heat.cur : 6) + 4;
          moveTo(o, Math.cos(o.ang) * r, Math.sin(o.ang) * r, 2.6, dt, 0.5);
        }
        // 火を怖がって暖かい範囲には入らない
        if (lit() && o.kind === 'den') {
          const r = Math.hypot(o.x, o.z), lim = heat.cur + 0.6;
          if (r < lim) { o.x *= lim / r; o.z *= lim / r; }
        }
      }
      const w = o.w;
      w.g.position.set(o.x, 0, o.z); w.g.rotation.y = o.face;
      if (moving && o.moving !== false) w.phase += dt * 13;
      w.legs.forEach((l, i) => { l.rotation.x = Math.sin(w.phase + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * 0.6; });
      o.flash = Math.max(0, o.flash - dt);
      if (o.flash > 0) w.mat.emissive.setRGB(0.8, 0, 0); else if (o.kind === 'boss') w.mat.emissive.setRGB(0.22, 0.27, 0.36); else w.mat.emissive.setRGB(0, 0, 0);
      if (o.boss) {
        if (!o.label) o.label = mkLabel('boss');
        o.label.pos.set(o.x, 3.6, o.z); o.label.show = pd < 30;
        o.label.set(`${o.name}<i><s style="width:${Math.max(0, (o.hp / o.hp0) * 100).toFixed(0)}%"></s></i>`);
      }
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
    const car = QUESTS[S.q]?.grp;
    let best = null, bd = 1e9;
    for (const o of people) if (o.state === 'wild' && (!car || o.caravan === car)) { const d = Math.hypot(o.x - player.x, o.z - player.z); if (d < bd) { bd = d; best = o; } }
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
    { t: 'かまどを Lv6 にしよう', done: () => flv() >= 6, target: padT('furnace') },
    // ---- 第2章「峠の向こうへ」 ----
    { t: '🏔️ 北の峠の雪をどかそう', done: () => S.built.pass_n > 0, target: padT('pass_n') },
    { t: '峠を越えて、北の廃坑を見つけよう', done: () => !!S.found.mine, target: () => AREAS.mine },
    { t: '鉄鉱石を掘って、村の資材置き場へ', prog: () => [Math.min(10, S.ironIn), 10], done: () => S.ironIn >= 10, target: () => (player.carrier.count('iron') ? { x: PILE.iron.x, z: PILE.iron.z + 0.8 } : nearestNode('iron', player, true) || AREAS.mine) },
    { t: '廃坑に前哨キャンプを建てよう', done: () => S.built.outpost > 0, target: padT('outpost') },
    { t: '採鉄所を建てて、鉄掘りを任せよう', done: () => S.built.ironmine > 0, target: padT('ironmine') },
    { t: 'かまどを Lv7 に強化しよう', done: () => flv() >= 7, target: padT('furnace') },
    { t: '西の雪原にある凍った湖を見つけよう', done: () => !!S.found.lake, target: () => AREAS.lake },
    { t: '西の峠をひらいて近道をつくろう', done: () => S.built.pass_w > 0, target: padT('pass_w') },
    { grp: 'caravan', t: '湖の向こうの遭難キャラバンを助けよう', prog: () => [4 - S.caravan, 4], done: () => S.caravan <= 0, target: () => (freeBeds() > 0 || people.some((o) => o.state === 'follow') ? wildT_() : nearestOf(pads.filter((p) => (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && padActive(p)).map(padPos))) },
    { t: '南東の雪原にあるという温泉を見つけよう', done: () => !!S.found.spring, target: () => AREAS.spring },
    { t: '工房で装備のどれかを Lv7 にしよう', prog: () => [Math.min(7, Math.max(...Object.keys(UPS).map(up))), 7], done: () => Object.keys(UPS).some((k) => up(k) >= 7), target: () => nearestOf(pads.filter((p) => p.kind === 'up' && padActive(p)).map(padPos)) },
    { t: 'かまどを Lv8 に強化しよう', done: () => flv() >= 8, target: padT('furnace') },
    { t: '夜、巣に現れる白い大狼をたおそう', done: () => S.bossKills >= 1, target: () => wolves.find((o) => o.kind === 'boss') || AREAS.den },
    { t: '村を40人にしよう', prog: () => [Math.min(40, S.pop), 40], done: () => S.pop >= 40, target: () => (freeBeds() > 0 ? wildT_() : nearestOf(pads.filter((p) => (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && padActive(p)).map(padPos))) },
    { t: 'かまどを Lv9 に強化しよう', done: () => flv() >= 9, target: padT('furnace') },
    { t: '南東の峠もひらこう', done: () => S.built.pass_se > 0, target: padT('pass_se') },
    { t: 'かまどを Lv10 に強化しよう', done: () => flv() >= 10, target: padT('furnace') },
    // ---- 第3章「凍てつく海へ」 ----
    { t: '🧊 雪原の南の果て、氷河の裂け目の氷をくだこう', done: () => S.built.glacier > 0, target: padT('glacier') },
    { t: '裂け目を抜けて、南の凍った海へ出よう', done: () => !!S.found.coast, target: () => findT('coast') },
    { t: '海岸にキャンプを建てよう', done: () => S.built.outpost2 > 0, target: padT('outpost2') },
    { t: '氷河の洞窟で氷晶を掘って、村の資材置き場へ', prog: () => [Math.min(8, S.crystalIn), 8], done: () => S.crystalIn >= 8, target: () => (player.carrier.count('crystal') ? { x: PILE.crystal.x, z: PILE.crystal.z + 0.8 } : nearestNode('crystal', player, true) || AREAS.cave) },
    { t: 'のろし台を2つ建てて、海への道を照らそう', prog: () => [(S.built.beacon1 ? 1 : 0) + (S.built.beacon2 ? 1 : 0), 2], done: () => S.built.beacon1 > 0 && S.built.beacon2 > 0, target: () => nearestOf(['beacon1', 'beacon2'].map((id) => padT(id)()).filter(Boolean)) },
    { t: '氷晶採掘場を建てて、氷晶掘りを任せよう', done: () => S.built.quarry > 0, target: padT('quarry') },
    { t: 'かまどを Lv11 に強化しよう', done: () => flv() >= 11, target: padT('furnace') },
    { grp: 'wreck', t: '氷に閉ざされた難破船の人たちを助けよう', prog: () => [6 - S.wreck, 6], done: () => S.wreck <= 0, target: () => groupT() },
    { t: '岬に灯台の土台を築こう', done: () => (S.built.lighthouse || 0) >= 1, target: padT('lighthouse') },
    { t: '工房で装備のどれかを Lv11 にしよう', prog: () => [Math.min(11, Math.max(...Object.keys(UPS).map(up))), 11], done: () => Object.keys(UPS).some((k) => up(k) >= 11), target: () => nearestOf(pads.filter((p) => p.kind === 'up' && padActive(p)).map(padPos)) },
    { t: '海岸をうろつく白熊をたおそう', done: () => (S.k_bear || 0) >= 1, target: () => wolves.find((o) => o.bid === 'bear') || BEAR_HOME },
    { t: '灯台の塔を建てよう', done: () => (S.built.lighthouse || 0) >= 2, target: padT('lighthouse') },
    { t: '村を60人にしよう', prog: () => [Math.min(60, S.pop), 60], done: () => S.pop >= 60, target: () => (freeBeds() > 0 ? wildT_() : nearestOf(pads.filter((p) => (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && padActive(p)).map(padPos))) },
    { t: 'かまどを最大 Lv12 にしよう', done: () => flv() >= 12, target: padT('furnace') },
    { t: '灯台に火をともそう', done: () => (S.built.lighthouse || 0) >= 3, target: padT('lighthouse') },
    { grp: 'travel', t: '灯台の光をたよりに来た旅人たちを迎えよう', prog: () => [5 - S.travel, 5], done: () => S.travel <= 0, target: () => groupT() },
    ...chapterQuests(),
  ];
  if (QUESTS.length !== CH[11]) console.error('quest count', QUESTS.length, CH[11]);
  // 第4章〜第10章: どの章も 道 → 発見 → キャンプ → 2つの課題 → かまど → 救助 → 名所 → 装備 → ボス → 人口 → かまど → 名所の完成
  function findT(key) {
    const A = AREAS[key], rg = regAt(A.x, A.z);
    if (!rg || regAt(player.x, player.z) === rg) return A;
    return rOut(rg);
  }
  function chapterQuests() {
    const qB = (t, id, lv = 1) => ({ t, done: () => (S.built[id] || 0) >= lv, target: padT(id) });
    const qF = (lv) => ({ t: lv >= FURN_MAX ? `かまどを最大 Lv${lv} にしよう` : `かまどを Lv${lv} に強化しよう`, done: () => flv() >= lv, target: padT('furnace') });
    const qU = (lv) => ({ t: `工房で装備のどれかを Lv${lv} にしよう`, prog: () => [Math.min(lv, Math.max(...Object.keys(UPS).map(up))), lv], done: () => Object.keys(UPS).some((k) => up(k) >= lv), target: () => nearestOf(pads.filter((p) => p.kind === 'up' && padActive(p)).map(padPos)) });
    const qFind = (t, key) => ({ t, done: () => !!S.found[key], target: () => findT(key) });
    const qIn = (t, res, node, n, area) => ({
      t, prog: () => [Math.min(n, S[IN_KEY[res]]), n], done: () => S[IN_KEY[res]] >= n,
      target: () => (player.carrier.count(res) ? { x: PILE[res].x, z: PILE[res].z + 0.8 } : (regAt(player.x, player.z) === regAt(AREAS[area].x, AREAS[area].z) && nearestNode(node, player, true)) || findT(area)),
    });
    const qG = (t, key) => ({ grp: key, t, prog: () => [GROUPS[key].n - S[key], GROUPS[key].n], done: () => S[key] <= 0, target: () => groupT() });
    const qBoss = (t, id) => ({ t, done: () => (S['k_' + id] || 0) >= 1, target: () => wolves.find((o) => o.bid === id) || (regAt(player.x, player.z) === REG[BOSSES[id].rg] ? BOSSES[id].home : rOut(REG[BOSSES[id].rg])) });
    const qPop = (n) => ({ t: `村を${n}人にしよう`, prog: () => [Math.min(n, S.pop), n], done: () => S.pop >= n, target: () => (freeBeds() > 0 ? wildT_() : nearestOf(pads.filter((p) => (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && padActive(p)).map(padPos))) });
    const std = (c, gapT, findTxt, a3, a4, grp, lmId, bossT, pop) => {
      const rg = REGIONS.find((r) => r.ch === c), [f1, f2] = chFurn(c);
      return [qB(gapT, rg.gap), qFind(findTxt, rg.id), qB(`${AREAS[rg.id].name}にキャンプを建てよう`, 'camp_' + rg.id), a3, a4, qF(f1), grp,
        qB(LANDMARKS[lmId].qs[0], lmId), qU(f1), bossT, qPop(pop), qF(f2), qB(LANDMARKS[lmId].qs[1], lmId, 2)];
    };
    return [
      ...std(4, '🪨 雪原の東の果て、岩の門をくだこう', '門を抜けて、火の谷へ行こう',
        qIn('溶岩のそばで黒曜石を掘って、村の資材置き場へ', 'obsidian', 'obsidian', 10, 'lava'), qB('黒曜石の採掘場を建てよう', 'obsmine'),
        qG('火の谷に取り残された鉱夫たちを助けよう', 'miners'), 'forge', qBoss('溶岩の大猪をたおそう', 'boar'), 70),
      ...std(5, '🌲 北東の凍った倒木をどかそう', '倒木の先の、樹氷の森へ行こう',
        qFind('森の奥の千年樹を見つけよう', 'bigtree'), qB('森に製材所を建てて、木こりを任せよう', 'lumber2'),
        qG('森で迷子になった子どもたちを探そう', 'kids'), 'shrine', qBoss('森の主・大ヘラジカをたおそう', 'elk'), 80),
      ...std(6, '⛏️ 雪原の北の果て、雪崩の跡を掘りかえそう', '雪崩の跡を越えて、北の古い砦へ行こう',
        qIn('砦のがらくたの山から歯車を集めて、村の資材置き場へ', 'gear', 'scrap', 10, 'ruins'), qB('歯車工房を建てて、歯車集めを任せよう', 'gearworks'),
        qG('砦に立てこもった兵士たちを助けよう', 'soldiers'), 'engine', qBoss('砦を守る氷のゴーレムをたおそう', 'golem'), 90),
      ...std(7, '🧊 北西の氷壁に道をひらこう', '氷壁を抜けて、オーロラの高原へ行こう',
        qIn('夜にだけ光る星のかけらを集めて、村の資材置き場へ', 'star', 'star', 8, 'aurora'), qB('星見小屋を建てて、星のかけら拾いを任せよう', 'starhut'),
        qG('吹雪で迷った遊牧の民を助けよう', 'nomads'), 'observatory', qBoss('オーロラの白狐をたおそう', 'fox'), 100),
      ...std(8, '🏔️ 雪原の西の果て、雪の壁をくずそう', '雪の壁の先の、雪男の山へ行こう',
        qFind('山の奥の、雪男のほら穴を見つけよう', 'cavern'), qB('山小屋を建てよう', 'yhut'),
        qG('雪崩に巻きこまれた登山隊を助けよう', 'climbers'), 'beaconpk', qBoss('雪男をたおそう', 'yeti'), 110),
      ...std(9, '🌉 南西の凍った川に橋をかけよう', '橋を渡って、凍った都へ行こう',
        qFind('都の真ん中の、凍った噴水の広場を見つけよう', 'plaza'), qB('都にも歯車工房を建てよう', 'gearworks2'),
        qG('家に閉じこめられた都の人たちを助けよう', 'citizens'), 'clock', qBoss('都を見張る鋼の番人をたおそう', 'warden'), 125),
      ...std(10, '❄️ 南東の果て、氷の門をひらこう', '氷の門を抜けて、氷の塔へ行こう',
        qFind('氷の塔の入り口を見つけよう', 'gate'), { t: 'のろし台を2つ建てて、塔のまわりを暖めよう', prog: () => [(S.built.beacon3 ? 1 : 0) + (S.built.beacon4 ? 1 : 0), 2], done: () => S.built.beacon3 > 0 && S.built.beacon4 > 0, target: () => nearestOf(['beacon3', 'beacon4'].map((id) => padT(id)()).filter(Boolean)) },
        qG('塔に囚われた旅人たちを助けよう', 'captives'), 'flame', qBoss('塔の主、冬の王をたおそう', 'king'), 140),
    ];
  }
  // 助けを待つ人たち（寝床が足りなければ、建てられる寝床へ）
  function groupT() {
    if (freeBeds() > 0 || people.some((o) => o.state === 'follow')) return wildT_();
    return nearestOf(pads.filter((p) => (p.kind === 'tent' || p.kind === 'lodge' || p.kind === 'manor') && padActive(p)).map(padPos));
  }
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
  let saveT = 5, uiT = 0, jobT = 0, stepT = 0, bossT = 0;

  // 荷降ろしは資材置き場の近くでだけできる（地面には置かない）
  function dropAll() {
    if (!player.carrier.n || player.dump) return;
    if (nearPileArea(player.x, player.z)) { player.dump = 'pile'; say('📦 資材置き場に降ろした', 2.2); }
    else if (nearCart(player.x, player.z)) { player.dump = 'cart'; say('🛤️ トロッコに積んだ。村の資材置き場へ運ぶよ', 2.6); }
    else return;
    player.noPick = true;
    snd.play('drop');
  }

  function collapse(why) {
    player.carrier.clear(); player.dump = null;
    dogsLost();
    // 雪原で倒れたら、前哨キャンプがあればそこで目覚める
    const op = zoneOf(player.x, player.z) === 2 ? nearestOf(pads.filter((p) => p.kind === 'outpost' && S.built[p.id])) : null, atOp = !!op;
    if (atOp) { player.x = op.x; player.z = op.z + 2.2; } else { player.x = 0; player.z = 3.2; }
    player.vx = player.vz = 0;
    player.warmth = 70; player.hp = hpMax();
    ui.faint++;
    snd.play('faint');
    say(atOp ? why.replace('かまどのそば', op.title || '前哨キャンプ') : why, 3.5);
  }
  // 今いる場所（名所 / 村 / 峠 / 雪原）
  function areaAt(x, z) {
    for (const k in AREAS) { const A = AREAS[k]; if (Math.hypot(x - A.x, z - A.z) < A.r) return k; }
    return null;
  }
  const onIce = (x, z) => Math.hypot(x - AREAS.lake.x, z - AREAS.lake.z) < LAKE_R - 0.5
    || (z > SEA_Z + 1 && Math.hypot(x - AREAS.cape.x, z - AREAS.cape.z) > 6.5 && Math.hypot(x - AREAS.wreck.x, z - AREAS.wreck.z) > 6) // 凍った海
    || Math.hypot(x - AREAS.plaza.x, z - AREAS.plaza.z) < 7.5; // 凍った都の広場

  // ---- 地方の仕掛け ----
  //  火の谷: 湯気の噴き出し口がときどき噴く / 高原: 横風 / 雪男の山: 雪崩の雪玉 / 氷の塔: 昼も氷のオオカミ
  let iceWolfT = 6;
  function knock(o, fx, fz, k) { const d = Math.hypot(o.x - fx, o.z - fz) || 1; o.x += ((o.x - fx) / d) * k; o.z += ((o.z - fz) / d) * k; pushOut(o, 0.35); }
  function hitPlayer(fx, fz, k = 2.5) {
    if (player.hurtCd > 0) return;
    player.hp -= 1; player.hurt = 0.3; player.hurtCd = 1; ui.hit++; snd.play('hurt');
    knock(player, fx, fz, k);
  }
  function updRegions(dt, night) {
    player.hurtCd = Math.max(0, (player.hurtCd || 0) - dt);
    const rg = regAt(player.x, player.z);
    // 噴き出し口（9 秒周期: 0〜1.4 秒ぼこぼこ、1.4〜3 秒噴く）
    const nearV = Math.hypot(player.x - REG.volcano.cx, player.z - REG.volcano.cz) < 70;
    for (const v of vents) {
      v.ph = (v.ph + dt) % 9;
      const erupt = v.ph > 1.4 && v.ph < 3;
      v.col.visible = nearV && erupt;
      if (!nearV) continue;
      if (v.ph < 1.4 && Math.floor(v.ph * 4) !== Math.floor((v.ph - dt) * 4)) burst(v.x, v.z, 0xdddddd, 3, 0.3);
      if (erupt) {
        const k = Math.sin(((v.ph - 1.4) / 1.6) * Math.PI);
        v.col.scale.set(0.8 + k * 0.4, 0.5 + k * 6, 0.8 + k * 0.4); v.col.material.opacity = 0.4 + k * 0.4;
        if (!v.hit && Math.hypot(player.x - v.x, player.z - v.z) < 1.9) { v.hit = true; hitPlayer(v.x, v.z, 3); say('♨️ 熱い！噴き出し口がぼこぼこしたら離れよう', 2.5); }
        if (v.ph - dt <= 1.4) sAt('gust', v.x, v.z, 0.6);
      } else v.hit = false;
    }
    // 高原の横風（強くなったり弱くなったり）
    if (rg === REG.aurora) {
      const w = (0.6 + 0.6 * Math.sin(S.time * 0.35)) * 2.2;
      player.x += -rg.uz * w * dt; player.z += rg.ux * w * dt; pushOut(player, 0.35);
    }
    // 雪崩の雪玉
    if (rg === REG.yeti && S.q >= CH[8] + 1) {
      avalanche.t -= dt;
      if (avalanche.t <= 0) {
        avalanche.t = 3 + R() * 3;
        const s0 = (R() - 0.5) * 40, from = W(rg, 27, s0), r = 1.1 + R() * 0.7;
        if (inReg(rg, from.x, from.z, r)) {
          const m = new THREE.Mesh(ballGeo, ballMat); m.scale.setScalar(r); m.castShadow = true; scene.add(m);
          avalanche.list.push({ m, x: from.x, z: from.z, r, t: 0 });
          sAt('gust', from.x, from.z, 0.8);
        }
      }
    }
    for (let i = avalanche.list.length - 1; i >= 0; i--) {
      const b = avalanche.list[i], R0 = REG.yeti;
      b.t += dt; b.x -= R0.ux * 7 * dt; b.z -= R0.uz * 7 * dt;
      b.m.position.set(b.x, b.r * 0.9, b.z); b.m.rotation.x -= dt * 6;
      b.m.rotation.y = Math.atan2(R0.ux, R0.uz);
      if (Math.hypot(player.x - b.x, player.z - b.z) < b.r + 0.4) hitPlayer(b.x - R0.ux, b.z - R0.uz, 3);
      if (b.t > 8 || !inReg(R0, b.x, b.z, -1)) { burst(b.x, b.z, 0xffffff, 10, 0.8); scene.remove(b.m); avalanche.list.splice(i, 1); }
    }
    // 氷の塔のまわりは昼でも氷のオオカミが出る
    if (rg === REG.tower && S.q >= CH[10] + 1 && !inHeat(player.x, player.z)) {
      iceWolfT -= dt;
      if (iceWolfT <= 0 && wolves.filter((o) => o.ice).length < 3) {
        iceWolfT = 8 + R() * 5;
        const a = R() * TAU, q = { x: player.x + Math.cos(a) * 16, z: player.z + Math.sin(a) * 16 };
        clampWorld(q, 0.5);
        const o = spawnWolf('wild', q.x, q.z); o.ice = true; o.w.mat?.color.setHex(0xbfe3f2);
      }
    }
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
    if (S.q >= 15 && !S.spring) {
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
    // 村の外（雪原・各地方）では犬ぞりに乗る。肉が切れると犬がへばってブーツ Lv10 の速さまで落ちる
    const nDog = hitched(), wasRiding = riding;
    riding = nDog > 0 && !S.sledOff && zoneOf(player.x, player.z) === 2;
    if (riding && !wasRiding) { hungry = false; sledHunger = 0; }
    if (hungry && player.carrier.count('meat') > 0) hungry = false;
    const bk = bootK(up('boots')), tK = riding ? (hungry ? Math.max(bk, bootK(UPS.boots.max)) : dogK(nDog)) : bk;
    player.spK = riding ? player.spK + (tK - player.spK) * Math.min(1, dt * (tK > player.spK ? 3 : 0.8)) : bk;
    const spd = 5.6 * player.spK * (cold ? 0.7 : 1);
    player.moving = jl > 0.1;
    if (riding && player.moving) feedDogs(dt, nDog);
    // 氷の上はすべる（入力にゆっくり追いつく）
    const ice = onIce(player.x, player.z), tvx = player.moving ? jx * spd : 0, tvz = player.moving ? jz * spd : 0;
    const ik = ice ? Math.min(1, dt * 1.6) : 1;
    player.vx = (player.vx || 0) + (tvx - (player.vx || 0)) * ik;
    player.vz = (player.vz || 0) + (tvz - (player.vz || 0)) * ik;
    if (Math.hypot(player.vx, player.vz) > 0.05) {
      const ox = player.x, oz = player.z;
      player.x += player.vx * dt; player.z += player.vz * dt;
      pushOut(player, 0.35);
      if (ice && dt > 0) { player.vx = (player.x - ox) / dt; player.vz = (player.z - oz) / dt; }
    }
    if (player.moving) {
      player.face = angLerp(player.face, Math.atan2(jx, jz), Math.min(1, dt * 14));
      stepT -= dt;
      if (stepT <= 0) { stepT = (riding ? 0.22 : 0.3) / player.spK; snd.play('step', (riding ? 0.5 : 0.8) + R() * 0.4); }
    }
    const warm = inHeat(player.x, player.z);
    if (warm) {
      player.warmth = Math.min(100, player.warmth + 30 * dt);
      // 温泉に浸かるとハートが爆速で回復する（1秒で約3個）
      const bath = Math.hypot(player.x - AREAS.spring.x, player.z - AREAS.spring.z) < SPRING_R + 1;
      const hp0 = player.hp;
      player.hp = Math.min(hpMax(), player.hp + (bath ? 3 : 0.5) * dt);
      if (bath && hp0 < hpMax() && player.hp >= hpMax()) say('♨️ 温泉でハートが全回復した！', 2.5);
    } else {
      const shelter = Math.hypot(player.x, player.z) < 9 && !S.everLit ? 0.45 : 1;
      const ar = areaAt(player.x, player.z), wild = zoneOf(player.x, player.z) === 2 ? (ar ? AREAS[ar].cold : 1.25) : 1;
      player.warmth -= 2.1 * (night ? 1.3 : 1) * (blizz ? 2.2 : 1) * (1 - coatK(up('coat'))) * shelter * wild * (S.spring ? 0.4 : 1) * dt;
    }
    // 名所の発見
    {
      const ar = areaAt(player.x, player.z);
      if (ar && !S.found[ar]) {
        S.found[ar] = 1;
        say(`📍 ${AREAS[ar].icon} ${AREAS[ar].name}を見つけた！`, 3.5); snd.play('found');
        save();
      }
    }
    if (player.warmth <= 0) collapse('🥶 凍えて倒れてしまった… かまどのそばで目覚めた');
    if (player.hp <= 0) collapse('🐺 オオカミにやられた… かまどのそばで目覚めた');
    player.hurt = Math.max(0, player.hurt - dt);

    // 攻撃 > 採取
    player.swingCd -= dt;
    if (player.swingCd <= 0) {
      let tgt = null, bd = 1e9;
      for (const w of wolves) { const d = Math.hypot(w.x - player.x, w.z - player.z) - (w.boss ? 1.3 : 0); if (d < 2.3 && d < bd) { bd = d; tgt = w; } }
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
      // 続けて積み込む・積み下ろすほど速くなる（最初は 1 個ずつ、だんだん 1 回に何個も）
      const run = player.depRun || 0, n = Math.min(8, 1 + Math.floor(run / 12));
      let did = false;
      for (let k = 0; k < n; k++) {
        let d1 = false;
        const pad = padAt(player.x, player.z);
        const pileNear = pileAt(player.x, player.z);
        if (!pileNear) player.noPick = false;
        if (player.dump) {
          // 「降ろす」: 資材置き場へだけ置く。途中で置き場から離れたら、残りは背負ったまま
          const toC = player.dump === 'cart';
          const it = (toC ? nearCart(player.x, player.z) : nearPileArea(player.x, player.z)) ? player.carrier.take(() => true) : null;
          if (!it) player.dump = null;
          else (toC ? toCart : toPile)(it);
          d1 = !!it;
        } else if (pad) d1 = payPad(pad, player.carrier);
        else if (Math.hypot(player.x, player.z) < 3.2) d1 = feedFurnace(player.carrier, true);
        else if (pileNear && !player.noPick) d1 = takeFromPile(pileNear, player.carrier);
        if (!d1) break;
        did = true;
      }
      player.depRun = did ? run + 1 : 0;
      player.depCd = did ? Math.max(0.025, 0.06 / (1 + run * 0.05)) : 0.1;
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
    animPerson(pl, player.moving && !riding, dt);
    player.carrier.update(dt);
    updDogs(dt, spd);
    updBombs(dt);

    // ---- 生存者 ----
    if (S.q >= 3) {
      wildT -= dt;
      if (wildT <= 0) { wildT = 25; if (people.filter((o) => o.state === 'wild' && !o.caravan).length < (anyPass() ? 3 : 2) && S.pop < 160) spawnWild(); }
      spawnCaravan();
    }
    jobT -= dt;
    if (jobT <= 0) { jobT = 1; assignJobs(); }
    for (const o of people) updPerson(o, dt);
    updCart(dt);
    updSnowmen(dt);

    // ---- オオカミ ----
    if (night && wolvesOn()) {
      wolfT -= dt;
      const inReg_ = regAt(player.x, player.z), inWild = zoneOf(player.x, player.z) === 2 && !inReg_;
      const maxW = inWild ? Math.min(3 + Math.floor(S.day / 6), 7) : Math.min(2 + Math.floor(S.day / 2), 10);
      const cnt = wolves.filter((o) => o.kind === (inWild ? 'wild' : 'den')).length;
      if (wolfT <= 0 && cnt < maxW && !inReg_) { wolfT = (inWild ? 7 : 5) + R() * 4; if (!inWild || !inHeat(player.x, player.z)) spawnWolf(inWild ? 'wild' : 'den'); }
      // 白い大狼: クエストが来たら、夜ごとに巣に現れる（倒した夜から2日は出ない）
      if (S.q >= BOSS_Q && !wolves.some((o) => o.kind === 'boss') && S.day > (S.bossDay || 0) + 1) {
        spawnWolf('boss');
        if (Math.hypot(player.x - AREAS.den.x, player.z - AREAS.den.z) < 45) { say('🐺 白い大狼が巣に現れた！', 3.5); burst(AREAS.den.x, AREAS.den.z, 0xffffff, 20, 1.2); }
      }
    } else wolfT = 2;
    // 白熊: 第3章の途中から海岸にすむ（たおすと2日はいない）
    // 地方のボス: 道がひらいていて、クエストが来ていれば。たおすと 2 日はいない
    bossT -= dt;
    if (bossT <= 0) {
      bossT = 1;
      for (const id in BOSSES) {
        const B = BOSSES[id];
        if (S.q >= B.q && regOpen(REG[B.rg]) && !wolves.some((o) => o.bid === id) && S.day > (S['d_' + id] || 0) + 1) spawnWolf(id);
      }
    }
    updRegions(dt, night);
    updWolves(dt, night);
    updTowers(dt);

    // ---- 資源の再生 ----
    for (const n of nodes) {
      // 星のかけらは夜にだけ光る（昼は消えて、夜にまた出る）
      if (n.type === 'star') {
        if (!night && n.amt > 0) { n.amt = 0; n.regen = 4; n.full.visible = false; n.stub.visible = true; rebuildColliders(); }
        if (!night) continue;
      }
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
      const nc = CH.indexOf(S.q, 2);
      if (S.q >= QUESTS.length) { S.spring = true; S.chSeen = 11; chapterFx(11, 10); }
      else if (nc >= 2 && nc <= 10) { S.chSeen = Math.max(S.chSeen, nc); S.ch2 = true; if (nc >= 3) S.ch3 = true; chapterFx(nc, nc - 1); }
      else say(`✅ 達成！ 次: ${QUESTS[S.q].t}`, 3.5);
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
  let nightK = -1, blizK = 0, seaK = 0;
  function visuals(dt, night, t) {
    const dk = darkOf(S.time);
    nightK = nightK < 0 ? dk : nightK + (dk - nightK) * Math.min(1, dt * 3);
    blizK += ((blizz ? 1 : 0) - blizK) * Math.min(1, dt * 0.7);
    seaK += ((regAt(player.x, player.z) && alongOf(regAt(player.x, player.z), player.x, player.z) > 134 ? regAt(player.x, player.z).fog : 0) - seaK) * Math.min(1, dt * 0.8); // 海の上は霧が濃い
    const tw = 4 * nightK * (1 - nightK) * (1 - blizK); // 夕焼け・朝焼けの強さ
    tmpC.copy(DAY_SKY).lerp(NIGHT_SKY, nightK).lerp(BLIZ_SKY.clone().lerp(NIGHT_SKY, nightK * 0.8), blizK).lerp(DUSK_SKY, tw * 0.55);
    scene.background.copy(tmpC); scene.fog.color.copy(tmpC);
    scene.fog.near = 30 - 22 * blizK - 6 * nightK - 8 * seaK; scene.fog.far = 90 - 55 * blizK - 20 * nightK - 22 * seaK;
    hemi.intensity = 1.7 - 1.25 * nightK - 0.3 * blizK;
    hemi.color.setHex(0xeef4ff).lerp(tmpC.setHex(0x6070a8), nightK);
    sun.intensity = 1.9 - 1.6 * nightK - 0.9 * blizK;
    sun.color.setHex(0xfff6ea).lerp(tmpC.setHex(0x8fa8ff), nightK).lerp(DUSK_SUN, tw * 0.7);
    // 太陽（夜は月）が東から西へ動き、影の向きと長さが変わる
    const th = TAU * (S.time - 50) / DAY_LEN;
    sun.position.set(player.x - Math.sin(th) * 20, 30 - 11 * (1 - Math.cos(th)) / 2, player.z + 12);
    sun.target.position.set(player.x, 0, player.z);

    // オーロラ（高原の近くで、夜に揺れる）と溶岩のゆらめき
    if (ribbons.length) {
      const dA = Math.hypot(player.x - REG.aurora.cx, player.z - REG.aurora.cz);
      const op = nightK * (1 - blizK) * Math.max(0, Math.min(1, (90 - dA) / 40)) * (S.q >= CH[7] ? 0.85 : 0);
      ribbons.forEach((m, k) => {
        m.material.opacity = op; m.visible = op > 0.01;
        if (!m.visible) return;
        // 見下ろしのカメラでも見えるよう、画面の上のほう（北の空）にかける
        m.position.set(player.x + (k - 1) * 8, 6.5 + k * 0.8, player.z - 8 - k * 1.5); m.rotation.set(-0.5, 0, (k - 1) * 0.12); m.scale.set(1, 0.3, 1);
        const p = m.geometry.attributes.position, b = m.userData.base;
        for (let i = 0; i < p.count; i++) p.array[i * 3 + 2] = b[i * 3 + 2] + Math.sin(b[i * 3] * 0.12 + t * (0.6 + k * 0.2) + k) * 4;
        p.needsUpdate = true;
      });
    }
    for (const L of lavaPools) { const k = 1 + Math.sin(t * 2 + L.x) * 0.08; L.m.scale.set(k, 1, k); }
    // 炎
    const on = lit();
    const fl = Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.05;
    for (const f of flames) {
      const fo = on || f.always;
      const s = fo ? f.base * (1 + fl) : 0.001;
      f.f.scale.set(s, fo ? s * (1 + Math.sin(t * 9 + f.base * 7) * 0.12) : 0.001, s);
      f.f.visible = fo;
      f.f.userData.side.forEach((c, k) => { c.scale.y = 0.8 + Math.sin(t * (8 + k * 3) + k) * 0.3; });
      f.f.rotation.y += dt * 0.8;
    }
    updSparks(dt, on);
    const fuelK = Math.min(1, S.fuel / 60);
    const flame = furnace.userData.flame;
    flame.scale.multiplyScalar(0.6 + 0.4 * fuelK + (flv() - 1) * 0.025);
    glowMat.color.copy(coldGlow).lerp(hotGlow, on ? 0.6 + fl * 3 : 0);
    fireLight.intensity = on ? (14 + 26 * nightK) * (1 + fl) * (0.7 + 0.3 * fuelK) : 0;
    fireLight.distance = heat.cur * 2.4 + 6;
    heat.d.scale.set(heat.cur, 1, heat.cur); heat.r.scale.set(heat.cur, 1, heat.cur);
    heat.d.visible = heat.r.visible = heat.cur > 0.3;
    ringMat.opacity = 0.45 + 0.25 * Math.sin(t * 3);
    for (const p of pads) if (p.heat) {
      const r = p.kind === 'heater' ? (on ? 5 : 0) : warmR(p);
      p.heat.cur += (r - p.heat.cur) * Math.min(1, dt * 2.5);
      p.heat.d.position.set(p.x, 0.025, p.z); p.heat.r.position.set(p.x, 0.03, p.z);
      p.heat.d.scale.set(p.heat.cur, 1, p.heat.cur); p.heat.r.scale.set(p.heat.cur, 1, p.heat.cur);
      p.heat.d.visible = p.heat.r.visible = p.heat.cur > 0.3;
    }

    // 灯台の光（夜ほど明るい）
    if (beam && S.built.lighthouse >= 3) {
      beam.rotation.y += dt * 0.7;
      beamMat.opacity = 0.06 + 0.22 * nightK;
      lampMat.color.setHex(0xfff3b0).multiplyScalar(0.85 + 0.15 * Math.sin(t * 5));
    }

    // 温泉の湯気
    const nearSpring = Math.hypot(player.x - AREAS.spring.x, player.z - AREAS.spring.z) < 60;
    for (const m of steam) {
      m.visible = nearSpring;
      if (!nearSpring) continue;
      const u = m.userData, k = ((t * 0.35 + u.ph) % 1.6) / 1.6;
      m.position.set(u.x + Math.sin(t * 0.7 + u.ph) * 0.6 + k * 1.5, 0.3 + k * 5, u.z);
      m.scale.setScalar(0.5 + k * 1.6);
      m.material.opacity = 0.32 * Math.sin(k * Math.PI);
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
    snowMat.size = 0.13 + blizK * 0.05; snowMat.opacity = S.spring ? 0.25 : 0.9;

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
        const open = pileOpen(t2);
        if (pileBoards[t2]) pileBoards[t2].visible = open;
        pileItems[t2].forEach((m, i) => { m.visible = i < c; });
        pileLabels[t2].show = Math.hypot(PILE[t2].x - player.x, PILE[t2].z - player.z) < 24 && open;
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
    // 章の演出: ぐっと寄ってから戻る＋揺れ
    if (camPulse > 0) { camPulse = Math.max(0, camPulse - dt * 0.45); const z = Math.sin(Math.min(1, (1 - camPulse) * 3) * Math.PI) * 0.28 + camPulse * 0.12; _a.lerp(camLook, z); }
    camPos.lerp(_a, Math.min(1, dt * 5));
    camera.position.copy(camPos);
    if (camShake > 0) {
      camShake = Math.max(0, camShake - dt);
      const m = camShake * 0.9;
      camera.position.x += (R() - 0.5) * m; camera.position.y += (R() - 0.5) * m; camera.position.z += (R() - 0.5) * m;
    }
    camera.lookAt(camLook.x, camLook.y, camLook.z - 0.0);
  }

  // ミニマップ（第2章から）: 北が上、雪原の果てまで
  function drawMap() {
    const cv = map();
    if (!cv || S.q < CH2) return;
    const px = cv.clientWidth * 2 || 240;
    if (cv.width !== px) { cv.width = cv.height = px; }
    // 第3章からは南の海まで入るように、少し南を中心に広く映す
    const ch3 = S.q >= CH3, wide = S.q >= CH[4], mz = wide ? 8 : ch3 ? 36 : 0, ext = wide ? 214 : ch3 ? 178 : OUTER_R;
    // 拡大表示のときはアイコンが大きくなりすぎないようにする
    const u = px > 300 ? 300 + (px - 300) * 0.4 : px;
    const g = cv.getContext('2d'), c = px / 2, k = (c - 4) / ext;
    const X = (x) => c + x * k, Z = (z) => c + (z - mz) * k;
    g.clearRect(0, 0, px, px);
    g.save();
    g.beginPath(); g.arc(c, c, c - 2, 0, TAU); g.clip();
    g.fillStyle = px > 300 ? '#141c30' : 'rgba(20,28,48,.82)'; g.fillRect(0, 0, px, px); // 拡大中は下の景色を透かさない
    if (ch3) {
      g.fillStyle = '#7fb3cc'; g.fillRect(0, Z(SEA_Z), px, px); // 凍った海
      if (southOpen()) {
        g.fillStyle = '#c9d7e6'; g.fillRect(X(-GAP_W), Z(120), GAP_W * 2 * k, (COAST.z - 120) * k);
        g.beginPath(); g.arc(X(COAST.x), Z(COAST.z), COAST_R * k, Math.PI, TAU); g.fill();
        g.fillStyle = '#a9d4e8'; g.beginPath(); g.arc(X(COAST.x), Z(COAST.z), COAST_R * k, 0, Math.PI); g.fill();
      }
    }
    // 第4章〜の地方（ひらいた道と盆地）
    for (const rg of REGIONS) {
      if (rg.id === 'coast' || !regOpen(rg)) continue;
      g.strokeStyle = rg.map; g.fillStyle = rg.map; g.lineWidth = GAP_W * 2 * k;
      g.beginPath(); g.moveTo(X(rg.ux * 120), Z(rg.uz * 120)); g.lineTo(X(rg.cx), Z(rg.cz)); g.stroke();
      g.beginPath(); g.arc(X(rg.cx), Z(rg.cz), rg.R * k, 0, TAU); g.fill();
    }
    if (anyPass()) { g.fillStyle = '#c9d7e6'; g.beginPath(); g.arc(X(0), Z(0), OUTER_R * k, 0, TAU); g.fill(); }
    g.fillStyle = '#4d6a62'; g.beginPath(); g.arc(X(0), Z(0), RIDGE_OUT * k, 0, TAU); g.fill();
    g.fillStyle = '#e8f0f8'; g.beginPath(); g.arc(X(0), Z(0), WORLD_R * k, 0, TAU); g.fill();
    g.lineCap = 'butt';
    PASSES.forEach((q, i) => {
      g.strokeStyle = passOpen(i) ? '#e8f0f8' : 'rgba(255,255,255,.25)';
      g.setLineDash(passOpen(i) ? [] : [3, 3]);
      g.lineWidth = PASS_W * 2 * k;
      g.beginPath(); g.moveTo(X(q.dx * (WORLD_R - 1)), Z(q.dz * (WORLD_R - 1))); g.lineTo(X(q.dx * (RIDGE_OUT + 1)), Z(q.dz * (RIDGE_OUT + 1))); g.stroke();
    });
    g.setLineDash([]);
    if (anyPass()) { g.fillStyle = '#9a9ea8'; for (const f of ROCKFIELDS) { g.beginPath(); g.arc(X(f.x), Z(f.z), 9 * k, 0, TAU); g.fill(); } }
    if (cartLv()) { g.strokeStyle = '#8a6a4a'; g.lineWidth = Math.max(1.5, 1.2 * k); g.beginPath(); RAIL.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); }
    if (S.found.lake) { g.fillStyle = '#9fd4ea'; g.beginPath(); g.arc(X(AREAS.lake.x), Z(AREAS.lake.z), LAKE_R * k, 0, TAU); g.fill(); }
    if (lit()) { g.fillStyle = 'rgba(255,150,60,.55)'; g.beginPath(); g.arc(X(0), Z(0), heat.cur * k, 0, TAU); g.fill(); }
    g.font = `${Math.round(u * 0.09)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const key in AREAS) if (S.found[key] && key !== 'coast') g.fillText(AREAS[key].icon, X(AREAS[key].x), Z(AREAS[key].z));
    for (const p of warmPads) if (S.built[p.id] && p.kind !== 'lighthouse') g.fillText('🔥', X(p.x), Z(p.z));
    g.fillStyle = '#5fd0ff';
    for (const o of people) if (o.state === 'wild') { g.beginPath(); g.arc(X(o.x), Z(o.z), u * 0.018, 0, TAU); g.fill(); }
    for (const d of DOGS) if (d.state === 'wild' && S.q >= CH[d.ch] + 1 && S.found[d.id]) g.fillText('🐕', X(d.x), Z(d.z));
    g.fillStyle = '#ff3b5c';
    for (const bw of wolves) if (bw.boss) { g.beginPath(); g.arc(X(bw.x), Z(bw.z), u * 0.03, 0, TAU); g.fill(); }
    const q = QUESTS[S.q], tg = q && q.target();
    if (tg) { g.fillStyle = '#ffd23f'; g.strokeStyle = '#3a2a00'; g.lineWidth = 2; g.beginPath(); g.arc(X(tg.x), Z(tg.z), u * 0.03, 0, TAU); g.fill(); g.stroke(); }
    // 自分（向きつきの三角）
    g.translate(X(player.x), Z(player.z)); g.rotate(-player.face + Math.PI);
    g.fillStyle = '#ff5a3a'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    const sz = u * 0.05;
    g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.7, sz * 0.7); g.lineTo(-sz * 0.7, sz * 0.7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  // =====================================================================
  // 犬ぞり: 迷い犬・そり・肉
  // =====================================================================
  const DOGS = [
    { id: 'coast', ch: 3, at: W(REG.coast, -15, 2), col: 0xc8a070, name: '難破船のそり犬' },
    { id: 'volcano', ch: 4, at: W(REG.volcano, 12, 18), col: 0x5a4a44, name: '鉱夫の荷運び犬' },
    { id: 'forest', ch: 5, at: W(REG.forest, 8, -19), col: 0xe8e0d0, name: '森の迷い犬' },
    { id: 'ruins', ch: 6, at: W(REG.ruins, 2, 15), col: 0x8a5a3a, name: '砦の番犬' },
    { id: 'aurora', ch: 7, at: W(REG.aurora, 12, -10), col: 0x9aa0a8, name: '遊牧の民のそり犬' },
    { id: 'yeti', ch: 8, at: W(REG.yeti, 2, -12), col: 0xd8b890, name: '登山隊の救助犬' },
  ];
  const dogCount = () => DOGS.filter((d) => S.dogs[d.id]).length;
  const sledLv = () => S.built.kennel || 0;
  const hitched = () => Math.min(dogCount(), sledLv());
  for (const d of DOGS) {
    const w = makeWolf(false, { color: d.col, scale: 0.72 });
    w.g.visible = false; scene.add(w.g);
    Object.assign(d, { w, x: d.at.x, z: d.at.z, face: R() * TAU, moving: false, state: S.dogs[d.id] ? 'home' : 'wild', label: null, heard: false });
  }
  // そり（プレイヤーの足もと）と引き綱
  const sledRig = new THREE.Group();
  {
    const sled = meshOf(merged([
      part(Box(0.08, 0.06, 1.7), 0x5a3d26, [-0.32, 0.04, 0.15]), part(Box(0.08, 0.06, 1.7), 0x5a3d26, [0.32, 0.04, 0.15]),
      part(Box(0.08, 0.06, 0.3), 0x5a3d26, [-0.32, 0.12, 1.0], [-0.6, 0, 0]), part(Box(0.08, 0.06, 0.3), 0x5a3d26, [0.32, 0.12, 1.0], [-0.6, 0, 0]),
      part(Box(0.72, 0.06, 1.1), WOOD, [0, 0.16, 0.25]),
      part(Box(0.06, 0.75, 0.06), WOOD, [-0.32, 0.5, -0.45]), part(Box(0.06, 0.75, 0.06), WOOD, [0.32, 0.5, -0.45]),
      part(Box(0.7, 0.06, 0.06), WOOD, [0, 0.86, -0.45]),
    ]));
    sled.castShadow = true;
    sledRig.add(sled);
  }
  const rope = new THREE.Mesh(Box(0.035, 0.035, 1), lam(0x3b2a1e));
  rope.position.y = 0.4; sledRig.add(rope);
  sledRig.visible = false; scene.add(sledRig);
  let riding = false, sledHunger = 0, hungry = false, lowWarned = false;
  player.spK = 1;
  // 犬の居場所（村の犬小屋の横・そりの前）
  const kennelSpot = (i) => ({ x: KENNEL.x + 1.9 + (i % 2) * 0.8, z: KENNEL.z - 1 + Math.floor(i / 2) * 0.9 });
  function teamSpot(i, n) {
    const row = Math.floor(i / 2), side = n % 2 && i === n - 1 ? 0 : i % 2 ? 1 : -1;
    const f = 1.55 + row * 0.95, sx = side * 0.3, fx = Math.sin(player.face), fz = Math.cos(player.face);
    return { x: player.x + fx * f + fz * sx, z: player.z + fz * f - fx * sx };
  }
  function dogsLost() {
    // 倒れたら、ついてきていた犬は元の場所へ戻る
    for (const d of DOGS) if (d.state === 'follow') { d.state = 'wild'; d.x = d.at.x; d.z = d.at.z; }
  }
  function updDogs(dt, playerSpeed) {
    const team = DOGS.filter((d) => d.state === 'home').slice(0, hitched());
    let k = 0;
    for (const d of DOGS) {
      const w = d.w, on = S.q >= CH[d.ch] + 1;
      if (d.state === 'wild') {
        w.g.visible = on;
        if (!on) continue;
        const dd = Math.hypot(player.x - d.x, player.z - d.z);
        if (!d.label) d.label = mkLabel();
        d.label.set('🐕 くぅーん'); d.label.pos.set(d.x, 1.1, d.z); d.label.show = dd < 40;
        if (!d.heard && dd < 28) { d.heard = true; say('🐕 近くで犬の鳴き声がする…'); }
        d.moving = false;
        if (dd < 2.3) {
          d.state = 'follow'; d.label.kill(); d.label = null;
          burst(d.x, d.z, 0xffffff, 10);
          say(`🐕 ${d.name}を見つけた！村まで連れて帰ろう`, 3.5); snd.play('found');
        }
      } else if (d.state === 'follow') {
        w.g.visible = true;
        const dd = Math.hypot(player.x - d.x, player.z - d.z);
        if (dd > 1.6) go(d, player.x, player.z, Math.max(8, playerSpeed * 1.15), dt, 1.4); else d.moving = false;
        if (Math.hypot(d.x, d.z) < Math.max(9, heatR())) {
          d.state = 'home'; S.dogs[d.id] = 1;
          const n = dogCount();
          say(sledLv() ? (n > sledLv() ? `🐕 犬が仲間になった！（${n}匹）そりを強化すればつなげる` : `🐕 犬が仲間になった！（${n}匹）そりにつないだ`) : `🐕 犬が仲間になった！（${n}匹）犬小屋で犬ぞりを作ろう`, 3.5);
          snd.play('rescue'); burst(d.x, d.z, 0xffe27a, 14);
          save();
        }
      } else {
        const ti = team.indexOf(d);
        if (riding && ti >= 0) {
          const t = teamSpot(ti, team.length);
          if (!d.inTeam) { d.inTeam = true; d.x = t.x; d.z = t.z; burst(t.x, t.z, 0xffffff, 6, 0.3); }
          const kk = Math.min(1, dt * 14);
          d.x += (t.x - d.x) * kk; d.z += (t.z - d.z) * kk;
          d.face = player.face; d.moving = player.moving;
        } else {
          const t = kennelSpot(k++);
          if (d.inTeam) { d.inTeam = false; d.x = t.x; d.z = t.z; }
          if (moveTo(d, t.x, t.z, 4, dt, 0.1)) { d.face = angLerp(d.face, Math.PI, Math.min(1, dt * 4)); }
        }
        w.g.visible = true;
      }
      w.g.position.set(d.x, 0, d.z); w.g.rotation.y = d.face;
      if (d.moving) w.phase += dt * (d.inTeam ? 18 : 13);
      w.legs.forEach((l, i) => { l.rotation.x = d.moving ? Math.sin(w.phase + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * 0.7 : 0; });
    }
    // そりと引き綱
    sledRig.visible = riding;
    if (riding) {
      sledRig.position.set(player.x, 0, player.z); sledRig.rotation.y = player.face;
      const rows = Math.ceil(team.length / 2), len = 0.55 + rows * 0.95;
      rope.scale.z = len; rope.position.z = 0.95 + len / 2 - 0.3;
    }
  }
  // 肉を食べる（走っている間だけ）
  function feedDogs(dt, n) {
    sledHunger += (n * dt) / DOG_EAT;
    while (sledHunger >= 1) {
      const it = player.carrier.take((t) => t === 'meat');
      if (!it) {
        sledHunger = 1;
        if (!hungry) { hungry = true; say('🍖 背中に肉がない…犬たちがへばっている', 3.5); }
        return;
      }
      sledHunger -= 1; hungry = false;
      const lead = DOGS.find((d) => d.inTeam) || player;
      fly(it.mesh, it.wp, new V3(lead.x, 0.6, lead.z), 0.3, () => scene.remove(it.mesh), 0.6);
      const left = player.carrier.count('meat');
      if (left <= 5 && !lowWarned) { lowWarned = true; say(left ? `🍖 背中の肉が残りわずか（あと${left}個）` : '🍖 背中の肉を食べきった'); }
    }
    if (player.carrier.count('meat') > 5) lowWarned = false;
  }
  function toggleSled() {
    S.sledOff = !S.sledOff;
    say(S.sledOff ? '🛷 犬ぞりをオフにした（肉を節約して歩く）' : '🛷 犬ぞりをオンにした（村の外で犬が引く）');
    save();
  }

  function syncUI(night) {
    const q = QUESTS[S.q];
    ui.day = S.day; ui.best = S.best; ui.night = night;
    ui.fuel = Math.round((S.fuel / maxFuel()) * 100); ui.lit = lit(); ui.flv = flv();
    ui.warmth = Math.max(0, Math.round(player.warmth)); ui.hp = Math.ceil(player.hp); ui.hpMax = hpMax();
    ui.bag = player.carrier.n; ui.cap = player.carrier.cap;
    { const c = {}; for (const it of player.carrier.items) c[it.type] = (c[it.type] || 0) + 1; let ch = Object.keys(c).length !== Object.keys(ui.carry || {}).length; if (!ch) for (const k in c) if (ui.carry[k] !== c[k]) { ch = true; break; } if (ch) ui.carry = c; }
    ui.canUnload = player.carrier.n > 0 && !player.dump && (!!nearPileArea(player.x, player.z) || nearCart(player.x, player.z));
    ui.pop = S.pop; ui.beds = beds();
    ui.quest = q ? q.t : `${S.day}日目を生きのびよう（最高 ${S.best}日）`;
    const pr = q?.prog?.();
    ui.qprog = pr ? `${pr[0]}/${pr[1]}` : '';
    ui.qn = Math.min(S.q + 1, QUESTS.length); ui.qmax = QUESTS.length;
    const ar = areaAt(player.x, player.z), zn = zoneOf(player.x, player.z);
    const spring = ar === 'spring' && Math.hypot(player.x - AREAS.spring.x, player.z - AREAS.spring.z) < SPRING_R + 1;
    ui.temp = spring ? 38 : inHeat(player.x, player.z) ? 18 : -(22 + Math.round(nightK * 14) + Math.round(blizK * 20) + (zn === 2 ? 8 : 0) - (ar ? AREAS[ar].temp : 0) - (S.spring ? 25 : 0));
    ui.area = S.q >= CH2 ? (ar ? `${AREAS[ar].icon} ${AREAS[ar].name}` : zn === 0 ? '🏘️ 村' : zn === 1 ? '🏔️ 峠' : regAt(player.x, player.z) ? (regAt(player.x, player.z).id === 'coast' ? '🧊 氷河の裂け目' : `🧭 ${regAt(player.x, player.z).gapName}`) : '❄️ 雪原') : '';
    ui.ch = chOf(S.q); ui.spring = !!S.spring;
    // クエスト番号（章ごと）
    const cs = CH[ui.ch], ce = CH[ui.ch + 1];
    ui.qlabel = !q ? '∞' : ui.ch === 1 ? `${S.q + 1}/${CH2}` : `${ui.ch}章 ${S.q - cs + 1}/${ce - cs}`;
    ui.blizz = blizz > 0 ? 'on' : blizzWarn ? 'warn' : '';
    ui.cold = Math.max(0, 1 - player.warmth / 60);
    ui.stock = { ...S.stock };
    ui.workers = people.filter((o) => o.job).length;
    ui.sled = hitched() > 0; ui.sledOff = !!S.sledOff; ui.riding = riding; ui.dogs = hitched();
    ui.meat = player.carrier.count('meat'); ui.hungry = riding && hungry;
    ui.dyn = S.dyn || 0; ui.dynOk = canThrow();
  }

  // =====================================================================
  // ループ
  // =====================================================================
  let running = false, raf = 0, last = performance.now(), mapT = 0;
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
      if ((mapT = (mapT + 1) % 2) === 0) drawMap();
      const fd = Math.hypot(player.x, player.z);
      snd.set({ night, blizz: blizz > 0, playing: running, guitar: guitarVol(), fire: lit() ? Math.max(0, 1 - fd / 14) * (0.5 + 0.5 * Math.min(1, S.fuel / 40)) : 0 });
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
  const kd = (e) => { const k = e.key.toLowerCase(); if (running && (k === 'q' || k === ' ') && !e.repeat) { dropAll(); e.preventDefault(); return; } if (running && k === 'f' && !e.repeat) { throwDyn(); e.preventDefault(); return; } if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); } };
  const ku = (e) => keys.delete(e.key.toLowerCase());
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const vis = () => { if (document.hidden) save(); snd.suspend(document.hidden); };
  document.addEventListener('visibilitychange', vis);
  addEventListener('pagehide', save);

  function setup() {
    for (const p of pads) if (S.built[p.id] && p.kind !== 'up' && p.kind !== 'furnace') placeBuilding(p, false);
    setFurnScale();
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
      // 第1章をクリア済みのセーブで初めて遊ぶとき
      // 前の章をクリア済みのセーブで、新しい章を初めて遊ぶとき
      const c = chOf(S.q);
      const newCh = c >= 2 && S.q < QUESTS.length && (S.chSeen || 1) < c;
      if (newCh) { S.chSeen = c; S.ch2 = true; if (c >= 3) S.ch3 = true; save(); wait(0.4, () => chapterFx(c, 0)); }
      if (upRefund) {
        const list = upRefund; upRefund = null; save();
        list.forEach(([k, back], i) => {
          const txt = TYPES.filter((t) => back[t]).map((t) => `${ICON[t]}${back[t]}`).join(' ');
          wait((newCh ? 5 : 1) + i * 6.5, () => say(`${UPS[k].icon} ${UPS[k].name}は Lv10 が最大になりました。払った材料を資材置き場に返しました（${txt}）`, 6));
        });
      }
    },
    setJoy(x, z) { joy.x = x; joy.z = z; },
    dropAll,
    toggleSled,
    throwDyn,
    audio: snd,
    debug: { S, player, people, wolves, pads, nodes, setTime: (v) => (S.time = v), blizzard: () => { blizz = 50; }, finish: (id) => completePad(padById[id]), quests: QUESTS, REG, beds: () => beds(), ribbons, chapter: chapterFx, dogs: DOGS, sled: () => ({ riding, hungry, spK: player.spK, n: hitched() }), step: (dt) => update(dt), padTitle: (id) => padTitle(padById[id]), padActive: (id) => padActive(padById[id]), delivered, stuckLog, bombs, inCamp, throwDyn, pushOut: (q) => pushOut(q, 0.35) },
    destroy(wipe) {
      if (wipe) { try { localStorage.removeItem(SAVE_KEY); } catch {} } else save();
      cancelAnimationFrame(raf);
      snd.destroy();
      removeEventListener('resize', resize); removeEventListener('keydown', kd); removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('pagehide', save);
      for (const L of [...labels]) L.kill();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      renderer.dispose();
    },
  };
}
