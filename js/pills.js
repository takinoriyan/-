/* ===========================================================
   商业经历页：点击掉一颗药片
   - 从点击处抛出，重力下落、落地弹两下、慢慢停住
   - 只有"还在飞"的药片参与计算，落定的就成为静态障碍，
     所以堆起来以后不会再互相打滑、也不会残余重叠
   - 图层在正文文字下方；离开这一页时全部清空
   =========================================================== */
(function () {
  const layer = document.getElementById('pillLayer');
  const page4 = document.getElementById('page4');
  if (!layer || !page4) return;

  /* 五张素材：ratio = 宽 / 高（裁到内容包围盒后的比例） */
  const KINDS = [
    { src: 'assets/photos/pills/p1.webp', ratio: 300 / 298 },  // 红药片
    { src: 'assets/photos/pills/p2.webp', ratio: 300 / 200 },  // 黄软胶囊
    { src: 'assets/photos/pills/p3.webp', ratio: 300 / 252 },  // 紫三角
    { src: 'assets/photos/pills/p4.webp', ratio: 300 / 294 },  // 绿十字
    { src: 'assets/photos/pills/p5.webp', ratio: 300 / 172 }   // 蓝胶囊
  ];

  const G = 2600;          // 重力 px/s²
  const REST = 0.32;       // 落地弹性
  const WALL = 0.24;       // 侧壁弹性
  const PAIR_REST = 0.12;  // 落在别的药片上时的回弹
  const MAX_PILLS = 22;    // 太多就收走最早的
  const DT = 1 / 120;      // 固定步长
  const SETTLE_V = 42;     // 慢到这个速度并且有支撑，就开始计时落定
  const SETTLE_T = 0.18;   // 计时够了就落定

  const pills = [];
  let raf = 0;
  let last = 0;
  let acc = 0;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  KINDS.forEach((k) => { new Image().src = k.src; });

  /* ---------- 尺寸 ----------
     鼠标光标（药瓶贴纸）约 112px 高，两倍是 224px；
     再按视口收一收，小屏上不至于一颗就铺满整屏 */
  function maxSide() {
    const w = layer.clientWidth || innerWidth;
    const h = layer.clientHeight || innerHeight;
    return Math.max(52, Math.min(200, Math.min(w * 0.30, h * 0.26)));
  }

  /* ---------- 生成 ---------- */
  function spawn(cx, cy) {
    const box = layer.getBoundingClientRect();
    if (!box.width || !box.height) return;

    const kind = KINDS[(Math.random() * KINDS.length) | 0];
    const size = maxSide() * (0.26 + 0.74 * Math.pow(Math.random(), 1.3));

    let w, h;
    if (kind.ratio >= 1) { w = size; h = size / kind.ratio; }
    else { h = size; w = size * kind.ratio; }

    const el = document.createElement('img');
    el.className = 'pill';
    el.src = kind.src;
    el.alt = '';
    el.draggable = false;
    el.style.width = w.toFixed(1) + 'px';
    el.style.height = h.toFixed(1) + 'px';

    const p = {
      el, w, h,
      x: clamp(cx - box.left, w / 2, box.width - w / 2),
      y: clamp(cy - box.top, h / 2, box.height - h / 2),
      vx: (Math.random() - .5) * 460,
      vy: -50 - Math.random() * 140,
      a: (Math.random() - .5) * 0.9,
      av: (Math.random() - .5) * 6,
      rx: (w / 2) * 0.99,
      ry: (h / 2) * 0.99,
      m: w * h,
      settled: false,
      rest: 0
    };

    pills.push(p);
    layer.appendChild(el);
    draw(p);
    requestAnimationFrame(() => el.classList.add('is-in'));

    if (pills.length > MAX_PILLS) retire(pills[0]);

    kick();
  }

  function retire(p) {
    const i = pills.indexOf(p);
    if (i < 0) return;

    pills.splice(i, 1);
    p.el.classList.remove('is-in');
    p.el.classList.add('is-out');
    setTimeout(() => { p.el.remove(); }, 360);

    // 抽走的可能是垫在下面的，让其它药片重新落一次
    pills.forEach((q) => { q.settled = false; q.rest = 0; });
    kick();
  }

  /* ---------- 椭圆在某个方向上的"半径" ---------- */
  function extent(p, nx, ny) {
    const c = Math.cos(p.a), s = Math.sin(p.a);
    const lx = nx * c + ny * s;
    const ly = -nx * s + ny * c;
    return Math.hypot(p.rx * lx, p.ry * ly);
  }

  /* 两颗药片沿中心连线方向的重叠量 */
  function overlap(a, b, nx, ny) {
    return extent(a, nx, ny) + extent(b, -nx, -ny) - Math.hypot(b.x - a.x, b.y - a.y);
  }

  function normal(a, b) {
    let dx = b.x - a.x, dy = b.y - a.y;
    let d = Math.hypot(dx, dy);
    if (d < 1e-3) {
      const t = Math.random() * Math.PI * 2;
      dx = Math.cos(t); dy = Math.sin(t); d = 1;
    }
    return [dx / d, dy / d];
  }

  /* ---------- 落定的药片是静态的：只把还在飞的那颗推出去 ---------- */
  function clearOfSettled(p) {
    let hit = false;

    for (let it = 0; it < 10; it++) {
      let moved = false;
      for (const s of pills) {
        if (s === p || !s.settled) continue;
        const n = normal(s, p);
        const pen = overlap(s, p, n[0], n[1]);
        if (pen > 0) {
          // 压在别人（接近水平的接触面）上时往旁边滑一点，
          // 不然每次都会正正地叠成一柱，堆会越长越高
          if (Math.abs(n[1]) > 0.62 && Math.abs(n[0]) < 0.5) {
            const side = p.x >= s.x ? 1 : -1;
            p.x += side * pen * 0.7;
            p.y += n[1] * pen * 0.35;
          } else {
            p.x += n[0] * pen;
            p.y += n[1] * pen;
          }
          moved = hit = true;
        }
      }
      if (!moved) break;
    }
    return hit;
  }

  /* 两颗都在飞的时候各让一半，顺势换一点速度 */
  function collideDynamic(a, b) {
    const n = normal(a, b);
    const pen = overlap(a, b, n[0], n[1]);
    if (pen <= 0) return;

    const inv = 1 / (a.m + b.m);
    const wa = b.m * inv, wb = a.m * inv;
    a.x -= n[0] * pen * wa; a.y -= n[1] * pen * wa;
    b.x += n[0] * pen * wb; b.y += n[1] * pen * wb;

    const vn = (b.vx - a.vx) * n[0] + (b.vy - a.vy) * n[1];
    if (vn >= 0) return;
    const jn = -(1 + PAIR_REST) * vn / (1 / a.m + 1 / b.m);
    a.vx -= jn * n[0] / a.m; a.vy -= jn * n[1] / a.m;
    b.vx += jn * n[0] / b.m; b.vy += jn * n[1] / b.m;
  }

  /* ---------- 边界 ---------- */
  function bounds(p) {
    const W = layer.clientWidth, H = layer.clientHeight;
    const ex = extent(p, 1, 0);
    const ey = extent(p, 0, 1);

    if (p.x - ex < 0) { p.x = ex; if (p.vx < 0) p.vx = -p.vx * WALL; }
    if (p.x + ex > W) { p.x = W - ex; if (p.vx > 0) p.vx = -p.vx * WALL; }
    if (p.y - ey < 0) { p.y = ey; if (p.vy < 0) p.vy = -p.vy * REST; }

    if (p.y + ey > H) {
      p.y = H - ey;
      if (p.vy > 0) p.vy = -p.vy * REST;
      if (Math.abs(p.vy) < 40) p.vy = 0;
      p.vx *= 0.72;
      if (Math.abs(p.vx) < 20) p.vx = 0;
      p.av *= 0.55;
      return true;
    }
    return false;
  }

  /* 与别人最深的一处重叠 */
  function deepest(p) {
    let m = 0;
    for (const s of pills) {
      if (s === p) continue;
      const n = normal(s, p);
      const pen = overlap(s, p, n[0], n[1]);
      if (pen > m) m = pen;
    }
    return m;
  }

  /* 身上没有压着别的药片才算干净，落定后就不可能再看得出重叠 */
  function clean(p) {
    return deepest(p) <= 0.6;
  }

  /* 有支撑（踩在地上或压着别的药片）才会落定，避免悬在半空 */
  function supported(p) {
    const H = layer.clientHeight;
    if (p.y + extent(p, 0, 1) > H - 2) return true;

    for (const s of pills) {
      if (s === p) continue;
      const n = normal(s, p);          // 从 s 指向 p
      // 只有"对方在我下面"才算支撑，贴着别人侧面不算，否则会悬在堆的半腰上
      if (overlap(s, p, n[0], n[1]) > -2.5 && n[1] < -0.3) return true;
    }
    return false;
  }

  /* ---------- 一次固定步长 ---------- */
  function step(dt) {
    const W = layer.clientWidth;

    for (const p of pills) {
      if (p.settled) continue;

      p.vy += G * dt;
      p.vx *= 1 - 1.4 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += p.av * dt;

      // 与落定的药片分离 + 边界，来回几轮（被墙顶回来时也不会压进别人身上）
      for (let k = 0; k < 4; k++) {
        const hit = clearOfSettled(p);
        bounds(p);
        if (hit) {
          p.vx *= 0.72;
          p.vy *= 0.55;
          p.av *= 0.6;
        } else break;
      }

      // 与其它还在飞的药片互相挤
      for (const q of pills) {
        if (q === p || q.settled) continue;
        collideDynamic(p, q);
      }

      // 上面这一挤可能又压回别人身上，再收一次
      for (let k = 0; k < 2; k++) {
        const hit = clearOfSettled(p);
        bounds(p);
        if (!hit) break;
      }

      // 被两颗夹住时左右推不出去，就沿着堆往上挪，直到完全让开
      let guard = 0;
      while (deepest(p) > 0.6 && guard++ < 400) {
        p.y -= 2;
        bounds(p);
        if (p.y <= extent(p, 0, 1) + 1) break;
      }
      if (guard) {
        p.vx *= 0.5;
        if (p.vy > 0) p.vy = 0;
      }

      // 已经贴到左右边缘就别再横着滑
      const ex = extent(p, 1, 0);
      if (p.x <= ex + 0.5 || p.x >= W - ex - 0.5) p.vx *= 0.85;

      // 掉得够慢、有支撑、而且身上没有压着别人 → 才算落定
      const slow = p.vx * p.vx + p.vy * p.vy < SETTLE_V * SETTLE_V;
      p.rest = (slow && supported(p) && clean(p)) ? p.rest + dt : 0;
      if (p.rest > SETTLE_T) {
        p.settled = true;
        p.vx = p.vy = p.av = 0;
      }
    }
  }

  function draw(p) {
    p.el.style.transform =
      'translate3d(' + (p.x - p.w / 2).toFixed(2) + 'px,' +
      (p.y - p.h / 2).toFixed(2) + 'px,0) rotate(' + p.a.toFixed(4) + 'rad)';
  }

  /* ---------- 主循环 ---------- */
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!last) last = t;
    acc += Math.min((t - last) / 1000, 0.05);
    last = t;

    while (acc >= DT) { step(DT); acc -= DT; }

    let flying = 0;
    for (const p of pills) {
      draw(p);
      if (!p.settled) flying++;
    }

    if (!flying || !pills.length) stop();
  }

  function kick() {
    if (raf) return;
    last = 0;
    acc = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    acc = 0;
  }

  function reset() {
    stop();
    for (const p of pills) p.el.remove();
    pills.length = 0;
  }

  /* ---------- 事件 ---------- */
  page4.addEventListener('pointerdown', (e) => {
    if (e.button === 0) spawn(e.clientX, e.clientY);
  });

  // 滚出这一页（body 上的 on-biz 被摘掉）就把药片全部收走
  new MutationObserver(() => {
    if (!document.body.classList.contains('on-biz') && pills.length) reset();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  window.__pills = {
    spawn, reset, list: pills,
    state: () => ({ raf: !!raf, flying: pills.filter((q) => !q.settled).length })
  };
})();
