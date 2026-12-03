/* ===========================================================
   万花筒页 · 屏幕正中心的 3D 红心
   - FBX 素材已用 Blender 转成 assets/models/heart.glb（贴图内嵌）
   - 尺寸约为鼠标光标的两倍（112px → 约 224px 的画布）
   - 常态：绕竖轴缓慢自转
   - 鼠标悬停：自转缓缓停下，改为上下缓慢翕动；移开恢复
   =========================================================== */

(() => {
  'use strict';

  const canvas = document.getElementById('heart3d');
  const page3 = document.getElementById('page3');
  if (!canvas || !page3 || typeof THREE === 'undefined') return;

  /* ---------- 基础场景 ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.4, 8);
  camera.lookAt(0, 0, 0);

  // 柔和的三点打光：让红心的贴图不发闷
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9c4, 0.95));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(2.5, 3, 4);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xffb49a, 0.55);
  fillLight.position.set(-3, -1.5, 2.5);
  scene.add(fillLight);

  /* spin 组负责自转，bob 组负责上下翕动，互不打架 */
  const bob = new THREE.Group();     // 上下浮动
  const spin = new THREE.Group();    // 自转
  spin.rotation.y = -0.45;           // 初看时略微侧向，3D 感更明显
  bob.add(spin);
  scene.add(bob);

  /* ---------- 加载模型并归一化 ---------- */
  let ready = false;

  function mountModel(gltf) {
    const obj = gltf.scene;

    // 第一步：把模型自身包围盒居中、缩到单位大小
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const s1 = 1 / Math.max(size.x, size.y, size.z);
    obj.scale.setScalar(s1);
    obj.position.set(-center.x * s1, -center.y * s1, -center.z * s1);

    // 第二步：素材导出后本身就是正面朝 +Z（心形面正对屏幕），不需要再翻
    const stand = new THREE.Group();
    stand.add(obj);

    // 整体缩放到目标尺寸，并让重心落在原点
    const standBox = new THREE.Box3().setFromObject(stand);
    const standSize = standBox.getSize(new THREE.Vector3());
    const standCenter = standBox.getCenter(new THREE.Vector3());
    const s2 = 4.4 / Math.max(standSize.x, standSize.y, standSize.z);
    stand.scale.setScalar(s2);
    stand.position.set(-standCenter.x * s2, -standCenter.y * s2, -standCenter.z * s2);

    spin.add(stand);
    ready = true;
    window.__h3d = { scene, camera, spin, bob, stand, renderer };
  }

  // 优先用内嵌的 base64 模型（file:// 下 fetch 会被 CORS 拦，内嵌则双击打开也能用）
  if (window.HEART_GLB_B64) {
    const bin = atob(window.HEART_GLB_B64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, '', mountModel, (err) => {
      console.warn('[heart3d] 内嵌模型解析失败：', err);
    });
  } else {
    new THREE.GLTFLoader().load('assets/models/heart.glb', mountModel, undefined, (err) => {
      console.warn('[heart3d] 模型加载失败：', err);
    });
  }

  /* ---------- 交互：悬停暂停自转 + 上下翕动 ---------- */
  let hovered = false;
  let spinSpeed = 1;        // 当前自转速度系数（0~1，缓动）
  let bobAmp = 0;           // 当前翕动幅度系数（0~1，缓动）

  function setHovered(v) {
    if (hovered !== v) {
      hovered = v;
      wake();
    }
  }

  // 心形大致是个圆盘：指针落在画布中心 42% 半径内就算"在上面"
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    setHovered(Math.hypot(dx, dy) < r.width * 0.42);
  }, { passive: true });

  canvas.addEventListener('pointerleave', () => setHovered(false), { passive: true });

  /* ---------- 主循环 ---------- */
  let raf = 0;
  let clock = 0;

  function wake() {
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    const dt = Math.min((now - clock) / 1000, 0.05);
    clock = now;

    // 不在万花筒页（或已翻到商业经历页）时省电：跳过渲染，等回页再继续
    if (!document.body.classList.contains('on-kaleido') || document.body.classList.contains('on-biz')) {
      raf = 0;
      return;
    }

    if (ready) {
      // 自转速度与翕动幅度都缓动过渡，停下/启动不会突兀
      spinSpeed += ((hovered ? 0 : 1) - spinSpeed) * Math.min(1, dt * 4);
      bobAmp += ((hovered ? 1 : 0) - bobAmp) * Math.min(1, dt * 4);

      spin.rotation.y += 0.42 * spinSpeed * dt;          // 约 15 秒一圈
      bob.position.y = Math.sin(now / 1000 * 2.4) * 0.16 * bobAmp;  // 约 2.6 秒一个来回
    }

    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  /* ---------- 尺寸自适应 ---------- */
  function fit() {
    const w = canvas.clientWidth || 224;
    const h = canvas.clientHeight || 224;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  fit();
  window.addEventListener('resize', fit);

  // 进入万花筒页时启动循环，回海滩时自然挂起
  new MutationObserver(() => wake())
    .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  wake();
})();
