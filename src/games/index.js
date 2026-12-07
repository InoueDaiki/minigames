// ゲームを追加するときはここに1件足すだけ（README 参照）
export const games = [
  {
    id: 'snake',
    title: 'Snake',
    desc: '定番のヘビゲーム。スワイプで操作',
    emoji: '🐍',
    color: '#5ef0b0',
    load: () => import('./Snake.svelte'),
  },
];
