/* ===========================================================
   万花筒页 · 心形围边（三层，纯红）
   - 每层 100 颗独立心形图层，全部红色
   - 点击任意一颗：红 → 橙（带颜色过渡）
   - 三层由外向内：最外层圆心正好压在屏幕边线上（半个身子探出画面），
     往内每层抬半颗心的距离，交错填缝 → 屏幕边缘不留白
   - 心尖统一朝向页面中心，沿边框切线方向旋转
   =========================================================== */

(() => {
  'use strict';

  const page = document.getElementById('page3');
  const frame = document.getElementById('heartFrame');
  if (!page || !frame) return;

  const LAYERS = 3;
  const PER_LAYER = 100;

  const HEART_SVG =    '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
    '<path d="M 10,30 A 20,20 0,0,1 50,30 A 20,20 0,0,1 90,30 Q 90,60 50,90 Q 10,60 10,30 z"/>' +
    '</svg>';

  let hearts = [];

  // 预载按下态的光标，避免第一次按下时闪一下空白
  new Image().src = 'assets/cursor-cupid-click.png';

  /* ---------- 生成全部心形 ---------- */
  function build() {
    const frag = document.createDocumentFragment();
    hearts = [];
    let index = 0;

    for (let l = 0; l < LAYERS; l++) {
      for (let i = 0; i < PER_LAYER; i++) {
        const el = document.createElement('span');
        el.className = 'heart heart--red';
        el.dataset.layer = l;
        el.style.setProperty('--i', index++);
        el.innerHTML = HEART_SVG;
        frag.appendChild(el);
        hearts.push(el);
      }
    }

    frame.textContent = '';
    frame.appendChild(frag);
    layout();
  }

  /* ---------- 三层摆位：外层压边、内层抬升交错 ---------- */
  function layout() {
    if (!hearts.length) return;
    const w = page.clientWidth;
    const h = page.clientHeight;
    if (!w || !h) return;

    const base = Math.max(22, Math.min(46, w / 34));
    const spacing = (2 * (w + h)) / PER_LAYER;
    const cap = Math.min(spacing, base * 1.05);   // 同一层里只轻微搭边
    const ringGap = cap * 0.38;              // 层与层大幅重叠，堆成一圈厚花环

    let idx = 0;
    for (let l = 0; l < LAYERS; l++) {
      const inset = l * ringGap;             // 第 0 层圆心压在边线上
      const tw = Math.max(10, w - inset * 2);
      const th = Math.max(10, h - inset * 2);
      const per = 2 * (tw + th);
      // 每层相位错开，叠在一起时红橙交错更自然
      const phase = (l % 2) * 0.5 + (l === 2 ? 0.25 : 0);

      for (let i = 0; i < PER_LAYER; i++, idx++) {
        const el = hearts[idx];
        const t = ((i + phase + 0.5) / PER_LAYER) * per;
        let x, y, r;
        if (t < tw)                   { x = inset + t;            y = inset;      r = 0;   }   // 上边 →
        else if (t < tw + th)         { x = w - inset;            y = inset + (t - tw);          r = 90;  }  // 右边 ↓
        else if (t < tw + th + tw)    { x = w - inset - (t - tw - th); y = h - inset;            r = 180; }  // 下边 ←
        else                          { x = inset;                y = h - inset - (t - tw - th - tw); r = 270; } // 左边 ↑

        // 内层的心完全露出来，可以比外层稍微大一点
        const size = Math.min(cap, base * (0.86 + Math.random() * 0.24));
        el._bx = x;                               // 记住原始摆位，鼠标推开后的回归目标
        el._by = y;
        el.style.setProperty('--x', x.toFixed(1) + 'px');
        el.style.setProperty('--y', y.toFixed(1) + 'px');
        el.style.setProperty('--r', (r + (Math.random() * 14 - 7)).toFixed(1) + 'deg');
        el.style.setProperty('--s', size.toFixed(1) + 'px');
        el.style.setProperty('--d', (2.2 + Math.random() * 1.2).toFixed(2) + 's');
      }
    }
  }

  /* ---------- 鼠标滑过 → 心形以鼠标为中心被弹开，离开后缓缓回归 ----------
     每颗心有一个当前位移 (ox, oy)，每帧向目标位移靠拢：
     - 鼠标 nearby 时目标 = 沿"鼠标→心"方向推出去（越近推越远）
     - 鼠标不在时目标 = 0（缓缓回位）
     靠拢速度不对称：弹开快（0.3），回归慢（0.05） */
  const PUSH_RADIUS = 150;      // 鼠标影响半径（px）
  const PUSH_MAX = 52;          // 正对鼠标时推开的距离（px）

  const offs = new Float32Array(2 * LAYERS * PER_LAYER);   // 每颗心的当前位移
  let mx = -9999, my = -9999;
  let mouseIn = false;
  let pushRaf = 0;

  function tickPush() {
    let alive = false;

    for (let i = 0; i < hearts.length; i++) {
      const el = hearts[i];
      const bx = el._bx, by = el._by;

      // 目标位移
      let tx = 0, ty = 0;
      if (mouseIn && bx !== undefined) {
        const dx = bx - mx, dy = by - my;
        const d = Math.max(Math.hypot(dx, dy), 0.001);
        if (d < PUSH_RADIUS) {
          const f = 1 - d / PUSH_RADIUS;
          const push = f * f * PUSH_MAX;          // 平方衰减：贴着鼠标的心被推得最远
          tx = (dx / d) * push;
          ty = (dy / d) * push;
        }
      }

      // 靠拢：弹开快、回归慢
      const j = i * 2;
      const k = (Math.abs(tx) + Math.abs(ty) > Math.abs(offs[j]) + Math.abs(offs[j + 1])) ? 0.3 : 0.05;
      offs[j] += (tx - offs[j]) * k;
      offs[j + 1] += (ty - offs[j + 1]) * k;

      if (Math.abs(offs[j]) > 0.1 || Math.abs(offs[j + 1]) > 0.1) {
        alive = true;
        el.style.setProperty('--x', (bx + offs[j]).toFixed(1) + 'px');
        el.style.setProperty('--y', (by + offs[j + 1]).toFixed(1) + 'px');
      } else if (offs[j] !== 0 || offs[j + 1] !== 0) {
        // 归位后写回精确原位，避免残留小数漂移
        offs[j] = offs[j + 1] = 0;
        el.style.setProperty('--x', bx.toFixed(1) + 'px');
        el.style.setProperty('--y', by.toFixed(1) + 'px');
      }
    }

    pushRaf = alive ? requestAnimationFrame(tickPush) : 0;
  }

  function wakePush() {
    if (!pushRaf && document.body.classList.contains('on-kaleido')) {
      pushRaf = requestAnimationFrame(tickPush);
    }
  }

  page.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    mx = e.clientX;
    my = e.clientY;
    mouseIn = true;
    wakePush();
  }, { passive: true });

  page.addEventListener('pointerleave', () => {
    mouseIn = false;
    wakePush();                     // 继续跑到所有心归位为止
  }, { passive: true });

  /* ---------- 点击红心 → 变橙 ---------- */
  frame.addEventListener('click', (e) => {
    const heart = e.target.closest('.heart');
    if (heart && heart.classList.contains('heart--red')) {
      heart.classList.replace('heart--red', 'heart--orange');
    }
  });

  /* ---------- 点击屏幕：从鼠标处飞出三红两橙，散开后停留 5s 再消散 ---------- */
  const PUFF_COLORS = ['heart--red', 'heart--red', 'heart--red', 'heart--orange', 'heart--orange'];
  const PUFF_LIFE = 5000;       // 散开后静置的时间（与 CSS 里 puff-die 的 5s 对齐）
  const PUFF_FADE = 700;        // 消散动画时长
  const PUFF_MAX = 50;          // 疯狂连点时最多同时存在这么多颗

  function spawnPuffs(x, y) {
    // 颜色洗牌：红橙混着飞，不会永远三红在前
    const colors = PUFF_COLORS.slice();
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = colors[i]; colors[i] = colors[j]; colors[j] = t;
    }

    const base = -Math.PI / 2;   // 从正上方开始铺一圈
    for (let i = 0; i < colors.length; i++) {
      // 五颗大致均分一圈，再各自抖动角度/距离，避免每次都排成五角星
      const ang = base + (i / colors.length) * Math.PI * 2 + (Math.random() - .5) * .95;
      const dist = 72 + Math.random() * 96;
      const size = 18 + Math.random() * 20;

      const wrap = document.createElement('span');
      wrap.className = 'puff';
      wrap.style.left = (x + (Math.random() - .5) * 18) + 'px';
      wrap.style.top = (y + (Math.random() - .5) * 18) + 'px';

      // 飞行层管位移+旋转，内层管缩放/透明度——分开才不会被 scale 拽回原点
      const fly = document.createElement('span');
      fly.className = 'puff-fly';
      fly.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      fly.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      fly.style.setProperty('--rot', (Math.random() * 170 - 85).toFixed(0) + 'deg');
      fly.style.setProperty('--fly', (.9 + Math.random() * .34).toFixed(2) + 's');

      const spark = document.createElement('span');
      spark.className = 'puff-spark ' + colors[i];
      spark.style.setProperty('--s', size.toFixed(1) + 'px');
      spark.innerHTML = HEART_SVG;

      fly.appendChild(spark);
      wrap.appendChild(fly);
      page.appendChild(wrap);

      // 到点自己收走，避免节点堆积
      setTimeout(() => wrap.remove(), PUFF_LIFE + PUFF_FADE + 120);
    }

    // 连点保护：超出上限时把最早的几颗直接摘掉
    const alive = page.querySelectorAll('.puff');
    for (let i = 0; i < alive.length - PUFF_MAX; i++) alive[i].remove();
  }

  page.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    spawnPuffs(e.clientX, e.clientY);
  }, { passive: true });

  /* ---------- 光标：按住时换成拉弓的手 ---------- */
  let clickTimer = 0;

  page.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    clearTimeout(clickTimer);
    page.classList.add('is-clicking');
  });

  const releaseCursor = () => {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => page.classList.remove('is-clicking'), 200);
  };

  page.addEventListener('pointerup', releaseCursor);
  page.addEventListener('pointercancel', releaseCursor);

  build();

  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(layout, 160);
  });
})();
