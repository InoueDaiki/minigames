# Mini Games

自作ミニゲームの PWA（オフライン対応）。Svelte 5 + Vite + vite-plugin-pwa。

```bash
npm install
npm run dev      # 開発
npm run build    # dist/ に出力
```

## ゲームの追加
1. `src/games/Foo.svelte` を作る（`let { game } = $props()` で色などを受け取れる）
2. `src/games/index.js` に1件追加:
   `{ id: 'foo', genre: 'puzzle', title: 'Foo', desc: '説明', emoji: '🎲', color: '#7cc4ff', load: () => import('./Foo.svelte') }`
   `genre` は同ファイル先頭の `genres` の id（トップページのジャンル分けに使う）
   自作のオリジナル作品は `original: true` を付けるとトップ最上段に常時表示（それ以外は「定番ゲーム」として折りたたみ）
3. push（Service Worker はビルド時に自動生成・自動更新）

## デザインシステム
`src/ds.css` に色・文字・余白・角丸のトークンと共通部品（`.btn` `.pill` `.cart` `.topbar`）。
ショーケースは公開サイトの `#/design`（ランチャー下部のリンク）で見られる。

## 公開（GitHub Pages）
Settings → Pages → Source を **GitHub Actions** にする。`main` への push で
`.github/workflows/deploy.yml` がビルドして配信する。全パスが相対指定なのでサブパスでも動く。

## 機内で遊ぶには
搭乗前に一度オンラインで開く（「オフラインで遊べます」と出ればキャッシュ済み）。
iPhone: Safari → 共有 → ホーム画面に追加 / Android: Chrome → インストール。
