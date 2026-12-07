<script>
  import { onMount } from 'svelte';
  import { ART } from './JankenJackpotArt.js';

  let { game } = $props();

  // ジャンケンマン ジャックポット（昭和〜平成のメダルゲーム風）
  // 勝つとルーレットのランプが流れて止まり、その数字×BET枚の払い出し。
  // あいこは「あいこで…しょ」で BET なしのまま決着がつくまで続く。
  // 一番上の 50（JP バッジの真下）に止まると、ためたジャックポット全額。
  const KEY = 'jjp-state';
  // 実機写真から読んだ並び。12時の 50 から時計回り
  const SEGS = [50, 1, 2, 7, 4, 2, 10, 1, 2, 7, 4, 2];
  const WEIGHTS = { 1: 50, 2: 30, 4: 10, 7: 6, 10: 3, 50: 0.5 };
  const JP_BASE = 100, START = 50, SERVICE = 30;
  const NAMES = ['グー', 'チョキ', 'パー'];

  // 盤面は写真の切り出しと同じ 530x530 座標。ルーレット中心と半径も写真から測定
  const CX = 264, CY = 305, R_OUT = 178, R_IN = 126, R_NUM = 152;

  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  let medals = $state(saved.medals ?? START);
  let pool = $state(saved.pool ?? JP_BASE);
  let best = $state(saved.best ?? START);
  let bet = $state(1);
  let phase = $state('idle');          // idle | spin | result | wheel
  let shown = $state(2);               // 中央の LED に出している手
  let flash = $state(null);            // 'win' | 'lose' | 'draw'
  let msg = $state('メダルを入れて 手をえらんでね');
  let lamp = $state(-1);               // ルーレットで点いているランプ
  let hit = $state(-1);                // 止まったマス
  let beacon = $state(false);
  let coins = $state([]);
  let gain = $state(0);
  let sound = $state(true);
  let timers = [], tick = 0, ac;

  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ medals, pool, best })); } catch {} };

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

  // ---- 掛け声（ブラウザの音声合成。声を高く速めにして子供っぽく）
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  let voice;
  function jaVoice() {
    if (voice !== undefined) return voice;
    const vs = synth?.getVoices() || [];
    if (!vs.length) return null; // まだ読み込み中。次の呼び出しで再取得
    voice = vs.find((v) => /^ja/i.test(v.lang) && /Kyoko|Haruka|Nanami|Google/i.test(v.name))
         || vs.find((v) => /^ja/i.test(v.lang)) || null;
    return voice;
  }
  // 読み終わり（または目安時間）で解決。最低 minMs は待つ
  function say(text, minMs = 0) {
    const wait = new Promise((r) => later(r, minMs));
    if (!sound || !synth) return wait;
    const spoken = new Promise((resolve) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP'; u.pitch = 1.9; u.rate = 1.15; u.volume = 1;
        const v = jaVoice(); if (v) u.voice = v;
        u.onend = u.onerror = () => resolve();
        later(resolve, 400 + text.length * 260); // onend が来ない端末向けの保険
        synth.cancel(); synth.speak(u);
      } catch { resolve(); }
    });
    return Promise.all([wait, spoken]);
  }

  // 最初の一手は BET してから「じゃんけん…ぽん」。あいこの後は BET なしで「しょ」
  async function pick(i) {
    const first = phase === 'idle';
    if (!first && phase !== 'aiko') return;
    if (first && medals < bet) { msg = 'メダルが足りません'; return; }
    ac?.state === 'suspended' && ac.resume();
    if (first) { medals -= bet; pool += bet; }
    phase = 'spin'; flash = null; hit = -1; lamp = -1; gain = 0;
    if (first) {
      msg = 'じゃんけん…';
      beep(440, 0.06); beep(660, 0.06, 'square', 0.08);
      await say('じゃんけん', 900);
      if (phase !== 'spin') return; // 画面を離れたなど
      msg = 'ぽん！'; say('ぽん');
    } else {
      msg = 'しょ！'; say('しょ');
    }
    beep(880, 0.08);
    reveal(i);
  }

  function reveal(i) {
    const cpu = (Math.random() * 3) | 0;
    shown = cpu;
    const r = (i - cpu + 3) % 3; // 0 あいこ / 2 かち / 1 まけ
    phase = 'result';
    if (r === 0) {
      flash = 'draw'; jingle([523, 523]);
      later(async () => {
        phase = 'aiko'; msg = 'あいこで…　手をえらんでね';
        await say('あいこで');
      }, 700);
    } else if (r === 1) {
      flash = 'lose'; msg = 'まけ…'; jingle([330, 262, 196]);
      later(() => say('まけ〜'), 350);
      later(done, 1500);
    } else {
      flash = 'win'; msg = 'かち！ ルーレットスタート'; jingle([523, 659, 784]);
      later(() => say('かち！'), 350);
      beacon = true;
      later(roulette, 1300);
    }
  }

  function done() { phase = 'idle'; flash = null; lamp = -1; save(); msg = medals < bet ? 'メダルがなくなりました' : 'つぎの手をえらんでね'; }

  // ランプが時計回りに流れ、だんだん遅くなって止まる
  function roulette() {
    phase = 'wheel';
    const k = pickSeg();
    let pos = (Math.random() * 12) | 0;
    const steps = 12 * 3 + ((k - pos + 12) % 12);
    let n = 0;
    const step = () => {
      lamp = pos;
      beep(520 + (pos % 2) * 90, 0.03, 'triangle', 0, 0.04);
      if (n === steps) return later(() => stop(k), 350);
      n++; pos = (pos + 1) % 12;
      const p = n / steps;
      later(step, 45 + 320 * p ** 3);
    };
    step();
  }

  function stop(k) {
    hit = k; lamp = k;
    const v = SEGS[k], jp = k === 0;
    const win = jp ? pool : v * bet;
    medals += win; gain = win;
    if (jp) pool = JP_BASE;
    best = Math.max(best, medals);
    const big = jp || v >= 7;
    msg = jp ? '🎉 ジャックポット！！ 🎉' : `${v}枚 × BET${bet} ＝ ${win}枚 払い出し`;
    if (jp) say('ジャックポット！'); else if (big) say('やったー！');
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

  const pt = (r, deg) => [CX + r * Math.sin((deg * Math.PI) / 180), CY - r * Math.cos((deg * Math.PI) / 180)];
  function segPath(i) {
    const a0 = (i - 0.5) * 30, a1 = (i + 0.5) * 30;
    const [x0, y0] = pt(R_OUT, a0), [x1, y1] = pt(R_OUT, a1), [x2, y2] = pt(R_IN, a1), [x3, y3] = pt(R_IN, a0);
    return `M${x0} ${y0}A${R_OUT} ${R_OUT} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${R_IN} ${R_IN} 0 0 0 ${x3} ${y3}Z`;
  }

  onMount(() => {
    const iv = setInterval(() => {
      tick++;
      if (phase === 'spin' || phase === 'aiko') shown = (shown + 1) % 3;
      else if (phase === 'idle' && tick % 6 === 0) shown = (shown + 1) % 3;
    }, 80);
    return () => { clearInterval(iv); timers.forEach(clearTimeout); synth?.cancel(); save(); };
  });
</script>

<svelte:window {onkeydown} />

<div class="game" style="--accent:{game.color}">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
    <div class="score">
      <span class="pill">ベスト <b>{best}</b></span>
      <button class="btn btn--icon" onclick={() => { sound = !sound; if (!sound) synth?.cancel(); }} aria-label="サウンド切替">{sound ? '🔊' : '🔇'}</button>
    </div>
  </div>

  <div class="machine">
    <div class="beacon" class:on={beacon} aria-hidden="true"><i></i></div>

    <div class="cabinet">
      <svg class="board" viewBox="0 0 530 530" role="img" aria-label="ジャンケンマン ジャックポットの盤面">
        <defs>
          <radialGradient id="jjp-led" cx="50%" cy="45%" r="55%">
            <stop offset="0" stop-color="#b8161b" /><stop offset=".7" stop-color="#6e0a0c" /><stop offset="1" stop-color="#2c0405" />
          </radialGradient>
          <filter id="jjp-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feFlood flood-color="#ff3a2a" /><feComposite in2="b" operator="in" result="g" />
            <feMerge><feMergeNode in="g" /><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="jjp-lit" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feFlood flood-color="#fff6b0" /><feComposite in2="b" operator="in" result="g" />
            <feMerge><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>

        <rect width="530" height="530" fill="#e4e7e8" />
        <rect x="33" y="107" width="462" height="380" fill="#f6b9c1" stroke="#3f8a4a" stroke-width="4" />

        <!-- タイトル -->
        <g class="ttl">
          <text x="14" y="50" transform="rotate(-4 14 50) skewX(-10)" class="t1" textLength="250">ジャンケンマン</text>
          <text x="268" y="20" class="tm">TM</text>
          <text x="292" y="50" class="t2" textLength="224">ジャックポット</text>
        </g>

        <!-- 稲妻 -->
        {#each ART.bolts as d}<path {d} class="bolt" />{/each}

        <!-- かちの手袋 / まけ・あいこの靴 -->
        <g class="part glove" class:lit={flash === 'win'}><path d={ART.gloveL} /></g>
        <g class="part glove" class:lit={flash === 'win'}><path d={ART.gloveR} /></g>
        <g class="part shoe" class:lit={flash === 'lose'}><path d={ART.soleL} class="sole" /><path d={ART.shoeL} /></g>
        <g class="part shoe" class:lit={flash === 'draw'}><path d={ART.soleR} class="sole" /><path d={ART.shoeR} /></g>

        <!-- JP バッジ -->
        <g class="jp" class:lit={hit === 0}>
          <path d="M198 62Q262 52 326 62L316 132H208Z" />
          <text x="262" y="106">JP</text>
        </g>

        <!-- ルーレット -->
        <circle cx={CX} cy={CY} r={R_OUT + 4} fill="#2f7a3d" />
        {#each SEGS as v, i}
          <g class="seg" class:on={lamp === i} class:dim={phase === 'wheel' && lamp !== i} class:hit={hit === i}>
            <path d={segPath(i)} fill={i % 2 ? '#e43b1c' : '#f5b400'} />
            <text x={CX} y={CY - R_NUM} transform="rotate({i * 30} {CX} {CY})" fill={i % 2 ? '#ffd640' : '#d4260f'}>{v}</text>
            <path d={segPath(i)} class="shade" />
          </g>
        {/each}
        <circle cx={CX} cy={CY} r={R_IN} fill="url(#jjp-led)" stroke="#2f7a3d" stroke-width="5" />

        <!-- LED のジャンケンマン -->
        <g class="led" class:blink={phase === 'spin' || phase === 'aiko'} filter="url(#jjp-glow)">
          <path d={ART.hands[shown]} />
          {#each ART.eyes as d}<path {d} class="eye" />{/each}
        </g>

        <!-- 文字（最前面） -->
        <g class="kana red">
          <text x="112" y="150">か</text><text x="78" y="198">ち</text>
          <text x="416" y="150">か</text><text x="446" y="197">ち</text>
        </g>
        <g class="kana white">
          <text x="61" y="378">ま</text><text x="100" y="442">け</text>
          <text x="467" y="375">あ</text><text x="440" y="418">い</text><text x="417" y="462">こ</text>
        </g>
      </svg>

      <div class="msgbar" aria-live="polite">{msg}</div>

      <div class="ctrl">
        <div class="btns">
          {#each NAMES as n, i}
            <div class="bwrap">
              <div class="lamp" class:on={phase === 'idle' || phase === 'aiko'}></div>
              <button class="push" onclick={() => pick(i)} disabled={phase === 'aiko' ? false : phase !== 'idle' || medals < bet} aria-label={n}></button>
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

    {#if gain}<div class="gain">+{gain}</div>{/if}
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

  /* 盤面 */
  .board { display: block; width: 100%; height: auto; border-radius: 6px; box-shadow: 0 0 0 3px #fff, 0 0 0 4px #c9c9c2; }
  .ttl text { font-family: var(--font); font-weight: 900; paint-order: stroke fill; stroke-linejoin: round; }
  .t1 { font-size: 42px; fill: #e0301e; stroke: #7a1a10; stroke-width: 3px; }
  .t2 { font-size: 30px; fill: #f2c614; stroke: #5a4a10; stroke-width: 4px; }
  .tm { font-size: 9px; fill: #555; }

  .bolt { fill: #f5c518; stroke: #b8860b; stroke-width: 2.5; stroke-linejoin: round; }

  .part path { stroke-linejoin: round; transition: fill .15s; }
  .glove path { fill: #f4f7f9; stroke: #8b8f9a; stroke-width: 3; }
  .shoe path { fill: #e8290f; stroke: #8a1606; stroke-width: 2.5; }
  .shoe path.sole { fill: #eef0f2; stroke: #7b7f7f; }
  .part.lit { animation: blink .22s infinite alternate; }
  .glove.lit path { fill: #fff6a0; }
  .shoe.lit path:not(.sole) { fill: #ff7a3a; }
  /* SVG 部品の点滅は opacity で（Safari は SVG 子要素の CSS filter 関数が不安定） */
  @keyframes blink { to { opacity: .45; } }

  .jp path { fill: #c8260f; stroke: #5c0d04; stroke-width: 3; stroke-linejoin: round; }
  .jp text { font: 900 46px var(--font); fill: #ffc21a; stroke: #5c0d04; stroke-width: 4px; paint-order: stroke fill; text-anchor: middle; }
  .jp.lit { animation: blink .18s infinite alternate; }

  .seg text { font: 900 38px var(--font); text-anchor: middle; dominant-baseline: central; stroke: rgba(70, 10, 0, .55); stroke-width: 3px; paint-order: stroke fill; }
  .seg path { stroke: rgba(120, 30, 0, .35); stroke-width: 1; }
  /* 消灯は黒い影を重ねる（透明度だと下の緑が透けて濁る） */
  .seg path.shade { fill: #1a0300; stroke: none; opacity: 0; pointer-events: none; }
  .seg.dim path.shade { opacity: .55; }
  .seg.on { filter: url(#jjp-lit); }
  .seg.on path:not(.shade) { fill: #fff3a0; }
  .seg.hit { animation: blink .2s infinite alternate; }

  .led path { fill: none; stroke: #fff; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 0.1 9.5; }
  .led path.eye { stroke-dasharray: 0.1 8; }
  .led.blink { opacity: .9; }

  .kana text { font: 900 34px var(--font); text-anchor: middle; dominant-baseline: central; paint-order: stroke fill; stroke-linejoin: round; pointer-events: none; }
  .kana.red text { fill: #e8290f; stroke: #6d1205; stroke-width: 4px; font-size: 36px; }
  .kana.white text { fill: #fff; stroke: #6d1205; stroke-width: 5px; font-size: 32px; }

  .msgbar {
    margin-top: 10px; background: #1a0707; color: #ffe27a; text-align: center;
    border-radius: 6px; padding: 6px 8px; font: 800 .95rem/1.3 var(--font); min-height: 2.2em; display: grid; place-items: center;
    box-shadow: inset 0 0 0 2px #7a1010; text-shadow: 0 0 6px #ff8a2a;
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
    position: absolute; top: 30%; left: 50%; transform: translateX(-50%); z-index: 5;
    font: 900 3.2rem var(--font); color: #ffe27a; -webkit-text-stroke: 3px #c4201a; paint-order: stroke fill;
    animation: pop .5s ease-out; text-shadow: 0 4px 0 #7a1010; pointer-events: none;
  }
  @keyframes pop { from { transform: translateX(-50%) scale(.2); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
  .coins { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 4; }
  .coins span { position: absolute; top: -10%; font-size: 1.6rem; animation: fall linear forwards; }
  @keyframes fall { to { top: 105%; transform: rotate(540deg); } }
</style>
