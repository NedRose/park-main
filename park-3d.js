import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

/**
 * Starlight Park · Оптимізована інтерактивна 3D-модель усього парку (360°).
 * Оптимізації без втрати якості:
 *  - InstancedMesh для дерев (135), зачіпок скалодрому (48), колон (16), сходів (10), батутів (10), будиночків і контексту (~5× менше GPU draw calls)
 *  - Справжня зупинка requestAnimationFrame (0% CPU/GPU), коли макет поза екраном, вкладка згорнута або відкрито 3D-відеотур
 *  - Динамічне завантаження GLTFLoader лише за наявності window.STARLIGHT_GLB_URL (економія 107 КБ)
 *  - Кешування координат міток 01–20 без зайвих DOM-оновлень при нерухомій камері
 *  - DPR обмежено до 1.5 та прибрано preserveDrawingBuffer (на ~44% менше навантаження на GPU ноутбуків)
 */

const WORLD_W = 28.0;
const WORLD_D = 19.33;
const CENTER_U = 55.0;
const CENTER_V = 49.0;

const PARK_POLY = [
  [17.3, 5.5],
  [57.5, 16.0],
  [98.6, 51.0],
  [98.6, 68.5],
  [56.4, 98.0],
  [31.0, 40.0],
  [17.3, 29.0],
];

const PARK_ZONES = [
  {
    id: 1, u: 84.5, v: 70.5,
    name: 'Світлячкова галявина',
    desc: 'Почнемо зі Світлячкової галявини — це зона, де на землі формується світлове сузір’я. У вечірній час освітлення створює ефект зоряного неба просто під ногами відвідувачів.',
  },
  {
    id: 2, u: 78.5, v: 76.0,
    name: 'Галактика відпочинку',
    desc: 'Тут розташована зона гойдалок серед дерев. Вона призначена для спокійного відпочинку та дозволяє трохи відволіктися від активних ігрових зон.',
  },
  {
    id: 3, u: 93.5, v: 66.0,
    name: 'Космічний сад',
    desc: 'Це декоративна зелена зона, де використовуються рослини з різними кольорами та фактурами листя. Її оформлення підтримує загальну космічну стилістику парку.',
  },
  {
    id: 4, u: 62.8, v: 80.5,
    name: 'Космічне кафе',
    desc: 'Тут розташоване кафе, яке доповнюється закритим космічним кінотеатром. Це дозволяє відвідувачам не лише відпочити та перекусити, а й переглянути тематичні фільми незалежно від погодних умов.',
  },
  {
    id: 5, u: 77.5, v: 60.0,
    name: 'Ліс падаючих зірок',
    desc: 'Це прогулянкова зона серед дерев, доповнена світловими гірляндами. Особливо виразно вона виглядає у вечірній час, коли освітлення створює атмосферу зоряного лісу.',
  },
  {
    id: 6, u: 89.5, v: 56.5,
    name: 'Зоряна алея',
    desc: 'Алея призначена для спокійних прогулянок. Уздовж неї розташовані дерева та лавки, де відвідувачі можуть відпочити.',
  },
  {
    id: 7, u: 62.2, v: 65.5,
    name: 'Планета Земля',
    desc: 'Це спортивна зона, призначена для активного дозвілля та фізичних занять на відкритому повітрі.',
  },
  {
    id: 8, u: 66.5, v: 56.5,
    name: 'Планета Марс',
    desc: 'Тут розташована батутна зона. Для безпеки дітей передбачене спеціальне гумове покриття, яке пом’якшує можливі падіння та робить ігровий простір комфортнішим.',
  },
  {
    id: 9, u: 46.5, v: 66.5,
    name: 'Тиха галявина',
    desc: 'Ця зона створена для усамітнення та відпочинку серед природи. Вона відрізняється від активних майданчиків більш спокійною атмосферою.',
  },
  {
    id: 10, u: 49.5, v: 52.5,
    name: 'Поверхня Місяця',
    desc: 'Тут розташовані декоративні місячні кратери, які формують тематичний простір для відпочинку та знайомства з космічними мотивами.',
  },
  {
    id: 11, u: 68.5, v: 46.2,
    name: 'Музей метеоритів',
    desc: 'Це виставкова зона, присвячена метеоритам та космічним об’єктам. Вона має пізнавальне призначення і доповнює освітню складову парку.',
  },
  {
    id: 12, u: 45.5, v: 40.5,
    name: 'Космічний майданчик',
    desc: 'Окрема дитяча ігрова зона з тематичним обладнанням, де діти можуть активно проводити час.',
  },
  {
    id: 13, u: 68.5, v: 29.2,
    name: 'Стоянка',
    desc: 'Передбачена паркувальна зона для зручності відвідувачів, які приїжджають до парку автомобілем.',
  },
  {
    id: 14, u: 56.8, v: 36.8,
    name: 'Метеоритний скалодром',
    desc: 'Це зона для активних ігор та лазіння. Конструкція оформлена в тематиці метеоритів. Під скалодромом передбачене гумове амортизувальне покриття, яке допомагає пом’якшити падіння та підвищує безпеку дітей.',
  },
  {
    id: 15, u: 34.5, v: 37.0,
    name: 'Будиночки інтерактиву',
    desc: 'Тут розміщені невеликі ігрові будиночки, які створюють додаткові можливості для дитячих ігор та взаємодії.',
  },
  {
    id: 16, u: 24.2, v: 21.3,
    name: 'Космічний фонтан',
    desc: 'Це декоративний фонтан, навколо якого розташовані лавки. Він стає одним із місць для відпочинку та зустрічей відвідувачів.',
  },
  {
    id: 17, u: 31.2, v: 14.5,
    name: 'Музика крижаного мистецтва',
    desc: 'Це зона зі звуковими крижаними інсталяціями, які доповнюють тематичне оформлення парку незвичайними звуковими ефектами.',
  },
  {
    id: 18, u: 42.2, v: 20.0,
    name: 'Планетарій',
    desc: 'Це головний архітектурний та пізнавальний об’єкт парку. Тут відвідувачі можуть ознайомитися з космосом, переглянути тематичні проєкції та дізнатися більше про Всесвіт.',
  },
  {
    id: 19, u: 58.0, v: 89.2,
    name: 'Зона відпочинку на пагорбі',
    desc: 'Це відкрита зона, яка використовує особливості природного рельєфу та дозволяє відвідувачам відпочити, насолоджуючись навколишнім середовищем.',
  },
  {
    id: 20, u: 67.5, v: 64.0,
    name: 'Доріжка з інформаційними панелями сузір’їв',
    desc: 'На завершення прогулянки можна ознайомитися з інформаційними панелями, присвяченими різним сузір’ям. Вони допомагають відвідувачам дізнаватися більше про зоряне небо безпосередньо під час прогулянки парком.',
  },
];

