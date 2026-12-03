/* ===========================================================
   烟花引擎 v1
   - 素材：9 段从绿幕源片抠出的透明 WebM（VP9 alpha）
   - 交互：任意位置点击 → 在该点随机播放一段烟花
   - 兼容：不支持透明 WebM 的浏览器自动退回 Canvas 粒子烟花
   =========================================================== */

(() => {
  'use strict';

  const stage = document.getElementById('stage');
  const fx = document.getElementById('fx');
  const hint = document.getElementById('hint');

  /* ---------------------------------------------------------
     1. 烟花片段清单
        w      —— 素材原生宽度（用于换算显示大小）
        anchor —— center：以爆点为中心；bottom：以底边中点对齐点击位置
     --------------------------------------------------------- */
  const CLIPS = [
    { file: 'fw_pink.webm',    w: 300, r: 0.99, anchor: 'center' },
    { file: 'fw_blue_s.webm',  w: 280, r: 0.90, anchor: 'center' },
    { file: 'fw_blue2_s.webm', w: 280, r: 0.98, anchor: 'center' },
    { file: 'fw_orange.webm',  w: 280, r: 1.06, anchor: 'center' },
    { file: 'fw_lime_s.webm',  w: 290, r: 0.98, anchor: 'center' },
    { file: 'fw_ray1.webm',    w: 350, r: 0.54, anchor: 'bottom' },
    { file: 'fw_ray2.webm',    w: 350, r: 0.58, anchor: 'bottom' },
    { file: 'fw_ray3.webm',    w: 350, r: 0.58, anchor: 'bottom' },
    { file: 'fw_ray4.webm',    w: 350, r: 0.52, anchor: 'bottom' },
  ];

  const BASE = 'assets/fireworks/';
  const MAX_ACTIVE = 9;        // 同时存在的烟花上限，防止低配设备卡顿

  /* ---------------------------------------------------------
     2. 能力检测 + 预加载（转成 blob，点击时秒开）
     --------------------------------------------------------- */
  const probe = document.createElement('video');
  const supportsAlphaWebm = !!probe.canPlayType('video/webm; codecs="vp9"');

  let ready = false;
  let activeCount = 0;
  let lastIndex = -1;

  async function preload() {
    await Promise.all(CLIPS.map(async (clip) => {
      const url = BASE + clip.file;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status);
        clip.url = URL.createObjectURL(await res.blob());
      } catch (err) {
        clip.url = url;          // 退化成直链，仍可播放
      }
    }));
    ready = true;
  }

  /* ---------------------------------------------------------
     2.5 烟花音效（程序合成的三段变体，随机播放）
     --------------------------------------------------------- */
  const SFX_FILES = [
    'assets/sfx/fw_big.m4a',      // 大爆：低频闷响 + 密集噼啪
    'assets/sfx/fw_small.m4a',    // 小爆：干脆利落
    'assets/sfx/fw_crackle.m4a',  // 噼啪型：余烬多
  ];

  let audioCtx = null;
  const sfxBuffers = [];
  const sfxFallback = [];          // <audio> 兜底：WebAudio 被拦时也能出声

  function initSfx() {
    SFX_FILES.forEach((url) => {
      try {
        const a = new Audio(url);
        a.preload = 'auto';
        sfxFallback.push(a);
      } catch { /* ignore */ }
    });
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      SFX_FILES.forEach(async (url) => {
        try {
          const res = await fetch(url);
          const ab = await res.arrayBuffer();
          const buf = await audioCtx.decodeAudioData(ab);
          sfxBuffers.push(buf);
        } catch { /* 音效加载失败不影响视觉 */ }
      });
    } catch { /* 无 AudioContext 则走 <audio> 兜底 */ }
  }

  function playSfx(x) {
    if (audioCtx && sfxBuffers.length) {
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const src = audioCtx.createBufferSource();
      src.buffer = sfxBuffers[Math.floor(Math.random() * sfxBuffers.length)];
      src.playbackRate.value = 0.92 + Math.random() * 0.18;   // 随机音高，避免重复感

      const gain = audioCtx.createGain();
      gain.gain.value = 0.72 + Math.random() * 0.22;          // 提高音量

      let tail = gain;
      if (audioCtx.createStereoPanner) {
        const pan = audioCtx.createStereoPanner();
        pan.pan.value = Math.max(-0.85, Math.min(0.85, (x / window.innerWidth) * 1.7 - 0.85));
        gain.connect(pan);
        tail = pan;
      }

      src.connect(gain);
      tail.connect(audioCtx.destination);
      src.start();
    } else if (sfxFallback.length) {
      // 兜底：直接用 <audio> 元素播放
      const a = sfxFallback[Math.floor(Math.random() * sfxFallback.length)];
      try {
        a.currentTime = 0;
        a.volume = 0.75;
        a.play().catch(() => {});
      } catch { /* ignore */ }
    }
  }

  /* ---------------------------------------------------------
     2.6 背景音乐：首次点击时淡入（浏览器禁带声自动播放）
     --------------------------------------------------------- */
  const bgm = document.getElementById('bgm');
  let bgmStarted = false;

  function startBgm() {
    if (bgmStarted || !bgm) return;
    bgmStarted = true;
    bgm.volume = 0;
    bgm.play().then(() => {
      // 约 1.5 秒淡入到目标音量
      const target = 0.8;
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1500);
        bgm.volume = target * k;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }).catch(() => { bgmStarted = false; });
  }

  /* ---------------------------------------------------------
     3. 播放一段烟花
     --------------------------------------------------------- */
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function pickClip() {
    if (CLIPS.length === 1) return CLIPS[0];
    let i;
    do { i = Math.floor(Math.random() * CLIPS.length); } while (i === lastIndex);
    lastIndex = i;
    return CLIPS[i];
  }

  function playClip(clip, x, y) {
    if (activeCount >= MAX_ACTIVE) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 视口适配（窄屏整体缩小）+ 深度感（越靠下越大，像离观众更近）
    const fit = Math.min(1, Math.max(0.5, vw / 1440));
    const depth = clip.anchor === 'center'
      ? 0.82 + 0.32 * (y / vh)
      : 0.68 + 0.42 * (y / vh);
    let width = clip.w * fit * depth * rand(0.85, 1.1);
    let height = width * clip.r;

    // 向上喷射型：点击点太高时按可用高度等比缩小，避免被屏幕顶边硬切
    if (clip.anchor === 'bottom') {
      const maxH = y - 10;
      if (height > maxH) {
        const k = Math.max(0.4, maxH / height);
        width *= k;
        height *= k;
      }
    }

    const video = document.createElement('video');
    video.src = clip.url;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    video.style.width = width + 'px';
    video.style.opacity = '0';
    video.classList.add(clip.anchor === 'bottom' ? 'is-fan' : 'is-orb');

    const tilt = clip.anchor === 'bottom' ? rand(-4, 4) : rand(-9, 9);
    const flip = Math.random() < 0.5 ? -1 : 1;
    const tx = clip.anchor === 'bottom' ? '-50%, -100%' : '-50%, -50%';

    video.style.left = x + 'px';
    video.style.top = y + 'px';
    video.style.transform = `translate(${tx}) rotate(${tilt}deg) scaleX(${flip})`;

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      activeCount--;
      video.remove();
    };

    video.addEventListener('loadeddata', () => { video.style.opacity = '1'; }, { once: true });
    video.addEventListener('ended', cleanup, { once: true });
    video.addEventListener('error', () => { cleanup(); fallbackBurst(x, y); }, { once: true });

    activeCount++;
    fx.appendChild(video);

    const started = video.play();
    if (started && typeof started.catch === 'function') {
      started.catch(() => { cleanup(); fallbackBurst(x, y); });
    }

    // 兜底：万一 ended 事件没触发（后台标签页等），最长 6 秒后回收
    setTimeout(cleanup, 6000);
  }

  /* ---------------------------------------------------------
     4. 点击反馈：涟漪 + 爆闪
     --------------------------------------------------------- */
  function feedback(x, y) {
    const ripple = document.createElement('div');
    ripple.className = 'ripple';
    ripple.style.left = x + 'px';
    ripple.style.top = y + 'px';

    const flash = document.createElement('div');
    flash.className = 'flash';
    flash.style.left = x + 'px';
    flash.style.top = y + 'px';
    flash.style.width = flash.style.height = rand(110, 170) + 'px';

    fx.appendChild(ripple);
    fx.appendChild(flash);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    flash.addEventListener('animationend', () => flash.remove(), { once: true });
  }

  /* ---------------------------------------------------------
     5.4 按下瞬间：团扇光标 → 收拢的折扇光标
     --------------------------------------------------------- */
  const CLICK_CURSOR_MS = 260;
  let cursorTimer = 0;

  function flashClickCursor() {
    stage.classList.add('is-clicking');
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => stage.classList.remove('is-clicking'), CLICK_CURSOR_MS);
  }

  /* ---------------------------------------------------------
     5. 交互入口
     --------------------------------------------------------- */
  let firstClickDone = false;

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;   // 只响应左键 / 触摸
    const x = e.clientX;
    const y = e.clientY;

    flashClickCursor();
    feedback(x, y);
    playSfx(x);
    startBgm();

    if (supportsAlphaWebm && ready) {
      playClip(pickClip(), x, y);
    } else {
      fallbackBurst(x, y);
    }

    if (!firstClickDone) {
      firstClickDone = true;
      hint.classList.add('is-gone');
    }
  }

  stage.addEventListener('pointerdown', onPointerDown);

  /* 切页（滚动 / 触摸 / 键盘）统一由 js/scene2.js 接管，
     这里只负责本页的烟花与音效。 */

  // 调试用：控制台可直接指定素材播放，方便逐条调视觉
  window.__fireworks = { CLIPS, playClip, playIndex: (i, x, y) => playClip(CLIPS[i], x, y) };

  initSfx();

  if (supportsAlphaWebm) {
    preload();
  } else {
    // Safari 等不支持透明 WebM：直接启用 Canvas 方案
    hint.textContent = '点击画面任意位置 · 绽放烟花';
  }

  /* ---------------------------------------------------------
     6. Canvas 粒子烟花（兜底方案）
     --------------------------------------------------------- */
  const canvas = document.getElementById('fallback');
  const ctx = canvas.getContext('2d');
  const particles = [];
  const PALETTE = [
    ['#fff3d0', '#ffab4a'], ['#d9f0ff', '#59a8ff'], ['#ffd6e8', '#ff5fa2'],
    ['#e6ffd6', '#7fe04f'], ['#fff0bf', '#ffd23f'], ['#e8dcff', '#9a7bff'],
  ];

  // 发光点贴图（避免每帧 createRadialGradient）
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  {
    const c = sprite.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.35, 'rgba(255,255,255,.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }

  let dpr = 1;
  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.hidden = false;
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function fallbackBurst(x, y) {
    const palette = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    const count = Math.round(rand(56, 96));
    const power = rand(4.2, 7.4);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand(-0.05, 0.05);
      const speed = power * rand(0.45, 1.15);
      particles.push({
        x, y,
        px: x, py: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: rand(0.008, 0.016),
        size: rand(1.6, 3.6),
        color: Math.random() < 0.25 ? palette[0] : palette[1],
      });
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  let rafId = 0;

  function tick() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.px = p.x;
      p.py = p.y;
      p.vy += 0.032;              // 重力
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;

      if (p.life <= 0) { particles.splice(i, 1); continue; }

      ctx.globalAlpha = Math.max(0, p.life) * 0.9;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * p.life;
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'lighter';
    rafId = particles.length ? requestAnimationFrame(tick) : 0;
  }
})();
