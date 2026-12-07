<script>
  const colors = [
    ['--bg', '背景'], ['--bg-deep', '段差・影'], ['--surface', 'カード'], ['--surface-2', 'カード（明）'],
    ['--line', '罫線'], ['--text', '本文'], ['--text-dim', '補助テキスト'], ['--accent', 'アクセント（ゲームごと）'], ['--danger', '警告'],
  ];
  const sizes = [['--fs-xs', '12px'], ['--fs-sm', '14px'], ['--fs-md', '16px'], ['--fs-lg', '22px'], ['--fs-xl', '32px']];
  const spaces = ['--s-1', '--s-2', '--s-3', '--s-4', '--s-5', '--s-6', '--s-7'];
  const radii = [['--r-sm', '12'], ['--r-md', '20'], ['--r-lg', '28'], ['--r-pill', 'pill']];
  const swatches = ['#ffd23f', '#5ef0b0', '#7cc4ff', '#ff8fb1', '#c4a1ff'];
</script>

<main class="wrap">
  <div class="topbar">
    <a class="btn btn--icon" href="#/" aria-label="一覧へ戻る">←</a>
  </div>
  <header class="head">
    <h1>デザインシステム</h1>
    <p>色・文字・余白・部品のルール。値は <code>src/ds.css</code> のトークンで管理しています。</p>
  </header>

  <section>
    <h2>色</h2>
    <p class="note">インディゴの地に、ゲームごとの色を1色だけ重ねます。</p>
    <div class="grid">
      {#each colors as [v, label]}
        <div class="swatch">
          <div class="chip" style="background:var({v})"></div>
          <b>{label}</b><code>{v}</code>
        </div>
      {/each}
    </div>
    <p class="note">ゲーム色の例（<code>--accent</code> に指定）</p>
    <div class="row">
      {#each swatches as s}<div class="chip round" style="background:{s}" title={s}></div>{/each}
    </div>
  </section>

  <section>
    <h2>文字</h2>
    <p class="note">丸ゴシック系のシステムフォント。見出しは 900、本文は 500。</p>
    {#each sizes as [v, px]}
      <p class="type" style="font-size:var({v});font-weight:{v === '--fs-xl' || v === '--fs-lg' ? 800 : 500}">
        ミニゲーム Aa 123 <code>{v} · {px}</code>
      </p>
    {/each}
  </section>

  <section>
    <h2>余白と角丸</h2>
    <p class="note">余白は 4px 基準。</p>
    {#each spaces as v}
      <div class="space"><span style="width:var({v})"></span><code>{v}</code></div>
    {/each}
    <div class="row">
      {#each radii as [v, label]}
        <div class="box" style="border-radius:var({v})"><code>{label}</code></div>
      {/each}
    </div>
  </section>

  <section>
    <h2>ボタン</h2>
    <p class="note">押すと 4px 沈みます。タップ領域は 48px 以上。</p>
    <div class="row">
      <button class="btn">もう一度</button>
      <button class="btn" style="--accent:var(--danger)">削除</button>
      <button class="btn btn--icon" aria-label="戻る">←</button>
    </div>
  </section>

  <section>
    <h2>ピル</h2>
    <p class="note">スコアや状態など、短い情報の表示。</p>
    <div class="row">
      <span class="pill">スコア <b>12</b></span>
      <span class="pill pill--ok">オフラインで遊べます</span>
    </div>
  </section>

  <section>
    <h2>カートリッジ</h2>
    <p class="note">ゲーム一覧のカード。左の色面がそのゲームの顔になります。</p>
    <div class="stack">
      <div class="cart" style="--accent:#ffd23f"><div class="cart__art">🎲</div><div class="cart__body"><h3 class="cart__title">サンプル</h3><p class="cart__desc">黄色のカートリッジ</p></div></div>
      <div class="cart" style="--accent:#7cc4ff"><div class="cart__art">🚀</div><div class="cart__body"><h3 class="cart__title">サンプル</h3><p class="cart__desc">青のカートリッジ</p></div></div>
    </div>
  </section>

  <section>
    <h2>新しいゲームを足すとき</h2>
    <ol class="rules">
      <li><code>src/games/</code> に Svelte コンポーネントを作る</li>
      <li><code>src/games/index.js</code> に色・絵文字・説明を1件追加する</li>
      <li>画面は <code>.btn</code> <code>.pill</code> <code>.topbar</code> とトークンだけで組む</li>
    </ol>
  </section>
</main>

<style>
  .wrap { max-width: 720px; margin: 0 auto; }
  .head { padding: var(--s-5) 0 var(--s-3); }
  .head h1 { font-size: var(--fs-xl); font-weight: 900; line-height: 1.1; }
  .head p { margin-top: var(--s-2); color: var(--text-dim); }
  section { padding: var(--s-5) 0; border-top: 2px solid var(--line); margin-top: var(--s-5); }
  h2 { font-size: var(--fs-lg); font-weight: 800; margin-bottom: var(--s-2); }
  .note { color: var(--text-dim); font-size: var(--fs-sm); margin-bottom: var(--s-4); }
  code { font: 600 var(--fs-xs) ui-monospace, monospace; color: var(--text-dim); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: var(--s-3); margin-bottom: var(--s-4); }
  .swatch { display: flex; flex-direction: column; gap: var(--s-1); font-size: var(--fs-sm); }
  .chip { height: 56px; border-radius: var(--r-sm); box-shadow: inset 0 0 0 2px var(--line); }
  .chip.round { width: 56px; border-radius: 50%; box-shadow: none; }
  .row { display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: center; }
  .stack { display: grid; gap: var(--s-4); }
  .type { margin: 0 0 var(--s-2); }
  .type code { margin-left: var(--s-2); }
  .space { display: flex; align-items: center; gap: var(--s-3); margin-bottom: var(--s-2); }
  .space span { height: 12px; background: var(--accent); border-radius: 2px; }
  .box { width: 72px; height: 72px; background: var(--surface-2); display: grid; place-items: center; margin-top: var(--s-3); }
  .rules { margin: 0; padding-left: var(--s-5); display: grid; gap: var(--s-2); }
</style>
