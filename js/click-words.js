/* ===========================================================
   两处「点击落字」
   1. 兴趣页（第五页）：每次按下散出一句随机小字，随机颜色、
      浮起后淡掉，同屏最多留 26 句。
   2. 结束页（第六页）：点一下就在白纸上留一句随机大小的话，
      留在原地不走；每点满十下，正中央砸一句红色大字，
      再过 5 秒把这一批字连计数一起清空，可以重新玩。
   =========================================================== */

(() => {
  'use strict';

  const page5 = document.getElementById('page5');
  if (!page5) return;

  const LINES = [
    '你是山间温暖的风',
    '我爱你',
    '如果明天是晴天',
    '从你的全世界路过',
    '我希望有一个如你一般的人',
    '飞机的尾气随着蔓延',
    '我们都是宇宙小小的星辰',
    '直到灵魂尽头你还紧抱我',
    '我在他乡望着月亮',
    '一次就好',
    '善良的心'
  ];

  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const rand = (a, b) => a + Math.random() * (b - a);

  /* =========================================================
     一、兴趣页：落字、上浮、散掉
     ========================================================= */

  const MAX = 26;              // 同屏最多留这么多句，超了就让最早的那句提前退场
  const life = [];             // 记录还活着的节点，便于清场

  function clear() {
    while (life.length) {
      const el = life.pop();
      el.remove();
    }
  }

  function spawn(x, y) {
    const el = document.createElement('span');
    el.className = 'click-word';
    el.textContent = pick(LINES);

    // 颜色随机但避开发灰的区间：够鲜艳，同时压在深色影像上还看得清
    const hue = Math.round(Math.random() * 360);
    el.style.setProperty('--hue', hue);
    el.style.setProperty('--sat', Math.round(rand(58, 88)) + '%');
    el.style.setProperty('--lit', Math.round(rand(60, 76)) + '%');

    // 别严丝合缝盖住光标：随机挪开一点，并轻微倾斜
    const dx = rand(-56, 56);
    const dy = rand(-46, 34);
    const rot = rand(-7, 7).toFixed(2) + 'deg';

    el.style.setProperty('--rot', rot);
    el.style.animationDuration = rand(2.4, 3.4).toFixed(2) + 's';
    el.style.animationDelay = rand(0, 0.09).toFixed(2) + 's';
    el.style.visibility = 'hidden';

    // 挂到 body 上：page5 带了 transform，挂它里面 position:fixed 会变成相对它定位
    document.body.appendChild(el);
    life.push(el);

    // 先量出真实宽度再定坐标，长句子贴到右/下边缘时不会被切掉
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const hw = Math.min(el.offsetWidth, vw * 0.92) / 2 + 10;
    const hh = el.offsetHeight / 2 + 10;
    // 上边多留 40px：整段动画是往上飘的，贴顶放会飘出屏幕
    const cx = Math.min(Math.max(x + dx, hw), Math.max(hw, vw - hw));
    const cy = Math.min(Math.max(y + dy, hh + 40), Math.max(hh + 40, vh - hh));
    el.style.left = cx.toFixed(1) + 'px';
    el.style.top = cy.toFixed(1) + 'px';
    el.style.visibility = '';

    el.addEventListener('animationend', () => {
      const i = life.indexOf(el);
      if (i > -1) life.splice(i, 1);
      el.remove();
    });

    // 到量了：最早那句先散掉
    if (life.length > MAX) {
      const old = life.shift();
      if (old) old.remove();
    }
  }

  /* =========================================================
     二、结束页：白纸上落字，留下不走
     ========================================================= */

  const END_LINES = [
    '这页没有交互啦ლ(′◉❥◉｀ლ)',
    '真的没有',
    '要交互你自己做',
    '别玩我了',
    '有时间点我不如去玩原神(๑′ᴗ‵๑)Ｉ Lᵒᵛᵉᵧₒᵤ❤',
    '啦啦啦啦啦啦'
  ];

  const END_BIG = '真的没有啦啊啊啊啊啊啊';
  const WIPE_DELAY = 5000;     // 第 10 下之后多久清场

  const endLife = [];          // 这一批落在白纸上的字
  let clickN = 0;              // 已点几下（清场后归零）
  let wipeTimer = 0;

  /** 字太大就把字号缩到装得下，避免长句顶出屏幕 */
  function fitWidth(el, maxW) {
    let fs = parseFloat(el.style.fontSize);
    for (let i = 0; i < 3 && fs > 10 && el.offsetWidth > maxW; i++) {
      fs = fs * (maxW / el.offsetWidth) * 0.98;
      el.style.fontSize = fs.toFixed(1) + 'px';
    }
  }

  function dropOut(el) {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 460);
  }

  /** 清场：5 秒到点、或者离开结束页 */
  function wipeEnd() {
    if (wipeTimer) {
      clearTimeout(wipeTimer);
      wipeTimer = 0;
    }
    clickN = 0;
    endLife.splice(0, endLife.length).forEach(dropOut);
  }

  /** 立刻收干净（不留淡出，用于换页） */
  function clearEndNow() {
    if (wipeTimer) {
      clearTimeout(wipeTimer);
      wipeTimer = 0;
    }
    clickN = 0;
    while (endLife.length) endLife.pop().remove();
  }

  function spawnEnd(x, y) {
    const el = document.createElement('span');
    el.className = 'end-word';
    el.textContent = pick(END_LINES);

    // 白纸黑字：只让大小和角度随机，颜色一律纯黑（红字是第十下那句专属）
    el.style.setProperty('--rot', rand(-8, 8).toFixed(2) + 'deg');

    // 大小随机：窄屏给一档更小的区间，免得一句就占满整屏
    const narrow = window.innerWidth < 700;
    el.style.fontSize = (narrow ? rand(12, 26) : rand(14, 48)).toFixed(1) + 'px';
    el.style.visibility = 'hidden';

    document.body.appendChild(el);
    endLife.push(el);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    fitWidth(el, vw * 0.88);

    const hw = el.offsetWidth / 2 + 8;
    const hh = el.offsetHeight / 2 + 8;
    const cx = Math.min(Math.max(x, hw), Math.max(hw, vw - hw));
    const cy = Math.min(Math.max(y, hh), Math.max(hh, vh - hh));
    el.style.left = cx.toFixed(1) + 'px';
    el.style.top = cy.toFixed(1) + 'px';
    el.style.visibility = '';
  }

  function spawnEndBig() {
    const el = document.createElement('span');
    el.className = 'end-word end-word--big';
    el.textContent = END_BIG;
    el.style.setProperty('--rot', rand(-3.2, -1.4).toFixed(2) + 'deg');
    el.style.left = '50vw';
    el.style.top = '50vh';
    el.style.visibility = 'hidden';

    document.body.appendChild(el);
    endLife.push(el);

    const vw = window.innerWidth;
    fitWidth(el, vw * 0.88);
    el.style.visibility = '';
  }

  function onEndClick(x, y) {
    clickN += 1;
    spawnEnd(x, y);

    if (clickN % 10 === 0) {
      spawnEndBig();
      // 已经排着一次清场了就不再叠计时器，否则会提前把后一批也清掉
      if (!wipeTimer) wipeTimer = setTimeout(wipeEnd, WIPE_DELAY);
    }
  }

  /* =========================================================
     三、事件
     ========================================================= */

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;   // 只认左键 / 触摸 / 笔尖
    if (e.target.closest && e.target.closest('#musicBtn, #endContact, #endResume')) return;

    // 用 __page 而不是 body 的 class：进结束页时 on-interest 还挂着（兴趣页留在原位被盖住）
    if (window.__page === 'end') {
      onEndClick(e.clientX, e.clientY);
      return;
    }

    if (window.__page === 'interest') spawn(e.clientX, e.clientY);
  }, { passive: true });

  // 换页时把还没散完的字一并收走
  new MutationObserver(() => {
    const cls = document.body.classList;
    if (!cls.contains('on-interest') && life.length) clear();
    if (!cls.contains('on-end') && endLife.length) clearEndNow();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  window.__clickWords = {
    lines: LINES,
    clear,
    count: () => life.length,
    end: {
      lines: END_LINES,
      big: END_BIG,
      count: () => endLife.length,
      clicks: () => clickN,
      wipe: wipeEnd
    }
  };
})();