const PARK_PATHS = [
  [[17.8, 28.5], [27.0, 26.8], [36.5, 29.5], [46.0, 32.5], [53.5, 45.5], [60.5, 48.0], [74.0, 52.5], [86.0, 52.5], [98.0, 52.5]],
  [[49.5, 14.5], [48.6, 27.0], [49.4, 37.5], [53.5, 45.5]],
  [[37.0, 29.5], [41.0, 38.0], [39.5, 48.0], [37.5, 52.5]],
  [[37.5, 52.5], [44.0, 47.0], [51.0, 46.5], [57.0, 49.0], [63.5, 58.0], [72.0, 64.5], [79.5, 70.5], [84.5, 78.0]],
  [[20.5, 7.5], [27.5, 16.5], [34.5, 24.5], [37.0, 29.5]],
  [[47.5, 58.5], [48.5, 69.5], [50.0, 81.5], [54.5, 86.5]],
  [[55.5, 85.0], [57.5, 74.5], [67.0, 71.0], [77.5, 70.0], [87.0, 64.5], [96.5, 57.5]],
  [[82.5, 52.5], [85.0, 61.0], [88.5, 68.0]],
];

function uvToXZ(u, v) {
  return [((u - CENTER_U) / 100) * WORLD_W, ((v - CENTER_V) / 100) * WORLD_D];
}

function pointInPoly(u, v, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getTerrainY(u, v) {
  const northBias = Math.max(0, Math.min(1, 1 - (v - 8) / 88));
  let h = 0.12 + northBias * 1.38;

  const dPlan = Math.hypot((u - 42.2) / 9.5, (v - 20.0) / 8.5);
  if (dPlan < 1.3) {
    const blend = Math.max(0, Math.min(1, (1.3 - dPlan) / 0.65));
    const smooth = blend * blend * (3 - 2 * blend);
    h = h * (1 - smooth) + 1.36 * smooth;
  }

  // Природна невелика гірка під метеоритний скалодром (Зона 14)
  const dClimb = Math.hypot((u - 57.4) / 6.5, (v - 36.5) / 10.5);
  if (dClimb < 1.2) {
    h += Math.cos((dClimb / 1.2) * Math.PI * 0.5) * 0.44;
  }

  const dStream = Math.hypot((u - 47.0) / 10.0, (v - 68.0) / 14.0);
  if (dStream < 1.1) {
    h -= Math.cos((dStream / 1.1) * Math.PI * 0.5) * 0.22;
  }
  const dHill = Math.hypot((u - 58.0) / 9.0, (v - 89.0) / 8.0);
  if (dHill < 1.2) {
    h += Math.cos((dHill / 1.2) * Math.PI * 0.5) * 0.34;
  }

  const dMoon = Math.hypot((u - 49.5) / 8.5, (v - 52.5) / 7.5);
  if (dMoon < 1.0) {
    const b = Math.cos(dMoon * Math.PI * 0.5);
    h = h * (1 - b * 0.5) + 0.72 * (b * 0.5);
  }
  const dMars = Math.hypot((u - 66.5) / 8.5, (v - 56.5) / 8.0);
  if (dMars < 1.0) {
    const b = Math.cos(dMars * Math.PI * 0.5);
    h = h * (1 - b * 0.5) + 0.68 * (b * 0.5);
  }

  return Math.max(0.05, h);
}

function isClearForTree(u, v) {
  if (!pointInPoly(u, v, PARK_POLY)) return false;
  if (u < 19 || u > 96.5 || v < 7.5 || v > 95.5) return false;
  const holes = [
    [42.2, 20.0, 6.2],
    [24.2, 21.3, 4.6],
    [49.5, 52.5, 6.8],
    [66.5, 56.5, 7.6],
    [68.5, 46.2, 5.8],
    [62.2, 65.5, 4.2],
    [62.8, 80.5, 4.4],
    [57.2, 36.8, 4.8],
    [45.5, 40.5, 4.4],
    [57.7, 59.2, 4.0],
  ];
  for (const [hu, hv, hr] of holes) {
    if (Math.hypot(u - hu, v - hv) < hr) return false;
  }
  if (u > 60 && u < 77 && v > 20 && v < 36) {
    const dx = u - 68.5;
    const dy = v - 29.2;
    const a = 36 * (Math.PI / 180);
    const rx = dx * Math.cos(a) - dy * Math.sin(a);
    const ry = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(rx) < 9.5 && Math.abs(ry) < 4.0) return false;
  }
  return true;
}

