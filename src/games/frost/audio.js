// 極寒キャンプのサウンド（Web Audio で全部その場で合成。音源ファイルなし）
//  - BGM: 昼は温かいオルゴール、夜は静かで暗め、寒波は低いうなり
//  - 環境音: 風（寒波で強まる）、かまどのパチパチ（近いほど大きい）
//  - 効果音: play(name, vol)

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 和音（MIDI）: 昼 Dm–B♭–F–C / 夜 Dm–Gm–B♭–A
const PROG = {
  day: [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64]],
  night: [[50, 57, 62, 65], [43, 55, 58, 62], [46, 53, 58, 62], [45, 52, 57, 61]],
};
// D マイナーペンタ（＋高い音域）
const SCALE = [62, 65, 67, 69, 72, 74, 77, 79, 81];

export function createAudio() {
  let ctx = null, master, music, sfx, amb, noiseBuf;
  let windSrc, windGain, windFilt, windLfo;
  let timer = 0, nextT = 0, step = 0, phrase = [];
  const st = { night: false, blizz: false, fire: 0, playing: false, guitar: 0 }; // guitar: 近くの弾き語りの音量(0..1)
  const last = {};

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch { return false; }
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    music = ctx.createGain(); music.gain.value = 0.0; music.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.8; sfx.connect(master);
    amb = ctx.createGain(); amb.gain.value = 0.5; amb.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // 風
    windSrc = ctx.createBufferSource(); windSrc.buffer = noiseBuf; windSrc.loop = true;
    windFilt = ctx.createBiquadFilter(); windFilt.type = 'bandpass'; windFilt.frequency.value = 500; windFilt.Q.value = 0.8;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windLfo = ctx.createOscillator(); windLfo.frequency.value = 0.13;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 280;
    windLfo.connect(lfoAmt).connect(windFilt.frequency);
    windSrc.connect(windFilt).connect(windGain).connect(amb);
    windSrc.start(); windLfo.start();

    nextT = ctx.currentTime + 0.1;
    timer = setInterval(tick, 90);
    return true;
  }

  // ---------- 部品 ----------
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function tone({ f, f2, type = 'sine', t = ctx.currentTime, a = 0.005, dur = 0.2, vol = 0.3, out = sfx, detune = 0 }) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    env(g, t, a, vol, dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function noise({ t = ctx.currentTime, dur = 0.1, vol = 0.3, type = 'bandpass', f = 1000, f2, q = 1, a = 0.003, out = sfx }) {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    env(g, t, a, vol, dur);
    s.connect(fl).connect(g).connect(out);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  // ---------- 効果音 ----------
  let putN = 0, putT = 0;
  const FX = {
    chop(v) { // 斧で木を切る
      noise({ dur: 0.09, vol: 0.5 * v, f: 1300, q: 1.5 });
      tone({ f: 170, f2: 70, dur: 0.14, vol: 0.45 * v, type: 'triangle' });
    },
    mine(v) { // つるはしで岩
      const t = ctx.currentTime, b = 1700 + Math.random() * 300;
      tone({ f: b, dur: 0.18, vol: 0.13 * v, type: 'triangle', t });
      tone({ f: b * 1.47, dur: 0.12, vol: 0.07 * v, type: 'square', t });
      noise({ dur: 0.05, vol: 0.35 * v, f: 3500, q: 2, t });
    },
    pick(v) { // 落ちている物を拾う
      tone({ f: 660, f2: 990, dur: 0.08, vol: 0.18 * v, type: 'triangle' });
    },
    put(v) { // 建設・かまど・置き場に1個渡す（連続で音が上がる）
      const now = ctx.currentTime;
      putN = now - putT < 0.35 ? Math.min(putN + 1, 14) : 0; putT = now;
      const m = 72 + [0, 2, 4, 7, 9][putN % 5] + 12 * Math.floor(putN / 5);
      tone({ f: mtof(m), dur: 0.09, vol: 0.12 * v, type: 'square' });
      tone({ f: mtof(m + 12), dur: 0.06, vol: 0.05 * v, type: 'sine' });
    },
    feed(v) { // かまどへ放り込む
      noise({ dur: 0.35, vol: 0.28 * v, type: 'lowpass', f: 300, f2: 2400, a: 0.05 });
      for (let i = 0; i < 4; i++) noise({ t: ctx.currentTime + 0.1 + Math.random() * 0.25, dur: 0.02, vol: 0.25 * v, type: 'highpass', f: 2500 });
    },
    lit() { // 火がつく
      noise({ dur: 0.9, vol: 0.5, type: 'lowpass', f: 150, f2: 3000, a: 0.25 });
      tone({ f: 80, f2: 160, dur: 0.8, vol: 0.3, a: 0.2 });
      later(0.35, () => arp([62, 65, 69, 74], 0.09, 0.14, 'triangle'));
    },
    out() { // 火が消えた
      noise({ dur: 0.8, vol: 0.25, type: 'lowpass', f: 1500, f2: 100 });
      arp([69, 65, 62, 57], 0.18, 0.12, 'triangle');
    },
    build() { // 建物完成
      arp([62, 66, 69, 74, 78], 0.07, 0.16, 'square');
      later(0.38, () => { tone({ f: mtof(81), dur: 0.6, vol: 0.12, type: 'triangle' }); tone({ f: mtof(74), dur: 0.6, vol: 0.1, type: 'triangle' }); });
      noise({ dur: 0.15, vol: 0.3, type: 'lowpass', f: 400 });
    },
    level() { // 強化・かまどLvアップ
      arp([69, 74, 78, 81, 86], 0.06, 0.13, 'triangle');
    },
    chapter() { // 章が変わる: ドーンと鳴って、ファンファーレ
      const t = ctx.currentTime;
      tone({ f: 110, f2: 40, dur: 1.2, vol: 0.45 });
      noise({ dur: 1.4, vol: 0.4, type: 'lowpass', f: 1800, f2: 120, a: 0.02 });
      const fan = [[67, 0, 0.14], [67, 0.14, 0.14], [67, 0.28, 0.14], [72, 0.42, 0.7], [76, 1.12, 0.2], [74, 1.32, 0.2], [79, 1.52, 1.4]];
      fan.forEach(([m, d, len]) => {
        tone({ f: mtof(m), dur: len + 0.1, vol: 0.14, t: t + 0.25 + d, type: 'square' });
        tone({ f: mtof(m - 12), dur: len + 0.1, vol: 0.12, t: t + 0.25 + d, type: 'triangle' });
      });
      [[60, 64, 67], [67, 71, 74, 79]].forEach((ch, j) => ch.forEach((m) => tone({ f: mtof(m), dur: j ? 1.6 : 0.8, vol: 0.06, t: t + 0.25 + (j ? 1.52 : 0.42), type: 'sawtooth' })));
      later(1.5, () => noise({ dur: 2, vol: 0.12, type: 'highpass', f: 5000, a: 0.3 }));
    },
    pop() { // 花火がはじける
      noise({ dur: 0.5, vol: 0.3, type: 'lowpass', f: 900, f2: 200 });
      for (let i = 0; i < 6; i++) noise({ t: ctx.currentTime + 0.12 + Math.random() * 0.5, dur: 0.03, vol: 0.12, type: 'highpass', f: 4000 });
    },
    quest() { // 目標達成
      const t = ctx.currentTime;
      tone({ f: mtof(81), dur: 0.5, vol: 0.18, t, type: 'triangle' });
      tone({ f: mtof(88), dur: 0.8, vol: 0.18, t: t + 0.12, type: 'triangle' });
      tone({ f: mtof(93), dur: 0.9, vol: 0.06, t: t + 0.12 });
    },
    rescue() { // 仲間が増えた
      arp([67, 71, 74, 79, 83], 0.06, 0.13, 'square');
    },
    found() { // 生存者を見つけた
      arp([74, 79], 0.1, 0.14, 'triangle');
    },
    hit(v) { // オオカミを殴る
      noise({ dur: 0.07, vol: 0.45 * v, type: 'lowpass', f: 900 });
      tone({ f: 220, f2: 90, dur: 0.1, vol: 0.35 * v, type: 'square' });
    },
    yelp(v) { // オオカミを倒した
      tone({ f: 900, f2: 450, dur: 0.25, vol: 0.18 * v, type: 'sawtooth' });
    },
    hurt() { // 噛まれた
      tone({ f: 160, f2: 60, dur: 0.25, vol: 0.4, type: 'sawtooth' });
      noise({ dur: 0.15, vol: 0.4, type: 'lowpass', f: 600 });
    },
    faint() { // 倒れた
      tone({ f: 600, f2: 90, dur: 1.2, vol: 0.25, type: 'triangle' });
      tone({ f: 603, f2: 92, dur: 1.2, vol: 0.12, type: 'sawtooth' });
    },
    arrow(v) { // 見張り台の矢
      noise({ dur: 0.18, vol: 0.25 * v, f: 2500, f2: 5500, q: 6 });
    },
    howl(v = 1) { // 遠吠え
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain(), vib = ctx.createOscillator(), va = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(380, t);
      o.frequency.exponentialRampToValueAtTime(720, t + 0.5);
      o.frequency.setValueAtTime(720, t + 1.2);
      o.frequency.exponentialRampToValueAtTime(480, t + 2.0);
      vib.frequency.value = 5.5; va.gain.value = 9;
      vib.connect(va).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13 * v, t + 0.35);
      g.gain.setValueAtTime(0.13 * v, t + 1.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      o.connect(g).connect(sfx);
      o.start(t); vib.start(t); o.stop(t + 2.2); vib.stop(t + 2.2);
    },
    morning() { // 朝
      const t = ctx.currentTime;
      [74, 81, 86].forEach((m, i) => tone({ f: mtof(m), dur: 1.4, vol: 0.1, t: t + i * 0.16, type: 'sine' }));
    },
    warn() { // 寒波接近
      const t = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        tone({ f: 880, dur: 0.14, vol: 0.12, t: t + i * 0.32, type: 'square' });
        tone({ f: 660, dur: 0.14, vol: 0.12, t: t + i * 0.32 + 0.16, type: 'square' });
      }
    },
    gust() { // 寒波到来
      noise({ dur: 2.5, vol: 0.5, f: 300, f2: 1400, q: 1.2, a: 0.8, out: amb });
    },
    calm() { // 寒波を乗りこえた
      arp([62, 69, 74, 77, 81], 0.1, 0.12, 'triangle');
    },
    boom() { // ダイナマイトの爆発
      tone({ f: 120, f2: 30, dur: 1.1, vol: 0.6 });
      noise({ dur: 1.3, vol: 0.7, type: 'lowpass', f: 2400, f2: 90, a: 0.004 });
      noise({ dur: 0.25, vol: 0.4, type: 'highpass', f: 1800, a: 0.002 });
    },
    fuse() { // 導火線がパチパチ
      for (let i = 0; i < 10; i++) noise({ t: ctx.currentTime + i * 0.14 + Math.random() * 0.05, dur: 0.02, vol: 0.18, type: 'highpass', f: 3500 });
    },
    drop() { // 荷物を降ろす
      noise({ dur: 0.12, vol: 0.35, type: 'lowpass', f: 500 });
      tone({ f: 120, f2: 70, dur: 0.12, vol: 0.3 });
    },
    step(v) { // 雪を踏む
      noise({ dur: 0.07, vol: 0.09 * v, type: 'bandpass', f: 1800 + Math.random() * 900, q: 0.7 });
    },
    tap() { tone({ f: 880, dur: 0.06, vol: 0.12, type: 'triangle' }); },
  };
  const MIN_GAP = { chop: 0.06, mine: 0.06, put: 0.035, step: 0.05, arrow: 0.08, pick: 0.04, howl: 3, hit: 0.05, feed: 0.12, pop: 0.08 };

  function arp(notes, gap, vol, type) {
    const t = ctx.currentTime;
    notes.forEach((m, i) => tone({ f: mtof(m), dur: 0.35, vol, t: t + i * gap, type }));
  }
  const later = (s, fn) => setTimeout(() => ctx && fn(), s * 1000);

  function play(name, v = 1) {
    if (!ctx || v <= 0.02) return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < (MIN_GAP[name] || 0.03)) return;
    last[name] = now;
    try { FX[name]?.(v); } catch {}
  }

  // ---------- 村人の弾き語り（BGM の和音に合わせてかき鳴らす） ----------
  function pluck(m, t, vol) {
    const f = mtof(m), o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(Math.min(9000, f * 7), t); lp.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.5);
    env(g, t, 0.003, vol, 1.5);
    o.connect(lp).connect(g).connect(sfx); o.start(t); o.stop(t + 1.6);
  }
  // 下から（down）/ 上から（up, 軽く高い弦だけ）
  function strum(chord, t, vol, up) {
    let ns = [chord[0], chord[1], chord[2], chord[3], chord[1] + 12];
    if (up) ns = ns.slice(2).reverse();
    ns.forEach((m, i) => pluck(m, t + i * 0.016, vol * (up ? 0.6 : 1)));
    noise({ t, dur: 0.02, vol: vol * 0.5, type: 'highpass', f: 3000 });
  }
  const STRUM = { 0: 'd', 2: 'd', 3: 'u', 5: 'u', 6: 'd', 7: 'u' }; // 8分のどこで弾くか

  // ---------- BGM ----------
  function newPhrase() {
    // 2小節（16個の8分）のメロディをランダムウォークで作り、2回くり返す
    let i = 2 + Math.floor(Math.random() * 3);
    phrase = [];
    for (let s = 0; s < 16; s++) {
      const rest = st.night ? Math.random() < 0.55 : Math.random() < (s % 2 ? 0.55 : 0.2);
      if (rest) { phrase.push(null); continue; }
      i = Math.max(0, Math.min(SCALE.length - 1, i + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
      phrase.push(SCALE[i]);
    }
  }
  function pad(chord, t, len, vol) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = st.blizz ? 500 : st.night ? 800 : 1300;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + len * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + len * 1.02);
    lp.connect(g).connect(music);
    for (const m of chord.slice(1)) {
      for (const dt of [-7, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = mtof(m); o.detune.value = dt;
        o.connect(lp); o.start(t); o.stop(t + len * 1.05);
      }
    }
  }
  function bell(m, t, vol) {
    tone({ f: mtof(m), dur: 1.1, vol, t, out: music });
    tone({ f: mtof(m) * 2.01, dur: 0.35, vol: vol * 0.35, t, out: music });
  }
  function tick() {
    if (!ctx) return;
    // 環境音
    const now = ctx.currentTime;
    const wv = st.blizz ? 0.55 : st.night ? 0.16 : 0.09;
    windGain.gain.setTargetAtTime(st.playing ? wv : 0.04, now, 0.8);
    windFilt.Q.value = st.blizz ? 1.6 : 0.8;
    if (st.playing && st.fire > 0.02 && Math.random() < 0.55) {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        noise({ t: now + Math.random() * 0.09, dur: 0.012 + Math.random() * 0.02, vol: (0.05 + Math.random() * 0.12) * st.fire, type: 'highpass', f: 1500 + Math.random() * 3000, out: amb });
      }
    }
    // 音楽
    music.gain.setTargetAtTime(st.playing ? 1.1 : 0.8, now, 1);
    const eighth = st.night || st.blizz ? 0.42 : 0.33;
    while (nextT < now + 0.3) {
      const t = Math.max(nextT, now + 0.02);
      const bar = Math.floor(step / 8), s8 = step % 8;
      const prog = st.night || st.blizz ? PROG.night : PROG.day;
      const chord = prog[bar % 4];
      if (step % 32 === 0) newPhrase();
      if (s8 === 0) {
        pad(chord, t, eighth * 8, st.blizz ? 0.025 : 0.03);
        tone({ f: mtof(chord[0] - 12), dur: eighth * 3.5, vol: st.blizz ? 0.2 : 0.14, a: 0.02, t, out: music });
      }
      if (s8 === 4 && !st.blizz) tone({ f: mtof(chord[0] - 12 + 7), dur: eighth * 3, vol: 0.09, a: 0.02, t, out: music });
      if (!st.blizz || s8 % 4 === 0) {
        const m = phrase[step % 16];
        if (m != null) bell(st.night ? m - 12 + 12 * (m < 70) : m, t, st.blizz ? 0.04 : st.night ? 0.07 : 0.085);
      }
      if (st.playing && st.guitar > 0.02 && !st.blizz && STRUM[s8]) strum(chord, t, 0.05 * st.guitar, STRUM[s8] === 'u');
      nextT += eighth; step++;
    }
  }

  return {
    // ユーザー操作の中で呼ぶ（iOS の音出し解禁）
    unlock() {
      if (!init()) return;
      if (ctx.state === 'suspended') ctx.resume();
    },
    play,
    set(o) { Object.assign(st, o); },
    suspend(on) { if (ctx) on ? ctx.suspend() : ctx.resume(); },
    destroy() {
      clearInterval(timer);
      if (ctx) { try { ctx.close(); } catch {} ctx = null; }
    },
  };
}
