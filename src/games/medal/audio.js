// WebAudio で全部合成する効果音（音声ファイル不要＝オフラインでも鳴る）
export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);

  // ゲーセンの箱っぽい短い残響
  const verb = ctx.createConvolver();
  {
    const len = ctx.sampleRate * 1.1, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb.buffer = buf;
  }
  const verbGain = ctx.createGain();
  verbGain.gain.value = 0.16;
  verb.connect(verbGain).connect(master);
  const bus = ctx.createGain();
  bus.connect(master); bus.connect(verb);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  let voices = 0;
  const MAX_VOICES = 28;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function tone(freq, { type = 'sine', vol = 0.2, dec = 0.2, at = 0, attack = 0.002, pan = 0, slide = 0 } = {}) {
    if (voices > MAX_VOICES) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dec);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dec);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    o.connect(g); out.connect(bus);
    o.start(t); o.stop(t + attack + dec + 0.02);
    voices++; o.onended = () => voices--;
  }
  function noise({ vol = 0.2, dec = 0.05, at = 0, type = 'bandpass', freq = 3000, q = 1, pan = 0 } = {}) {
    if (voices > MAX_VOICES) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = rnd(0.8, 1.2);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    s.connect(f).connect(g); out.connect(bus);
    s.start(t, Math.random() * 0.3); s.stop(t + dec + 0.02);
    voices++; s.onended = () => voices--;
  }

  // 金属コインの「チン」：非整数倍音の減衰
  function clink(v, pitch = 1, pan = 0, at = 0) {
    const f = 2350 * pitch * rnd(0.97, 1.03);
    const vol = Math.min(0.22, 0.05 + v * 0.018);
    tone(f, { vol, dec: 0.16, at, pan });
    tone(f * 2.41, { vol: vol * 0.55, dec: 0.1, at, pan });
    tone(f * 3.93, { vol: vol * 0.3, dec: 0.06, at, pan });
    tone(f * 5.8, { vol: vol * 0.18, dec: 0.035, at, pan });
    noise({ vol: vol * 0.6, dec: 0.012, freq: 6000, at, pan });
  }

  const A = {
    ctx,
    resume() { if (ctx.state !== 'running') ctx.resume(); },
    setMuted(m) { master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.02); },
    clink,
    // コインがテーブル / 山に落ちた音
    land(v, pitch, pan) {
      clink(v * 0.8, pitch * 0.92, pan);
      noise({ vol: Math.min(0.12, 0.02 + v * 0.01), dec: 0.05, type: 'lowpass', freq: 900, pan });
    },
    pin(v, pitch = 1, pan = 0) {
      const f = 1650 * pitch;
      const vol = Math.min(0.16, 0.03 + v * 0.012);
      tone(f, { vol, dec: 0.32, pan, type: 'triangle' });
      tone(f * 2.76, { vol: vol * 0.4, dec: 0.12, pan });
    },
    bar(v, pan = 0) {
      const vol = Math.min(0.2, 0.05 + v * 0.015);
      tone(520, { type: 'triangle', vol, dec: 0.07, slide: 0.6, pan });
      noise({ vol: vol * 0.6, dec: 0.03, freq: 1800, q: 2, pan });
    },
    ballHit(v, big, pan = 0) {
      const vol = Math.min(0.3, 0.06 + v * 0.02);
      tone(big ? 150 : 230, { vol, dec: 0.16, slide: 0.55, pan });
      tone(big ? 900 : 1300, { type: 'triangle', vol: vol * 0.35, dec: 0.12, pan });
    },
    dispense() {
      noise({ vol: 0.22, dec: 0.035, freq: 2400, q: 3 });
      tone(170, { type: 'square', vol: 0.05, dec: 0.04, slide: 0.5 });
      noise({ vol: 0.12, dec: 0.03, freq: 5200, q: 4, at: 0.045 });
    },
    // 払い出し：チャリン（連続すると音程が上がる）
    payout(combo = 0, pan = 0) {
      const p = 1 + Math.min(combo, 12) * 0.045;
      clink(9, 1.18 * p, pan);
      clink(7, 1.32 * p, pan, 0.055);
      noise({ vol: 0.08, dec: 0.18, freq: 1600, q: 0.8, at: 0.09, pan });
    },
    ballSpawn(big) {
      const base = big ? 523 : 784;
      [0, 4, 7, 12, 16].forEach((s, i) =>
        tone(base * Math.pow(2, s / 12), { type: 'square', vol: 0.05, dec: 0.1, at: i * 0.06 }));
    },
    bonus(big) {
      const seq = big ? [0, 4, 7, 12, 7, 12, 16, 19, 24] : [0, 4, 7, 12];
      const base = big ? 523 : 659;
      seq.forEach((s, i) => {
        const f = base * Math.pow(2, s / 12);
        tone(f, { type: 'square', vol: 0.07, dec: 0.16, at: i * 0.085 });
        tone(f * 2, { type: 'triangle', vol: 0.05, dec: 0.2, at: i * 0.085 });
      });
      for (let i = 0; i < (big ? 14 : 6); i++) clink(6, rnd(1.1, 1.6), rnd(-0.6, 0.6), 0.1 + i * 0.07);
    },
    bonusCoin(pan) { tone(rnd(2600, 3400), { vol: 0.04, dec: 0.08, pan }); },
    towerLayer(i) { clink(7, 0.95 + i * 0.035, 0.6); },
    rumble(dur = 2) {
      if (voices > MAX_VOICES) return;
      const t = ctx.currentTime;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.35, t + 0.25);
      g.gain.setValueAtTime(0.35, t + dur - 0.3);
      g.gain.linearRampToValueAtTime(0, t + dur);
      s.connect(f).connect(g).connect(bus);
      s.start(t); s.stop(t + dur + 0.05);
      tone(55, { type: 'sawtooth', vol: 0.05, dec: dur, attack: 0.2 });
    },
    door() { tone(90, { type: 'sawtooth', vol: 0.08, dec: 0.5, slide: 1.6 }); noise({ vol: 0.1, dec: 0.4, type: 'lowpass', freq: 400 }); },
  };

  // プッシャーのモーター音（ごく小さく）
  const hum = ctx.createOscillator(), humF = ctx.createBiquadFilter(), humG = ctx.createGain();
  hum.type = 'sawtooth'; hum.frequency.value = 48;
  humF.type = 'lowpass'; humF.frequency.value = 180;
  humG.gain.value = 0.012;
  hum.connect(humF).connect(humG).connect(master);
  hum.start();
  A.motor = (speed) => { hum.frequency.setTargetAtTime(44 + speed * 6, ctx.currentTime, 0.05); };
  A.close = () => ctx.close();
  return A;
}
