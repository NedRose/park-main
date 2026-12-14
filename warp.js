(() => {
  'use strict';

  /**
   * StarlightWarp — жёсткий кинематографичный переход:
   * 1) Разрезание экрана на квадратики и их складывание стопкой вразнобой с краёв к центру
   * 2) Жёсткий чёрно-белый гиперполёт сквозь световые лучи и проносящиеся мимо блики
   * 3) Резкая белая вспышка и выход прямо в 3D-тур Starlight Park
   */

  const warpCanvas = document.getElementById('warp-canvas');
  const wCtx = warpCanvas ? warpCanvas.getContext('2d', { alpha: true }) : null;

  const starCanvas = document.getElementById('starfield-canvas');
  const sCtx = starCanvas ? starCanvas.getContext('2d', { alpha: true }) : null;

  let soundEnabled = true;
  let isWarping = false;

  // ==================== 1. ЗВЁЗДНОЕ НЕБО НА ФОНЕ ЛЕНДИНГА ====================
  let bgStars = [];
  let starRaf = 0;
  let starRunning = false;

  function resizeStarfield() {
    if (!starCanvas || !sCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    starCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    starCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.min(150, Math.max(70, Math.round((window.innerWidth * window.innerHeight) / 14000)));
    bgStars = [];
    for (let i = 0; i < count; i++) {
      bgStars.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.8,
        warm: Math.random() < 0.35,
      });
    }
  }

  let lastStarDraw = 0;

  function renderStarfield(now) {
    if (!starRunning || !sCtx || !starCanvas) {
      starRaf = 0;
      return;
    }
    starRaf = requestAnimationFrame(renderStarfield);
    if (document.hidden || now - lastStarDraw < 32) return; // ~30fps для фонового зоряного неба (вдвічі менше CPU)
    lastStarDraw = now;

    const t = now * 0.001;
    sCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let i = 0; i < bgStars.length; i++) {
      const s = bgStars[i];
      const a = 0.2 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      sCtx.fillStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      sCtx.fillRect(s.x, s.y, s.r * 1.4, s.r * 1.4);
    }
  }

  function startStarfield() {
    if (!starCanvas || starRunning) return;
    resizeStarfield();
    starRunning = true;
    starRaf = requestAnimationFrame(renderStarfield);
  }

  function stopStarfield() {
    starRunning = false;
    if (starRaf) {
      cancelAnimationFrame(starRaf);
      starRaf = 0;
    }
  }

  window.addEventListener('resize', () => {
    if (starRunning) resizeStarfield();
  });

  // ==================== 2. САУНД-ДИЗАЙН ПЕРЕХОДА (WEB AUDIO API) ====================
  function playHyperjumpSound() {
    if (!soundEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ac = new AudioCtx();
      const now = ac.currentTime;
      const master = ac.createGain();
      master.gain.setValueAtTime(0.001, now);
      master.gain.linearRampToValueAtTime(0.25, now + 0.08);
      master.gain.setValueAtTime(0.25, now + 2.75);
      master.gain.exponentialRampToValueAtTime(0.0008, now + 4.1);
      master.connect(ac.destination);

      // 1) Чёткие щелчки складывающихся в стопку квадратиков (0.08s -> 1.05s)
      for (let i = 0; i < 14; i++) {
        const t = now + 0.08 + i * 0.068 + Math.random() * 0.015;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = 'triangle';
        const f = 220 + i * 48;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.065);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.075, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + 0.08);
      }

      // 2) Глубокий нарастающий суб-бас разгона (0.7s -> 2.48s)
      const bassFilter = ac.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(120, now + 0.5);
      bassFilter.frequency.exponentialRampToValueAtTime(900, now + 2.48);
      bassFilter.connect(master);

      [48, 72, 96].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + 0.6);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.35, now + 2.48);
        g.gain.setValueAtTime(0.001, now + 0.6);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.28 : 0.16, now + 2.45);
        g.gain.exponentialRampToValueAtTime(0.001, now + 2.75);
        osc.connect(g);
        g.connect(bassFilter);
        osc.start(now + 0.6);
        osc.stop(now + 2.8);
      });

      // 3) Жёсткий реактивный рёв светового тоннеля (1.05s -> 2.55s)
      const noiseLen = Math.floor(ac.sampleRate * 2.4);
      const noiseBuf = ac.createBuffer(1, noiseLen, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.7;
      }
      const noise = ac.createBufferSource();
      noise.buffer = noiseBuf;

      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.8, now + 1.0);
      bp.frequency.setValueAtTime(220, now + 1.0);
      bp.frequency.exponentialRampToValueAtTime(3600, now + 2.48);
      bp.frequency.exponentialRampToValueAtTime(280, now + 3.1);

      const nGain = ac.createGain();
      nGain.gain.setValueAtTime(0.0005, now + 0.95);
      nGain.gain.exponentialRampToValueAtTime(0.55, now + 2.48);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 3.15);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(master);
      noise.start(now + 0.95);
      noise.stop(now + 3.2);

      // 4) Тяжёлый бас-удар выхода на Starlight Park (2.48s)
      const boomT = now + 2.48;
      const boom = ac.createOscillator();
      const boomG = ac.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(135, boomT);
      boom.frequency.exponentialRampToValueAtTime(32, boomT + 0.78);
      boomG.gain.setValueAtTime(0.001, boomT);
      boomG.gain.linearRampToValueAtTime(0.65, boomT + 0.018);
      boomG.gain.exponentialRampToValueAtTime(0.001, boomT + 1.05);
      boom.connect(boomG);
      boomG.connect(master);
      boom.start(boomT);
      boom.stop(boomT + 1.1);

      setTimeout(() => {
        ac.close().catch(() => {});
      }, 4500);
    } catch (_) {
      // Звук необязателен
    }
  }

  // ==================== 3. СНИМОК ЖИВОГО ЭКРАНА ЛЕНДИНГА ====================
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawWrappedText(ctx, text, x, y, maxW, lineHeight, align) {
    const words = text.replace(/\s+/g, ' ').trim().split(' ');
    let line = '';
    let cy = y;
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        const drawX = align === 'center' ? x + maxW * 0.5 : x;
        ctx.fillText(line, drawX, cy);
        line = words[i];
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      const drawX = align === 'center' ? x + maxW * 0.5 : x;
      ctx.fillText(line, drawX, cy);
    }
  }

  function captureLandingSnapshot(vw, vh) {
    const off = document.createElement('canvas');
    off.width = vw;
    off.height = vh;
    const ctx = off.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, vw, vh);

    if (starCanvas && starCanvas.width > 0 && starCanvas.height > 0) {
      ctx.drawImage(starCanvas, 0, 0, vw, vh);
    }

    const landing = document.getElementById('landing');
    if (!landing) return off;

    const isVisibleRect = (r) => r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;

    const boxes = landing.querySelectorAll('.lp-launch, .lp-capture-box, .lp-pill, .lp-nav__cta');
    boxes.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!isVisibleRect(r)) return;

      ctx.save();
      ctx.fillStyle = el.classList.contains('lp-nav__cta') ? '#ffffff' : '#000000';
      ctx.fillRect(r.left, r.top, r.width, r.height);
      ctx.strokeStyle = el.classList.contains('launch-btn') || el.classList.contains('lp-launch')
        ? '#ffffff'
        : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = el.classList.contains('launch-btn') ? 2 : 1;
      ctx.strokeRect(r.left, r.top, r.width, r.height);

      if (el.classList.contains('lp-launch')) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(r.left + 14, r.top + 14, r.width - 28, r.height - 28);
      }
      ctx.restore();
    });

    const park3dCanvas = document.getElementById('park-3d-canvas');
    if (park3dCanvas && park3dCanvas.width > 0 && park3dCanvas.height > 0) {
      const r = park3dCanvas.getBoundingClientRect();
      if (isVisibleRect(r)) {
        try {
          if (window.Starlight3D && typeof window.Starlight3D.renderForSnapshot === 'function') {
            window.Starlight3D.renderForSnapshot();
          }
          ctx.drawImage(park3dCanvas, r.left, r.top, r.width, r.height);
        } catch (_) {
          // ігноруємо, якщо WebGL-буфер недоступний
        }
      }
    }

    const imgs = landing.querySelectorAll('img');
    imgs.forEach((img) => {
      if (!img.complete || !img.naturalWidth) return;
      const r = img.getBoundingClientRect();
      if (!isVisibleRect(r)) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.left, r.top, r.width, r.height);
      ctx.clip();

      const sw = img.naturalWidth;
      const sh = img.naturalHeight;
      const boxRatio = r.width / r.height;
      const imgRatio = sw / sh;
      let dw = r.width;
      let dh = r.height;
      let dx = r.left;
      let dy = r.top;
      if (imgRatio > boxRatio) {
        dh = r.height;
        dw = dh * imgRatio;
        dx = r.left + (r.width - dw) * 0.5;
      } else {
        dw = r.width;
        dh = dw / imgRatio;
        dy = r.top + (r.height - dh) * 0.5;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    });

    const textEls = landing.querySelectorAll(
      '.lp-nav__brand, .lp-nav__cta, .lp-pill, .lp-hero__title, .lp-hero__desc, .lp-eyebrow, .lp-section__title, .module-divider__title, .module-divider__sub, .lp-figure__cap, .lp-text-box__title, .swot-card__title, .lp-switch-card__title, .lp-doc-card__title, .lp-floor-card__title, .lp-info-card__t, .exp-item__title, .lp-passport__val, .lp-launch__title, .lp-launch__sub, .launch-btn'
    );
    textEls.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!isVisibleRect(r)) return;
      const st = getComputedStyle(el);
      const fontSize = parseFloat(st.fontSize) || 16;
      const fontWeight = st.fontWeight || '600';
      const fontFamily = st.fontFamily || 'system-ui, sans-serif';
      const align = st.textAlign === 'center' || el.classList.contains('launch-btn') || el.classList.contains('lp-pill')
        ? 'center'
        : 'left';

      ctx.save();
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      ctx.fillStyle = st.color || '#ffffff';
      ctx.textAlign = align;
      ctx.textBaseline = 'top';
      const lh = parseFloat(st.lineHeight) || fontSize * 1.25;
      const padL = parseFloat(st.paddingLeft) || 0;
      const padR = parseFloat(st.paddingRight) || 0;
      const padT = parseFloat(st.paddingTop) || 0;
      const rawText = el.innerText || el.textContent || '';
      const isInlineFlex =
        el.classList.contains('launch-btn') ||
        el.classList.contains('lp-nav__brand') ||
        el.classList.contains('lp-pill');
      const lines = isInlineFlex ? [rawText.replace(/\s+/g, ' ').trim()] : rawText.split('\n');
      const innerW = Math.max(20, r.width - padL - padR);
      let curY = r.top + padT + (isInlineFlex ? Math.max(0, (r.height - padT * 2 - fontSize) * 0.5) : 0);
      for (const rawLine of lines) {
        drawWrappedText(ctx, rawLine, r.left + padL, curY, innerW, lh, align);
        curY += lh;
      }
      ctx.restore();
    });

    return off;
  }

  // ==================== 4. ПЕРЕХОД: СЛОЖЕНИЕ КВАДРАТИКОВ -> ЖЁСТКИЙ Ч/Б ГИПЕРПОЛЁТ ====================
  function easeInCubic(t) {
    return t * t * t;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutQuart(t) {
    return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
  }

  function launch(options = {}) {
    if (isWarping || !warpCanvas || !wCtx) return;
    isWarping = true;

    const onSwitchToTour = typeof options.onSwitchToTour === 'function' ? options.onSwitchToTour : () => {};
    const onComplete = typeof options.onComplete === 'function' ? options.onComplete : () => {};

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const snapshot = captureLandingSnapshot(vw, vh);
    playHyperjumpSound();

    warpCanvas.width = Math.max(1, Math.round(vw * dpr));
    warpCanvas.height = Math.max(1, Math.round(vh * dpr));
    wCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    warpCanvas.classList.add('is-active');

    document.body.classList.remove('mode-landing');
    document.body.classList.add('mode-warping');
    stopStarfield();

    // 1. Делим экран на ровные квадратики (~14x8)
    const targetTile = Math.max(82, Math.min(130, Math.round(Math.min(vw, vh) / 7.2)));
    const cols = Math.max(7, Math.round(vw / targetTile));
    const rows = Math.max(5, Math.round(vh / targetTile));
    const tileW = vw / cols;
    const tileH = vh / rows;
    const cx = vw * 0.5;
    const cy = vh * 0.5;
    const maxDist = Math.hypot(cx, cy);

    const tiles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = c * tileW;
        const sy = r * tileH;
        const tx = sx + tileW * 0.5;
        const ty = sy + tileH * 0.5;
        const dist = Math.hypot(tx - cx, ty - cy);
        const normDist = dist / Math.max(1, maxDist);

        // Вразнобой, но с общим ходом с краёв к центру:
        // крайние стартуют раньше, но у каждого заметный случайный разброс по времени
        const edgePriority = 1 - normDist; // 0 у самого края, 1 в центре
        const startDelay = 0.06 + edgePriority * 0.28 + Math.random() * 0.24;
        const moveDur = 0.34 + Math.random() * 0.14;

        // В центре складываются в плотную слегка неровную стопку один на одного
        tiles.push({
          sx,
          sy,
          sw: tileW,
          sh: tileH,
          startX: tx,
          startY: ty,
          // Крошечный разброс в центре, чтобы визуально читалась толстая стопка карточек
          stackX: cx + (Math.random() - 0.5) * 14,
          stackY: cy + (Math.random() - 0.5) * 14,
          stackRot: (Math.random() - 0.5) * 0.18,
          // Небольшая дуга полёта (вразнобой), чтобы было видно каждый квадратик в движении
          arcX: (Math.random() - 0.5) * 70,
          arcY: (Math.random() - 0.5) * 70,
          dist,
          startDelay,
          moveDur,
          arriveTime: startDelay + moveDur,
          flipHorizontal: Math.random() < 0.5,
        });
      }
    }

    // 2. Чёрно-белые световые лучи (520 штук — тонкие иглы + жирные блики + быстрые искры)
    const streaks = [];
    for (let i = 0; i < 520; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.035 + Math.pow(Math.random(), 0.7) * 1.45;
      const isGlint = i < 68; // крупные слепящие белые блики, проносящиеся мимо камеры!
      streaks.push({
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad,
        z: 0.08 + Math.random() * 2.5,
        speed: isGlint ? 1.45 + Math.random() * 1.6 : 0.9 + Math.random() * 1.7,
        width: isGlint ? 3.2 + Math.random() * 6.5 : 0.7 + Math.random() * 1.8,
        brightness: isGlint ? 1 : 0.45 + Math.random() * 0.55,
        isGlint,
      });
    }

    // 3. Резкие чёрно-белые световые кольца/всполохи, пролетающие навстречу камере
    const shockSlices = [];
    for (let i = 0; i < 18; i++) {
      shockSlices.push({
        z: (i / 18) * 2.4 + 0.08,
        angle: Math.random() * Math.PI * 2,
        span: 0.45 + Math.random() * 1.6,
        thick: 1 + Math.random() * 4.5,
      });
    }

    // Тайминги (мс)
    const T_STACK_END = 1080;     // 0.00 -> 1.08s: нарезка и складывание квадратиков с краёв в стопку по центру
    const T_PUNCH_OUT = 1220;     // 1.08 -> 1.22s: резкий рывок стопки сквозь камеру в гиперпрыжок
    const T_SWITCH = 2520;        // 1.15 -> 2.52s: жёсткий чёрно-белый полёт бликами на дикой скорости
    const T_TOTAL = 3160;         // 2.52 -> 3.16s: белая вспышка и жёсткий выход на Starlight Park

    const startTime = performance.now();
    let prevTime = startTime;
    let switched = false;

    function frame(now) {
      const elapsed = now - startTime;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      const tSec = elapsed * 0.001;

      if (elapsed < T_SWITCH) {
        // Чисто чёрный космос
        wCtx.fillStyle = '#000000';
        wCtx.fillRect(0, 0, vw, vh);
      } else {
        wCtx.clearRect(0, 0, vw, vh);
      }

      // ===== ФАЗА 2: ЖЁСТКИЙ ЧЁРНО-БЕЛЫЙ ПОЛЁТ БЛИКАМИ (начинается, когда стопка прорывается в центр) =====
      if (elapsed >= 960 && elapsed < T_SWITCH) {
        const flyT = Math.max(0, Math.min(1, (elapsed - 960) / (T_SWITCH - 960)));
        // Агрессивное экспоненциальное ускорение
        const speedMul = 1.4 + Math.pow(flyT, 2.15) * 26.0;

        // Жёсткая кинематографичная тряска камеры + микрокрен на пике скорости
        const shakePow = Math.pow(flyT, 1.8);
        const shakeAmp = shakePow * 16;
        const shakeX = (Math.random() - 0.5) * shakeAmp;
        const shakeY = (Math.random() - 0.5) * shakeAmp;
        const roll = Math.sin(tSec * 22) * 0.018 * shakePow;

        wCtx.save();
        wCtx.translate(cx + shakeX, cy + shakeY);
        wCtx.rotate(roll);
        wCtx.translate(-cx, -cy);

        // Короткие чёрно-белые световые перепады (эффект проносящихся мимо прожекторов в тоннеле)
        const pulseWave = Math.max(0, Math.sin(tSec * 26) * Math.sin(tSec * 11.3));
        if (pulseWave > 0.45 && flyT > 0.25) {
          const flashBg = (pulseWave - 0.45) * 0.22 * flyT;
          wCtx.fillStyle = `rgba(255, 255, 255, ${flashBg.toFixed(3)})`;
          wCtx.fillRect(0, 0, vw, vh);
        }

        const focal = Math.min(vw, vh) * 0.52;
        const fadeIn = Math.min(1, flyT * 4.5);

        // Проносящиеся белые дуги/блики по краям тоннеля (создают бешеное ощущение скорости!)
        wCtx.save();
        wCtx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < shockSlices.length; i++) {
          const sl = shockSlices[i];
          sl.z -= dt * speedMul * 0.46;
          if (sl.z <= 0.05) {
            sl.z += 2.4;
            sl.angle = Math.random() * Math.PI * 2;
          }
          const persp = 1 / sl.z;
          const r = Math.min(vw, vh) * 0.13 * persp;
          if (r > Math.max(vw, vh) * 1.35) continue;
          const a = Math.min(0.85, (1 - sl.z / 2.5) * 0.9) * fadeIn;
          wCtx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
          wCtx.lineWidth = Math.max(1, sl.thick * persp * 0.55);
          wCtx.beginPath();
          wCtx.arc(cx, cy, r, sl.angle, sl.angle + sl.span);
          wCtx.stroke();
        }

        // 520 ч/б световых лучей и слепящих бликов, рвущихся из центра на камеру
        for (let i = 0; i < streaks.length; i++) {
          const s = streaks[i];
          const prevZ = s.z;
          s.z -= dt * s.speed * speedMul * 0.42;
          if (s.z <= 0.04) {
            s.z = 2.45 + Math.random() * 0.35;
            continue;
          }
          const x1 = cx + (s.x / s.z) * focal;
          const y1 = cy + (s.y / s.z) * focal;

          // Чем выше скорость, тем длиннее и жёстче световой след!
          const tailZ = Math.min(2.7, prevZ + 0.06 + flyT * (s.isGlint ? 0.55 : 0.36));
          const x0 = cx + (s.x / tailZ) * focal;
          const y0 = cy + (s.y / tailZ) * focal;

          if (
            (x1 < -180 && x0 < -180) ||
            (x1 > vw + 180 && x0 > vw + 180) ||
            (y1 < -180 && y0 < -180) ||
            (y1 > vh + 180 && y0 > vh + 180)
          ) {
            continue;
          }

          const depthAlpha = Math.min(1, (1 - s.z / 2.65) * 1.15);
          const alpha = depthAlpha * s.brightness * fadeIn;
          const lw = Math.max(0.8, (s.width / s.z) * (0.45 + flyT * 0.85));

          // Чистый монохром: ослепительно белый для бликов и холодный серебристо-белый для дальних лучей
          const lum = s.isGlint ? 255 : Math.round(185 + s.brightness * 70);
          wCtx.strokeStyle = `rgba(${lum}, ${lum}, ${lum}, ${alpha.toFixed(3)})`;
          wCtx.lineWidth = lw;
          wCtx.lineCap = 'round';
          wCtx.beginPath();
          wCtx.moveTo(x0, y0);
          wCtx.lineTo(x1, y1);
          wCtx.stroke();
        }

        // Слепящий белый центр тоннеля (точка входа в гиперпространство — чистый свет, без чёрной дыры!)
        const coreR = Math.min(vw, vh) * (0.04 + Math.pow(flyT, 2.2) * 0.42);
        const coreGrad = wCtx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
        coreGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * fadeIn).toFixed(3)})`);
        coreGrad.addColorStop(0.35, `rgba(235, 235, 235, ${(0.45 * fadeIn).toFixed(3)})`);
        coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        wCtx.fillStyle = coreGrad;
        wCtx.beginPath();
        wCtx.arc(cx, cy, coreR, 0, Math.PI * 2);
        wCtx.fill();

        // Резкие белые анаморфные блики-вспышки по горизонтали (киношный lens flare!)
        if (flyT > 0.3) {
          const flareA = Math.min(0.65, (flyT - 0.3) * 0.9) * (0.65 + 0.35 * Math.sin(tSec * 31));
          const flareW = vw * (0.35 + flyT * 0.75);
          const flareH = 2 + flyT * 7;
          const fg = wCtx.createLinearGradient(cx - flareW * 0.5, cy, cx + flareW * 0.5, cy);
          fg.addColorStop(0, 'rgba(255,255,255,0)');
          fg.addColorStop(0.45, `rgba(255,255,255,${flareA.toFixed(3)})`);
          fg.addColorStop(0.5, `rgba(255,255,255,${Math.min(1, flareA * 1.4).toFixed(3)})`);
          fg.addColorStop(0.55, `rgba(255,255,255,${flareA.toFixed(3)})`);
          fg.addColorStop(1, 'rgba(255,255,255,0)');
          wCtx.fillStyle = fg;
          wCtx.fillRect(cx - flareW * 0.5, cy - flareH * 0.5, flareW, flareH);
        }

        wCtx.restore();
        wCtx.restore();
      }

      // ===== ФАЗА 1 (0.00s -> 1.22s): СКЛАДЫВАНИЕ КВАДРАТИКОВ С КРАЁВ К ЦЕНТРУ ВРАЗНОБОЙ =====
      if (elapsed < T_PUNCH_OUT) {
        const p = Math.min(1, elapsed / T_STACK_END);
        // Вспышка белой сетки разреза в первые 0.18с
        const gridFlash = p < 0.18 ? Math.sin((p / 0.18) * Math.PI) : 0;

        // После 1.08s вся собранная центральная стопка резко рвётся вперёд в камеру и исчезает в белом блике!
        let punchScale = 1;
        let punchAlpha = 1;
        if (elapsed >= T_STACK_END) {
          const pt = (elapsed - T_STACK_END) / (T_PUNCH_OUT - T_STACK_END);
          punchScale = 1 + easeInCubic(pt) * 4.5;
          punchAlpha = Math.max(0, 1 - pt * 1.2);
        }

        // Рисуем в 2 прохода: сначала ещё неподвижные квадратики, затем уже летящие и уложенные в стопку (по времени прилёта!)
        // Так каждый новый прилетающий квадратик реально ложится ПОВЕРХ предыдущих в стопке!
        const movingOrStacked = [];
        for (let i = 0; i < tiles.length; i++) {
          const tile = tiles[i];
          if (p <= tile.startDelay) {
            // Ещё стоит на своём месте на экране
            wCtx.save();
            wCtx.drawImage(
              snapshot,
              tile.sx,
              tile.sy,
              tile.sw,
              tile.sh,
              tile.sx,
              tile.sy,
              tile.sw,
              tile.sh
            );
            if (gridFlash > 0.02) {
              wCtx.strokeStyle = `rgba(255, 255, 255, ${(gridFlash * 0.65).toFixed(3)})`;
              wCtx.lineWidth = 1.2;
              wCtx.strokeRect(tile.sx, tile.sy, tile.sw, tile.sh);
            }
            wCtx.restore();
          } else {
            movingOrStacked.push(tile);
          }
        }

        // Сортируем по времени прилёта, чтобы каждый следующий квадратик складывался ПОВЕРХ уже лежащих в центре!
        movingOrStacked.sort((a, b) => a.arriveTime - b.arriveTime);

        for (let i = 0; i < movingOrStacked.length; i++) {
          const tile = movingOrStacked[i];
          const localT = Math.max(0, Math.min(1, (p - tile.startDelay) / tile.moveDur));
          const e = easeInOutQuart(localT);

          // Лёгкая дуга полёта к центру (чтобы было отчётливо видно перелёт вразнобой)
          const arcFactor = Math.sin(localT * Math.PI);
          const curX = tile.startX + (tile.stackX - tile.startX) * e + tile.arcX * arcFactor;
          const curY = tile.startY + (tile.stackY - tile.startY) * e + tile.arcY * arcFactor;

          // В середине пути квадратик слегка «перелистывается» (3D-складывание карточки),
          // а в центре остаётся крупным (~0.92), складываясь в плотную стопку!
          const flipSquash = 1 - arcFactor * 0.42;
          const scaleBase = (1 - e * 0.08 + arcFactor * 0.08) * punchScale;
          const sxScale = tile.flipHorizontal ? scaleBase * flipSquash : scaleBase;
          const syScale = tile.flipHorizontal ? scaleBase : scaleBase * flipSquash;
          const rot = tile.stackRot * e + arcFactor * (tile.flipHorizontal ? 0.16 : -0.16);

          wCtx.save();
          wCtx.globalAlpha = punchAlpha;
          wCtx.translate(curX, curY);
          wCtx.rotate(rot);
          wCtx.scale(sxScale, syScale);

          // Чёткая тень под летящим квадратиком, чтобы читался объём стопки
          wCtx.fillStyle = 'rgba(0, 0, 0, 0.58)';
          wCtx.fillRect(-tile.sw * 0.5 + 6, -tile.sh * 0.5 + 8, tile.sw, tile.sh);

          wCtx.drawImage(
            snapshot,
            tile.sx,
            tile.sy,
            tile.sw,
            tile.sh,
            -tile.sw * 0.5,
            -tile.sh * 0.5,
            tile.sw,
            tile.sh
          );

          // Чёткая белая рамка каждого квадратика (в монохромной эстетике перехода)
          wCtx.strokeStyle = `rgba(255, 255, 255, ${(0.35 + arcFactor * 0.55).toFixed(3)})`;
          wCtx.lineWidth = 1.4;
          wCtx.strokeRect(-tile.sw * 0.5, -tile.sh * 0.5, tile.sw, tile.sh);

          wCtx.restore();
        }
      }

      // ===== ФАЗА 3 (2.28s -> 3.16s): ЖЁСТКАЯ БЕЛАЯ ВСПЫШКА И ВЫХОД В STARLIGHT PARK =====
      if (elapsed >= 2280) {
        if (!switched && elapsed >= T_SWITCH) {
          switched = true;
          document.body.classList.add('warp-reveal');
          onSwitchToTour();
        }

        if (elapsed < T_SWITCH) {
          const ft = easeInCubic((elapsed - 2280) / (T_SWITCH - 2280));
          wCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, ft * 1.15).toFixed(3)})`;
          wCtx.fillRect(0, 0, vw, vh);
        } else {
          const outT = Math.min(1, (elapsed - T_SWITCH) / (T_TOTAL - T_SWITCH));
          const fade = 1 - easeOutCubic(outT);

          wCtx.fillStyle = `rgba(255, 255, 255, ${fade.toFixed(3)})`;
          wCtx.fillRect(0, 0, vw, vh);

          // Чёткая белая ударная волна при выходе на парк
          const shockR = easeOutCubic(outT) * Math.max(vw, vh) * 0.95;
          wCtx.save();
          wCtx.strokeStyle = `rgba(255, 255, 255, ${(fade * 0.85).toFixed(3)})`;
          wCtx.lineWidth = Math.max(1, (1 - outT) * 16);
          wCtx.beginPath();
          wCtx.arc(cx, cy, shockR, 0, Math.PI * 2);
          wCtx.stroke();
          wCtx.restore();
        }
      }

      if (elapsed < T_TOTAL) {
        requestAnimationFrame(frame);
      } else {
        wCtx.clearRect(0, 0, vw, vh);
        warpCanvas.classList.remove('is-active');
        document.body.classList.remove('mode-warping', 'warp-reveal');
        document.body.classList.add('mode-tour');
        isWarping = false;
        onComplete();
      }
    }

    requestAnimationFrame(frame);
  }

  window.StarlightWarp = {
    launch,
    startStarfield,
    stopStarfield,
    isSoundEnabled: () => soundEnabled,
    setSoundEnabled: (v) => {
      soundEnabled = Boolean(v);
    },
    toggleSound: () => {
      soundEnabled = !soundEnabled;
      return soundEnabled;
    },
  };
})();
