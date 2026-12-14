(() => {
  'use strict';

  /**
   * 21 обрана сцена парку (за точними номерами кадрів).
   * Один прокрут коліщатка / свайп / стрілка у режимі 3D-туру — прискорений плавний переліт до наступної сцени.
   */
  const SCENES = [
    0, 93, 139, 201, 272, 310, 351, 429, 475, 678,
    757, 844, 900, 1103, 1159, 1179, 1185, 1446, 1471, 1488, 1749,
  ];

  // Сцени з кристально чіткими покращеними рендерами (0000 чіткий в оригіналі)
  const ENHANCED_SCENES = new Set([
    93, 139, 201, 272, 310, 351, 429, 475, 678,
    757, 844, 900, 1103, 1159, 1179, 1185, 1446, 1471, 1488, 1749,
  ]);

  const CONFIG = {
    totalFrames: 1750,
    minFlightMs: 420,
    maxFlightMs: 1850,
    flightBaseMs: 320,
    flightSqrtFactor: 90,
    heroFadeInMs: 220,
    heroFadeOutMs: 180,
    wheelThreshold: 10,
    wheelCooldownMs: 360,
    maxConcurrentFetchesTour: 8,
    maxConcurrentFetchesIdle: 2,
    desktopCacheLimit: 180,
    mobileCacheLimit: 90,
    maxDpr: 1.75,
  };

  const stageEl = document.getElementById('stage');
  const canvas = document.getElementById('park-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const heroTitleEl = document.getElementById('hero-title');
  const dotsContainer = document.getElementById('scene-dots');
  const progressFill = document.getElementById('progress-fill');
  const hudEl = document.getElementById('hud');

  const btnLaunch = document.getElementById('btn-launch');
  const btnLaunchTop = document.getElementById('btn-launch-top');
  const btnBackLanding = document.getElementById('btn-back-landing');
  const btnSoundLp = document.getElementById('btn-sound-lp');
  const btnSoundTour = document.getElementById('btn-sound-tour');
  const btnToggleCards = document.getElementById('btn-toggle-cards');

  // Велика біла назва зони зверху + скляна картка сцени (Apple Liquid Glass)
  const zoneBannerEl = document.getElementById('zone-banner');
  const zoneBannerTitleEl = document.getElementById('zone-banner-title');
  const sceneCardEl = document.getElementById('scene-card');
  const cardIndexEl = document.getElementById('card-index');
  const cardCategoryEl = document.getElementById('card-category');
  const cardTitleEl = document.getElementById('card-title');
  const cardTextEl = document.getElementById('card-text');
  const cardTagsEl = document.getElementById('card-tags');

  const SCENE_META = Array.isArray(window.STARLIGHT_SCENES) ? window.STARLIGHT_SCENES : [];
  let cardsEnabled = true;
  let cardRevealTimer = 0;

  // Режим страницы: 'landing' | 'warping' | 'tour'
  let appMode = 'landing';

  const isFileProtocol = window.location.protocol === 'file:';
  const supportsBitmap = typeof window.createImageBitmap === 'function' && !isFileProtocol;

  function chooseQualityTier() {
    const narrow = window.innerWidth <= 900;
    const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
    const saveData = Boolean(navigator.connection && navigator.connection.saveData);
    return narrow || lowMem || saveData ? 'sd' : 'hd';
  }

  const tier = chooseQualityTier();
  const cacheLimit = tier === 'hd' ? CONFIG.desktopCacheLimit : CONFIG.mobileCacheLimit;

  function pad4(n) {
    return String(n).padStart(4, '0');
  }

  function frameUrl(index) {
    return `assets/${tier}/${pad4(index)}.webp`;
  }

  function heroSceneUrl(index) {
    const folder = tier === 'hd' ? 'scenes' : 'scenes-sd';
    return `assets/${folder}/${pad4(index)}.webp?v=19`;
  }

  // ---------- Canvas sizing (Retina + aspect-preserving cover) ----------
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
    const targetW = Math.max(1, Math.round(window.innerWidth * dpr));
    const targetH = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  function drawCover(source, alpha = 1) {
    const sw = source.width || source.naturalWidth;
    const sh = source.height || source.naturalHeight;
    if (!sw || !sh) return;

    const cw = canvas.width;
    const ch = canvas.height;
    const canvasRatio = cw / ch;
    const imgRatio = sw / sh;

    let drawW;
    let drawH;
    let dx;
    let dy;

    if (imgRatio > canvasRatio) {
      drawH = ch;
      drawW = ch * imgRatio;
      dx = (cw - drawW) * 0.5;
      dy = 0;
    } else {
      drawW = cw;
      drawH = cw / imgRatio;
      dx = 0;
      dy = (ch - drawH) * 0.5;
    }

    if (alpha < 0.999) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(source, dx, dy, drawW, drawH);
      ctx.restore();
    } else {
      ctx.drawImage(source, dx, dy, drawW, drawH);
    }
  }

  // ---------- LRU-кэш промежуточных кадров с освобождением VRAM ----------
  class FrameCache {
    constructor(limit) {
      this.limit = limit;
      this.map = new Map();
      this.activeSource = null;
    }

    has(index) {
      return this.map.has(index);
    }

    get(index) {
      const entry = this.map.get(index);
      if (!entry) return null;
      this.map.delete(index);
      this.map.set(index, entry);
      return entry;
    }

    set(index, source, isBitmap) {
      if (this.map.has(index)) {
        const old = this.map.get(index);
        this.map.delete(index);
        this._disposeEntry(old);
      }
      this.map.set(index, { source, isBitmap, pendingClose: false });
      this._evictIfNeeded();
    }

    markDrawn(entry) {
      const prev = this.activeSource;
      this.activeSource = entry;
      if (prev && prev !== entry && prev.pendingClose) {
        this._closeNow(prev);
      }
    }

    findNearest(targetIndex, maxRadius) {
      if (this.map.has(targetIndex)) {
        return { index: targetIndex, entry: this.get(targetIndex) };
      }
      for (let d = 1; d <= maxRadius; d++) {
        if (this.map.has(targetIndex + d)) {
          return { index: targetIndex + d, entry: this.get(targetIndex + d) };
        }
        if (this.map.has(targetIndex - d)) {
          return { index: targetIndex - d, entry: this.get(targetIndex - d) };
        }
      }
      return null;
    }

    _evictIfNeeded() {
      while (this.map.size > this.limit) {
        const oldestKey = this.map.keys().next().value;
        const entry = this.map.get(oldestKey);
        this.map.delete(oldestKey);
        this._disposeEntry(entry);
      }
    }

    _disposeEntry(entry) {
      if (!entry) return;
      if (entry === this.activeSource) {
        entry.pendingClose = true;
        return;
      }
      this._closeNow(entry);
    }

    _closeNow(entry) {
      if (entry.isBitmap && entry.source && typeof entry.source.close === 'function') {
        try {
          entry.source.close();
        } catch (_) {
          // уже закрыт
        }
      } else if (!entry.isBitmap && entry.source) {
        entry.source.src = '';
      }
      entry.source = null;
      entry.pendingClose = false;
    }

    get size() {
      return this.map.size;
    }
  }

  // ---------- Пакет мгновенного превью (scrub-pack.bin) ----------
  class ScrubPack {
    constructor() {
      this.ready = false;
      this.buffer = null;
      this.stride = 5;
      this.entries = new Map();
      this.keyIndices = [];
      this.decoded = new FrameCache(140);
      this.decoding = new Set();
    }

    async init(manifest) {
      if (isFileProtocol || !supportsBitmap || !manifest || !manifest.scrub) return;
      this.stride = manifest.scrub.stride || 5;
      for (const [idx, offset, length] of manifest.scrub.entries) {
        this.entries.set(idx, { offset, length });
        this.keyIndices.push(idx);
      }
      try {
        const res = await fetch(manifest.scrub.file, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.buffer = await res.arrayBuffer();
        this.ready = true;
      } catch (_) {
        // Не критично
      }
    }

    nearestKeyIndex(frameIndex) {
      if (!this.ready || this.keyIndices.length === 0) return -1;
      const approx = Math.round(frameIndex / this.stride) * this.stride;
      if (this.entries.has(approx)) return approx;
      const last = this.keyIndices[this.keyIndices.length - 1];
      if (frameIndex >= last - this.stride) return last;
      return Math.max(0, Math.min(last, approx));
    }

    getOrDecode(frameIndex, onDecoded) {
      if (!this.ready) return null;
      const keyIdx = this.nearestKeyIndex(frameIndex);
      if (keyIdx < 0) return null;

      const cached = this.decoded.get(keyIdx);
      if (cached) return { index: keyIdx, entry: cached };

      if (!this.decoding.has(keyIdx)) {
        const meta = this.entries.get(keyIdx);
        if (meta && this.buffer) {
          this.decoding.add(keyIdx);
          const slice = this.buffer.slice(meta.offset, meta.offset + meta.length);
          const blob = new Blob([slice], { type: 'image/webp' });
          createImageBitmap(blob)
            .then((bmp) => {
              this.decoded.set(keyIdx, bmp, true);
              this.decoding.delete(keyIdx);
              if (onDecoded) onDecoded(keyIdx);
            })
            .catch(() => {
              this.decoding.delete(keyIdx);
            });
        }
      }

      return this.decoded.findNearest(keyIdx, this.stride * 4);
    }
  }

  // ---------- Хранилище кадров ----------
  const pinnedFrames = new Map();
  const pinnedSet = new Set(SCENES);
  const heroCache = new Map();
  const heroLoading = new Set();
  const transitCache = new FrameCache(cacheLimit);
  const scrubPack = new ScrubPack();

  const inflight = new Map();
  let fetchQueue = [];
  let totalFrames = CONFIG.totalFrames;
  let canvasReady = false;

  // ---------- Состояние полёта ----------
  let activeSceneIdx = 0;
  let currentFrame = SCENES[0];
  let isFlying = false;
  let flightStartFrame = SCENES[0];
  let flightEndFrame = SCENES[0];
  let flightStartTime = 0;
  let flightDuration = 0;

  let landingHeroFrame = -1;
  let landingHeroAlpha = 0;
  let landingFadeStart = 0;
  let landingFadeFrom = 0;

  let takeoffHeroFrame = -1;
  let takeoffHeroAlpha = 0;
  let takeoffFadeStart = 0;
  let takeoffFadeFrom = 0;

  let lastDrawSignature = '';
  let needsRedraw = true;
  let rafId = 0;
  let hudOpen = false;

  // Точки сцен
  const dotButtons = [];
  function initDots() {
    dotsContainer.innerHTML = '';
    SCENES.forEach((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-dot' + (idx === 0 ? ' is-active' : '');
      btn.setAttribute('aria-label', `Сцена ${idx + 1}`);
      btn.addEventListener('click', () => {
        if (appMode === 'tour') flyToScene(idx);
      });
      dotsContainer.appendChild(btn);
      dotButtons.push(btn);
    });
  }

  function updateDotsUI() {
    for (let i = 0; i < dotButtons.length; i++) {
      dotButtons[i].classList.toggle('is-active', i === activeSceneIdx);
    }
    updateHeroTitle();
  }

  function hideSceneCard() {
    if (cardRevealTimer) {
      clearTimeout(cardRevealTimer);
      cardRevealTimer = 0;
    }
    if (sceneCardEl) {
      sceneCardEl.classList.remove('is-visible');
    }
    if (zoneBannerEl) {
      zoneBannerEl.classList.remove('is-visible');
    }
  }

  function showSceneCardFor(sceneIdx, delayMs = 70) {
    if (!sceneCardEl && !zoneBannerEl) return;
    hideSceneCard();

    if (!cardsEnabled || appMode !== 'tour' || isFlying) return;
    const meta = SCENE_META[sceneIdx];
    if (!meta || meta.hideCard) return;

    const reveal = () => {
      cardRevealTimer = 0;
      if (!cardsEnabled || appMode !== 'tour' || isFlying || activeSceneIdx !== sceneIdx) return;

      if (zoneBannerTitleEl) zoneBannerTitleEl.textContent = meta.title || '';
      if (zoneBannerEl) zoneBannerEl.classList.add('is-visible');

      if (sceneCardEl) {
        sceneCardEl.dataset.pos = meta.pos || 'bottom-left';
        if (cardIndexEl) {
          cardIndexEl.textContent = `${String(sceneIdx + 1).padStart(2, '0')} / ${SCENES.length}`;
        }
        if (cardCategoryEl) cardCategoryEl.textContent = meta.category || '';
        if (cardTitleEl) cardTitleEl.textContent = meta.title || '';
        if (cardTextEl) cardTextEl.textContent = meta.text || '';
        if (cardTagsEl) {
          cardTagsEl.innerHTML = '';
          const tags = Array.isArray(meta.tags) ? meta.tags : [];
          for (const t of tags) {
            const span = document.createElement('span');
            span.className = 'glass-card__tag';
            span.textContent = t;
            cardTagsEl.appendChild(span);
          }
        }
        sceneCardEl.classList.add('is-visible');
      }
    };

    if (delayMs > 0) {
      cardRevealTimer = setTimeout(reveal, delayMs);
    } else {
      reveal();
    }
  }

  function updateHeroTitle(forceVisible) {
    if (!heroTitleEl) return;
    const show =
      typeof forceVisible === 'boolean'
        ? forceVisible && cardsEnabled
        : cardsEnabled && appMode === 'tour' && activeSceneIdx === 0 && !isFlying;
    heroTitleEl.classList.toggle('is-visible', show);
    heroTitleEl.classList.toggle('is-hidden', !show);
  }

  const heroQueue = [];
  let heroActiveCount = 0;
  const MAX_HERO_CONCURRENT = 2;

  function pumpHeroQueue() {
    while (heroActiveCount < MAX_HERO_CONCURRENT && heroQueue.length > 0) {
      const frameIdx = heroQueue.shift();
      if (!ENHANCED_SCENES.has(frameIdx) || heroCache.has(frameIdx) || heroLoading.has(frameIdx)) {
        continue;
      }
      heroLoading.add(frameIdx);
      heroActiveCount++;

      const done = (source) => {
        heroLoading.delete(frameIdx);
        heroActiveCount = Math.max(0, heroActiveCount - 1);
        if (source) {
          heroCache.set(frameIdx, source);
          if (SCENES[activeSceneIdx] === frameIdx || landingHeroFrame === frameIdx) {
            needsRedraw = true;
            scheduleRender();
          }
        }
        pumpHeroQueue();
      };

      if (supportsBitmap) {
        fetch(heroSceneUrl(frameIdx), { cache: 'force-cache' })
          .then((res) => (res.ok ? res.blob() : null))
          .then((blob) => (blob ? createImageBitmap(blob) : null))
          .then((bmp) => done(bmp))
          .catch(() => done(null));
      } else {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => done(img);
        img.onerror = () => done(null);
        img.src = heroSceneUrl(frameIdx);
      }
    }
  }

  function loadHeroScene(frameIdx, highPriority = false) {
    if (!ENHANCED_SCENES.has(frameIdx) || heroCache.has(frameIdx) || heroLoading.has(frameIdx)) {
      return;
    }
    const existing = heroQueue.indexOf(frameIdx);
    if (existing >= 0) {
      if (highPriority && existing > 0) {
        heroQueue.splice(existing, 1);
        heroQueue.unshift(frameIdx);
      }
      return;
    }
    if (highPriority) {
      heroQueue.unshift(frameIdx);
    } else {
      heroQueue.push(frameIdx);
    }
    pumpHeroQueue();
  }

  function hasFrame(index) {
    return pinnedFrames.has(index) || transitCache.has(index);
  }

  function getFrameEntry(index) {
    if (pinnedFrames.has(index)) return pinnedFrames.get(index);
    return transitCache.get(index);
  }

  function loadFrame(index) {
    if (index < 0 || index >= totalFrames) return;
    if (hasFrame(index) || inflight.has(index)) return;

    const isPinned = pinnedSet.has(index);

    if (supportsBitmap) {
      const controller = new AbortController();
      inflight.set(index, { controller, isPinned });

      fetch(frameUrl(index), {
        signal: controller.signal,
        cache: 'force-cache',
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.blob();
        })
        .then((blob) => createImageBitmap(blob))
        .then((bitmap) => {
          inflight.delete(index);
          if (isPinned) {
            pinnedFrames.set(index, { source: bitmap, isBitmap: true });
          } else {
            transitCache.set(index, bitmap, true);
          }
          onFrameLoaded(index);
          pumpQueue();
        })
        .catch(() => {
          inflight.delete(index);
          pumpQueue();
        });
    } else {
      const img = new Image();
      img.decoding = 'async';
      inflight.set(index, { controller: null, isPinned, img });

      img.onload = () => {
        inflight.delete(index);
        if (isPinned) {
          pinnedFrames.set(index, { source: img, isBitmap: false });
        } else {
          transitCache.set(index, img, false);
        }
        onFrameLoaded(index);
        pumpQueue();
      };
      img.onerror = () => {
        inflight.delete(index);
        pumpQueue();
      };
      img.src = frameUrl(index);
    }
  }

  function onFrameLoaded(index) {
    const desired = Math.round(currentFrame);
    if (!canvasReady && index === desired) {
      canvasReady = true;
      canvas.classList.add('is-ready');
    }
    if (Math.abs(index - desired) <= 4) {
      needsRedraw = true;
      scheduleRender();
    }
  }

  function pumpQueue() {
    const limit =
      appMode === 'landing' ? CONFIG.maxConcurrentFetchesIdle : CONFIG.maxConcurrentFetchesTour;
    while (inflight.size < limit && fetchQueue.length > 0) {
      const idx = fetchQueue.shift();
      if (!hasFrame(idx) && !inflight.has(idx)) {
        loadFrame(idx);
      }
    }
  }

  // Префетчимо саме ті кадри, які реально покаже easeInOutCubic при 60fps (економить 50-65% трафіку без втрати плавності!)
  function queuePath(fromF, toF, targetList, seen) {
    const a = Math.max(0, Math.min(totalFrames - 1, Math.round(fromF)));
    const b = Math.max(0, Math.min(totalFrames - 1, Math.round(toF)));
    const dist = Math.abs(b - a);
    if (dist === 0) return;

    const push = (idx) => {
      if (idx < 0 || idx >= totalFrames || seen.has(idx) || hasFrame(idx)) return;
      seen.add(idx);
      targetList.push(idx);
    };

    // 1. Опорні кінцеві точки (гарантовано чіткі зліт і посадка)
    push(b);
    push(a);

    // 2. Розраховуємо точну 60fps траєкторію польоту — вантажимо тільки ті кадри, що реально потраплять на екран!
    const durMs = computeFlightDuration(a, b);
    const steps = Math.max(12, Math.ceil(durMs / 16.6));
    const dir = b >= a ? 1 : -1;

    // Перші й останні 8 кадрів поруч зі сценами — щільно по 1 (там рух повільний і видно кожен кадр)
    const edgeCount = Math.min(8, dist);
    for (let i = 1; i <= edgeCount; i++) {
      push(a + i * dir);
      push(b - i * dir);
    }

    // Усі точні проміжні кадри на кривій easeInOutCubic
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const idx = Math.round(a + (b - a) * easeInOutCubic(t));
      push(idx);
    }
  }

  function prioritizePrefetch() {
    const list = [];
    const seen = new Set();
    const push = (idx) => {
      if (idx < 0 || idx >= totalFrames || seen.has(idx) || hasFrame(idx)) return;
      seen.add(idx);
      list.push(idx);
    };

    loadHeroScene(SCENES[activeSceneIdx], true);
    if (activeSceneIdx + 1 < SCENES.length) loadHeroScene(SCENES[activeSceneIdx + 1], true);
    if (activeSceneIdx + 2 < SCENES.length) loadHeroScene(SCENES[activeSceneIdx + 2], false);
    if (activeSceneIdx - 1 >= 0) loadHeroScene(SCENES[activeSceneIdx - 1], false);

    if (isFlying) {
      if (supportsBitmap) {
        const minF = Math.min(currentFrame, flightEndFrame) - 15;
        const maxF = Math.max(currentFrame, flightEndFrame) + 15;
        for (const [idx, req] of inflight.entries()) {
          if (!req.isPinned && (idx < minF || idx > maxF)) {
            req.controller.abort();
            inflight.delete(idx);
          }
        }
      }
      queuePath(currentFrame, flightEndFrame, list, seen);
    }

    push(SCENES[activeSceneIdx]);
    if (activeSceneIdx + 1 < SCENES.length) {
      push(SCENES[activeSceneIdx + 1]);
      queuePath(SCENES[activeSceneIdx], SCENES[activeSceneIdx + 1], list, seen);
    }
    if (appMode !== 'landing' && activeSceneIdx - 1 >= 0) {
      push(SCENES[activeSceneIdx - 1]);
      queuePath(SCENES[activeSceneIdx], SCENES[activeSceneIdx - 1], list, seen);
    }

    // У режимі 3D-туру додатково прогріваємо всі 21 опорну сцену
    if (appMode !== 'landing') {
      for (const s of SCENES) {
        push(s);
      }
    }

    fetchQueue = list;
    pumpQueue();
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function computeFlightDuration(fromF, toF) {
    const dist = Math.abs(toF - fromF);
    if (dist === 0) return 0;
    const ms = CONFIG.flightBaseMs + Math.sqrt(dist) * CONFIG.flightSqrtFactor;
    return Math.round(Math.max(CONFIG.minFlightMs, Math.min(CONFIG.maxFlightMs, ms)));
  }

  function flyToScene(targetIdx) {
    const clamped = Math.max(0, Math.min(SCENES.length - 1, targetIdx));
    const destFrame = SCENES[clamped];
    const now = performance.now();

    if (clamped === activeSceneIdx && !isFlying && Math.abs(currentFrame - destFrame) < 0.5) {
      return;
    }

    // Прячем стеклянную карточку до старта полёта, чтобы не грузить GPU размытием в движении
    hideSceneCard();

    if (landingHeroFrame >= 0 && landingHeroAlpha > 0.01) {
      takeoffHeroFrame = landingHeroFrame;
      takeoffFadeFrom = landingHeroAlpha;
      takeoffHeroAlpha = landingHeroAlpha;
      takeoffFadeStart = now;
    }
    landingHeroFrame = -1;
    landingHeroAlpha = 0;

    activeSceneIdx = clamped;

    flightStartFrame = currentFrame;
    flightEndFrame = destFrame;
    flightDuration = computeFlightDuration(flightStartFrame, flightEndFrame);
    flightStartTime = now;
    isFlying = flightDuration > 0;

    updateDotsUI();
    prioritizePrefetch();
    scheduleRender();
  }

  function stepScene(delta) {
    const nextIdx = Math.max(0, Math.min(SCENES.length - 1, activeSceneIdx + delta));
    if (nextIdx !== activeSceneIdx) {
      flyToScene(nextIdx);
    }
  }

  function getBaseSource(idx) {
    const exact = getFrameEntry(idx);
    if (exact) return { kind: 'main', index: idx, entry: exact };

    const near = transitCache.findNearest(idx, 4);
    if (near) return { kind: 'main', index: near.index, entry: near.entry };

    const scrubHit = scrubPack.getOrDecode(idx, () => {
      needsRedraw = true;
      scheduleRender();
    });
    if (scrubHit) return { kind: 'scrub', index: scrubHit.index, entry: scrubHit.entry };

    const anyNear = transitCache.findNearest(idx, 45);
    if (anyNear) return { kind: 'main', index: anyNear.index, entry: anyNear.entry };

    return null;
  }

  function renderAll(frameFloat) {
    const idx = Math.max(0, Math.min(totalFrames - 1, Math.round(frameFloat)));
    const landingImg =
      landingHeroFrame >= 0 && landingHeroAlpha > 0.004
        ? heroCache.get(landingHeroFrame) || null
        : null;
    const takeoffImg =
      takeoffHeroFrame >= 0 && takeoffHeroAlpha > 0.004
        ? heroCache.get(takeoffHeroFrame) || null
        : null;

    const base = getBaseSource(idx);
    const sig =
      `${base ? base.kind + base.index : 'none'}|` +
      `L${landingImg ? landingHeroFrame : -1}:${landingHeroAlpha.toFixed(3)}|` +
      `T${takeoffImg ? takeoffHeroFrame : -1}:${takeoffHeroAlpha.toFixed(3)}`;

    if (sig === lastDrawSignature && !needsRedraw) return;
    lastDrawSignature = sig;
    needsRedraw = false;

    if (landingImg && landingHeroAlpha >= 0.996) {
      drawCover(landingImg, 1);
      if (!canvasReady) {
        canvasReady = true;
        canvas.classList.add('is-ready');
      }
      return;
    }

    if (base) {
      drawCover(base.entry.source, 1);
      if (base.kind === 'main' && !pinnedSet.has(base.index)) {
        transitCache.markDrawn(base.entry);
      } else if (base.kind === 'scrub') {
        scrubPack.decoded.markDrawn(base.entry);
      }
      if (!canvasReady) {
        canvasReady = true;
        canvas.classList.add('is-ready');
      }
    }

    if (takeoffImg && takeoffHeroAlpha > 0.004) {
      drawCover(takeoffImg, takeoffHeroAlpha);
    }
    if (landingImg && landingHeroAlpha > 0.004) {
      drawCover(landingImg, landingHeroAlpha);
    }
  }

  function updateHud() {
    if (!hudOpen || !hudEl) return;
    const idx = Math.round(currentFrame);
    const heroReady = heroCache.size;
    const onSharp = landingHeroAlpha >= 0.99 && heroCache.has(landingHeroFrame);
    hudEl.textContent =
      `Сцена:  ${activeSceneIdx + 1} / ${SCENES.length}\n` +
      `Кадр:   ${pad4(idx)} / ${totalFrames - 1}${onSharp ? ' [HD SHARP]' : ''}\n` +
      `Статус: ${isFlying ? 'політ → ' + pad4(flightEndFrame) : 'на місці'}\n` +
      `Чітких: ${heroReady} / ${ENHANCED_SCENES.size} | Кеш: ${transitCache.size}`;
  }

  function scheduleRender() {
    if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    let keepAnimating = false;

    if (takeoffHeroFrame >= 0 && takeoffHeroAlpha > 0) {
      const kt = Math.min(1, (now - takeoffFadeStart) / CONFIG.heroFadeOutMs);
      takeoffHeroAlpha = takeoffFadeFrom * (1 - easeOutCubic(kt));
      if (kt >= 1) {
        takeoffHeroAlpha = 0;
        takeoffHeroFrame = -1;
      } else {
        keepAnimating = true;
      }
    }

    if (isFlying) {
      const elapsed = now - flightStartTime;
      const t = flightDuration > 0 ? Math.min(1, elapsed / flightDuration) : 1;
      const eased = easeInOutCubic(t);
      currentFrame = flightStartFrame + (flightEndFrame - flightStartFrame) * eased;

      if (t >= 0.84 && ENHANCED_SCENES.has(flightEndFrame)) {
        landingHeroFrame = flightEndFrame;
        const preT = (t - 0.84) / 0.16;
        landingHeroAlpha = preT * 0.45;
      }

      if (t >= 1) {
        currentFrame = flightEndFrame;
        isFlying = false;
        if (ENHANCED_SCENES.has(flightEndFrame)) {
          landingHeroFrame = flightEndFrame;
          landingFadeFrom = landingHeroAlpha;
          landingFadeStart = now;
          keepAnimating = true;
        }
        updateHeroTitle();
        showSceneCardFor(activeSceneIdx, 90);
        needsRedraw = true;
        prioritizePrefetch();
      } else {
        keepAnimating = true;
      }
    } else if (landingHeroFrame >= 0 && landingHeroAlpha < 1) {
      const lt = Math.min(1, (now - landingFadeStart) / CONFIG.heroFadeInMs);
      landingHeroAlpha = landingFadeFrom + (1 - landingFadeFrom) * easeOutCubic(lt);
      if (lt >= 1) {
        landingHeroAlpha = 1;
      } else {
        keepAnimating = true;
      }
    }

    const visualProgress = currentFrame / Math.max(1, totalFrames - 1);
    progressFill.style.transform = `scaleX(${visualProgress.toFixed(5)})`;

    renderAll(currentFrame);
    updateHud();

    if (keepAnimating || needsRedraw) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  // ---------- Переключение между лендингом и 3D-туром через переход «Интерстеллар» ----------
  function resetTourToStart() {
    activeSceneIdx = 0;
    currentFrame = SCENES[0];
    isFlying = false;
    landingHeroFrame = -1;
    landingHeroAlpha = 0;
    takeoffHeroFrame = -1;
    takeoffHeroAlpha = 0;
    lastDrawSignature = '';
    needsRedraw = true;
    resizeCanvas();
    updateDotsUI();
    hideSceneCard();
    // Держим буквы разведёнными в стороны перед выходом из вспышки, чтобы они эффектно собрались!
    updateHeroTitle(false);
    renderAll(0);
    progressFill.style.transform = 'scaleX(0)';
    prioritizePrefetch();
  }

  function triggerWarpToTour() {
    if (appMode !== 'landing') return;
    appMode = 'warping';
    resetTourToStart();

    if (window.StarlightWarp && typeof window.StarlightWarp.launch === 'function') {
      window.StarlightWarp.launch({
        onSwitchToTour: () => {
          if (stageEl) stageEl.setAttribute('aria-hidden', 'false');
          resizeCanvas();
          needsRedraw = true;
          renderAll(0);
          // Как только звёздная вспышка начинает спадать, буквы STARLIGHT PARK эффектно собираются в центр!
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              updateHeroTitle(true);
            });
          });
        },
        onComplete: () => {
          appMode = 'tour';
          updateHeroTitle(true);
          scheduleRender();
        },
      });
    } else {
      // Резервный вход без canvas-перехода
      document.body.classList.remove('mode-landing');
      document.body.classList.add('mode-tour');
      if (stageEl) stageEl.setAttribute('aria-hidden', 'false');
      appMode = 'tour';
      updateHeroTitle(true);
      scheduleRender();
    }
  }

  function returnToLanding() {
    if (appMode !== 'tour') return;
    appMode = 'landing';
    hudOpen = false;
    document.body.classList.remove('mode-tour', 'hud-open');
    document.body.classList.add('mode-landing');
    if (stageEl) stageEl.setAttribute('aria-hidden', 'true');
    hideSceneCard();
    updateHeroTitle(false);
    window.scrollTo(0, 0);
    if (window.StarlightWarp) {
      window.StarlightWarp.startStarfield();
    }
  }

  function syncSoundButtons() {
    const on = window.StarlightWarp ? window.StarlightWarp.isSoundEnabled() : true;
    const icon = on ? '🔊' : '🔇';
    if (btnSoundLp) btnSoundLp.textContent = icon;
    if (btnSoundTour) btnSoundTour.textContent = icon;
  }

  function onToggleSound() {
    if (window.StarlightWarp) {
      window.StarlightWarp.toggleSound();
      syncSoundButtons();
    }
  }

  function onToggleCards() {
    cardsEnabled = !cardsEnabled;
    if (btnToggleCards) {
      btnToggleCards.classList.toggle('is-muted', !cardsEnabled);
    }
    updateHeroTitle();
    if (cardsEnabled) {
      showSceneCardFor(activeSceneIdx, 0);
    } else {
      hideSceneCard();
    }
  }

  if (btnLaunch) btnLaunch.addEventListener('click', triggerWarpToTour);
  if (btnLaunchTop) btnLaunchTop.addEventListener('click', triggerWarpToTour);
  if (btnBackLanding) btnBackLanding.addEventListener('click', returnToLanding);
  if (btnSoundLp) btnSoundLp.addEventListener('click', onToggleSound);
  if (btnSoundTour) btnSoundTour.addEventListener('click', onToggleSound);
  if (btnToggleCards) btnToggleCards.addEventListener('click', onToggleCards);

  // ---------- Повноекранний перегляд креслень, клаузур та візуалізацій (Lightbox) ----------
  const lightboxEl = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCap = document.getElementById('lightbox-cap');
  const lightboxClose = document.getElementById('lightbox-close');

  function openLightbox(src, caption) {
    if (!lightboxEl || !lightboxImg) return;
    lightboxImg.src = src;
    lightboxImg.alt = caption || '';
    if (lightboxCap) lightboxCap.textContent = caption || '';
    lightboxEl.classList.add('is-open');
    lightboxEl.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    if (!lightboxEl) return;
    lightboxEl.classList.remove('is-open');
    lightboxEl.setAttribute('aria-hidden', 'true');
  }

  document.querySelectorAll('[data-lightbox]').forEach((el) => {
    el.addEventListener('click', () => {
      openLightbox(el.getAttribute('data-lightbox'), el.getAttribute('data-caption'));
    });
  });

  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  if (lightboxEl) {
    lightboxEl.addEventListener('click', (e) => {
      if (e.target === lightboxEl) closeLightbox();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && lightboxEl && lightboxEl.classList.contains('is-open')) {
      closeLightbox();
    }
  });

  // ---------- Обработка скролла (активна ТОЛЬКО в режиме 3D-тура!) ----------
  let lastTriggerTime = 0;
  let lastWheelTime = 0;
  let prevAbsDelta = 0;

  window.addEventListener(
    'wheel',
    (e) => {
      if (appMode !== 'tour') return;
      e.preventDefault();
      const now = performance.now();
      const dy = e.deltaY;
      const absDy = Math.abs(dy);
      if (absDy < CONFIG.wheelThreshold) {
        prevAbsDelta = absDy;
        lastWheelTime = now;
        return;
      }

      const gapSinceWheel = now - lastWheelTime;
      const sinceTrigger = now - lastTriggerTime;
      const isFreshGesture = gapSinceWheel > 110 || absDy > prevAbsDelta * 1.45 + 12;

      lastWheelTime = now;
      prevAbsDelta = absDy;

      if (sinceTrigger < CONFIG.wheelCooldownMs && !isFreshGesture) {
        return;
      }
      if (sinceTrigger < 220) {
        return;
      }

      lastTriggerTime = now;
      stepScene(dy > 0 ? 1 : -1);
    },
    { passive: false }
  );

  let touchStartY = null;
  window.addEventListener(
    'touchstart',
    (e) => {
      if (appMode !== 'tour') return;
      if (e.touches.length === 1) touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );

  window.addEventListener(
    'touchend',
    (e) => {
      if (appMode !== 'tour') return;
      if (touchStartY === null || e.changedTouches.length === 0) return;
      const dy = touchStartY - e.changedTouches[0].clientY;
      touchStartY = null;
      if (Math.abs(dy) > 32) {
        stepScene(dy > 0 ? 1 : -1);
      }
    },
    { passive: true }
  );

  window.addEventListener('keydown', (e) => {
    if (appMode !== 'tour') return;
    if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      onToggleCards();
      return;
    }
    if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      hudOpen = !hudOpen;
      document.body.classList.toggle('hud-open', hudOpen);
      if (hudOpen) updateHud();
      return;
    }
    if (e.code === 'Escape') {
      returnToLanding();
      return;
    }
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight' || e.code === 'PageDown' || e.code === 'Space') {
      e.preventDefault();
      stepScene(1);
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft' || e.code === 'PageUp') {
      e.preventDefault();
      stepScene(-1);
    } else if (e.code === 'Home') {
      e.preventDefault();
      flyToScene(0);
    } else if (e.code === 'End') {
      e.preventDefault();
      flyToScene(SCENES.length - 1);
    }
  });

  window.addEventListener('resize', () => {
    resizeCanvas();
    needsRedraw = true;
    if (appMode === 'tour') scheduleRender();
  });

  // ---------- Инициализация ----------
  async function init() {
    initDots();
    resizeCanvas();
    syncSoundButtons();

    if (window.StarlightWarp) {
      window.StarlightWarp.startStarfield();
    }

    // Тихо прогріваємо 3D-тур лише ПІСЛЯ завантаження першого екрану, не забираючи канал у лендинга!
    const warmTourInBackground = () => {
      loadFrame(SCENES[0]);
      prioritizePrefetch();

      if (!isFileProtocol) {
        fetch('assets/manifest.json?v=13', { cache: 'force-cache' })
          .then((res) => (res.ok ? res.json() : null))
          .then((manifest) => {
            if (manifest && manifest.totalFrames) {
              totalFrames = manifest.totalFrames;
            }
            if (manifest) scrubPack.init(manifest);
          })
          .catch(() => {});
      }

      // Інші покращені стоп-кадри ставимо в м'яку чергу (по 2 одночасно, не штормимо мережу!)
      setTimeout(() => {
        for (const s of ENHANCED_SCENES) {
          loadHeroScene(s, false);
        }
      }, 1500);
    };

    if (document.readyState === 'complete') {
      setTimeout(warmTourInBackground, 400);
    } else {
      window.addEventListener('load', () => setTimeout(warmTourInBackground, 400), { once: true });
    }
  }

  init();
})();