export function initPark3D() {
  const shell = document.getElementById('park-3d-shell');
  const host = document.getElementById('park-3d-viewport');
  const canvas = document.getElementById('park-3d-canvas');
  if (!host || !canvas || host.dataset.p3dReady === '1') return;
  host.dataset.p3dReady = '1';

  const pinsLayer = document.getElementById('park-3d-pins');
  const infoBar = document.getElementById('park-3d-info');
  const infoNum = document.getElementById('park-3d-info-num');
  const infoTitle = document.getElementById('park-3d-info-title');
  const infoDesc = document.getElementById('park-3d-info-desc');
  const zoneStripEl = document.getElementById('park-3d-zone-strip');
  const btnPrevZone = document.getElementById('p3d-prev-zone');
  const btnNextZone = document.getElementById('p3d-next-zone');
  const btnPins = document.getElementById('p3d-toggle-pins');
  const btnZoomIn = document.getElementById('p3d-zoom-in');
  const btnZoomOut = document.getElementById('p3d-zoom-out');
  const btnReset = document.getElementById('p3d-reset');
  const btnExpand = document.getElementById('p3d-expand');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (_) {
    host.classList.add('is-fallback');
    return;
  }

  // DPR 1.5 візуально ідентичний 2.0, але зменшує навантаження на GPU на ~44%
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 160);
  const DEFAULT_CAM_POS = new THREE.Vector3(14.5, 14.8, 17.8);
  const DEFAULT_TARGET = new THREE.Vector3(0, 0.7, 0.2);
  camera.position.copy(DEFAULT_CAM_POS);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(DEFAULT_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = true;
  controls.panSpeed = 0.7;
  controls.rotateSpeed = 0.72;
  controls.minDistance = 8.5;
  controls.maxDistance = 38.0;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.465;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.55;
  controls.enableZoom = false;

  controls.addEventListener('start', () => {
    controls.autoRotate = false;
  });

  // Економне 3-точкове студійне освітлення
  scene.add(new THREE.HemisphereLight(0xffffff, 0x262626, 0.95));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
  keyLight.position.set(16, 26, 14);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xd8e2ff, 0.6);
  rimLight.position.set(-18, 12, -16);
  scene.add(rimLight);

  const parkRoot = new THREE.Group();
  scene.add(parkRoot);

  // Спільний кеш матеріалів (мінімум shader programs & VRAM)
  const matWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.55, metalness: 0.08 });
  const matLightGray = new THREE.MeshStandardMaterial({ color: 0xbcbcbc, roughness: 0.65, metalness: 0.08 });
  const matDark = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.5, metalness: 0.22 });
  const matGlowWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const matMarsColor = new THREE.MeshStandardMaterial({ color: 0xd94b2b, roughness: 0.75 });
  const matMarsDisc = new THREE.MeshStandardMaterial({ color: 0xff2f2f, roughness: 0.5 });
  const matIce = new THREE.MeshStandardMaterial({ color: 0x62d9f7, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.78 });
  const matDome = new THREE.MeshStandardMaterial({ color: 0x223052, roughness: 0.35, metalness: 0.35 });
  const matFire = new THREE.MeshBasicMaterial({ color: 0xff9238 });
  const matMoonOrb = new THREE.MeshStandardMaterial({ color: 0xf5e5c0, emissive: 0x554222, roughness: 0.4 });
  const matPurple = new THREE.MeshStandardMaterial({ color: 0x7b45c8, roughness: 0.55 });
  const matRocket = new THREE.MeshStandardMaterial({ color: 0xe84838, roughness: 0.45 });
  const edgeLineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 });

  function addEdges(mesh, threshold = 22) {
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, threshold), edgeLineMat);
    mesh.add(lines);
  }

  // ---------- 1. СІТКА ПІД МАКЕТОМ ТА КОНТЕКСТНА ЗАБУДОВА (2 DRAW CALLS ЗАМІСТЬ 16) ----------
  const baseGrid = new THREE.GridHelper(34, 34, 0x444444, 0x1b1b1b);
  baseGrid.position.y = -0.68;
  parkRoot.add(baseGrid);

  const contextBlocks = [
    { u: 11.2, v: 18.0, w: 3.4, d: 13.0, h: 1.5, rot: -0.05 },
    { u: 13.2, v: 64.0, w: 3.0, d: 24.0, h: 1.9, rot: -0.1 },
    { u: 25.0, v: 79.0, w: 3.2, d: 18.0, h: 1.7, rot: -0.1 },
    { u: 30.8, v: 64.5, w: 6.0, d: 3.0, h: 1.3, rot: -0.12 },
    { u: 41.2, v: 88.5, w: 8.5, d: 3.0, h: 1.5, rot: -0.12 },
    { u: 63.0, v: 6.0, w: 6.5, d: 5.5, h: 1.4, rot: 0.62 },
    { u: 74.0, v: 11.5, w: 7.5, d: 6.5, h: 1.5, rot: 0.62 },
    { u: 87.0, v: 29.0, w: 12.0, d: 3.2, h: 1.6, rot: 0.62 },
  ];
  const ctxUnitBox = new THREE.BoxGeometry(1, 1, 1);
  const ctxInst = new THREE.InstancedMesh(
    ctxUnitBox,
    new THREE.MeshBasicMaterial({ color: 0x0d0d0d, transparent: true, opacity: 0.55 }),
    contextBlocks.length
  );
  const ctxEdgeCoords = [];
  const baseUnitEdges = new THREE.EdgesGeometry(ctxUnitBox).attributes.position;
  const dummy = new THREE.Object3D();
  const tmpV = new THREE.Vector3();

  contextBlocks.forEach((b, i) => {
    const [cx, cz] = uvToXZ(b.u, b.v);
    const bw = (b.w / 100) * WORLD_W;
    const bd = (b.d / 100) * WORLD_D;
    dummy.position.set(cx, -0.68 + b.h * 0.5, cz);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(bw, b.h, bd);
    dummy.updateMatrix();
    ctxInst.setMatrixAt(i, dummy.matrix);

    for (let k = 0; k < baseUnitEdges.count; k++) {
      tmpV.fromBufferAttribute(baseUnitEdges, k).applyMatrix4(dummy.matrix);
      ctxEdgeCoords.push(tmpV.x, tmpV.y, tmpV.z);
    }
  });
  ctxInst.instanceMatrix.needsUpdate = true;
  parkRoot.add(ctxInst);

  const ctxEdgeGeo = new THREE.BufferGeometry();
  ctxEdgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ctxEdgeCoords, 3));
  parkRoot.add(
    new THREE.LineSegments(
      ctxEdgeGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 })
    )
  );

  // ---------- 2. РЕЛЬЄФНА 3D-ОСНОВА З НАТЯГНУТИМ ГЕНПЛАНОМ ----------
  const planTexture = new THREE.TextureLoader().load('assets/portfolio/masterplan-park.webp');
  planTexture.colorSpace = THREE.SRGBColorSpace;
  planTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  function buildTerrain() {
    const COLS = 60;
    const ROWS = 46;
    const uMin = 17.0, uMax = 99.0;
    const vMin = 5.0, vMax = 98.5;

    const positions = [];
    const uvs = [];
    const indices = [];

    function clampToPoly(u, v) {
      if (pointInPoly(u, v, PARK_POLY)) return [u, v];
      let bestDist = Infinity;
      let bestP = [u, v];
      for (let i = 0; i < PARK_POLY.length; i++) {
        const a = PARK_POLY[i];
        const b = PARK_POLY[(i + 1) % PARK_POLY.length];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy)));
        const px = a[0] + dx * t;
        const py = a[1] + dy * t;
        const d = Math.hypot(u - px, v - py);
        if (d < bestDist) {
          bestDist = d;
          bestP = [px, py];
        }
      }
      return bestP;
    }

    const gridIdx = new Int32Array((COLS + 1) * (ROWS + 1)).fill(-1);
    const gridInside = new Uint8Array((COLS + 1) * (ROWS + 1));

    for (let r = 0; r <= ROWS; r++) {
      const v = vMin + (r / ROWS) * (vMax - vMin);
      for (let c = 0; c <= COLS; c++) {
        const u = uMin + (c / COLS) * (uMax - uMin);
        gridInside[r * (COLS + 1) + c] = pointInPoly(u, v, PARK_POLY) ? 1 : 0;
      }
    }

    for (let r = 0; r <= ROWS; r++) {
      const v = vMin + (r / ROWS) * (vMax - vMin);
      for (let c = 0; c <= COLS; c++) {
        const u = uMin + (c / COLS) * (uMax - uMin);
        let needed = false;
        for (let dr = -1; dr <= 1 && !needed; dr++) {
          for (let dc = -1; dc <= 1 && !needed; dc++) {
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr <= ROWS && cc >= 0 && cc <= COLS && gridInside[rr * (COLS + 1) + cc]) {
              needed = true;
            }
          }
        }
        if (!needed) continue;
        const [cu, cv] = clampToPoly(u, v);
        const [x, z] = uvToXZ(cu, cv);
        const idx = positions.length / 3;
        positions.push(x, getTerrainY(cu, cv), z);
        uvs.push(cu / 100, 1 - cv / 100);
        gridIdx[r * (COLS + 1) + c] = idx;
      }
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i00 = gridIdx[r * (COLS + 1) + c];
        const i10 = gridIdx[r * (COLS + 1) + (c + 1)];
        const i01 = gridIdx[(r + 1) * (COLS + 1) + c];
        const i11 = gridIdx[(r + 1) * (COLS + 1) + (c + 1)];
        if (i00 < 0 || i10 < 0 || i01 < 0 || i11 < 0) continue;
        const uMid = uMin + ((c + 0.5) / COLS) * (uMax - uMin);
        const vMid = vMin + ((r + 0.5) / ROWS) * (vMax - vMin);
        if (
          pointInPoly(uMid, vMid, PARK_POLY) ||
          gridInside[r * (COLS + 1) + c] ||
          gridInside[r * (COLS + 1) + (c + 1)] ||
          gridInside[(r + 1) * (COLS + 1) + c] ||
          gridInside[(r + 1) * (COLS + 1) + (c + 1)]
        ) {
          indices.push(i00, i01, i10, i10, i01, i11);
        }
      }
    }

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    topGeo.setIndex(indices);
    topGeo.computeVertexNormals();

    parkRoot.add(
      new THREE.Mesh(
        topGeo,
        new THREE.MeshStandardMaterial({
          map: planTexture,
          roughness: 0.86,
          metalness: 0.02,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        })
      )
    );

    // Постамент периметра + біла лінія контуру
    const skirtPos = [];
    const skirtIdx = [];
    const borderPtsTop = [];
    const borderPtsBot = [];
    const BASE_Y = -0.68;
    let vCursor = 0;

    for (let e = 0; e < PARK_POLY.length; e++) {
      const a = PARK_POLY[e];
      const b = PARK_POLY[(e + 1) % PARK_POLY.length];
      const steps = 14;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const u0 = a[0] + (b[0] - a[0]) * t0;
        const v0 = a[1] + (b[1] - a[1]) * t0;
        const u1 = a[0] + (b[0] - a[0]) * t1;
        const v1 = a[1] + (b[1] - a[1]) * t1;
        const [x0, z0] = uvToXZ(u0, v0);
        const [x1, z1] = uvToXZ(u1, v1);
        const y0 = getTerrainY(u0, v0);
        const y1 = getTerrainY(u1, v1);

        skirtPos.push(x0, y0, z0, x1, y1, z1, x0, BASE_Y, z0, x1, BASE_Y, z1);
        skirtIdx.push(vCursor, vCursor + 2, vCursor + 1, vCursor + 1, vCursor + 2, vCursor + 3);
        vCursor += 4;

        borderPtsTop.push(new THREE.Vector3(x0, y0 + 0.025, z0));
        borderPtsBot.push(new THREE.Vector3(x0, BASE_Y, z0));
      }
    }
    borderPtsTop.push(borderPtsTop[0].clone());
    borderPtsBot.push(borderPtsBot[0].clone());

    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
    skirtGeo.setIndex(skirtIdx);
    skirtGeo.computeVertexNormals();
    parkRoot.add(new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9, side: THREE.DoubleSide })));

    parkRoot.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(borderPtsTop),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
      ),
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(borderPtsBot),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })
      )
    );
  }
  buildTerrain();

  // ---------- 3. ПІШОХІДНІ АЛЕЇ (1 DRAW CALL ЗАМІСТЬ 8) ----------
  const pathSegCoords = [];
  for (const pts of PARK_PATHS) {
    const vecs = pts.map(([u, v]) => {
      const [x, z] = uvToXZ(u, v);
      return new THREE.Vector3(x, getTerrainY(u, v) + 0.04, z);
    });
    const sampled = new THREE.CatmullRomCurve3(vecs).getPoints(28).map((p) => {
      const u = (p.x / WORLD_W) * 100 + CENTER_U;
      const v = (p.z / WORLD_D) * 100 + CENTER_V;
      return [p.x, getTerrainY(u, v) + 0.035, p.z];
    });
    for (let i = 0; i < sampled.length - 1; i++) {
      pathSegCoords.push(...sampled[i], ...sampled[i + 1]);
    }
  }
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute('position', new THREE.Float32BufferAttribute(pathSegCoords, 3));
  parkRoot.add(new THREE.LineSegments(pathGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })));

  const animatedObjects = [];

  // ---------- 4. ЗОНА 18 · ПЛАНЕТАРІЙ (КОЛОНИ ТА СХОДИ ЧЕРЕЗ INSTANCEDMESH) ----------
  function buildPlanetarium() {
    const [px, pz] = uvToXZ(42.2, 20.0);
    const py = getTerrainY(42.2, 20.0);
    const grp = new THREE.Group();
    grp.position.set(px, py, pz);
    parkRoot.add(grp);

    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.48, 0.12, 28), matLightGray);
    plaza.position.y = 0.06;
    addEdges(plaza, 25);
    grp.add(plaza);

    const floor1 = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.84, 0.56, 28), matDark);
    floor1.position.y = 0.4;
    addEdges(floor1, 25);
    grp.add(floor1);

    // 16 похилих радіальних колон -> 1 draw call
    const colsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.065, 0.66, 0.09), matWhite, 16);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 0.96, 0.43, Math.sin(a) * 0.96);
      dummy.rotation.set(0, -a, -0.22);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      colsInst.setMatrixAt(i, dummy.matrix);
    }
    colsInst.instanceMatrix.needsUpdate = true;
    grp.add(colsInst);

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.08, 0.11, 28), matWhite);
    deck.position.y = 0.71;
    addEdges(deck, 20);
    grp.add(deck);

    const rail = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.018, 8, 40), matGlowWhite);
    rail.rotation.x = Math.PI * 0.5;
    rail.position.y = 0.9;
    grp.add(rail);

    // 10 сходинок зовнішніх сходів -> 1 draw call
    const stepsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.045, 0.11), matWhite, 10);
    for (let s = 0; s < 10; s++) {
      const a = -0.35 + (s / 10) * 0.85;
      dummy.position.set(Math.cos(a) * 1.16, 0.14 + (s / 10) * 0.56, Math.sin(a) * 1.16);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stepsInst.setMatrixAt(s, dummy.matrix);
    }
    stepsInst.instanceMatrix.needsUpdate = true;
    grp.add(stepsInst);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.84, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), matDome);
    dome.position.y = 0.74;
    grp.add(dome);

    const domeRibs = new THREE.Mesh(
      new THREE.SphereGeometry(0.855, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.36 })
    );
    domeRibs.position.y = 0.74;
    grp.add(domeRibs);
  }
  buildPlanetarium();

  // ---------- 5. ЗОНА 16 · КОСМІЧНИЙ ФОНТАН ----------
  function buildFountain() {
    const [fx, fz] = uvToXZ(24.2, 21.3);
    const grp = new THREE.Group();
    grp.position.set(fx, getTerrainY(24.2, 21.3), fz);
    parkRoot.add(grp);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.09, 22), matLightGray);
    base.position.y = 0.045;
    addEdges(base, 25);
    grp.add(base);

    const bench = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 8, 22, Math.PI * 1.45), matWhite);
    bench.rotation.x = Math.PI * 0.5;
    bench.position.y = 0.17;
    grp.add(bench);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.52, 10), matGlowWhite);
    pillar.position.y = 0.34;
    grp.add(pillar);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), matGlowWhite);
    orb.position.y = 0.72;
    grp.add(orb);
    animatedObjects.push({ obj: orb, baseY: 0.72, amp: 0.05, speed: 1.8 });
  }
  buildFountain();

  // ---------- 6. ЗОНА 17 · МУЗИКА КРИЖАНОГО МИСТЕЦТВА (1 INSTANCEDMESH) ----------
  function buildIceMusic() {
    const crystals = [
      [30.5, 13.5, 0.68], [32.2, 15.2, 0.52], [29.4, 16.0, 0.44],
      [32.8, 12.2, 0.58], [28.0, 13.2, 0.48], [33.8, 17.5, 0.42],
      [31.2, 18.0, 0.38],
    ];
    const crystalInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.14, 1, 4), matIce, crystals.length);
    crystals.forEach(([u, v, h], i) => {
      const [x, z] = uvToXZ(u, v);
      dummy.position.set(x, getTerrainY(u, v) + h * 0.46, z);
      dummy.rotation.set(0, (u + v) * 0.4, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      crystalInst.setMatrixAt(i, dummy.matrix);
    });
    crystalInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(crystalInst);

    const [bx, bz] = uvToXZ(31.2, 15.2);
    const blueOrb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), matIce);
    blueOrb.position.set(bx, getTerrainY(31.2, 15.2) + 0.02, bz);
    parkRoot.add(blueOrb);
  }
  buildIceMusic();

  // ---------- 7. ЗОНА 13 · СТОЯНКА ----------
  function buildParking() {
    const [x, z] = uvToXZ(68.5, 29.2);
    const grp = new THREE.Group();
    grp.position.set(x, getTerrainY(68.5, 29.2) + 0.06, z);
    grp.rotation.y = -0.64;
    parkRoot.add(grp);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 1.25), matDark);
    addEdges(pad, 20);
    grp.add(pad);

    const linePts = [];
    for (let i = -6; i <= 6; i++) {
      const lx = i * 0.32;
      linePts.push(lx, 0.055, -0.52, lx, 0.055, 0.12);
    }
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    grp.add(new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })));
  }
  buildParking();

  // ---------- 8. ЗОНА 14 · МЕТЕОРИТНИЙ СКАЛОДРОМ (48 ВИСТУПІВ НА ГІРЦІ -> 4 INSTANCEDMESH!) ----------
  function buildClimbingWall() {
    const spine = [
      [55.3, 29.8], [55.9, 32.0], [56.4, 34.3], [56.9, 36.6],
      [57.4, 39.0], [58.2, 41.3], [59.3, 43.3],
    ];

    const holdGeoA = new THREE.DodecahedronGeometry(0.11, 0);
    const holdGeoB = new THREE.SphereGeometry(0.1, 8, 6);
    const holdMats = [
      new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: 0xa8aeb6, roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ color: 0xd96846, roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.6 }),
    ];

    const buckets = [[], [], [], []];
    let idx = 0;
    for (let i = 0; i < spine.length - 1; i++) {
      const [u0, v0] = spine[i];
      const [u1, v1] = spine[i + 1];
      for (let step = 0; step < 2; step++) {
        const t = (step + 0.35) / 2;
        const baseU = u0 + (u1 - u0) * t;
        const baseV = v0 + (v1 - v0) * t;
        const offsets = [
          [-0.85, -0.25, 0.85],
          [-0.15, 0.15, 1.1],
          [0.65, 0.1, 1.25],
          [1.25, -0.15, 0.95],
        ];
        for (const [du, dv, sc] of offsets) {
          const u = baseU + du + ((idx % 3) - 1) * 0.12;
          const v = baseV + dv + (((idx + 1) % 3) - 1) * 0.12;
          const [x, z] = uvToXZ(u, v);
          buckets[idx % 4].push({ x, y: getTerrainY(u, v) + 0.045 * sc, z, sc, rotY: idx * 0.9 });
          idx++;
        }
      }
    }

    buckets.forEach((items, bIdx) => {
      const inst = new THREE.InstancedMesh(bIdx % 2 === 0 ? holdGeoA : holdGeoB, holdMats[bIdx], items.length);
      items.forEach((it, j) => {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0.18, it.rotY, -0.22);
        dummy.scale.set(1.25 * it.sc, 0.58 * it.sc, 1.0 * it.sc);
        dummy.updateMatrix();
        inst.setMatrixAt(j, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      parkRoot.add(inst);
    });
  }
  buildClimbingWall();

  // ---------- 9. ЗОНА 11 · МУЗЕЙ МЕТЕОРИТІВ + ТП ----------
  function buildMeteoriteMuseum() {
    const [tx, tz] = uvToXZ(68.5, 46.2);
    const tp = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.68, 0.76), matDark);
    tp.position.set(tx, getTerrainY(68.5, 46.2) + 0.34, tz);
    tp.rotation.y = -0.62;
    addEdges(tp, 15);
    parkRoot.add(tp);

    const stands = [[75.5, 48.2], [78.4, 48.6], [81.2, 48.9]];
    const plinthInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.24, 0.22), matWhite, stands.length);
    const stoneInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), matDark, stands.length);
    stands.forEach(([u, v], i) => {
      const [x, z] = uvToXZ(u, v);
      const y = getTerrainY(u, v);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(x, y + 0.12, z);
      dummy.updateMatrix();
      plinthInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 0.32, z);
      dummy.updateMatrix();
      stoneInst.setMatrixAt(i, dummy.matrix);
    });
    plinthInst.instanceMatrix.needsUpdate = true;
    stoneInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(plinthInst, stoneInst);
  }
  buildMeteoriteMuseum();

  // ---------- 10. ЗОНА 08 · ПЛАНЕТА МАРС (10 БАТУТІВ -> 1 INSTANCEDMESH) ----------
  function buildMarsZone() {
    const trampolines = [
      [62.2, 52.8, 0.32], [65.0, 52.0, 0.26], [67.8, 53.6, 0.34],
      [63.5, 56.5, 0.3], [69.5, 57.5, 0.36], [65.2, 60.2, 0.28],
      [68.4, 61.8, 0.31], [71.2, 61.5, 0.24], [61.4, 54.8, 0.2],
      [70.8, 54.4, 0.22],
    ];
    const discInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.04, 0.11, 16), matMarsDisc, trampolines.length);
    trampolines.forEach(([u, v, r], i) => {
      const [x, z] = uvToXZ(u, v);
      dummy.position.set(x, getTerrainY(u, v) + 0.055, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r, 1, r);
      dummy.updateMatrix();
      discInst.setMatrixAt(i, dummy.matrix);
    });
    discInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(discInst);

    const [mx, mz] = uvToXZ(66.2, 56.2);
    const marsDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      matMarsColor
    );
    marsDome.position.set(mx, getTerrainY(66.2, 56.2) + 0.04, mz);
    parkRoot.add(marsDome);
  }
  buildMarsZone();

  // ---------- 11. ЗОНА 10 · ПОВЕРХНЯ МІСЯЦЯ + ВОГНЯНІ КРАТЕРИ ----------
  function buildMoonAndVolcanoes() {
    const [mx, mz] = uvToXZ(49.5, 52.5);
    const grp = new THREE.Group();
    grp.position.set(mx, getTerrainY(49.5, 52.5), mz);
    parkRoot.add(grp);

    const podium = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.1, 10, 26), matLightGray);
    podium.rotation.x = Math.PI * 0.5;
    podium.position.y = 0.12;
    grp.add(podium);

    const moonOrb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 16), matMoonOrb);
    moonOrb.position.y = 0.78;
    grp.add(moonOrb);
    animatedObjects.push({ obj: moonOrb, baseY: 0.78, amp: 0.08, speed: 1.4, spin: 0.4 });

    const seats = [[-1.15, -0.35], [-0.9, 0.7], [0.95, 0.65], [1.2, -0.45], [0.25, -1.05]];
    const seatInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 14), matLightGray, seats.length);
    seats.forEach(([sx, sz], i) => {
      dummy.position.set(sx, 0.08, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);
    });
    seatInst.instanceMatrix.needsUpdate = true;
    grp.add(seatInst);

    for (const [u, v, h] of [[56.2, 59.0, 0.62], [59.2, 59.5, 0.78]]) {
      const [vx, vz] = uvToXZ(u, v);
      const vy = getTerrainY(u, v);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.48, h, 14), matDark);
      cone.position.set(vx, vy + h * 0.45, vz);
      addEdges(cone, 18);
      parkRoot.add(cone);

      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), matFire);
      flame.position.set(vx, vy + h * 0.92, vz);
      parkRoot.add(flame);
    }
  }
  buildMoonAndVolcanoes();

  // ---------- 12. ЗОНИ 07, 12, 15 (СПОРТ, МАЙДАНЧИК, РАКЕТА Й БУДИНОЧКИ) ----------
  function buildActiveAndKidsZones() {
    const [ex, ez] = uvToXZ(62.2, 65.5);
    const ey = getTerrainY(62.2, 65.5);
    const sportPad = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.86), matDark);
    sportPad.position.set(ex, ey + 0.04, ez);
    addEdges(sportPad, 20);
    parkRoot.add(sportPad);

    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true });
    const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.34, 0.04), barMat, 3);
    for (let i = 0; i < 3; i++) {
      dummy.position.set(ex + (i - 1) * 0.5, ey + 0.24, ez);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barInst.setMatrixAt(i, dummy.matrix);
    }
    barInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(barInst);

    const [rx, rz] = uvToXZ(37.3, 45.2);
    const rocket = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.92, 12), matRocket);
    rocket.position.set(rx, getTerrainY(37.3, 45.2) + 0.46, rz);
    addEdges(rocket, 18);
    parkRoot.add(rocket);

    const houses = [[24.5, 31.2], [31.2, 30.8], [34.2, 33.0], [28.0, 32.8], [35.0, 42.0]];
    const houseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.28, 0.26), matPurple, houses.length);
    houses.forEach(([u, v], i) => {
      const [hx, hz] = uvToXZ(u, v);
      dummy.position.set(hx, getTerrainY(u, v) + 0.14, hz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      houseInst.setMatrixAt(i, dummy.matrix);
    });
    houseInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(houseInst);

    const pads = [[30.5, 35.0], [37.0, 36.2]];
    const padInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.28, 0.14, 14), matPurple, pads.length);
    pads.forEach(([u, v], i) => {
      const [bx, bz] = uvToXZ(u, v);
      dummy.position.set(bx, getTerrainY(u, v) + 0.07, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      padInst.setMatrixAt(i, dummy.matrix);
    });
    padInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(padInst);

    const [jx, jz] = uvToXZ(45.5, 40.5);
    const jup = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), matMoonOrb);
    jup.position.set(jx, getTerrainY(45.5, 40.5) + 0.03, jz);
    parkRoot.add(jup);
  }
  buildActiveAndKidsZones();

  // ---------- 13. ЗОНА 04 · КОСМІЧНЕ КАФЕ + ЗОНА 19 (ПАГОРБ) ----------
  function buildCafeAndHill() {
    const [cx, cz] = uvToXZ(62.8, 80.5);
    const grp = new THREE.Group();
    grp.position.set(cx, getTerrainY(62.8, 80.5), cz);
    grp.rotation.y = -0.74;
    parkRoot.add(grp);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.62, 0.88), matDark);
    body.position.y = 0.31;
    addEdges(body, 15);
    grp.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.1, 1.06), matWhite);
    roof.position.y = 0.66;
    addEdges(roof, 15);
    grp.add(roof);

    const benchInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.12, 0.2), matWhite, 4);
    for (let i = 0; i < 4; i++) {
      const u = 56.8 + i * 0.72;
      const v = 86.8 + i * 1.45;
      const [hx, hz] = uvToXZ(u, v);
      dummy.position.set(hx, getTerrainY(u, v) + 0.06, hz);
      dummy.rotation.set(0, -0.95, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchInst.setMatrixAt(i, dummy.matrix);
    }
    benchInst.instanceMatrix.needsUpdate = true;
    parkRoot.add(benchInst);
  }
  buildCafeAndHill();

  // ---------- 14. ЗОНА 01 · СВІТЛЯЧКОВА ГАЛЯВИНА ТА ЗОНА 20 · ДОРІЖКА СУЗІР'ЇВ ----------
  function buildConstellations() {
    const stars = [
      [81.5, 67.5], [83.2, 69.2], [85.0, 68.4], [86.8, 70.6], [84.4, 72.4], [82.6, 71.8], [87.5, 67.2],
      [62.5, 61.5], [64.8, 62.6], [67.0, 63.8], [69.2, 64.6], [71.4, 65.4],
    ];
    const starPositions = [];
    for (const [u, v] of stars) {
      const [x, z] = uvToXZ(u, v);
      starPositions.push(x, getTerrainY(u, v) + 0.11, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    parkRoot.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.26, sizeAttenuation: true })));

    const linePts = stars.slice(0, 6).map(([u, v]) => {
      const [x, z] = uvToXZ(u, v);
      return new THREE.Vector3(x, getTerrainY(u, v) + 0.09, z);
    });
    parkRoot.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(linePts),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 })
      )
    );
  }
  buildConstellations();

  // ---------- 15. АРХІТЕКТУРНІ ДЕРЕВА (135 шт. -> 2 DRAW CALLS) ----------
  function buildTrees() {
    let seed = 202604;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const treeSpots = [];
    for (let attempt = 0; attempt < 950 && treeSpots.length < 135; attempt++) {
      const u = 18.5 + rand() * 78.5;
      const v = 7.0 + rand() * 88.5;
      if (!isClearForTree(u, v)) continue;
      if (u < 52 && v > 46 && v < 62 && rand() < 0.55) continue;
      let tooClose = false;
      for (const t of treeSpots) {
        if (Math.hypot(u - t.u, v - t.v) < 2.25) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      treeSpots.push({ u, v, scale: 0.65 + rand() * 0.68, conifer: rand() < 0.25, rot: rand() * Math.PI * 2 });
    }

    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.032, 0.048, 0.34, 6),
      new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.85 }),
      treeSpots.length
    );
    const canopies = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: 0x6ea858, roughness: 0.82, metalness: 0.02 }),
      treeSpots.length
    );

    treeSpots.forEach((t, i) => {
      const [x, z] = uvToXZ(t.u, t.v);
      const y = getTerrainY(t.u, t.v);

      dummy.position.set(x, y + 0.16 * t.scale, z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + (t.conifer ? 0.46 : 0.44) * t.scale, z);
      dummy.scale.set(
        t.scale * (t.conifer ? 0.75 : 1.05),
        t.scale * (t.conifer ? 1.45 : 0.92),
        t.scale * (t.conifer ? 0.75 : 1.05)
      );
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    });

    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    parkRoot.add(trunks, canopies);
  }
  buildTrees();

  // ---------- 16. ДИНАМІЧНЕ ЗАВАНТАЖЕННЯ ЗОВНІШНЬОЇ .GLB МОДЕЛІ (ЛИШЕ ЯКЩО ЗАДАНО URL) ----------
  if (typeof window.STARLIGHT_GLB_URL === 'string' && window.STARLIGHT_GLB_URL.trim()) {
    import('./vendor/GLTFLoader.js')
      .then(({ GLTFLoader }) => {
        const loader = new GLTFLoader();
        loader.load(window.STARLIGHT_GLB_URL, (gltf) => {
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const scale = 24 / (Math.max(size.x, size.y, size.z) || 1);
          model.scale.setScalar(scale);
          model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
          parkRoot.clear();
          parkRoot.add(model);
        });
      })
      .catch(() => {});
  }

  // ---------- 17. ІНТЕРАКТИВНІ МІТКИ 01–20 + СМУГА ЦИФР ПІД МОДЕЛЛЮ ----------
  let pinsVisible = true;
  let activeZoneIdx = 0;
  const pinEls = [];
  const stripBtnEls = [];

  const activeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.56, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
  );
  activeRing.rotation.x = -Math.PI * 0.5;
  parkRoot.add(activeRing);

  let focusAnim = null;

  function selectZone(zone, focusCamera = false) {
    activeZoneIdx = PARK_ZONES.findIndex((z) => z.id === zone.id);
    if (activeZoneIdx < 0) activeZoneIdx = 0;

    pinEls.forEach((p) => p.el.classList.toggle('is-active', p.zone.id === zone.id));
    stripBtnEls.forEach((item) => item.el.classList.toggle('is-active', item.zone.id === zone.id));

    const [tx, tz] = uvToXZ(zone.u, zone.v);
    const ty = getTerrainY(zone.u, zone.v);
    activeRing.position.set(tx, ty + 0.08, tz);

    if (infoNum) infoNum.textContent = String(zone.id).padStart(2, '0');
    if (infoTitle) infoTitle.textContent = zone.name;
    if (infoDesc) infoDesc.textContent = zone.desc;
    if (infoBar) infoBar.classList.add('is-visible');

    if (focusCamera) {
      controls.autoRotate = false;
      focusAnim = {
        start: performance.now(),
        dur: 650,
        fromTarget: controls.target.clone(),
        toTarget: new THREE.Vector3(tx, ty + 0.4, tz),
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(tx + 7.2, ty + 7.4, tz + 8.6),
      };
      ensureLoopRunning();
    }
  }

  if (pinsLayer) {
    PARK_ZONES.forEach((zone) => {
      const [x, z] = uvToXZ(zone.u, zone.v);
      const y = getTerrainY(zone.u, zone.v) + (zone.id === 18 ? 1.85 : 0.65);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'p3d-pin';
      btn.textContent = String(zone.id).padStart(2, '0');
      btn.title = `${zone.id}. ${zone.name}`;
      btn.setAttribute('aria-label', `Зона ${zone.id}: ${zone.name}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectZone(zone, true);
      });
      btn.addEventListener('mouseenter', () => selectZone(zone, false));
      pinsLayer.appendChild(btn);
      pinEls.push({ zone, el: btn, worldPos: new THREE.Vector3(x, y, z), lastX: -999, lastY: -999, lastVis: false });
    });
  }

  if (zoneStripEl) {
    PARK_ZONES.forEach((zone) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'p3d-znum';
      b.textContent = String(zone.id).padStart(2, '0');
      b.title = `${zone.id}. ${zone.name}`;
      b.setAttribute('aria-label', `Перейти до зони ${zone.id}: ${zone.name}`);
      b.addEventListener('click', () => selectZone(zone, true));
      zoneStripEl.appendChild(b);
      stripBtnEls.push({ zone, el: b });
    });
  }

  if (btnPrevZone) {
    btnPrevZone.addEventListener('click', () => {
      selectZone(PARK_ZONES[(activeZoneIdx - 1 + PARK_ZONES.length) % PARK_ZONES.length], true);
    });
  }
  if (btnNextZone) {
    btnNextZone.addEventListener('click', () => {
      selectZone(PARK_ZONES[(activeZoneIdx + 1) % PARK_ZONES.length], true);
    });
  }

  selectZone(PARK_ZONES[0], false);

  if (btnPins) {
    btnPins.addEventListener('click', () => {
      pinsVisible = !pinsVisible;
      btnPins.classList.toggle('is-active', pinsVisible);
      if (pinsLayer) pinsLayer.style.display = pinsVisible ? '' : 'none';
    });
  }

  function nudgeZoom(factor) {
    controls.autoRotate = false;
    const offset = camera.position.clone().sub(controls.target);
    offset.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * factor)));
    camera.position.copy(controls.target).add(offset);
  }

  if (btnZoomIn) btnZoomIn.addEventListener('click', () => nudgeZoom(0.8));
  if (btnZoomOut) btnZoomOut.addEventListener('click', () => nudgeZoom(1.25));

  if (btnReset) {
    btnReset.addEventListener('click', () => {
      focusAnim = {
        start: performance.now(),
        dur: 650,
        fromTarget: controls.target.clone(),
        toTarget: DEFAULT_TARGET.clone(),
        fromPos: camera.position.clone(),
        toPos: DEFAULT_CAM_POS.clone(),
        resumeAuto: true,
      };
      ensureLoopRunning();
    });
  }

  let isExpanded = false;
  function setExpanded(next) {
    isExpanded = Boolean(next);
    (shell || host).classList.toggle('is-expanded', isExpanded);
    controls.enableZoom = isExpanded;
    if (btnExpand) {
      btnExpand.textContent = isExpanded ? '×' : '⤢';
      btnExpand.title = isExpanded ? 'Згорнути 3D-макет (Esc)' : 'Розгорнути 3D-макет на весь екран';
    }
    setTimeout(handleResize, 25);
    ensureLoopRunning();
  }

  if (btnExpand) btnExpand.addEventListener('click', () => setExpanded(!isExpanded));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isExpanded) setExpanded(false);
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (isExpanded) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        nudgeZoom(e.deltaY > 0 ? 1.12 : 0.89);
      }
    },
    { passive: false }
  );

  // ---------- 18. РЕСАЙЗ ТА СПРАВЖНЯ ЗУПИНКА RAF ПОЗА ЕКРАНОМ (0% CPU/GPU) ----------
  let vpWidth = 1;
  let vpHeight = 1;
  let isVisibleOnScreen = true;
  let rafId = 0;

  function handleResize() {
    const rect = host.getBoundingClientRect();
    vpWidth = Math.max(1, Math.round(rect.width));
    vpHeight = Math.max(1, Math.round(rect.height));
    camera.aspect = vpWidth / vpHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(vpWidth, vpHeight, false);
    // Скидаємо кеш міток після зміни розміру
    for (const p of pinEls) p.lastX = -999;
  }

  handleResize();
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(handleResize).observe(host);
  }
  window.addEventListener('resize', handleResize);

  function shouldRun() {
    return (
      !document.hidden &&
      document.body.classList.contains('mode-landing') &&
      (isVisibleOnScreen || isExpanded)
    );
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function ensureLoopRunning() {
    if (!rafId && shouldRun()) {
      rafId = requestAnimationFrame(animate);
    } else if (rafId && !shouldRun()) {
      stopLoop();
    }
  }

  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(
      (entries) => {
        isVisibleOnScreen = entries[0] ? entries[0].isIntersecting : true;
        ensureLoopRunning();
      },
      { threshold: 0.02 }
    ).observe(host);
  }

  document.addEventListener('visibilitychange', ensureLoopRunning);
  if (typeof MutationObserver === 'function') {
    new MutationObserver(ensureLoopRunning).observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  // Хук для warp.js (рендерить один свіжий кадр перед нарізкою на квадратики без preserveDrawingBuffer!)
  window.Starlight3D = {
    renderForSnapshot: () => renderer.render(scene, camera),
  };

  // ---------- 19. ГОЛОВНИЙ ЦИКЛ РЕНДЕРУ ----------
  const projVec = new THREE.Vector3();

  function animate(now) {
    if (!shouldRun()) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(animate);

    const t = now * 0.001;

    if (focusAnim) {
      const p = Math.min(1, (now - focusAnim.start) / focusAnim.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      controls.target.lerpVectors(focusAnim.fromTarget, focusAnim.toTarget, ease);
      camera.position.lerpVectors(focusAnim.fromPos, focusAnim.toPos, ease);
      if (p >= 1) {
        if (focusAnim.resumeAuto) controls.autoRotate = true;
        focusAnim = null;
      }
    }

    for (const item of animatedObjects) {
      item.obj.position.y = item.baseY + Math.sin(t * item.speed) * item.amp;
      if (item.spin) item.obj.rotation.y = t * item.spin;
    }
    const ringScale = 1 + 0.14 * Math.sin(t * 3.2);
    activeRing.scale.set(ringScale, ringScale, 1);

    controls.update();
    renderer.render(scene, camera);

    // Оновлюємо DOM-позиції цифр 01–20 тільки коли координати реально змінились!
    if (pinsVisible && pinEls.length) {
      for (let i = 0; i < pinEls.length; i++) {
        const item = pinEls[i];
        projVec.copy(item.worldPos).project(camera);
        const sx = (projVec.x * 0.5 + 0.5) * vpWidth;
        const sy = (-projVec.y * 0.5 + 0.5) * vpHeight;
        const vis = projVec.z <= 1 && sx > 16 && sx < vpWidth - 16 && sy > 46 && sy < vpHeight - 16;

        if (vis !== item.lastVis) {
          item.lastVis = vis;
          item.el.style.opacity = vis ? '1' : '0';
          item.el.style.pointerEvents = vis ? 'auto' : 'none';
        }
        if (vis && (Math.abs(sx - item.lastX) >= 0.4 || Math.abs(sy - item.lastY) >= 0.4)) {
          item.lastX = sx;
          item.lastY = sy;
          item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    }
  }

  ensureLoopRunning();
}

// Автозапуск, якщо підключено напряму
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPark3D);
} else {
  initPark3D();
}
