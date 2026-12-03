/* ===========================================================
   页面背景音乐：Web Audio 程序化合成，三首无缝循环曲
   - kaleido：C 大调 · 118 BPM · 马林巴琶音 + 钟琴旋律 + 轻鼓点（欢快）
   - biz    ：F 大调 · 72 BPM  · 电钢 + 暖垫 + 气息噪声（舒缓商务）
   - lyric  ：A 小调 · 60 BPM  · 钢琴 + 弦乐垫 + 混响（抒情忧郁）
   与已有的 <audio>（祭典 BGM / 海浪）互不干扰，切页时交叉淡变。
   调度：25ms 定时器 + 200ms 前瞻窗口（与项目既定口径一致）。
   =========================================================== */

(() => {
  'use strict';

  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  /* ---------------------------------------------------------
     0. 基础工具
     --------------------------------------------------------- */
  const SEMI = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

  /** 'A4' / 'F#3' → 频率 */
  function hz(name) {
    const mm = /^([A-G]#?)(-?\d)$/.exec(name);
    if (!mm) return 440;
    const midi = SEMI[mm[1]] + (parseInt(mm[2], 10) + 1) * 12;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* ---------------------------------------------------------
     1. 上下文与母线
     --------------------------------------------------------- */
  let ctx = null;
  let comp = null;
  let master = null;
  let noiseBuf = null;

  let muted = false;
  try { muted = localStorage.getItem('tn.music.muted') === '1'; } catch { /* 隐私模式忽略 */ }

  const TRACKS = {
    kaleido: { id: 'kaleido', bpm: 118, len: 64,  level: 0.56, fade: 1.1, bus: null, playing: false, step: 0, nextTime: 0, stopTimer: 0 },
    biz:     { id: 'biz',     bpm: 72,  len: 64,  level: 0.56, fade: 1.1, bus: null, playing: false, step: 0, nextTime: 0, stopTimer: 0 },
    // 抒情曲淡入淡出更慢，切页时听不到"换歌"的棱角
    lyric:   { id: 'lyric',   bpm: 60,  len: 128, level: 0.46, fade: 1.9, reverb: 0.30, bus: null, playing: false, step: 0, nextTime: 0, stopTimer: 0 }
  };

  /** 简易混响脉冲：指数衰减的立体声噪声，前 12ms 当预延迟 */
  function makeIR(sec, decay) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * sec);
    const buf = ctx.createBuffer(2, len, rate);
    const pre = Math.floor(rate * 0.012);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const fade = i < pre ? 0.25 : 1;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * fade;
      }
    }
    return buf;
  }

  function makeNoise() {
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function ensure() {
    if (ctx) return ctx;
    ctx = new AC();

    // 总线上先压一道，避免叠音时爆掉
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 22;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.008;
    comp.release.value = 0.28;

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    comp.connect(master);
    master.connect(ctx.destination);

    Object.keys(TRACKS).forEach((k) => {
      const tr = TRACKS[k];
      tr.bus = ctx.createGain();
      tr.bus.gain.value = 0;
      tr.bus.connect(comp);
      tr.stepDur = 60 / tr.bpm / 4;

      // 需要空间的曲目：干声照旧直连，另送一路卷积混响
      if (tr.reverb) {
        const conv = ctx.createConvolver();
        conv.buffer = makeIR(2.8, 2.6);
        const wet = ctx.createGain();
        wet.gain.value = tr.reverb;
        tr.bus.connect(conv);
        conv.connect(wet);
        wet.connect(comp);
        tr.wet = wet;
      }
    });

    noiseBuf = makeNoise();
    return ctx;
  }

  /* ---------------------------------------------------------
     2. 音色
     --------------------------------------------------------- */
  function env(g, t, attack, decay, peak) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.003, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /** 马林巴 / 拨奏：三角波 + 随音高移动的低通 */
  function pluck(t, f, dur, gain, bus) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(7000, f * 5.5 + 800);
    lp.Q.value = 0.7;

    const g = ctx.createGain();
    env(g, t, 0.005, dur, gain);

    o.connect(lp); lp.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.06);
  }

  /** 钟琴：FM 亮音，指数衰减的调制深度 */
  function bell(t, f, gain, bus) {
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = f;

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = f * 3.01;

    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.5, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.02, t + 0.55);
    mod.connect(mg); mg.connect(car.frequency);

    const g = ctx.createGain();
    env(g, t, 0.006, 1.15, gain);

    car.connect(g); g.connect(bus);
    car.start(t); mod.start(t);
    car.stop(t + 1.25); mod.stop(t + 1.25);
  }

  /** 电钢琴：ratio 2 的 FM，慢一点衰减，偏暖 */
  function epiano(t, f, dur, gain, bus) {
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = f;

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = f * 2;

    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.1, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.45);
    mod.connect(mg); mg.connect(car.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2500;

    const g = ctx.createGain();
    env(g, t, 0.018, dur, gain);

    car.connect(lp); lp.connect(g); g.connect(bus);
    car.start(t); mod.start(t);
    car.stop(t + dur + 0.1); mod.stop(t + dur + 0.1);
  }

  /** 钢琴：三角波基音 + 二倍频泛音，击弦瞬间亮、尾音慢慢暗下去 */
  function piano(t, f, dur, gain, bus) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(Math.min(5600, f * 9 + 1100), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(520, f * 1.9), t + Math.max(0.3, dur * 0.55));

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;

    // 泛音略高几音分，制造钢琴那种细微的"开音"
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.004;

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(gain * 0.26, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.2, dur * 0.34));

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.011);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    o1.connect(lp);
    o2.connect(g2); g2.connect(lp);
    lp.connect(g); g.connect(bus);

    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.08); o2.stop(t + dur + 0.08);
  }

  /** 暖垫：每个音两只微失谐锯齿，慢起慢落 */
  function pad(t, freqs, dur, gain, bus) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1150;
    lp.Q.value = 0.4;

    const g = ctx.createGain();
    const peak = gain / Math.max(1, freqs.length * 0.62);
    const atk = Math.min(1.3, dur * 0.34);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.setValueAtTime(peak, t + dur * 0.72);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);

    lp.connect(g); g.connect(bus);

    freqs.forEach((f, i) => {
      [-1, 1].forEach((side) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = side * (5 + i * 1.6);
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.12);
      });
    });
  }

  /** 低音：正弦为主，三角加一丝泛音 */
  function bass(t, f, dur, gain, bus) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;

    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = f * 2;

    const g2 = ctx.createGain();
    g2.gain.value = 0.16;

    const g = ctx.createGain();
    env(g, t, 0.012, dur, gain);

    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus);
    o.start(t); o2.start(t);
    o.stop(t + dur + 0.08); o2.stop(t + dur + 0.08);
  }

  /** 底鼓：正弦扫频 */
  function kick(t, gain, bus) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(138, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + 0.3);
  }

  /** 闭镲 / 沙锤：白噪 + 高通 */
  function hat(t, gain, bus, cutoff) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.playbackRate.value = 1.15;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = cutoff || 7200;

    const g = ctx.createGain();
    env(g, t, 0.002, 0.055, gain);

    s.connect(hp); hp.connect(g); g.connect(bus);
    s.start(t, Math.random() * 1.4);
    s.stop(t + 0.1);
  }

  /** 气息：极轻的宽带噪声垫，给商务页一点"房间里有人"的柔软感 */
  function air(t, dur, gain, bus) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.55;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.42);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);

    s.connect(bp); bp.connect(g); g.connect(bus);
    s.start(t); s.stop(t + dur + 0.06);
  }

  /* ---------------------------------------------------------
     3. 曲目编排
     --------------------------------------------------------- */

  /* 万花筒：C → G → Am → F，每小节一个和弦 */
  const K_CHORDS = [
    { bass: 'C2', pad: ['C3', 'G3', 'C4', 'E4'], arp: ['C4', 'E4', 'G4', 'C5', 'E5', 'G5'] },
    { bass: 'G2', pad: ['G2', 'B3', 'D4', 'G4'], arp: ['G3', 'B3', 'D4', 'G4', 'B4', 'D5'] },
    { bass: 'A2', pad: ['A2', 'E3', 'A3', 'C4'], arp: ['A3', 'C4', 'E4', 'A4', 'C5', 'E5'] },
    { bass: 'F2', pad: ['F2', 'C3', 'F3', 'A3'], arp: ['F3', 'A3', 'C4', 'F4', 'A4', 'C5'] }
  ];

  /* 旋律：拍位 → 音名（只写有音的拍） */
  const K_MELODY = [
    { 0: 'E5', 4: 'G5', 6: 'A5', 8: 'G5', 10: 'E5' },
    { 0: 'D5', 4: 'E5', 8: 'G5' },
    { 0: 'C5', 4: 'E5', 6: 'D5', 8: 'C5', 10: 'A4' },
    { 0: 'G4', 4: 'A4', 8: 'C5' }
  ];

  const K_BEAT = 60 / TRACKS.kaleido.bpm;
  const K_BAR = K_BEAT * 4;

  function kaleidoStep(tr, s, t) {
    const bar = s >> 4;
    const beat = s & 15;
    const ch = K_CHORDS[bar];
    const bus = tr.bus;

    // 低音：第 1、3 拍
    if (beat === 0) bass(t, hz(ch.bass), K_BEAT * 1.6, 0.22, bus);
    if (beat === 8) bass(t, hz(ch.bass), K_BEAT * 0.9, 0.15, bus);

    // 鼓
    if (beat === 0 || beat === 8) kick(t, 0.34, bus);
    if (beat === 6 || beat === 14) kick(t, 0.16, bus);
    if (beat % 2 === 0) hat(t, beat % 4 === 2 ? 0.05 : 0.028, bus, 7600);
    if (beat % 4 === 1) hat(t, 0.02, bus, 9500);   // 反拍沙锤

    // 琶音（八分音符）
    if (beat % 2 === 0) {
      const seq = ch.arp;
      pluck(t, hz(seq[(beat / 2) % seq.length]), 0.4, 0.055, bus);
    }

    // 暖垫：每小节一层
    if (beat === 0) pad(t, ch.pad.map(hz), K_BAR * 0.98, 0.05, bus);

    // 旋律
    const note = K_MELODY[bar][beat];
    if (note) bell(t, hz(note), 0.075, bus);
  }

  /* 商业：Fmaj7 → Dm7 → Bbmaj7 → Cadd9，慢速、留白多 */
  const B_CHORDS = [
    { bass: 'F2',  pad: ['F2', 'C3', 'A3', 'E4'], arp: ['F4', 'A4', 'C5', 'E5'] },
    { bass: 'D2',  pad: ['D2', 'A2', 'F3', 'C4'], arp: ['D4', 'F4', 'A4', 'C5'] },
    { bass: 'A#2', pad: ['A#2', 'F3', 'A3', 'D4'], arp: ['A#3', 'D4', 'F4', 'A4'] },
    { bass: 'C3',  pad: ['C3', 'G3', 'D4', 'E4'], arp: ['C4', 'E4', 'G4', 'D5'] }
  ];

  const B_ARP_AT = { 0: 0, 3: 1, 6: 2, 8: 3, 12: 1 };
  const B_ARP_GAIN = { 0: 1, 3: 0.8, 6: 0.7, 8: 0.92, 12: 0.74 };
  const B_BELL = ['F5', 'A5', 'D5', 'G5'];

  const B_BEAT = 60 / TRACKS.biz.bpm;
  const B_BAR = B_BEAT * 4;

  function bizStep(tr, s, t) {
    const bar = s >> 4;
    const beat = s & 15;
    const ch = B_CHORDS[bar];
    const bus = tr.bus;

    if (beat === 0) {
      bass(t, hz(ch.bass), B_BAR * 1.02, 0.15, bus);
      pad(t, ch.pad.map(hz), B_BAR * 1.05, 0.07, bus);
      air(t, B_BAR, 0.012, bus);
    }

    if (B_ARP_AT[beat] !== undefined) {
      const idx = B_ARP_AT[beat];
      epiano(t, hz(ch.arp[idx]), 1.6, 0.062 * B_ARP_GAIN[beat], bus);
    }

    // 每两小节的高音点缀，留白感的来源
    if (beat === 8 && bar % 2 === 1) bell(t, hz(B_BELL[bar]), 0.045, bus);
  }

  /* ---------------------------------------------------------
     4. 曲目编排 · 抒情（兴趣页）
     A 小调 · 60 BPM · 8 小节一循环
     和声走 Am(add9) → Am7/G → Fmaj7 → Em7 的下行叹息，后半段换
     Fmaj7 → Dm7 往下属方向荡一下，再回 Em7 接回主和弦。
     --------------------------------------------------------- */
  const L_CHORDS = [
    { bass: 'A2', pad: ['A3', 'C4', 'E4', 'B4'], arp: ['A3', 'E4', 'C4', 'E4'] },  // Am(add9)
    { bass: 'G2', pad: ['G3', 'B3', 'D4', 'E4'], arp: ['G3', 'D4', 'B3', 'D4'] },  // Am7/G
    { bass: 'F2', pad: ['F3', 'A3', 'C4', 'E4'], arp: ['F3', 'C4', 'A3', 'C4'] },  // Fmaj7
    { bass: 'E2', pad: ['E3', 'G3', 'B3', 'D4'], arp: ['E3', 'B3', 'G3', 'B3'] },  // Em7
    { bass: 'A2', pad: ['A3', 'C4', 'E4', 'B4'], arp: ['A3', 'E4', 'C4', 'A4'] },  // Am(add9)
    { bass: 'F2', pad: ['F3', 'A3', 'C4', 'E4'], arp: ['F3', 'C4', 'A3', 'F4'] },  // Fmaj7
    { bass: 'D2', pad: ['D3', 'F3', 'A3', 'C4'], arp: ['D3', 'A3', 'C4', 'A3'] },  // Dm7
    { bass: 'E2', pad: ['E3', 'G3', 'B3', 'D4'], arp: ['E3', 'B3', 'D4', 'G4'] }   // Em7
  ];

  /* 分解和弦不规整地散在 4/8/11/14 拍上，听着才像有人在弹而不是机器在跑 */
  const L_ARP_AT = { 4: 1, 8: 2, 11: 1, 14: 0 };

  /* 主旋律：多为长音，乐句尾部往下落（叹息动机） */
  const L_MELODY = [
    { 0: 'E5', 6: 'D5', 10: 'C5' },
    { 2: 'B4', 8: 'A4', 13: 'G4' },
    { 0: 'A4', 6: 'C5', 11: 'A4' },
    { 3: 'G4', 9: 'B4' },
    { 0: 'C5', 5: 'B4', 9: 'A4', 13: 'E4' },
    { 2: 'F4', 8: 'E4', 12: 'C4' },
    { 0: 'D4', 6: 'F4', 10: 'A4' },
    { 4: 'B4', 10: 'G4', 14: 'E4' }
  ];

  /* 每隔一小节的一粒高音玻璃声，把空间往上撑开 */
  const L_GLASS = { 1: 'C6', 3: 'E5', 5: 'A5', 7: 'D6' };

  const L_BEAT = 60 / TRACKS.lyric.bpm;
  const L_BAR = L_BEAT * 4;

  function lyricStep(tr, s, t) {
    const bar = s >> 4;
    const beat = s & 15;
    const ch = L_CHORDS[bar];
    const bus = tr.bus;

    // 低音与弦乐垫：每小节一次，垫子略超出小节线，接缝处不断
    if (beat === 0) {
      bass(t, hz(ch.bass), L_BAR * 1.04, 0.115, bus);
      pad(t, ch.pad.map(hz), L_BAR * 1.06, 0.062, bus);
    }

    // 分解和弦
    if (L_ARP_AT[beat] !== undefined) {
      piano(t, hz(ch.arp[L_ARP_AT[beat]]), 2.6, 0.052, bus);
    }

    // 主旋律
    const note = L_MELODY[bar][beat];
    if (note) piano(t, hz(note), 3.2, 0.082, bus);

    // 高音点缀
    if (beat === 10 && L_GLASS[bar]) bell(t, hz(L_GLASS[bar]), 0.02, bus);
  }

  /* ---------------------------------------------------------
     5. 调度器
     --------------------------------------------------------- */
  const LOOKAHEAD = 0.2;
  const TICK = 25;
  let clock = 0;
  let scheduled = 0;      // 已排音的步数（调试/自检用）

  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const until = ctx.currentTime + LOOKAHEAD;

    Object.keys(TRACKS).forEach((k) => {
      const tr = TRACKS[k];
      if (!tr.playing) return;

      // 标签页被挂起过：时间轴会落后，直接对齐到现在
      if (tr.nextTime < ctx.currentTime - 0.12) tr.nextTime = ctx.currentTime + 0.06;

      let guard = 0;
      while (tr.nextTime < until && guard++ < 96) {
        if (tr.id === 'kaleido') kaleidoStep(tr, tr.step, tr.nextTime);
        else if (tr.id === 'biz') bizStep(tr, tr.step, tr.nextTime);
        else lyricStep(tr, tr.step, tr.nextTime);
        tr.step = (tr.step + 1) % tr.len;
        tr.nextTime += tr.stepDur;
        scheduled++;
      }
    });
  }

  function startClock() {
    if (!clock) clock = setInterval(tick, TICK);
  }

  /* ---------------------------------------------------------
     6. 播放 / 淡变
     --------------------------------------------------------- */
  let current = null;
  let pending = null;         // 等待用户手势后才启动的曲目

  /* 浏览器拦下自动播放时，让按钮轻轻呼吸，暗示"点我一下就有声音" */
  function markWaiting(on) {
    if (!btn) return;
    btn.classList.toggle('is-waiting', !!on);
    paintBtn();
  }

  function rampBus(tr, target, sec) {
    const g = tr.bus.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + sec);
  }

  function activate(tr, sec) {
    clearTimeout(tr.stopTimer);
    tr.playing = true;
    if (tr.nextTime < ctx.currentTime || tr.step >= tr.len) {
      tr.step = 0;
      tr.nextTime = ctx.currentTime + 0.09;
    }
    rampBus(tr, muted ? 0 : tr.level, sec);
  }

  function deactivate(tr, sec) {
    rampBus(tr, 0, sec);
    clearTimeout(tr.stopTimer);
    tr.stopTimer = setTimeout(() => {
      tr.playing = false;
      tr.step = 0;
    }, (sec + 0.25) * 1000);
  }

  /** 切换曲目：'kaleido' | 'biz' | 'lyric' | null（全停） */
  function enter(name) {
    if (current === name) {
      // 同一页重复进入：只要确认在放即可
      if (name) {
        ensure();
        if (ctx.state === 'running') { startClock(); activate(TRACKS[name], 0.6); pending = null; markWaiting(false); }
        else { pending = name; markWaiting(true); }
      }
      return;
    }
    current = name;

    if (!name) {
      if (!ctx) return;
      Object.keys(TRACKS).forEach((k) => deactivate(TRACKS[k], 0.85));
      pending = null;
      markWaiting(false);
      return;
    }

    ensure();
    // 停掉的那首用自己的淡变时长：抒情曲留一点尾巴，接缝处才没有一刀切
    Object.keys(TRACKS).forEach((k) => {
      if (k !== name) deactivate(TRACKS[k], TRACKS[k].fade);
    });

    if (ctx.state === 'running') {
      startClock();
      activate(TRACKS[name], TRACKS[name].fade);
      pending = null;
      markWaiting(false);
    } else {
      pending = name;
      markWaiting(true);
      resume();               // 若当前恰好在用户手势里，这一步就能直接起来
    }
  }

  function resume() {
    if (!ctx) return;
    const done = () => {
      if (ctx.state === 'running' && pending) {
        startClock();
        activate(TRACKS[pending], TRACKS[pending].fade);
        pending = null;
      }
      markWaiting(ctx.state !== 'running' && !!pending);
    };
    if (ctx.state === 'suspended') ctx.resume().then(done).catch(() => {});
    else done();
  }

  /* 首次用户手势解锁（滚轮 / 点击 / 按键都算） */
  const unlock = () => {
    if (ctx && ctx.state === 'running') { resume(); return; }
    ensure();
    resume();
  };
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) => {
    window.addEventListener(ev, unlock, { passive: true });
  });

  /* 切到后台时挂起，回来再续上（currentTime 会停住，调度器有时间对齐逻辑） */
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (current) {
      resume();
    }
  });

  /* ---------------------------------------------------------
     7. 静音开关（按钮由 index.html 提供）
     --------------------------------------------------------- */
  const btn = document.getElementById('musicBtn');

  function paintBtn() {
    if (!btn) return;
    btn.classList.toggle('is-off', muted);
    btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
    const waiting = btn.classList.contains('is-waiting');
    btn.title = waiting ? '点击开启背景音乐' : (muted ? '背景音乐 · 已关闭' : '背景音乐 · 开启');
  }

  function setMuted(next) {
    muted = next;
    try { localStorage.setItem('tn.music.muted', muted ? '1' : '0'); } catch { /* 忽略 */ }
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(muted ? 0 : 1, now + 0.45);
      if (!muted) { ensure(); startClock(); resume(); }
    }
    paintBtn();
  }

  if (btn) {
    paintBtn();
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!ctx) ensure();
      // 首次唤起：上下文还没跑起来时，这一下是"开声"，不是"静音"
      if (!muted && ctx.state !== 'running') { resume(); return; }
      setMuted(!muted);
    });
  }

  /* ---------------------------------------------------------
     8. 对外接口
     --------------------------------------------------------- */
  window.PageMusic = {
    enter,
    setMuted,
    isMuted: () => muted,
    /** 实时电平自检：抓一小段波形，返回峰值 / RMS（静音时应接近 0） */
    analyse(ms = 260) {
      return new Promise((resolve) => {
        if (!ctx || ctx.state !== 'running') { resolve({ ok: false, reason: 'ctx-not-running' }); return; }
        const an = ctx.createAnalyser();
        an.fftSize = 2048;
        master.connect(an);
        const buf = new Float32Array(an.fftSize);
        let peak = 0, sum = 0, n = 0, frames = 0;
        const t0 = performance.now();
        const step = () => {
          an.getFloatTimeDomainData(buf);
          for (let i = 0; i < buf.length; i++) {
            const v = Math.abs(buf[i]);
            if (v > peak) peak = v;
            sum += v * v;
            n++;
          }
          frames++;
          if (performance.now() - t0 < ms) {
            requestAnimationFrame(step);
          } else {
            master.disconnect(an);
            resolve({ ok: true, peak: +peak.toFixed(4), rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(4), frames });
          }
        };
        step();
      });
    },
    get state() {
      return {
        ctx: ctx ? ctx.state : 'none',
        current,
        scheduled,
        buses: {
          kaleido: TRACKS.kaleido.bus ? +TRACKS.kaleido.bus.gain.value.toFixed(3) : 0,
          biz: TRACKS.biz.bus ? +TRACKS.biz.bus.gain.value.toFixed(3) : 0,
          lyric: TRACKS.lyric.bus ? +TRACKS.lyric.bus.gain.value.toFixed(3) : 0
        }
      };
    }
  };
})();
