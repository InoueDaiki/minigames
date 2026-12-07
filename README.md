# Mini Games

自作ミニゲームを GitHub Pages で公開する PWA（オフライン対応）。

## ゲームの追加
1. `games/<名前>/index.html` を作る（1ファイル完結が楽。複数ファイルなら下記 `files`）
2. `games.json` に1行追加:
   `{ "id": "foo", "title": "Foo", "desc": "説明", "path": "games/foo/", "emoji": "🎲" }`
   複数ファイルの場合は `"files": ["index.html","game.js","sprite.png"]` を追加
3. `sw.js` の `VERSION` を上げる（これで既存ユーザーのキャッシュが更新される）
4. push

## 公開
GitHub の Settings → Pages → Source を「Deploy from a branch」/ `main` / `/ (root)` にする。
`https://<user>.github.io/<repo>/` で公開。全パスが相対指定なのでサブパスでも動く。

## 機内で遊ぶには
搭乗前に一度オンラインで開く（「オフライン利用の準備OK」と出ればキャッシュ済み）。
iPhone: Safari → 共有 → ホーム画面に追加 / Android: Chrome → インストール。

## デザインシステム
`ds.css` に色・余白・角丸などのトークンと共通部品（`.btn` `.pill` `.cart` `.topbar`）がある。
新しいゲームは `<link rel="stylesheet" href="../../ds.css">` を読み込み、`--accent` にゲーム固有色を指定する。`games.json` の `color` はカートリッジ色。
