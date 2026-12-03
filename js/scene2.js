/* ===========================================================
   第二页：海 · 抽帧动画 + 切页与音频交叉淡变
   - 第一页：滚动（滚轮 / 触摸上滑 / ↓）进入第二页
   - 第二页：向上滚 / 下滑 / ↑ 返回第一页；继续向下滚 / 上滑 / ↓ 打开万花筒（第三页待接）
   - 两页音频交叉淡变：祭典 BGM ↔ 海浪声
   =========================================================== */

(() => {
  'use strict';

  const body = document.body;
  const page2 = document.getElementById('page2');
  const page3 = document.getElementById('page3');
  const page4 = document.getElementById('page4');
  const page5 = document.getElementById('page5');
  const page6 = document.getElementById('page6');
  const intVideo = document.getElementById('intVideo');
  const intLove = document.getElementById('intLove');
  const endBackHint = document.getElementById('endBackHint');
  const kaleidoBackHint = document.getElementById('kaleidoBackHint');
  const bizHint = document.getElementById('bizHint');
  const bizBackHint = document.getElementById('bizBackHint');
  const frames = Array.from(document.querySelectorAll('#seaFrames img'));
  const waves = document.getElementById('waves');
  const bgm = document.getElementById('bgm');
  const seaHint = document.getElementById('seaHint');
  const kaleidoHint = document.getElementById('kaleidoHint');
  const festivalHint = document.getElementById('scrollHint');

  const BGM_VOL = 0.8;         // 第一页祭典 BGM（与 fireworks.js 的淡入目标一致）
  const WAVES_VOL = 0.55;      // 海浪声（文件本身 -16.9 LUFS，比 BGM 响，压低一点）
  const FRAME_HOLD = 2600;     // 每帧停留（含 1.45s 溶接）→ 7 帧约 18 秒一轮

  /* ---------------------------------------------------------
     1. 抽帧动画：逐帧溶接 + 每帧缓慢推近
     --------------------------------------------------------- */
  let frameIndex = 0;
  let frameTimer = 0;

  function stepFrame() {
    frames[frameIndex].classList.remove('is-on');
    frameIndex = (frameIndex + 1) % frames.length;
    frames[frameIndex].classList.add('is-on');
  }

  function startFrames() {
    if (frameTimer) return;
    frameTimer = setInterval(stepFrame, FRAME_HOLD);
  }

  function stopFrames() {
    clearInterval(frameTimer);
    frameTimer = 0;
  }

  // 空闲时预载，避免第一次进第二页看到空白
  const preloadFrames = () => frames.forEach((img) => { new Image().src = img.src; });
  if ('requestIdleCallback' in window) {
    requestIdleCallback(preloadFrames, { timeout: 3000 });
  } else {
    setTimeout(preloadFrames, 2600);
  }

  /* ---------------------------------------------------------
     2. 音频：音量渐变（含自动播放被拦时的点击兜底）
     --------------------------------------------------------- */
  const fadeRaf = new WeakMap();

  function fadeTo(el, target, ms = 1200) {
    if (!el) return;
    const prev = fadeRaf.get(el);
    if (prev) cancelAnimationFrame(prev);

    const from = el.volume;
    const t0 = performance.now();

    const tick = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) fadeRaf.set(el, requestAnimationFrame(tick));
    };
    fadeRaf.set(el, requestAnimationFrame(tick));
  }

  function playFaded(el, target, ms) {
    if (!el) return;
    const started = el.play();
    if (started && typeof started.then === 'function') {
      started
        .then(() => fadeTo(el, target, ms))
        .catch(() => {
          // 浏览器拦下自动播放：等用户下一次点击再补上
          const retry = () => {
            el.play().then(() => fadeTo(el, target, ms)).catch(() => {});
            document.removeEventListener('pointerdown', retry);
          };
          document.addEventListener('pointerdown', retry, { once: true });
        });
    } else {
      fadeTo(el, target, ms);
    }
  }

  /* ---------------------------------------------------------
     3. 切页
     --------------------------------------------------------- */
  let page = 'festival';
  let lock = false;
  let lockTimer = 0;

  /* 统一冷却：任何一次切页后 1s 内不再响应下一次滚动。
     冷却期内如果还在继续滚，计时器会不断重置——
     必须停手约 1s，才允许触发下一次切页，防止一滚到底。 */
  function lockPages(ms = 1000) {
    lock = true;
    clearTimeout(lockTimer);
    lockTimer = setTimeout(() => { lock = false; }, ms);
  }

  function flash(el) {
    if (!el) return;
    el.classList.add('is-active');
    setTimeout(() => el.classList.remove('is-active'), 620);
  }

  function goSea() {
    if (page === 'sea') return;
    page = 'sea';
    window.__page = page;
    body.classList.add('on-sea');
    page2.setAttribute('aria-hidden', 'false');

    startFrames();
    flash(festivalHint);

    if (window.PageMusic) window.PageMusic.enter(null);
    waves.volume = 0;
    playFaded(waves, WAVES_VOL, 1500);
    fadeTo(bgm, 0.04, 1100);          // 祭典 BGM 退到几乎听不见
  }

  function goFestival() {
    if (page === 'festival') return;
    page = 'festival';
    window.__page = page;
    body.classList.remove('on-sea');
    page2.setAttribute('aria-hidden', 'true');

    stopFrames();
    flash(seaHint);

    if (window.PageMusic) window.PageMusic.enter(null);
    fadeTo(waves, 0, 900);
    setTimeout(() => { if (page === 'festival') waves.pause(); }, 950);

    if (bgm) {
      if (bgm.paused) {
        bgm.volume = 0;
        playFaded(bgm, BGM_VOL, 1300);
      } else {
        fadeTo(bgm, BGM_VOL, 1300);
      }
    }
  }

  window.__page = page;
  window.goToNextPage = goSea;
  window.goToPrevPage = goFestival;

  /* ---------------------------------------------------------
     3.5 第三页：万花筒（纯白底 + 心形围边）
        海滩继续下滚进入，向上滚返回海滩
     --------------------------------------------------------- */
  function goKaleido() {
    if (page !== 'sea' || lock) return;
    lockPages(1000);

    page = 'kaleido';
    window.__page = page;
    body.classList.add('on-kaleido');
    page2.setAttribute('aria-hidden', 'true');
    page3.setAttribute('aria-hidden', 'false');

    stopFrames();                     // 海滩抽帧在身后暂停，回来再续
    flash(kaleidoHint);
    fadeTo(waves, 0, 1000);           // 海浪声淡出

    // 万花筒：欢快版 BGM；祭典 BGM 彻底退场（否则会以 0.04 一直垫在下面）
    if (window.PageMusic) window.PageMusic.enter('kaleido');
    fadeTo(bgm, 0, 600);
    setTimeout(() => {
      if (page === 'kaleido' || page === 'biz') bgm.pause();
    }, 680);
  }

  function backToSea() {
    if (page !== 'kaleido' || lock) return;
    lockPages(1000);

    page = 'sea';
    window.__page = page;
    body.classList.remove('on-kaleido');
    page3.setAttribute('aria-hidden', 'true');
    page2.setAttribute('aria-hidden', 'false');

    startFrames();
    flash(kaleidoBackHint);
    fadeTo(waves, WAVES_VOL, 1000);

    // 离开万花筒：合成 BGM 退场，祭典 BGM 回到海边的"远处"音量
    if (window.PageMusic) window.PageMusic.enter(null);
    if (bgm) {
      if (bgm.paused) {
        bgm.volume = 0;
        playFaded(bgm, 0.04, 1200);
      } else {
        fadeTo(bgm, 0.04, 1200);
      }
    }
  }

  function openKaleidoscope() {
    if (page !== 'sea' || lock) return;
    document.dispatchEvent(new CustomEvent('page:kaleidoscope'));
    goKaleido();
  }

  /* ---------------------------------------------------------
     3.6 第四页：商业经历
        万花筒继续下滚进入，向上滚回到万花筒
     --------------------------------------------------------- */
  function goBiz() {
    if (page !== 'kaleido' || lock) return;
    lockPages(1000);

    page = 'biz';
    window.__page = page;
    body.classList.add('on-biz');
    page3.setAttribute('aria-hidden', 'true');
    page4.setAttribute('aria-hidden', 'false');
    page4.scrollTop = 0;

    flash(bizHint);
    if (window.PageMusic) window.PageMusic.enter('biz');
    setTimeout(syncInterestHint, 80);
  }

  function backToKaleido() {
    if (page !== 'biz' || lock) return;
    lockPages(1000);

    page = 'kaleido';
    window.__page = page;
    body.classList.remove('on-biz');
    page4.classList.remove('is-clicking');
    page4.setAttribute('aria-hidden', 'true');
    page3.setAttribute('aria-hidden', 'false');

    flash(bizBackHint);
    if (window.PageMusic) window.PageMusic.enter('kaleido');
  }

  /* ---------------------------------------------------------
     3.7 第五页：我的兴趣
        商业页滚到底继续下滚进入，向上滚回到商业页。
        音乐切换：这一页有自己的抒情曲（lyric），进出都交叉淡变。
     --------------------------------------------------------- */
  const interestBackHint = document.getElementById('interestBackHint');
  let intPauseTimer = 0;

  /** 商业页滚到底才把「我的兴趣」提示浮出来 */
  function syncInterestHint() {
    if (!page4) return;
    const atBottom = page4.scrollTop + page4.clientHeight >= page4.scrollHeight - 40;
    page4.classList.toggle('int-hint-on', atBottom && page === 'biz');
  }

  function atBizBottom() {
    return page4.scrollTop + page4.clientHeight >= page4.scrollHeight - 8;
  }

  page4.addEventListener('scroll', syncInterestHint, { passive: true });

  function goInterest() {
    if (page !== 'biz' || lock) return;
    lockPages(1150);

    page = 'interest';
    window.__page = page;
    body.classList.add('on-interest');         // on-biz 保留：商业页要就地缩小退场
    page4.setAttribute('aria-hidden', 'true');
    page5.setAttribute('aria-hidden', 'false');

    page4.classList.remove('int-hint-on');
    page5.classList.remove('is-clicking');

    // 药片不属于这一页：直接收走（on-biz 还在，MutationObserver 不会替我们清）
    if (window.__pills && window.__pills.list.length) window.__pills.reset();

    // 影像开始循环：muted + playsinline，允许静音自动播放
    if (intVideo) {
      const started = intVideo.play();
      if (started && typeof started.catch === 'function') started.catch(() => {});
    }

    // 换成这一页自己的抒情曲：商务曲慢速淡出，钢琴慢速淡入（1.9s）
    if (window.PageMusic) window.PageMusic.enter('lyric');
  }

  function backToBiz() {
    if (page !== 'interest' || lock) return;
    lockPages(1000);

    page = 'biz';
    window.__page = page;
    body.classList.remove('on-interest');
    page5.setAttribute('aria-hidden', 'true');
    page4.setAttribute('aria-hidden', 'false');

    page5.classList.remove('is-clicking');
    if (intLove) intLove.classList.remove('is-on');   // 下次进来回到倾斜的原样

    flash(interestBackHint);

    // 退回商业页，商务曲再淡回来
    if (window.PageMusic) window.PageMusic.enter('biz');

    // 等退场动画走完再停影像，否则淡出过程中背景是静止的
    clearTimeout(intPauseTimer);
    intPauseTimer = setTimeout(() => {
      if (page !== 'interest' && intVideo) intVideo.pause();
    }, 1200);

    setTimeout(syncInterestHint, 60);
  }

  /* ---------------------------------------------------------
     3.8 第六页：结束页
        兴趣页继续下滚进入，向上滚回到兴趣页。
        on-interest 不摘：兴趣页留在原位，被白页整张盖住，
        退回去时不用重放一遍入场动画。
     --------------------------------------------------------- */
  function goEnd() {
    if (page !== 'interest' || lock) return;
    lockPages(1200);

    page = 'end';
    window.__page = page;
    body.classList.add('on-end');
    page6.setAttribute('aria-hidden', 'false');
    page5.setAttribute('aria-hidden', 'true');   // 被白页整张盖住，焦点/朗读都不该再落到它上面

    // 白页上不该再落字：把还没散完的句子收走
    if (window.__clickWords) window.__clickWords.clear();
    page5.classList.remove('is-clicking');

    flash(endBackHint);
    // 音乐不切：钢琴一路放到这里，情绪不断
  }

  function backToInterest() {
    if (page !== 'end' || lock) return;
    lockPages(1100);

    page = 'interest';
    window.__page = page;
    body.classList.remove('on-end');
    page6.setAttribute('aria-hidden', 'true');
    page5.setAttribute('aria-hidden', 'false');

    flash(endBackHint);
  }

  /* 右下角那行「点击进入我的联系方式页面」：暂时落回海滩，
     等于把整段故事从头再放一遍。所有页面的状态一次收干净。 */
  function goSeaFromEnd() {
    if (page !== 'end' || lock) return;
    lockPages(1300);

    page = 'sea';
    window.__page = page;
    body.classList.remove('on-end', 'on-interest', 'on-biz', 'on-kaleido');
    body.classList.add('on-sea');

    page6.setAttribute('aria-hidden', 'true');
    page5.setAttribute('aria-hidden', 'true');
    page4.setAttribute('aria-hidden', 'true');
    page4.scrollTop = 0;
    page3.setAttribute('aria-hidden', 'true');
    page2.setAttribute('aria-hidden', 'false');

    // 白页上的字、商业页的药片都不该跟着回海边
    if (window.__clickWords) window.__clickWords.clear();
    if (window.__pills && window.__pills.list.length) window.__pills.reset();
    if (intVideo) setTimeout(() => { if (page !== 'interest') intVideo.pause(); }, 1200);

    startFrames();
    flash(seaHint);

    // 声音回到海边：合成曲退场，海浪回来，祭典 BGM 只留一丝远景
    if (window.PageMusic) window.PageMusic.enter(null);
    waves.volume = 0;
    playFaded(waves, WAVES_VOL, 1500);
    if (bgm) {
      if (bgm.paused) {
        bgm.volume = 0;
        playFaded(bgm, 0.04, 1200);
      } else {
        fadeTo(bgm, 0.04, 1200);
      }
    }
  }

  const endLink = document.getElementById('endContact');
  if (endLink) {
    endLink.addEventListener('click', (e) => {
      e.preventDefault();
      goSeaFromEnd();
    });
  }

  /* 「点击获得我的书面简历」：先弹系统的保存位置选择，选好再写文件；
     浏览器不支持（Firefox / Safari）或本地 file:// 打开时，退回普通下载。 */
  const RESUME_URL = 'assets/docs/resume.pdf';
  const RESUME_NAME = '宋梓豪-简历.pdf';

  function toast(msg) {
    let el = document.getElementById('endToast');
    if (!el) {
      el = document.createElement('p');
      el.id = 'endToast';
      el.className = 'end-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    void el.offsetWidth;                 // 连点两次也能重新播一遍
    el.classList.add('is-on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('is-on'), 2200);
  }

  function plainDownload() {
    const a = document.createElement('a');
    a.href = RESUME_URL;
    a.download = RESUME_NAME;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('已开始下载，浏览器会存到默认下载文件夹');
  }

  async function saveResume() {
    if (typeof window.showSaveFilePicker !== 'function') { plainDownload(); return; }

    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: RESUME_NAME,
        types: [{ description: 'PDF 文件', accept: { 'application/pdf': ['.pdf'] } }]
      });
    } catch (err) {
      if (err && err.name === 'AbortError') return;   // 用户自己点了取消，不打扰
      plainDownload();                                 // 弹不出选择框，退回下载
      return;
    }

    let writable;
    try {
      writable = await handle.createWritable();
      const res = await fetch(RESUME_URL);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      await writable.write(await res.blob());
      await writable.close();
      toast('简历已保存到「' + (handle.name || '你选的位置') + '」');
    } catch (err) {
      try { await writable.abort(); } catch (e2) { /* 已经关了就算了 */ }
      plainDownload();
    }
  }

  const resumeBtn = document.getElementById('endResume');
  if (resumeBtn) {
    resumeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      saveResume();
    });
  }

  /* 第五页的影像习作：鼠标靠上去由 CSS :hover 展开；
     触屏 / 键盘则切换 .is-on（点一下展开，再点收起，Esc 也收起） */
  if (intLove) {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');

    intLove.addEventListener('click', (e) => {
      if (fine.matches) return;          // 鼠标端交给 hover，不叠状态
      e.preventDefault();
      intLove.classList.toggle('is-on');
    });

    intLove.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        intLove.classList.toggle('is-on');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') intLove.classList.remove('is-on');
    });
  }

  /* 商业页光标：常态是盖着盖子的药瓶（CSS 里给 .page--biz），
     按下时换成开盖的瓶子，松手立刻还原 */
  new Image().src = 'assets/cursor-pill.png';
  new Image().src = 'assets/cursor-pill-click.png';

  page4.addEventListener('pointerdown', (e) => {
    if (e.button === 0) page4.classList.add('is-clicking');
  });
  const pillUp = () => page4.classList.remove('is-clicking');
  window.addEventListener('pointerup', pillUp);
  window.addEventListener('pointercancel', pillUp);
  window.addEventListener('blur', pillUp);
  page4.addEventListener('pointerleave', pillUp);

  /* 兴趣页光标：合着的书（CSS 里给 .page--interest），
     按下的那一刻翻成打开的书页，松手立刻合上 */
  new Image().src = 'assets/cursor-book.png';
  new Image().src = 'assets/cursor-book-open.png';

  if (page5) {
    page5.addEventListener('pointerdown', (e) => {
      if (e.button === 0) page5.classList.add('is-clicking');
    });
    const bookUp = () => page5.classList.remove('is-clicking');
    window.addEventListener('pointerup', bookUp);
    window.addEventListener('pointercancel', bookUp);
    window.addEventListener('blur', bookUp);
    page5.addEventListener('pointerleave', bookUp);
  }

  window.openKaleidoscope = openKaleidoscope;
  window.goToKaleidoscope = goKaleido;
  window.backToSeaFromKaleido = backToSea;
  window.goToBiz = goBiz;
  window.backToKaleido = backToKaleido;
  window.goToInterest = goInterest;
  window.backToBizFromInterest = backToBiz;
  window.goToEnd = goEnd;
  window.backToInterestFromEnd = backToInterest;
  window.goToSeaFromEnd = goSeaFromEnd;

  /* ---------------------------------------------------------
     4. 交互：滚轮 / 触摸 / 键盘
     --------------------------------------------------------- */
  function guard(fn) {
    return () => {
      if (lock) return;
      lockPages(1000);
      fn();
    };
  }

  const next = guard(goSea);
  const prev = guard(goFestival);

  window.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) < 10) return;
    // 冷却期内还在滚 → 冷却重新计时，必须停手 1s 才能切页
    if (lock) { lockPages(1000); return; }
    if (page === 'kaleido') {
      if (e.deltaY < -10) backToSea();         // 万花筒里往上滚 → 回海滩
      else if (e.deltaY > 10) goBiz();         // 继续往下滚 → 商业经历
      return;
    }
    if (page === 'biz') {
      // 窄屏内容比一屏长时，先让页面自己滚；滚到顶再往上才切页
      if (e.deltaY < -10 && page4.scrollTop <= 2) backToKaleido();
      else if (e.deltaY > 10 && atBizBottom()) goInterest();   // 滚到底 → 我的兴趣
      return;
    }
    if (page === 'interest') {
      if (e.deltaY < -10) backToBiz();                        // 往上滚 → 回商业经历
      else if (e.deltaY > 10) goEnd();                         // 往下滚 → 结束页
      return;
    }
    if (page === 'end') {
      if (e.deltaY < -10) backToInterest();                    // 往上滚 → 回我的兴趣
      return;
    }
    if (page === 'sea') {
      if (e.deltaY > 10) openKaleidoscope();   // 继续往下滚 → 打开万花筒
      else prev();                             // 往上滚 → 回祭典
    } else if (e.deltaY > 10) {
      next();
    }
  }, { passive: true });

  // 触摸：上滑进第二页，下滑回第一页
  let touchStartY = 0;
  window.addEventListener('touchstart', (e) => {
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  window.addEventListener('touchend', (e) => {
    const endY = e.changedTouches[0] ? e.changedTouches[0].clientY : touchStartY;
    const dy = touchStartY - endY;
    if (Math.abs(dy) < 45) return;
    if (dy > 0 && page === 'festival') next();
    else if (dy > 0 && page === 'sea') openKaleidoscope();
    else if (dy > 0 && page === 'kaleido') goBiz();
    else if (dy > 0 && page === 'biz' && atBizBottom()) goInterest();
    else if (dy > 0 && page === 'interest') goEnd();
    else if (dy < 0 && page === 'sea') prev();
    else if (dy < 0 && page === 'kaleido') backToSea();
    else if (dy < 0 && page === 'biz' && page4.scrollTop <= 2) backToKaleido();
    else if (dy < 0 && page === 'interest') backToBiz();
    else if (dy < 0 && page === 'end') backToInterest();
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      if (page === 'festival') next();
      else if (page === 'sea') openKaleidoscope();
      else if (page === 'kaleido') goBiz();
      else if (page === 'biz' && atBizBottom()) goInterest();
      else if (page === 'interest') goEnd();
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      if (page === 'sea') prev();
      else if (page === 'kaleido') backToSea();
      else if (page === 'biz') backToKaleido();
      else if (page === 'interest') backToBiz();
      else if (page === 'end') backToInterest();
    }
  });

  /* ---------------------------------------------------------
     5. 光标：按下时海鸥换姿态
        默认是振翅的海鸥，按下瞬间换成展翅滑翔的那只，
        松手 220ms 后还原，手感像海鸥被惊起后重新振翅
     --------------------------------------------------------- */
  let gullTimer = 0;

  page2.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    clearTimeout(gullTimer);
    page2.classList.add('is-clicking');
  });

  const restoreGull = () => {
    clearTimeout(gullTimer);
    gullTimer = setTimeout(() => page2.classList.remove('is-clicking'), 220);

    // 抓到海货时松手 → 特殊光标立刻还原，不再等 2.8s
    if (page2.classList.contains('is-caught')) {
      clearTimeout(catchTimer);
      page2.classList.remove('is-caught');
      delete page2.dataset.catch;
    }
  };

  page2.addEventListener('pointerup', restoreGull);
  page2.addEventListener('pointercancel', restoreGull);
  page2.addEventListener('pointerleave', restoreGull);

  /* ---------------------------------------------------------
     6. 照片墙：跟随鼠标的轻微视差（给"漂浮"一点真实感）
     --------------------------------------------------------- */
  const gallery = document.getElementById('seaGallery');
  let gx = 0, gy = 0, gtx = 0, gty = 0, gRaf = 0;

  function tickParallax() {
    gx += (gtx - gx) * 0.055;
    gy += (gty - gy) * 0.055;
    gallery.style.setProperty('--px', gx.toFixed(2) + 'px');
    gallery.style.setProperty('--py', gy.toFixed(2) + 'px');
    gRaf = (Math.abs(gtx - gx) > 0.15 || Math.abs(gty - gy) > 0.15)
      ? requestAnimationFrame(tickParallax)
      : 0;
  }

  function pushParallax() {
    if (!gRaf) gRaf = requestAnimationFrame(tickParallax);
  }

  if (gallery) {
    page2.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      gtx = (e.clientX / window.innerWidth - 0.5) * 20;    // ±10px
      gty = (e.clientY / window.innerHeight - 0.5) * 14;
      pushParallax();
    }, { passive: true });

    page2.addEventListener('pointerleave', () => {
      gtx = 0; gty = 0; pushParallax();
    });
  }

  /* ---------------------------------------------------------
     7. 联系方式气泡：点贴纸在左侧弹一条，10s 自动消失
        - 多条自上而下堆叠（微信式），超出上限就把最早的一条挤掉
        - 右下角复制按钮，点了直接复制这条文字
     --------------------------------------------------------- */
  const msgStack = document.getElementById('msgStack');

  const MSG_TEXT = {
    wechat: '微信：CrazyThur4dayVme50',
    about: '中文名：宋梓豪，English name：Taki Noriya 主要从事过的职业是调酒师，摄影师，电商运营，老师。',
    mail: '1957851954@qq.com',
    tel: '18804379815',
  };

  const MSG_LIFE = 10000;                       // 单条存活 10 秒
  const MAX_MSG = () => (window.innerWidth < 640 ? 3 : 5);

  const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="9" width="11.4" height="11.4" rx="2.6"></rect>' +
    '<path d="M5.6 14.6H5.1A2.1 2.1 0 0 1 3 12.5V5.1A2.1 2.1 0 0 1 5.1 3h7.4a2.1 2.1 0 0 1 2.1 2.1v.5"></path></svg>';

  const ICON_DONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4.5 12.6 9.4 17.5 19.6 6.9"></path></svg>';

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-200px;left:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }

  async function copyText(text, btn) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (_) {
      ok = fallbackCopy(text);
    }

    btn.innerHTML = ok ? ICON_DONE : ICON_COPY;
    btn.classList.toggle('is-copied', ok);
    btn.setAttribute('aria-label', ok ? '已复制' : '复制失败，可长按选取文字');

    const card = btn.closest('.msg');
    if (card && ok) {
      card.classList.add('is-copied');
      setTimeout(() => card.classList.remove('is-copied'), 900);
    }

    clearTimeout(btn._reset);
    btn._reset = setTimeout(() => {
      btn.innerHTML = ICON_COPY;
      btn.classList.remove('is-copied');
      btn.setAttribute('aria-label', '复制这条消息');
    }, 1500);
  }

  function retireMsg(card) {
    if (!card || card.classList.contains('is-out')) return;
    clearTimeout(card._life);
    card.classList.add('is-out');
    card.classList.remove('is-in');
    setTimeout(() => card.remove(), 480);
  }

  function spawnMsg(kind) {
    const text = MSG_TEXT[kind];
    if (!text || !msgStack) return null;

    const card = document.createElement('div');
    card.className = 'msg';
    card.dataset.kind = kind;

    const p = document.createElement('p');
    p.className = 'msg-text';
    p.textContent = text;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'msg-copy';
    btn.setAttribute('aria-label', '复制这条消息');
    btn.innerHTML = ICON_COPY;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyText(text, btn);
    });

    card.append(p, btn);
    msgStack.appendChild(card);

    // 超过上限：最早的一条退场，避免把版心撑爆
    const alive = Array.from(msgStack.children).filter((c) => !c.classList.contains('is-out'));
    if (alive.length > MAX_MSG()) retireMsg(alive[0]);

    requestAnimationFrame(() => card.classList.add('is-in'));
    card._life = setTimeout(() => retireMsg(card), MSG_LIFE);
    return card;
  }

  document.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      spawnMsg(chip.dataset.kind);
    });
  });

  /* ---------------------------------------------------------
     8. 绿色气泡（自己发的消息，右下角、右对齐）
        - 在海滩页随便点一下 → 随机一句
        - 鼠标碰到照片 → 随机一句（每次进入最多弹一条，带 0.8s 冷却）
        - 同样 10s 消失；攒到第 6 条时挤掉最早那条
     --------------------------------------------------------- */
  const greenStack = document.getElementById('greenStack');

  const CLICK_LINES = [
    '好问题！(*^▽^*)',
    '准备要给我offer了吗？(*❦ω❦)',
    '喜欢你❤️',
    '有什么问题都可以联系我哦！(๑′ᴗ‵๑)Ｉ Lᵒᵛᵉᵧₒᵤ❤',
  ];

  const PHOTO_LINES = [
    '还蛮帅的吧？',
    '这么仔细看我我会害羞的(✿◡‿◡)',
    '需要拍写真记得联系我哦😍',
    '有金主爸爸妈妈赏识我一下吗？',
  ];

  const MAX_GREEN = 5;          // 第 6 条出现时挤掉最早的
  const GREEN_COOLDOWN = 800;   // 同一来源的触发间隔，防止悬停狂刷
  const greenCool = new Map();

  const lastPick = new Map();

  // 随机取一句，避开和上一条重复（四句里连续撞同一句会显得很假）
  function pickLine(list) {
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === lastPick.get(list)) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    lastPick.set(list, i);
    return list[i];
  }

  function spawnGreen(list, source) {
    if (!greenStack) return null;

    // 只有"悬停照片"需要冷却：鼠标掠过照片时别一条接一条地刷
    const now = performance.now();
    if (source === 'photo' && now - (greenCool.get(source) || -1e9) < GREEN_COOLDOWN) return null;
    if (source) greenCool.set(source, now);

    const card = document.createElement('div');
    card.className = 'msg msg--green';
    card.dataset.source = source || '';

    const p = document.createElement('p');
    p.className = 'msg-text';
    p.textContent = pickLine(list);
    card.append(p);

    greenStack.appendChild(card);

    // 第 6 条进来时，最早的一条退场
    const alive = Array.from(greenStack.children).filter((c) => !c.classList.contains('is-out'));
    if (alive.length > MAX_GREEN) retireMsg(alive[0]);

    requestAnimationFrame(() => card.classList.add('is-in'));
    card._life = setTimeout(() => retireMsg(card), MSG_LIFE);
    return card;
  }

  // 海滩页任意点击（贴纸和复制按钮都 stopPropagation 了，不会误触发）
  page2.addEventListener('click', () => spawnGreen(CLICK_LINES, 'click'));

  // 鼠标碰到照片
  document.querySelectorAll('.photo').forEach((ph) => {
    ph.addEventListener('mouseenter', () => spawnGreen(PHOTO_LINES, 'photo'));
  });

  /* ---------------------------------------------------------
     9. 抓到东西了：海滩页每点击 7 次，固定出现 2 次特殊光标
        - 每一轮（7 次点击）随机抽 2 个不重复的命中位置
        - 命中时光标随机换成"叼着海货的海鸥"（鱿鱼/海星/螃蟹），
          且这一次与上一次命中的贴图不同
        - 同时点击处浮起一行「抓到东西了」，缓缓上飘消失
        - 按住不放时最多保持 2.8s；松开鼠标立刻还原成原来的海鸥
     --------------------------------------------------------- */
  const CATCH_KINDS = ['squid', 'star', 'crab'];
  const CATCH_HOLD = 2800;          // 抓到后光标维持多久
  const CATCH_WINDOW = 7;           // 每 7 次点击为一轮
  const CATCH_PER_WINDOW = 2;       // 每轮只出现 2 次

  // 预载，避免第一次命中时光标先闪一下空白
  CATCH_KINDS.forEach((k) => { new Image().src = 'assets/cursor-gull-' + k + '.png'; });

  let catchTimer = 0;
  let clickCount = 0;
  let hitSlots = [];                // 本轮命中的点击序号（0..6 里的两个）
  let lastCatchKind = '';

  // 在 0..CATCH_WINDOW-1 里抽 CATCH_PER_WINDOW 个不重复的位置
  function drawHitSlots() {
    const pool = Array.from({ length: CATCH_WINDOW }, (_, i) => i);
    const picked = [];
    while (picked.length < CATCH_PER_WINDOW && pool.length) {
      picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return picked;
  }

  function showCatchWord(x, y) {
    const word = document.createElement('span');
    word.className = 'catch-word';
    word.textContent = '抓到东西了';
    word.style.left = x + 'px';
    word.style.top = y + 'px';
    page2.appendChild(word);
    word.addEventListener('animationend', () => word.remove());
    // 兜底：动画被系统省电策略打断时也能收掉
    setTimeout(() => word.remove(), 3200);
  }

  function catchSomething(kind, x, y) {
    page2.dataset.catch = kind;
    page2.classList.add('is-caught');
    lastCatchKind = kind;

    clearTimeout(catchTimer);
    catchTimer = setTimeout(() => {
      page2.classList.remove('is-caught');
      delete page2.dataset.catch;
    }, CATCH_HOLD);

    showCatchWord(x, y);
  }

  page2.addEventListener('click', (e) => {
    const slot = clickCount % CATCH_WINDOW;
    if (slot === 0) hitSlots = drawHitSlots();   // 新一轮：重新抽两个位置
    clickCount++;

    if (!hitSlots.includes(slot)) return;

    // 这次贴图必须与上一次不一样（三种里排除掉上一次的）
    const kinds = CATCH_KINDS.filter((k) => k !== lastCatchKind);
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    catchSomething(kind, e.clientX, e.clientY);
  });

  // 气泡随页面一起"退场"时清掉定时器，别在祭典页留着空档
  window.__msgs = { spawnMsg, spawnGreen, retireMsg, catchSomething, MSG_TEXT, PHOTO_LINES, CLICK_LINES };

  // 页面不可见时暂停逐帧动画，省电
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopFrames();
    else if (page === 'sea') startFrames();
  });
})();
