import { registerSW } from 'virtual:pwa-register';

// Service Worker の登録と更新チェック（アプリ起動時に一度だけ実行）
export const pwa = $state({ offlineReady: false });

const HOUR = 60 * 60 * 1000;
// ゲーム中に更新→自動リロードで進行が消えないよう、ホーム画面にいるときだけ確認する
const onHome = () => !/^#\/./.test(location.hash);

registerSW({
  onOfflineReady: () => (pwa.offlineReady = true),
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    let last = 0;
    const check = () => {
      if (!navigator.onLine || !onHome()) return;
      if (Date.now() - last < 60 * 1000) return; // 連続チェックを抑制
      last = Date.now();
      reg.update().catch(() => {});
    };
    setInterval(check, HOUR); // 開きっぱなしでも定期的に確認
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check()); // 前面に戻ったとき
    window.addEventListener('hashchange', check); // ゲームからホームに戻ったとき
  },
});
