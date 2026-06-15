/* ============================================================
   대전 게임문화 페스티벌 — 탑뷰 축제 산책 시뮬레이터 (메인 게임)
   라이트 블루(연한 파랑) 팔레트 · 물마루체. index.html 의 메인
   히어로에서 동작한다.
   맵 = imgs/map.png 단일 이미지. 이동 충돌은 js/map-grid-data.js 에 포함된 격자 데이터를 사용한다.
   ============================================================ */
(function () {
  const stage   = document.getElementById("simStage");
  const canvas  = document.getElementById("simCanvas");
  const logo    = document.getElementById("heroLogo");
  if (!stage || !canvas || !logo) return;

  const ctx = canvas.getContext("2d");
  const FONT = "Mulmaru, Pretendard, sans-serif";

  // ── 플레이어 캐릭터 칩셋 (꿈돌이=set1 / 꿈순이=set3, 우측 상단 버튼으로 전환) ──
  // 3열 × 4행. 행 = 방향(0 아래/정면, 1 왼쪽, 2 오른쪽, 3 위/뒷모습),
  // 열 = 0·2 걷기, 1 정지. 걷는 동안 [걷기-정지-걷기-정지]로 번갈아 보여줌.
  // 시트가 칸마다 크기·간격이 불균일해서 균등분할로 자르면 캐릭터가 셀 경계를 넘어
  // 잘리거나 옆 칸 조각을 문다. 각 프레임의 실제 칸 경계와 "발 중심"(가로 중앙+발 끝)을
  // 기준점으로 잡아 그리면 잘림/튐이 없다. 측정값을 *_FRAMES 표에 박아둬 getImageData
  // 없이 그린다 → file:// 에서도 동작. (등록 안 된 시트는 buildFramesFor가 거터 검출 — HTTP 한정)
  const SPRITE_COLS = 3, SPRITE_ROWS = 4;
  const DIR_ROW = { down: 0, left: 1, right: 2, up: 3 };
  const WALK_SEQ = [0, 1, 2, 1];   // 걷기/정지를 번갈아 → 걷는 것처럼 보임
  const PLAYER_H = 48;             // 월드 좌표 기준 캐릭터 높이(맵 그림 속 캐릭터의 2배)

  // 미리 측정한 프레임표 — 값=[sx, sy, sw, sh, fcx(발 중심X), fby(발 끝Y)]
  // 행=방향(down/left/right/up), 열=0·2 걷기 / 1 정지.
  const SET1_FRAMES = [
    [[100, 32, 245, 304, 222.0, 335], [445, 30, 243, 308, 566.0, 337], [780, 32, 243, 304, 901.0, 335]],
    [[131, 377, 183, 303, 222.0, 679], [478, 378, 177, 302, 566.0, 679], [809, 377, 186, 303, 901.5, 679]],
    [[130, 716, 186, 304, 222.5, 1019], [472, 716, 178, 303, 560.5, 1018], [808, 716, 188, 304, 901.5, 1019]],
    [[115, 1046, 214, 288, 221.5, 1333], [460, 1046, 214, 288, 566.5, 1333], [798, 1045, 209, 289, 902.0, 1333]]
  ];
  const SET3_FRAMES = [
    [[133, 40, 203, 284, 234.0, 323], [461, 45, 205, 274, 563.0, 318], [792, 40, 204, 283, 893.5, 322]],
    [[160, 382, 150, 266, 234.5, 647], [489, 382, 149, 266, 563.0, 647], [820, 381, 150, 268, 894.5, 648]],
    [[160, 714, 150, 268, 234.5, 981], [490, 711, 148, 272, 563.5, 982], [821, 713, 148, 268, 894.5, 980]],
    [[143, 1044, 185, 276, 235.0, 1319], [473, 1046, 183, 272, 564.0, 1317], [804, 1044, 183, 276, 895.0, 1319]]
  ];

  const CHAR_DEFS = {
    ddol: { src: "imgs/set1.png", w: 1122, h: 1402, table: SET1_FRAMES, label: "꿈돌이" },
    soon: { src: "imgs/set3.png", w: 1122, h: 1402, table: SET3_FRAMES, label: "꿈순이" }
  };
  const ORDER = ["ddol", "soon"];
  const chars = {};        // key -> { img, frames, scale, ready }
  let curChar = "ddol";

  function toFrames(table) {
    return table.map((row) =>
      row.map((a) => ({ sx: a[0], sy: a[1], sw: a[2], sh: a[3], fcx: a[4], fby: a[5] })));
  }
  function loadChar(key) {
    const def = CHAR_DEFS[key];
    const entry = { img: new Image(), frames: null, scale: 1, ready: false };
    chars[key] = entry;
    entry.img.onload = () => {
      if (entry.img.naturalWidth === def.w && entry.img.naturalHeight === def.h) {
        // 등록된 시트 → 미리 측정한 표 사용(픽셀 읽기 불필요 → file://)
        entry.frames = toFrames(def.table);
        entry.scale = PLAYER_H / entry.frames[0][1].sh;
      } else {
        // 크기가 다른(교체된) 시트 → 거터 검출(HTTP 한정), 차단되면 점 폴백
        const built = buildFramesFor(entry.img);
        entry.frames = built.frames; entry.scale = built.scale;
      }
      entry.ready = true;
      draw();
    };
    entry.img.src = def.src;
  }
  ORDER.forEach(loadChar);

  // 칩셋을 실제 칸 경계로 잘라 각 프레임의 캐릭터 바운딩박스를 구한다 (등록 안 된 시트용)
  function buildFramesFor(img) {
    const W = img.naturalWidth, H = img.naturalHeight;
    const off = document.createElement("canvas");
    off.width = W; off.height = H;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.drawImage(img, 0, 0);
    let data;
    try { data = octx.getImageData(0, 0, W, H).data; }
    catch (e) { return { frames: null, scale: 1 }; }   // 픽셀 접근 차단 시 점(원형) 폴백

    // 알파 투영: 열/행별 불투명 픽셀 수
    const colInk = new Array(W).fill(0), rowInk = new Array(H).fill(0);
    for (let y = 0; y < H; y++) {
      let o = (y * W) * 4 + 3;
      for (let x = 0; x < W; x++, o += 4) {
        if (data[o] > 40) { colInk[x]++; rowInk[y]++; }
      }
    }
    // 빈 거터로 끊어 실제 열/행 띠 검출 (불균일 시트 자동 대응)
    let colSpans = findRuns(colInk, 2);
    let rowSpans = findRuns(rowInk, 2);
    if (colSpans.length !== SPRITE_COLS) colSpans = evenSpans(W, SPRITE_COLS);
    if (rowSpans.length !== SPRITE_ROWS) rowSpans = evenSpans(H, SPRITE_ROWS);

    const out = [];
    for (let r = 0; r < SPRITE_ROWS; r++) {
      const [y0, y1] = rowSpans[r];
      const row = [];
      for (let c = 0; c < SPRITE_COLS; c++) {
        const [x0, x1] = colSpans[c];
        row.push(bboxIn(data, W, x0, y0, x1 + 1, y1 + 1));
      }
      out.push(row);
    }
    const ref = out[0][1].sh || out[0][0].sh;   // 정면 정지 프레임 높이를 기준 스케일로
    return { frames: out, scale: PLAYER_H / ref };
  }

  // 신호(투영)에서 thr 초과 구간을 [시작,끝] 배열로 — 빈 구간(거터)으로 분리
  function findRuns(sig, thr) {
    const runs = []; let s = -1;
    for (let i = 0; i < sig.length; i++) {
      if (sig[i] > thr) { if (s < 0) s = i; }
      else if (s >= 0) { runs.push([s, i - 1]); s = -1; }
    }
    if (s >= 0) runs.push([s, sig.length - 1]);
    return runs;
  }
  function evenSpans(total, n) {
    const a = [];
    for (let i = 0; i < n; i++) a.push([Math.floor(i * total / n), Math.floor((i + 1) * total / n) - 1]);
    return a;
  }
  // [x0,y0,x1,y1) 영역 안 알파 바운딩박스 → {sx,sy,sw,sh, 발중심 fcx, 발끝 fby}
  function bboxIn(data, W, x0, y0, x1, y1) {
    let minx = 1e9, miny = 1e9, maxx = -1, maxy = -1;
    for (let y = y0; y < y1; y++) {
      let o = (y * W + x0) * 4 + 3;
      for (let x = x0; x < x1; x++, o += 4) {
        if (data[o] > 40) {
          if (x < minx) minx = x; if (x > maxx) maxx = x;
          if (y < miny) miny = y; if (y > maxy) maxy = y;
        }
      }
    }
    if (maxx < 0) return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0, fcx: (x0 + x1) / 2, fby: y1 - 1 };
    return { sx: minx, sy: miny, sw: maxx - minx + 1, sh: maxy - miny + 1, fcx: (minx + maxx) / 2, fby: maxy };
  }

  // ── 가상 행사장 (월드 좌표 = 맵 이미지 픽셀) ──
  const WORLD = { w: 1536, h: 1024 };

  // ── 맵 데이터 ──
  // 화면에는 일반 map.png 한 장만 그린다.
  // 이동 가능/불가능 판정은 js/map-grid-data.js 의 blocked 격자를 최우선으로 사용한다.
  const MAP_DATA = {
    tile: 32,
    cols: WORLD.w / 32,
    rows: WORLD.h / 32,
    terrain: [
      "~~~~~~~~~~~~~~~~~~~~~~~~~~~....~~~~~~~~~~~~~~~~~",
      "~~~~~~~~~~~~~~~~~~~~~~~~~~......~~~~~~~~~~~~~~~~",
      "~~~~~~~~~~~~~~~~~~~~~~~~..........~~~~~~~~~~~~~~",
      "~~~~~~~~~~~~~~~~.....~~............~~~~~~~~~~~~~",
      "~~~~~~~~~~~~~~~.......~............~~~~~~~~~~~~~",
      "~~~~~~~~~~~~~~~....................~~.....~~~~~~",
      "~~~~~~~~~~~~~~..............................~~~~",
      "~~~~~~~~~~~~~..........~....................~~~~",
      "~.....~~~~~...........~~~........~..........~~~~",
      "~......~........~~.....~~.......~~~.........~~~~",
      "..............~~~..........~~...~~~........~~~~~",
      "............~~~~..................~~~....~~~~~~~",
      "~.........~~~~~.....................~~~~~~~~~~~~",
      "~.........~~~~~......................~~~~~~~~~~~",
      "..........~~~~~.......................~~~~~.....",
      "..........~~~~~.................................",
      "~........~~~~~~.................................",
      "~~.....~~~~~~~~.................................",
      "~~.....~~~~~~~~~................................",
      "~~......~~~~~~~~~~~.............................",
      "~~.......~~~~~~~~~~~~~..........................",
      "~~........~~~~~~~~~~~~..........................",
      "~~........~~~~~~~~~~~~..........................",
      "~~~..........~~~~~~~~...........................",
      "~~~~..........~~~~~.............................",
      "~~~~~~..........................................",
      "~~~~~~~.........................................",
      "~~~~~~~~~.......................................",
      "~~~~~~~~~~~.....................................",
      "~~~~~~~~~~~~~...................................",
      "~~~~~~~~~~~~~~~~................................",
      "~~~~~~~~~~~~~~~~~~.............................."
    ],
    // 부스(존) 데이터 제거됨.
    zones: [],
    staticColliders: []
  };

  // ── 일반 맵 이미지 + 에디터 충돌 격자 ──
  const MAP_IMAGE_URL = "imgs/map.png";
  const ABOVE_IMAGE_URL = "imgs/above.png?v=20260615";
  const CELL_WATER = 1;

  let mapReady = false;
  let aboveImageReady = false;
  let collisionGrid = buildStaticCollisionGrid();
  let editorCollisionGrid = buildEditorCollisionGrid(window.GMFEST_MAP_GRID);
  const mapImg = new Image();
  mapImg.onload = () => {
    mapReady = true;
    draw();
  };
  mapImg.onerror = () => {
    mapReady = false;
    draw();
  };
  mapImg.src = MAP_IMAGE_URL;
  const aboveImg = new Image();
  aboveImg.onload = () => {
    aboveImageReady = true;
    draw();
  };
  aboveImg.onerror = () => {
    aboveImageReady = false;
    draw();
  };
  aboveImg.src = ABOVE_IMAGE_URL;
  // 제출 폴더 루트에는 index.html만 남기기 때문에 별도 JSON fetch 없이 JS 번들 데이터를 우선 사용한다.
  if (!editorCollisionGrid) {
    console.warn("충돌 격자 데이터를 찾지 못해 예비 충돌 판정을 사용합니다.");
  }

  function buildStaticCollisionGrid() {
    // JS 격자 데이터가 없을 때만 쓰는 예비 충돌 그리드입니다.
    return MAP_DATA.terrain.map((row) =>
      Array.from(row, (ch) => ch === "~" ? CELL_WATER : 0)
    );
  }

  function buildEditorCollisionGrid(data) {
    if (!data) return null;
    const settings = data.type === "gmfest-map-editor-project" ? (data.settings || {}) : data;
    const layers = data.type === "gmfest-map-editor-project" ? (data.layers || {}) : data;
    if (!Array.isArray(layers.blocked)) return null;
    const tile = Number(settings.tile);
    const cols = Number(settings.cols);
    const rows = Number(settings.rows);
    if (!tile || !cols || !rows) return null;
    if (cols * tile < WORLD.w || rows * tile < WORLD.h) return null;
    if (layers.blocked.length < rows) return null;
    const above = Array.isArray(layers.above) && layers.above.length >= rows ? layers.above : null;
    let aboveObjects = Array.isArray(layers.aboveObjects) ? layers.aboveObjects.map(normalizeAboveObject).filter(Boolean) : [];
    if (!aboveObjects.length && above) aboveObjects = buildAboveObjectsFromGrid({ tile, cols, rows, above });
    return { tile, cols, rows, blocked: layers.blocked, above, aboveObjects };
  }

  function normalizeAboveObject(obj) {
    if (!obj) return null;
    const x = Math.round(Number(obj.x));
    const y = Math.round(Number(obj.y));
    const w = Math.round(Number(obj.w));
    const h = Math.round(Number(obj.h));
    const depthY = Math.round(Number(obj.depthY));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(depthY)) return null;
    if (w <= 0 || h <= 0) return null;
    const cx = Math.max(0, Math.min(WORLD.w - 1, x));
    const cy = Math.max(0, Math.min(WORLD.h - 1, y));
    return {
      id: obj.id || "",
      x: cx,
      y: cy,
      w: Math.max(1, Math.min(WORLD.w - cx, w)),
      h: Math.max(1, Math.min(WORLD.h - cy, h)),
      depthY: Math.max(0, Math.min(WORLD.h, depthY))
    };
  }

  function buildAboveObjectsFromGrid(grid) {
    const seen = Array.from({ length:grid.rows }, () => new Uint8Array(grid.cols));
    const out = [];
    for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) {
      if (!grid.above[r] || !grid.above[r][c] || seen[r][c]) continue;
      const q = [[r, c]];
      seen[r][c] = 1;
      let minR = r, maxR = r, minC = c, maxC = c;
      for (let i = 0; i < q.length; i++) {
        const [cr, cc] = q[i];
        minR = Math.min(minR, cr);
        maxR = Math.max(maxR, cr);
        minC = Math.min(minC, cc);
        maxC = Math.max(maxC, cc);
        for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nc < 0 || nr >= grid.rows || nc >= grid.cols) continue;
          if (seen[nr][nc] || !grid.above[nr] || !grid.above[nr][nc]) continue;
          seen[nr][nc] = 1;
          q.push([nr, nc]);
        }
      }
      out.push({
        id: "auto-" + out.length,
        x: minC * grid.tile,
        y: minR * grid.tile,
        w: (maxC - minC + 1) * grid.tile,
        h: (maxR - minR + 1) * grid.tile,
        depthY: (maxR + 1) * grid.tile
      });
    }
    return out;
  }

  function editorGridBlocked(px, py) {
    if (!editorCollisionGrid) return false;
    const gx = Math.floor(px / editorCollisionGrid.tile);
    const gy = Math.floor(py / editorCollisionGrid.tile);
    if (gx < 0 || gy < 0 || gx >= editorCollisionGrid.cols || gy >= editorCollisionGrid.rows) return true;
    return !!(editorCollisionGrid.blocked[gy] && editorCollisionGrid.blocked[gy][gx]);
  }

  function editorGridAbove(gx, gy) {
    if (!editorCollisionGrid || !editorCollisionGrid.above) return false;
    return !!(editorCollisionGrid.above[gy] && editorCollisionGrid.above[gy][gx]);
  }

  // 파스텔 라이트 블루 팔레트
  const C = {
    ground:    "#cfe2fb",
    grid:      "rgba(74,127,208,.10)",
    lawn:      "#bcd6f7",
    lawnDot:   "rgba(74,127,208,.20)",
    path:      "rgba(255,255,255,.55)",
    booth:     "#ffffff",
    boothEdge: "rgba(74,127,208,.55)",
    boothSeen: "#dcebff",
    seenEdge:  "#3a6fc0",
    label:     "#2f5aa0",
    tree:      "#bfe6c6",
    treeEdge:  "rgba(101,176,118,.9)",
    fence:     "rgba(74,127,208,.30)",
    npc:       "rgba(74,127,208,.45)",
    player:    "#2f6bd6",
    playerRing:"#ffffff",
    accent:    "#4a7fd0"
  };

  // 부스(존) 시스템은 제거됨 — 설명 카드·도장판·방문 배지·클리어 로직 없음.

  // 완성 맵 이미지를 배경으로 쓰므로 절차적 잔디/보행로/가로수/NPC는 비운다.
  const LAWN = { x: 0, y: 0, w: 0, h: 0 };
  const PATHS = [];
  const SOLIDS = [];
  const TREES = [];
  const NPCS = [];
  // 픽셀 마스크를 만들 수 없는 환경에서는 주요 오브젝트 밑동 사각형을 안전망으로 사용합니다.
  const BLOCKED = MAP_DATA.staticColliders;

  const R = 16;             // 플레이어 충돌 반지름(캐릭터 크기에 맞춤)
  const SPEED = 2.7;        // 이동 속도(px/frame)
  const VIEW_H = 760;       // 화면에 보이는 월드 세로 길이(줌 기준)
  const START_POINT = { x: 812, y: 524, dir: "up" };
  let player, started, won, view, raf;
  let pxW = 0, pxH = 0, scale = 1, vw = 0, vh = 0;
  let walkTick = 0, walkIdx = 0;   // 걷기 애니메이션 상태
  const keys = Object.create(null);
  // 터치(포인터) 이동 — 화면을 누른 방향으로 캐릭터가 이동. 손을 떼면 정지.
  const pointer = { active: false, x: 0, y: 0 };
  const POINTER_DEADZONE = 14;     // 캐릭터 바로 위를 누르면 떨림 없이 정지(월드 px)
  const isTouch = !!(window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);

  function reset() {
    started = false;
    const start = findOpenPoint(START_POINT);
    player = { x: start.x, y: start.y, dir: START_POINT.dir, moving: false };
    started = false;
    won = false;
    walkTick = 0;
    walkIdx = 0;
  }

  // ── 캔버스를 스테이지 전체(가로·세로)에 맞춤 + 줌 배율 계산 ──
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    pxW = w; pxH = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    scale = Math.max(w / WORLD.w, h / VIEW_H);
    vw = w / scale;
    vh = h / scale;
    draw();
  }

  // 발치(foot) 충돌 프로브 — 캐릭터 '발 점' 주변 작은 풋프린트. 모두 땅이어야 통행.
  function footProbes(px, py) {
    const side = R * 0.375;   // ≈6px
    const front = R * 0.25;   // ≈4px
    return [
      [px, py],
      [px - side, py],
      [px + side, py],
      [px, py - front],
      [px, py + front]
    ];
  }

  // JS 격자 데이터가 없을 때 쓰는 32px 예비 충돌 판정입니다.
  function gridWater(px, py) {
    if (!collisionGrid) return false;
    const gx = Math.floor(px / MAP_DATA.tile);
    const gy = Math.floor(py / MAP_DATA.tile);
    if (gx < 0 || gy < 0 || gx >= MAP_DATA.cols || gy >= MAP_DATA.rows) return true;
    return !!((collisionGrid[gy][gx] || 0) & CELL_WATER);
  }

  function maskIndex(px, py) {
    const x = Math.max(0, Math.min(WORLD.w - 1, px | 0));
    const y = Math.max(0, Math.min(WORLD.h - 1, py | 0));
    return y * WORLD.w + x;
  }

  // 이동 가능한 위치인가? JS 격자 데이터가 있으면 그 값을 최우선으로 사용합니다.
  function onLand(px, py) {
    if (editorCollisionGrid) return !editorGridBlocked(px, py);
    return !gridWater(px, py);
  }

  function blocked(px, py) {
    // 월드 경계
    if (px < R || py < R || px > WORLD.w - R || py > WORLD.h - R) return true;
    // 발치 프로브 중 하나라도 차단 칸이면 이동을 막습니다.
    return footProbes(px, py).some(([x, y]) => !onLand(x, y));
  }

  function clampX(x) { return Math.max(R, Math.min(WORLD.w - R, x)); }
  function clampY(y) { return Math.max(R, Math.min(WORLD.h - R, y)); }

  // 콜라이더 표면의 바깥 법선(normal)을 추정한다.
  // 플레이어 주위를 둥글게 샘플해 '막힌 방향'들의 반대쪽을 평균내면,
  // 픽셀/사선/곡선 콜라이더의 국소 곡률을 반영한 표면 법선이 나온다.
  function collisionNormal(px, py) {
    let nx = 0, ny = 0, hits = 0;
    const RINGS = [R * 0.7, R];
    const SAMPLES = 12;
    for (const rr of RINGS) {
      for (let i = 0; i < SAMPLES; i++) {
        const a = (i / SAMPLES) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        if (!onLand(px + ca * rr, py + sa * rr)) {  // 막힌 방향 → 법선은 그 반대
          nx -= ca; ny -= sa; hits++;
        }
      }
    }
    if (!hits) return null;
    const len = Math.hypot(nx, ny);
    if (len < 1e-6) return null;
    return { x: nx / len, y: ny / len };
  }

  // 속도 (vx,vy) 를 X·Y 축으로 분리해 각각 가능한 만큼만 이동한다.
  function axisMove(vx, vy) {
    let moved = false;
    if (vx) { const ax = clampX(player.x + vx); if (!blocked(ax, player.y)) { player.x = ax; moved = true; } }
    if (vy) { const ay = clampY(player.y + vy); if (!blocked(player.x, ay)) { player.y = ay; moved = true; } }
    return moved;
  }

  // 충돌 시 정지하지 않고 벽 표면을 따라 미끄러지게 한다.
  function moveWithSlide(vx, vy) {
    // 1) 의도한 전체 이동이 비어 있으면 그대로 이동.
    const nx = clampX(player.x + vx), ny = clampY(player.y + vy);
    if (!blocked(nx, ny)) { player.x = nx; player.y = ny; return; }

    // 2) 막혔으면 표면 법선을 구해 접선 방향으로 속도를 투영 → 미끄러짐.
    const n = collisionNormal(player.x, player.y);
    if (n) {
      const dot = vx * n.x + vy * n.y;
      if (dot < 0) {                         // 벽을 향해 파고들 때만 투영
        const sx = vx - dot * n.x;           // 법선 성분 제거 → 접선 성분만 남음
        const sy = vy - dot * n.y;
        if (sx || sy) {
          const tx = clampX(player.x + sx), ty = clampY(player.y + sy);
          if (!blocked(tx, ty)) { player.x = tx; player.y = ty; return; }
          // 접선 전체 이동이 막히면(곡선·모서리) 접선 속도를 축 분리해
          // 가능한 성분만 계속 흘려보낸다 → 매 프레임 벽을 따라 이어서 미끄러짐.
          if (axisMove(sx, sy)) return;
        }
      }
    }

    // 3) 폴백: 법선 추정이 애매할 때는 원래 속도를 축 분리해 이동.
    axisMove(vx, vy);
  }

  function findOpenPoint(origin) {
    if (!blocked(origin.x, origin.y)) return { x: origin.x, y: origin.y };
    const step = (editorCollisionGrid && editorCollisionGrid.tile) || MAP_DATA.tile;
    const maxRadius = Math.max(WORLD.w, WORLD.h);
    for (let radius = step; radius <= maxRadius; radius += step) {
      for (let y = origin.y - radius; y <= origin.y + radius; y += step) {
        for (let x = origin.x - radius; x <= origin.x + radius; x += step) {
          if (Math.abs(x - origin.x) !== radius && Math.abs(y - origin.y) !== radius) continue;
          const px = Math.max(R, Math.min(WORLD.w - R, x));
          const py = Math.max(R, Math.min(WORLD.h - R, y));
          if (!blocked(px, py)) return { x: px, y: py };
        }
      }
    }
    return { x: origin.x, y: origin.y };
  }

  function ensurePlayerOnLand() {
    if (!player || !blocked(player.x, player.y)) return;
    const safe = findOpenPoint(player);
    player.x = safe.x;
    player.y = safe.y;
  }

  function update() {
    let vx = 0, vy = 0;
    if (keys.up) vy -= 1;
    if (keys.down) vy += 1;
    if (keys.left) vx -= 1;
    if (keys.right) vx += 1;

    // 키 입력이 없고 화면을 누르고 있으면, 누른 지점 방향으로 이동.
    // 누른 화면 좌표를 월드 좌표로 환산해 캐릭터→대상 방향을 속도로 쓴다.
    // 장애물은 moveWithSlide 가 처리(막히면 멈추거나 벽을 따라 미끄러짐).
    if (!vx && !vy && pointer.active && view) {
      const tx = view.x + pointer.x / scale;
      const ty = view.y + pointer.y / scale;
      const dx = tx - player.x, dy = ty - player.y;
      if (Math.hypot(dx, dy) > POINTER_DEADZONE) { vx = dx; vy = dy; }
    }

    player.moving = !!(vx || vy);
    if (vx || vy) {
      started = true;
      // 방향(대각선이면 상하 우선) — 칩셋 행 선택용
      if (vx < 0) player.dir = "left"; else if (vx > 0) player.dir = "right";
      if (vy < 0) player.dir = "up";  else if (vy > 0) player.dir = "down";
      // 걷기 프레임 진행
      if (++walkTick % 8 === 0) walkIdx = (walkIdx + 1) % WALK_SEQ.length;

      const len = Math.hypot(vx, vy) || 1;
      vx = (vx / len) * SPEED;
      vy = (vy / len) * SPEED;

      moveWithSlide(vx, vy);
    } else {
      walkTick = 0;
      walkIdx = 0;
    }

    for (const n of NPCS) {
      n.a += (Math.random() - 0.5) * 0.3;
      n.x += Math.cos(n.a) * n.sp;
      n.y += Math.sin(n.a) * n.sp;
      if (n.x < 40 || n.x > WORLD.w - 40) n.a = Math.PI - n.a;
      if (n.y < 40 || n.y > WORLD.h - 40) n.a = -n.a;
      n.x = Math.max(40, Math.min(WORLD.w - 40, n.x));
      n.y = Math.max(40, Math.min(WORLD.h - 40, n.y));
    }
  }

  function camera() {
    let cx = player.x - vw / 2, cy = player.y - vh / 2;
    cx = (WORLD.w <= vw) ? (WORLD.w - vw) / 2 : Math.max(0, Math.min(WORLD.w - vw, cx));
    cy = (WORLD.h <= vh) ? (WORLD.h - vh) / 2 : Math.max(0, Math.min(WORLD.h - vh, cy));
    return { x: cx, y: cy };
  }

  // 플레이어 — 캐릭터 칩셋 스프라이트 (발 중심 기준 정렬 → 프레임 전환 시 튐 없음)
  function drawPlayer() {
    const sp = chars[curChar];
    if (sp && sp.ready && sp.frames) {
      const col = player.moving ? WALK_SEQ[walkIdx] : 1;     // 멈추면 정지 프레임
      const row = DIR_ROW[player.dir] != null ? DIR_ROW[player.dir] : 0;
      const f = sp.frames[row][col];
      const sf = sp.scale;
      const dw = f.sw * sf, dh = f.sh * sf;
      const dx = player.x - (f.fcx - f.sx) * sf;   // 캐릭터 가로 중심 → player.x
      const dy = player.y - (f.fby - f.sy) * sf;   // 발 끝 → player.y
      ctx.fillStyle = "rgba(47,75,115,.18)";       // 바닥 그림자
      ctx.beginPath();
      ctx.ellipse(player.x, player.y, R * 1.2, R * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(sp.img, f.sx, f.sy, f.sw, f.sh, dx, dy, dw, dh);
    } else {
      ctx.beginPath();
      ctx.arc(player.x, player.y, R, 0, Math.PI * 2);
      ctx.fillStyle = C.player;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = C.playerRing;
      ctx.stroke();
    }
  }

  // 맵 이미지를 카메라 뷰에 해당하는 부분만 잘라 그린다(원본 축소 로딩 X).
  // 월드 변환(scale/translate)이 걸린 상태에서 호출 → dest 는 월드 좌표.
  function drawMapImage(img) {
    const iw = img && (img.naturalWidth || img.width);
    const ih = img && (img.naturalHeight || img.height);
    if (!iw) return;
    const kx = iw / WORLD.w, ky = ih / WORLD.h;
    const sx = Math.max(0, view.x), sy = Math.max(0, view.y);
    const sw = Math.min(WORLD.w - sx, vw), sh = Math.min(WORLD.h - sy, vh);
    if (sw <= 0 || sh <= 0) return;
    ctx.drawImage(img, sx * kx, sy * ky, sw * kx, sh * ky, sx, sy, sw, sh);
  }

  function drawAboveTiles(img) {
    if (!editorCollisionGrid || !editorCollisionGrid.above) return;
    const iw = img && (img.naturalWidth || img.width);
    const ih = img && (img.naturalHeight || img.height);
    if (!iw) return;
    const tile = editorCollisionGrid.tile;
    const kx = iw / WORLD.w;
    const ky = ih / WORLD.h;
    const x0 = Math.max(0, Math.floor(view.x / tile));
    const y0 = Math.max(0, Math.floor(view.y / tile));
    const x1 = Math.min(editorCollisionGrid.cols - 1, Math.ceil((view.x + vw) / tile));
    const y1 = Math.min(editorCollisionGrid.rows - 1, Math.ceil((view.y + vh) / tile));
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      if (!editorGridAbove(gx, gy)) continue;
      const x = gx * tile;
      const y = gy * tile;
      ctx.drawImage(img, x * kx, y * ky, tile * kx, tile * ky, x, y, tile, tile);
    }
  }

  function aboveObjects() {
    return editorCollisionGrid && Array.isArray(editorCollisionGrid.aboveObjects)
      ? editorCollisionGrid.aboveObjects
      : [];
  }

  function drawAboveObject(img, obj) {
    const iw = img && (img.naturalWidth || img.width);
    const ih = img && (img.naturalHeight || img.height);
    if (!iw) return;
    if (obj.x + obj.w < view.x || obj.y + obj.h < view.y || obj.x > view.x + vw || obj.y > view.y + vh) return;
    const kx = iw / WORLD.w;
    const ky = ih / WORLD.h;
    ctx.drawImage(img, obj.x * kx, obj.y * ky, obj.w * kx, obj.h * ky, obj.x, obj.y, obj.w, obj.h);
  }

  // 캐릭터 하단(player.y)과 각 오브젝트 하단(depthY)을 비교해 가림 순서를 정한다.
  // map.png 는 이미 모든 오브젝트를 그려둔 완성 맵이므로, 캐릭터가 오브젝트 기준선보다
  // "위"(player.y < depthY)에 있을 때만 above.png 의 해당 조각을 캐릭터 위에 덮어 가린다.
  // 캐릭터가 기준선보다 아래(앞)면 map.png 의 밑동을 캐릭터가 자연스럽게 가리므로 다시 그리지 않는다.
  // 여러 위 오브젝트가 겹칠 때를 대비해 depthY 오름차순(먼 것 먼저)으로 그린다.
  function drawAboveObjects() {
    if (!aboveImageReady) return false;
    const list = aboveObjects();
    if (!list.length) return false;
    const sorted = list.slice().sort((a, b) => a.depthY - b.depthY);
    for (const obj of sorted) {
      if (player.y < obj.depthY) drawAboveObject(aboveImg, obj);
    }
    return true;
  }

  function drawLegacyAboveLayer() {
    if (mapReady) drawAboveTiles(mapImg);
  }

  function draw() {
    if (!pxW || !pxH) return;
    view = camera();
    ctx.clearRect(0, 0, pxW, pxH);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-view.x, -view.y);

    if (mapReady) {
      drawMapImage(mapImg);
    } else {
      ctx.fillStyle = C.ground;
      ctx.fillRect(view.x, view.y, vw, vh);   // 로드 전 임시 배경
    }

    // 플레이어 — 캐릭터 칩셋 스프라이트 (발 중심 기준 정렬 → 프레임 전환 시 튐 없음)
    drawPlayer();
    // above.png 위 오브젝트로 가림. 위 오브젝트가 없거나 above.png 가 없으면 옛 ★타일 가림으로 폴백.
    if (!drawAboveObjects()) drawLegacyAboveLayer();

    ctx.restore();

    // 시작 전 안내 — 축제 체험 문구와 조작 방법을 캔버스 중앙에 표시합니다.
    if (!started) {
      const base = Math.min(pxW, pxH);
      const headline = "축제를 직접 돌아다니면서 체험해보세요!";
      let headlineSize = Math.round(base * 0.07);
      ctx.font = "900 " + headlineSize + "px " + FONT;
      while (ctx.measureText(headline).width > pxW * 0.9 && headlineSize > 24) {
        headlineSize -= 2;
        ctx.font = "900 " + headlineSize + "px " + FONT;
      }
      ctx.fillStyle = "rgba(120,170,235,.32)";
      ctx.fillRect(0, 0, pxW, pxH);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(47,107,214,.5)";
      ctx.shadowBlur = 14;
      ctx.lineWidth = Math.max(5, Math.round(headlineSize * 0.14));
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#246bd7";
      ctx.strokeText(headline, pxW / 2, pxH / 2 - 34);
      ctx.fillText(headline, pxW / 2, pxH / 2 - 34);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255,255,255,.92)";
      ctx.font = "800 " + Math.round(base * 0.04) + "px " + FONT;
      ctx.fillText(isTouch ? "터치한 방향으로 이동" : "WASD · 방향키로 이동", pxW / 2, pxH / 2 + 52);
    }
  }

  // ── 다시 플레이하기 ──
  function replay() {
    document.body.classList.remove("sim-won");
    logo.classList.remove("is-shown");
    logo.hidden = true;
    stage.hidden = false;
    stage.classList.remove("is-clear");
    for (const k in keys) keys[k] = false;
    reset();
    resize();
  }

  function loop() {
    if (!won) { update(); draw(); }
    raf = requestAnimationFrame(loop);
  }

  // ── 입력 ──
  const KEYMAP = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    w: "up", s: "down", a: "left", d: "right",
    W: "up", S: "down", A: "left", D: "right"
  };
  window.addEventListener("keydown", (e) => {
    const k = KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    keys[k] = true;
  }, { passive: false });
  window.addEventListener("keyup", (e) => {
    const k = KEYMAP[e.key];
    if (k) keys[k] = false;
  });

  // 모바일/클릭용 방향 패드 (숨겨져 있어도 동작 유지)
  document.querySelectorAll("[data-move]").forEach((btn) => {
    const dir = btn.dataset.move;
    const on  = (e) => { e.preventDefault(); keys[dir] = true; };
    const off = (e) => { e.preventDefault(); keys[dir] = false; };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointerleave", off);
    btn.addEventListener("pointercancel", off);
  });

  // ── 터치/포인터로 이동 ── 화면을 누른 방향으로 캐릭터가 이동.
  function setPointerFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;   // 좌클릭/터치만
    setPointerFromEvent(e);
    pointer.active = true;
    started = true;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active) return;
    setPointerFromEvent(e);
    e.preventDefault();
  });
  const endPointer = () => { pointer.active = false; };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("lostpointercapture", endPointer);

  const replayBtn = document.getElementById("simReplay");
  replayBtn && replayBtn.addEventListener("click", replay);

  // 캐릭터 전환 버튼 (꿈돌이 ↔ 꿈순이) — 버튼엔 "바꿀 대상" 이름을 보여줌
  const charBtn = document.getElementById("charToggle");
  function updateCharBtn() {
    if (!charBtn) return;
    const next = ORDER[(ORDER.indexOf(curChar) + 1) % ORDER.length];
    charBtn.textContent = CHAR_DEFS[next].label;
    charBtn.setAttribute("aria-label", CHAR_DEFS[next].label + "로 변경");
  }
  if (charBtn) {
    updateCharBtn();
    charBtn.addEventListener("click", () => {
      curChar = ORDER[(ORDER.indexOf(curChar) + 1) % ORDER.length];
      updateCharBtn();
      draw();
    });
  }

  window.addEventListener("resize", resize);

  // 물마루체가 로드되면 캔버스 텍스트를 다시 그림
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => draw());
  }

  // ── 검증용 디버그 훅 (테스트 전용) ──
  // 콘솔/자동화에서 충돌·도달성(클리어 가능 여부)을 점검할 수 있게 내부 상태를 노출한다.
  window.__festDebug = {
    WORLD,
    tile: editorCollisionGrid ? editorCollisionGrid.tile : MAP_DATA.tile,
    blocked: (x, y) => blocked(x, y),
    start: () => findOpenPoint(START_POINT),
    maskReady: () => false,
    editorGridReady: () => !!editorCollisionGrid,
    aboveReady: () => !!(editorCollisionGrid && editorCollisionGrid.above),
    aboveImageReady: () => aboveImageReady,
    aboveLayerSource: () => aboveImageReady ? "imgs/above.png depth objects" : "grid above tiles",
    aboveObjectCount: () => aboveObjects().length,
    aboveCount: () => {
      if (!editorCollisionGrid || !editorCollisionGrid.above) return 0;
      let n = 0;
      for (const row of editorCollisionGrid.above) for (const v of row) if (v) n++;
      return n;
    },
    gridSource: () => editorCollisionGrid ? "js/map-grid-data.js" : "terrain",
    onLand: (x, y) => onLand(x, y),
    landPixelCount: () => -1,
    playerPos: () => player ? { x: player.x, y: player.y } : null,
    setPlayer: (x, y) => { if (player) { player.x = x; player.y = y; started = true; draw(); } },
    aboveObjectList: () => aboveObjects().map((o) => ({ id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, depthY: o.depthY }))
  };

  reset();
  resize();
  loop();
})();
