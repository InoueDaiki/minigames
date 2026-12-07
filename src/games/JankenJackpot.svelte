<script>
  import { onMount } from 'svelte';

  let { game } = $props();

  // ジャンケンマン ジャックポット（昭和〜平成のメダルゲーム風）
  // 勝つとルーレットが回り、止まった数字×BET枚の払い出し。JP はためたジャックポット全額。
  const KEY = 'jjp-state';
  // 写真の並び（上=50 から時計回り）。一番上の 50 が JP バッジの真下＝ジャックポット
  const SEGS = [50, 1, 10, 2, 7, 1, 5, 2, 10, 1, 7, 2, 5, 1, 4, 2];
  const WEIGHTS = { 1: 55, 2: 25, 4: 8, 5: 6, 7: 3, 10: 2, 50: 0.4 };
  const JP_BASE = 100, START = 50, SERVICE = 30;
  const NAMES = ['グー', 'チョキ', 'パー'];

  // LED 風の手（ドット線）。0 グー / 1 チョキ / 2 パー
  const HAND_PATHS = [
    ['M26 52 Q26 36 42 36 L70 36 Q86 36 86 52 L86 72 Q86 92 66 92 L46 92 Q26 92 26 72 Z',
     'M42 36 V58', 'M56 36 V58', 'M70 36 V58', 'M26 54 Q14 52 14 42 Q14 34 24 38'],
    ['M28 62 Q28 54 36 54 L78 54 Q88 54 88 64 L88 78 Q88 94 70 94 L46 94 Q28 94 28 78 Z',
     'M40 54 L28 14 Q26 8 32 7 Q38 6 41 12 L52 54', 'M56 54 L66 14 Q68 8 74 9 Q80 10 78 16 L68 54'],
    ['M30 92 L30 62 L18 46 Q14 40 20 38 L32 48 L32 22 Q32 16 38 16 Q44 16 44 22 L44 42 L46 14 Q46 8 52 8 Q58 8 58 14 L58 42 L62 18 Q63 12 69 13 Q75 14 74 20 L70 46 L78 30 Q81 26 86 29 Q90 32 87 37 L74 62 L72 92 Z'],
  ];

  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  let medals = $state(saved.medals ?? START);
  let pool = $state(saved.pool ?? JP_BASE);
  let best = $state(saved.best ?? START);
  let bet = $state(1);
  let phase = $state('idle');          // idle | spin | result | wheel
  let shown = $state(2);               // 中央に表示している手
  let flash = $state(null);            // 'win' | 'lose' | 'draw'
  let msg = $state('メダルを入れて 手をえらんでね');
  let rot = $state(0);
  let hit = $state(-1);
  let beacon = $state(false);
  let coins = $state([]);
  let gain = $state(0);
  let sound = $state(true);
  let timers = [], tick = 0, ac;

  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const save = () => localStorage.setItem(KEY, JSON.stringify({ medals, pool, best }));

  function beep(f, d = 0.09, type = 'square', at = 0, vol = 0.05) {
    if (!sound) return;
    try {
      ac ??= new (window.AudioContext || window.webkitAudioContext)();
      const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
    } catch {}
  }
  const jingle = (notes) => notes.forEach((f, i) => beep(f, 0.14, 'square', i * 0.1));

  function pickSeg() {
    const keys = Object.keys(WEIGHTS);
    let r = Math.random() * keys.reduce((s, k) => s + WEIGHTS[k], 0), key = keys[0];
    for (const k of keys) { if ((r -= WEIGHTS[k]) < 0) { key = k; break; } }
    const idx = SEGS.map((v, i) => (String(v) === key ? i : -1)).filter((i) => i >= 0);
    return idx[(Math.random() * idx.length) | 0];
  }

  function pick(i) {
    if (phase !== 'idle') return;
    if (medals < bet) { msg = 'メダルが足りません'; return; }
    ac?.state === 'suspended' && ac.resume();
    medals -= bet; pool += bet; phase = 'spin'; flash = null; hit = -1; gain = 0;
    msg = 'ジャンケン…ポン！';
    beep(440, 0.06); beep(660, 0.06, 'square', 0.08);
    later(() => {
      const cpu = (Math.random() * 3) | 0;
      shown = cpu;
      const r = (i - cpu + 3) % 3; // 0 あいこ / 2 かち / 1 まけ
      phase = 'result';
      if (r === 0) {
        flash = 'draw'; msg = 'あいこ！ メダルは返却'; medals += bet; jingle([523, 523]);
        later(done, 1100);
      } else if (r === 1) {
        flash = 'lose'; msg = 'まけ…'; jingle([330, 262, 196]);
        later(done, 1200);
      } else {
        flash = 'win'; msg = 'かち！ ルーレットスタート'; jingle([523, 659, 784]);
        beacon = true;
        later(spinWheel, 900);
      }
    }, 1000);
  }

  function done() { phase = 'idle'; flash = null; save(); msg = medals < bet ? 'メダルがなくなりました' : 'つぎの手をえらんでね'; }

  function spinWheel() {
    phase = 'wheel';
    const k = pickSeg();
    const base = Math.ceil(rot / 360) * 360 + 360 * 5;
    rot = base - k * 22.5 + (Math.random() * 12 - 6);
    for (let i = 0; i < 28; i++) beep(300 + (i % 4) * 40, 0.03, 'triangle', i * 0.11, 0.035);
    later(() => stop(k), 3700);
  }

  function stop(k) {
    hit = k;
    const v = SEGS[k], jp = k === 0;
    const win = jp ? pool : v * bet;
    medals += win; gain = win;
    if (jp) pool = JP_BASE;
    best = Math.max(best, medals);
    const big = jp || v >= 7;
    msg = jp ? '🎉 ジャックポット！！ 🎉' : `${v}倍！ ${win}枚 払い出し`;
    jingle(big ? [523, 659, 784, 1047, 784, 1047, 1319] : [659, 880]);
    beacon = true;
    drop(Math.min(win, 40));
    later(() => { beacon = false; }, big ? 5000 : 1800);
    later(done, big ? 2800 : 1600);
  }

  function drop(n) {
    coins = Array.from({ length: n }, (_, i) => ({ id: performance.now() + i, x: 8 + Math.random() * 84, d: Math.random() * 0.6, s: 0.9 + Math.random() * 0.6 }));
    later(() => (coins = []), 2600);
  }

  function service() { medals += SERVICE; save(); msg = `サービスメダル ${SERVICE}枚`; beep(880, 0.1); }
  function setBet(n) { if (phase === 'idle') bet = n; }

  function onkeydown(e) {
    const i = { '1': 0, '2': 1, '3': 2, g: 0, c: 1, p: 2 }[e.key];
    if (i !== undefined) pick(i);
  }

  const polar = (r, a) => [150 + r * Math.sin((a * Math.PI) / 180), 150 - r * Math.cos((a * Math.PI) / 180)];
  function segPath(i) {
    const a0 = (i - 0.5) * 22.5, a1 = (i + 0.5) * 22.5, R = 134, r = 90;
    const [x0, y0] = polar(R, a0), [x1, y1] = polar(R, a1), [x2, y2] = polar(r, a1), [x3, y3] = polar(r, a0);
    return `M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 0 0 ${x3} ${y3} Z`;
  }

  onMount(() => {
    const iv = setInterval(() => {
      tick++;
      if (phase === 'spin') shown = (shown + 1) % 3;
      else if (phase === 'idle' && tick % 5 === 0) shown = (shown + 1) % 3;
    }, 80);
    return () => { clearInterval(iv); timers.forEach(clearTimeout); save(); };
  });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">ベスト <b>{best}</b></span>
      <button class="btn btn--icon" onclick={() => (sound = !sound)} aria-label="サウンド切替">{sound ? '🔊' : '🔇'}</button>
    </div>
  </div>

  <div class="machine">
    <div class="beacon" class:on={beacon} aria-hidden="true"><i></i></div>

    <div class="cabinet">
      <div class="panel">
        <div class="title">
          <span class="t1">ジャンケンマン</span><span class="t2">ジャックポット</span>
        </div>

        <div class="board">
          <svg class="deco" viewBox="0 0 300 300" aria-hidden="true">
            {#each [[40,170,-6,1.2],[260,170,186,1.2],[84,262,-62,.9],[216,262,242,.9],[104,22,200,.55],[196,22,-20,.55]] as [x,y,r,sc]}
              <path class="bolt" d="M0 -6 L26 -16 L19 -3 L44 -8 L8 16 L15 3 Z" transform="translate({x} {y}) rotate({r}) scale({sc}) translate(-22 0)" />
            {/each}
            {#each [[8,6,-12],[222,6,12]] as [x,y,r], gi}
              <g class="glv" class:lit={flash === 'win'} transform="translate({x} {y}) rotate({r} 35 35) {gi ? 'translate(70 0) scale(-1 1)' : ''}">
                <path d="M6 66 Q-4 40 10 32 L14 10 Q17 3 22 10 L24 26 L29 2 Q33 -4 37 2 L38 26 L43 6 Q47 0 51 6 L51 30 L58 16 Q63 12 66 18 L60 44 Q70 70 44 78 Q18 82 6 66Z" />
                <text x="34" y="52" text-anchor="middle" transform={gi ? 'translate(68 0) scale(-1 1)' : ''}>かち</text>
              </g>
            {/each}
          </svg>
          <div class="heart l" class:lit={flash === 'lose'}><span>ま<br>け</span></div>
          <div class="heart r" class:lit={flash === 'draw'}><span>あ<br>い<br>こ</span></div>

          <div class="jp" class:lit={hit === 0}>JP<small>{pool}</small></div>

          <svg class="wheel" viewBox="0 0 300 300" role="img" aria-label="ルーレット">
            <circle cx="150" cy="150" r="146" fill="#2f7a3d" />
            <g style="transform:rotate({rot}deg);transform-origin:150px 150px;transition:transform {phase === 'wheel' ? 3.6 : 0}s cubic-bezier(.12,.62,.12,1)">
              {#each SEGS as v, i}
                <path d={segPath(i)} fill={i % 2 ? '#ffc928' : '#e8312a'} stroke="#fff4d6" stroke-width="1.5" class:hit={hit === i} />
                <text x="150" y="40" transform="rotate({i * 22.5} 150 150)" text-anchor="middle" dominant-baseline="central"
                  fill={i % 2 ? '#c4201a' : '#fff0b0'} class="num">{v}</text>
              {/each}
            </g>
            <polygon points="150,24 140,6 160,6" fill="#fff" stroke="#17143a" stroke-width="2" />
            <circle cx="150" cy="150" r="86" fill="#3a0505" stroke="#7a1010" stroke-width="3" />
            <circle cx="150" cy="150" r="80" fill="url(#glow)" />
            <defs>
              <radialGradient id="glow"><stop offset="0" stop-color="#a01414" /><stop offset="1" stop-color="#3a0505" /></radialGradient>
            </defs>
            <g transform="translate(103 103) scale(.94)" class="led" class:blink={phase === 'spin'}>
              {#each HAND_PATHS[shown] as d}<path {d} />{/each}
            </g>
          </svg>

          <div class="msgbar">{msg}</div>
        </div>
      </div>

      <div class="ctrl">
        <div class="btns">
          {#each NAMES as n, i}
            <div class="bwrap">
              <div class="lamp" class:on={phase === 'idle'}></div>
              <button class="push" onclick={() => pick(i)} disabled={phase !== 'idle' || medals < bet} aria-label={n}></button>
              <span class="bl">{n}</span>
            </div>
          {/each}
        </div>
        <div class="side">
          <small>BET</small>
          <div class="bets">
            {#each [1, 2, 3] as n}
              <button class:sel={bet === n} onclick={() => setBet(n)} disabled={phase !== 'idle'}>{n}</button>
            {/each}
          </div>
        </div>
      </div>

      <div class="tray">
        <div class="slot"><span>MEDAL</span><b>{medals}</b></div>
        {#if medals < bet && phase === 'idle'}
          <button class="btn svc" onclick={service}>サービス +{SERVICE}</button>
        {:else}
          <div class="jpbar">JACKPOT <b>{pool}</b></div>
        {/if}
      </div>
    </div>

    {#if gain}<div class="gain" aria-live="polite">+{gain}</div>{/if}
    <div class="coins" aria-hidden="true">
      {#each coins as c (c.id)}<span style="left:{c.x}%;animation-delay:{c.d}s;animation-duration:{c.s + 0.8}s">🪙</span>{/each}
    </div>
  </div>

  <p class="hint">グー・チョキ・パー（キー 1 2 3）で勝負。勝てばルーレット！</p>
</div>

<style>
  .game {
    --on-accent: #0f0d2b;
    display: flex; flex-direction: column; gap: var(--s-3);
    user-select: none; -webkit-user-select: none; touch-action: manipulation;
    max-width: 440px; margin: 0 auto;
  }
  .score { display: flex; gap: var(--s-2); align-items: center; }
  .score .pill { min-height: 44px; padding: 0 var(--s-4); }
  .score b { font-size: var(--fs-lg); font-weight: 900; }
  .hint { text-align: center; color: var(--text-dim); font-size: var(--fs-sm); }

  .machine { position: relative; display: flex; flex-direction: column; align-items: center; }

  /* 回転灯 */
  .beacon {
    position: relative; width: 64px; height: 56px; margin-bottom: -6px; z-index: 1;
    background: linear-gradient(90deg, #1b2a8f, #3d5bff 40%, #1b2a8f);
    border-radius: 32px 32px 4px 4px; box-shadow: inset 0 -10px 0 #0a1040;
    filter: saturate(.6) brightness(.7); transition: filter .2s;
  }
  .beacon i { position: absolute; inset: 8px 12px 14px; border-radius: 50%; background: rgba(255,255,255,.25); }
  .beacon.on { filter: none; animation: glow .5s infinite alternate; }
  .beacon.on i { background: #fff; animation: sweep .6s linear infinite; }
  @keyframes glow { to { box-shadow: inset 0 -10px 0 #0a1040, 0 0 28px 10px #4d6bff; } }
  @keyframes sweep { 0% { transform: translateX(-12px) scaleX(.3); } 50% { transform: translateX(12px) scaleX(.3); } 100% { transform: translateX(-12px) scaleX(.3); } }

  .cabinet {
    width: 100%; background: #f4f4f0; border-radius: 14px 14px 8px 8px; padding: 12px;
    box-shadow: 0 6px 0 #b9b7ae, 0 0 0 3px #d9d7cf; color: #222;
  }
  .panel { background: #d8dbd5; border: 3px solid #fff; border-radius: 6px; padding: 8px; }
  .title { display: flex; justify-content: space-between; align-items: baseline; padding: 0 4px 6px; font-weight: 900; font-style: italic; }
  .t1 { color: #e8312a; font-size: 1.35rem; -webkit-text-stroke: 3px #fff; paint-order: stroke fill; letter-spacing: -.02em; }
  .t2 { color: #ffd23a; font-size: 1.05rem; -webkit-text-stroke: 3px #c4201a; paint-order: stroke fill; text-shadow: 2px 2px 0 #7a1010; }

  .board { position: relative; aspect-ratio: 1; background: radial-gradient(circle at 50% 45%, #fbd0d8 0 55%, #f3a9b8 100%); border-radius: 8px; overflow: hidden; }
  .wheel { position: absolute; inset: 6% 8% 14%; width: 84%; height: 80%; }
  .num { font: 900 20px/1 var(--font); paint-order: stroke; stroke: rgba(0,0,0,.25); stroke-width: 2px; }
  path.hit { fill: #fff !important; }
  .led path { fill: none; stroke: #fff; stroke-width: 3.6; stroke-linecap: round; stroke-dasharray: .1 5.2; filter: drop-shadow(0 0 3px #ff3030); }
  .led.blink { opacity: .85; }

  .jp {
    clip-path: polygon(0 0,100% 0,88% 100%,12% 100%); padding-bottom: 2px;
    position: absolute; top: 2%; left: 50%; transform: translateX(-50%); z-index: 2;
    background: #ffc928; color: #c4201a; border: 3px solid #c4201a; border-radius: 6px; padding: 0 12px;
    font: 900 1.15rem/1.15 var(--font); text-align: center;
  }
  .jp small { display: block; font-size: .65rem; color: #222; }
  .jp.lit { background: #fff; animation: blink .25s infinite alternate; }

  .deco { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; }
  .wheel { z-index: 2; } .msgbar { z-index: 3; }
  .bolt { fill: #ffc928; stroke: #e0891a; stroke-width: 2; stroke-linejoin: round; }
  .glv path { fill: #fff; stroke: #f5cfd8; stroke-width: 6; paint-order: stroke; }
  .glv text { fill: #e8312a; font: 900 22px var(--font); }
  .glv.lit path { fill: #fff3a8; }
  .glv.lit { animation: blink .25s infinite alternate; }
  .heart {
    position: absolute; bottom: 12%; width: 22%; height: 34%; background: #e8312a;
    border-radius: 50% 50% 46% 46% / 40% 40% 60% 60%; display: grid; place-items: center;
    font: 900 1.3rem/1.15 var(--font); color: #fff; text-align: center; box-shadow: 0 0 0 3px #f9d3db, 0 0 0 5px #fff; text-shadow: 1px 1px 0 #7a1010, -1px -1px 0 #7a1010, 1px -1px 0 #7a1010, -1px 1px 0 #7a1010;
  }
  .heart.l { left: 1%; transform: rotate(8deg); } .heart.r { right: 1%; transform: rotate(-8deg); }
  .lit { animation: blink .25s infinite alternate; }
  .heart.lit { background: #ffe27a; color: #c4201a; text-shadow: none; }
  @keyframes blink { to { filter: brightness(1.5) drop-shadow(0 0 8px #fff); } }

  .msgbar {
    position: absolute; left: 4%; right: 4%; bottom: 2%; background: #1a0707; color: #ffe27a; text-align: center;
    border-radius: 6px; padding: 4px 6px; font: 800 .9rem/1.3 var(--font); min-height: 2em; display: grid; place-items: center;
    box-shadow: inset 0 0 0 2px #7a1010;
  }

  .ctrl { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-top: 10px; background: #e9e6dc; border-radius: 6px; padding: 8px; border: 2px dashed #e8312a; }
  .btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .bwrap { display: flex; flex-direction: column; align-items: center; gap: 4px; background: #fff; border: 2px solid #e8312a; border-radius: 6px; padding: 6px 2px; }
  .lamp { width: 16px; height: 16px; border-radius: 50%; background: #1d6b3a; box-shadow: 0 0 0 3px #ccc; }
  .lamp.on { background: #4dff88; box-shadow: 0 0 0 3px #ccc, 0 0 10px #4dff88; }
  .push {
    width: 58px; height: 58px; border-radius: 50%; border: 0; cursor: pointer;
    background: radial-gradient(circle at 35% 30%, #ffe97a, #f2b800 70%); box-shadow: 0 5px 0 #a87a00, 0 0 0 5px #3b3b3b;
  }
  .push:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 1px 0 #a87a00, 0 0 0 5px #3b3b3b; }
  .push:disabled { filter: grayscale(.6) brightness(.8); cursor: default; }
  .bl { font: 900 .8rem var(--font); color: #fff; background: #e8312a; padding: 0 8px; border-radius: 3px; }

  .side { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
  .side small { font-weight: 900; color: #e8312a; }
  .bets { display: flex; flex-direction: column; gap: 4px; }
  .bets button { width: 36px; height: 30px; border: 2px solid #3b3b3b; background: #fff; border-radius: 6px; font: 900 1rem var(--font); cursor: pointer; color: #222; }
  .bets button.sel { background: #ffc928; box-shadow: 0 0 0 2px #e8312a; }
  .bets button:disabled { opacity: .55; }

  .tray { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 10px; }
  .slot { background: #111; color: #ff5a4a; border-radius: 6px; padding: 4px 12px; display: flex; flex-direction: column; font-family: ui-monospace, monospace; min-width: 110px; }
  .slot span { font-size: .65rem; color: #a33; }
  .slot b { font-size: 1.6rem; line-height: 1.1; text-shadow: 0 0 6px #ff3020; font-variant-numeric: tabular-nums; }
  .jpbar { background: #ffc928; color: #c4201a; border-radius: 6px; padding: 6px 12px; font: 900 .8rem var(--font); }
  .jpbar b { font-size: 1.2rem; margin-left: 4px; }
  .svc { min-height: 44px; padding: 0 var(--s-4); }

  .gain {
    position: absolute; top: 38%; left: 50%; transform: translateX(-50%); z-index: 5;
    font: 900 3.2rem var(--font); color: #ffe27a; -webkit-text-stroke: 3px #c4201a; paint-order: stroke fill;
    animation: pop .5s ease-out; text-shadow: 0 4px 0 #7a1010;
  }
  @keyframes pop { from { transform: translateX(-50%) scale(.2); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
  .coins { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 4; }
  .coins span { position: absolute; top: -10%; font-size: 1.6rem; animation: fall linear forwards; }
  @keyframes fall { to { top: 105%; transform: rotate(540deg); } }
</style>
