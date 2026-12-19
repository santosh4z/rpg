const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false; // keeps pixel art sharp

// View size. Bigger numbers = more zoomed out.
// 1200 x 900 shows 12 x 9 tiles. Keep the 4:3 ratio.
const VW = 1200, VH = 900;
const world = { w: MAP[0].length * TILE, h: MAP.length * TILE };

const RUN_MULT = 1.4;   // speed while B is held (1.4 = 40% faster)

const player = {
  x: 2.5 * TILE, y: 1.5 * TILE, r: 34, speed: 8,
  dir: "down",    // which way the character faces
  dist: 0,        // distance walked since the last stop (drives the animation)
  moving: false,
};
const camera = { x: 0, y: 0 };
const keys = { up: false, down: false, left: false, right: false, run: false };

/* ================= CHARACTER SPRITE ================= */

const SPRITE_H = 120;   // how tall the character is drawn (game pixels)
const STEP_DIST = 36;   // distance per animation frame (smaller = faster legs)
const WALK = [0, 1, 2, 1];                       // column order of a walk cycle
const DIR_ROW = { down: 0, left: 1, right: 2, up: 3 };  // row of each direction
const IDLE_FRAME = 1;   // middle column = standing

const sprite = new Image();
sprite.ready = false;
sprite.onload = () => { sprite.ready = true; };
sprite.src = "player.png";

function drawPlayer() {
  const px = player.x - camera.x;
  const py = player.y - camera.y;

  // Fallback: the old ball, if player.png is missing
  if (!sprite.ready) {
    ctx.beginPath();
    ctx.arc(px, py, player.r, 0, Math.PI * 2);
    ctx.fillStyle = "#e53935";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    return;
  }

  const fw = sprite.width / 3;
  const fh = sprite.height / 4;
  const scale = SPRITE_H / fh;
  const dw = fw * scale;

  const col = player.moving
    ? WALK[Math.floor(player.dist / STEP_DIST) % WALK.length]
    : IDLE_FRAME;
  const row = DIR_ROW[player.dir];

  // Feet sit at the bottom of the collision box
  const dx = Math.round(px - dw / 2);
  // Small up-down bounce while walking
  const bob = player.moving ? -Math.abs(Math.sin(player.dist / STEP_DIST * Math.PI)) * (keys.run ? 4 : 3) : 0;
  const dy = Math.round(py + player.r - SPRITE_H + bob);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sprite, col * fw, row * fh, fw, fh, dx, dy, Math.round(dw), SPRITE_H);
  ctx.imageSmoothingEnabled = false;
  if (feetInWater()) drawWaterline(col * fw, row * fh, fw, fh, dx, dy, dw);
}

/* ================= INPUT ================= */

const keyMap = {
  ArrowUp: "up", w: "up", ArrowDown: "down", s: "down",
  ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right",
};

window.addEventListener("keydown", (e) => {
  if (keyMap[e.key]) { keys[keyMap[e.key]] = true; e.preventDefault(); }
  if (e.key === "x" || e.key === "Shift") keys.run = true;                 // B
  if ((e.key === "z" || e.key === "Enter" || e.key === " ") && !e.repeat) { // A
    interact();
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => {
  if (keyMap[e.key]) keys[keyMap[e.key]] = false;
  if (e.key === "x" || e.key === "Shift") keys.run = false;
});

// Hooks a button to "pressed" and "released" actions (touch and mouse)
function bindButton(id, onDown, onUp) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const press = (e) => { e.preventDefault(); onDown(); };
  const release = (e) => { e.preventDefault(); if (onUp) onUp(); };
  btn.addEventListener("touchstart", press, { passive: false });
  btn.addEventListener("touchend", release);
  btn.addEventListener("touchcancel", release);
  btn.addEventListener("mousedown", press);
  btn.addEventListener("mouseup", release);
  btn.addEventListener("mouseleave", release);
}

["up", "down", "left", "right"].forEach((dir) => {
  bindButton(dir, () => { keys[dir] = true; }, () => { keys[dir] = false; });
});
bindButton("btnB", () => { keys.run = true; }, () => { keys.run = false; });
bindButton("btnA", () => { interact(); });

// Letter at a map position (undefined outside the map)
const getCh = (c, r) => (MAP[r] || "")[c];

// Outside the map = blocked, so you can never walk off the edge
const OUTSIDE = { name: "", color: "#000", solid: true };

function tileAt(col, row) {
  return TILES[getCh(col, row)] || OUTSIDE;
}

// Trees only block their trunk (small box at the bottom of the tile),
// not the whole tile. Change these numbers to resize it.
const TRUNK_HALF_W = 16;    // half width of the trunk box
const TRUNK_TOP = 52;       // trunk box starts this far down the tile
const TRUNK_BOTTOM = 92;    // and ends here

function blocked(x, y) {
  const r = player.r;
  const pts = [[x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r]];
  const hitTile = pts.some(([px, py]) => {
    const t = tileAt(Math.floor(px / TILE), Math.floor(py / TILE));
    // trees are handled below; deep water blocks, shallow water can be walked in
    return (t.solid && !t.sprite) || (t.water && isDeepWater(Math.floor(px / TILE), Math.floor(py / TILE)));
  });
  if (hitTile) return true;

  // Trunk boxes of nearby trees (box-to-box check)
  const c0 = Math.floor((x - r) / TILE) - 1, c1 = Math.floor((x + r) / TILE) + 1;
  const r0 = Math.floor((y - r) / TILE) - 1, r1 = Math.floor((y + r) / TILE) + 1;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const t = tileAt(col, row);
      if (!(t.solid && t.sprite)) continue;
      const off = treeOffset(col, row);
      const cx = (col + 0.5) * TILE + off.x;
      const left = cx - TRUNK_HALF_W, right = cx + TRUNK_HALF_W;
      const top = row * TILE + TRUNK_TOP + off.y, bottom = row * TILE + TRUNK_BOTTOM + off.y;
      if (x + r > left && x - r < right && y + r > top && y - r < bottom) return true;
    }
  }
  return false;
}

/* ================= PICKUPS (small sticks and rocks) ================= */

const PICK_CHANCE = 10;     // percent of grass tiles that hold an item
const PICK_RANGE = 110;     // how close you must be to pick one up (A button)
const PICK_KINDS = {
  stick: { file: "sticks.png", frames: 6, width: 44, label: "Stick" },
  rock:  { file: "rocks.png",  frames: 6, width: 38, label: "Rock" },
  fiber: { file: "fiber.png",  frames: 1, width: 38, label: "Fiber" },
  berry: { file: "berry.png",  frames: 1, width: 26, label: "Berry" },
};
Object.values(PICK_KINDS).forEach((k) => {
  k.ready = false;
  k.image = new Image();
  k.image.onload = () => { k.fw = k.image.width / k.frames; k.fh = k.image.height; k.ready = true; };
  k.image.src = k.file;
});

const EMPTY_INV = { stick: 0, rock: 0, fiber: 0, berry: 0 };
let inv = { ...EMPTY_INV };
let dayCount = 1;
let taken = new Set();      // "col,row" of items already picked up

// Item on a grass tile (same every time), or null
function pickupAt(c, r) {
  if (getCh(c, r) !== "." || taken.has(c + "," + r)) return null;
  const h = hash(c * 17 + 5, r * 31 + 9);
  if (h % 100 >= PICK_CHANCE) return null;
  const kind = (h >>> 8) & 1 ? "rock" : "stick";
  return {
    kind, frame: (h >>> 12) % 6,
    x: (c + 0.5) * TILE + (((h >>> 16) % 41) - 20),
    y: (r + 0.5) * TILE + (((h >>> 22) % 41) - 20),
    key: c + "," + r,
  };
}

function drawPickups() {
  const c0 = Math.floor(camera.x / TILE), c1 = Math.ceil((camera.x + VW) / TILE);
  const r0 = Math.floor(camera.y / TILE), r1 = Math.ceil((camera.y + VH) / TILE);
  ctx.imageSmoothingEnabled = false;
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const it = pickupAt(c, r);
      if (!it) continue;
      const k = PICK_KINDS[it.kind];
      if (!k.ready) continue;
      const s = k.width / k.fw, dh = k.fh * s;
      ctx.drawImage(k.image, it.frame * k.fw, 0, k.fw, k.fh,
        Math.round(it.x - camera.x - k.width / 2), Math.round(it.y - camera.y - dh / 2),
        Math.round(k.width), Math.round(dh));
    }
  }
}

// Bushes can hold fiber (green bushes, 20%) or berries (red bushes, 10%)
const RED_BUSH_FRAMES = [6, 7, 8];     // frames of bushes.png that are red
const FIBER_CHANCE = 20, BERRY_CHANCE = 10;

function bushItemAt(c, r) {
  if (getCh(c, r) !== "#" || taken.has("b" + c + "," + r)) return null;
  const f = pickFrame(SPRITES.bush, c, r);
  const red = RED_BUSH_FRAMES.includes(f);
  const h = hash(c * 23 + 11, r * 37 + 5) % 100;
  if (h >= (red ? BERRY_CHANCE : FIBER_CHANCE)) return null;
  const cx = (c + 0.5) * TILE, base = (r + 1) * TILE - 6;
  return {
    kind: red ? "berry" : "fiber",
    x: cx, y: base - 24,                              // where you pick it up
    vx: cx + (red ? 14 : -24), vy: base - (red ? 30 : 2),   // where it is drawn
    key: "b" + c + "," + r,
  };
}

function drawBushItem(c, r) {
  const it = bushItemAt(c, r);
  if (!it) return;
  const k = PICK_KINDS[it.kind];
  if (!k.ready) return;
  const dw = k.width, dh = dw * k.fh / k.fw;
  const bob = Math.sin(performance.now() / 500 + c) * 1.5;
  ctx.drawImage(k.image, 0, 0, k.fw, k.fh,
    Math.round(it.vx - camera.x - dw / 2), Math.round(it.vy - camera.y - dh + bob),
    Math.round(dw), Math.round(dh));
}

// Picks up the closest item near the player. Returns true if it did.
function tryPickup() {
  const pc = Math.floor(player.x / TILE), pr = Math.floor(player.y / TILE);
  let best = null, bd = PICK_RANGE;
  for (let r = pr - 2; r <= pr + 2; r++) {
    for (let c = pc - 2; c <= pc + 2; c++) {
      const it = pickupAt(c, r) || bushItemAt(c, r);
      if (!it) continue;
      const d = Math.hypot(it.x - player.x, it.y - (player.y + player.r / 2));
      if (d < bd) { bd = d; best = it; }
    }
  }
  if (!best) return false;
  // You must stand still to pick something up (not while walking or running)
  if (player.moving || keys.left || keys.right || keys.up || keys.down) {
    showToast("Stand still to pick up");
    return true;
  }
  taken.add(best.key);
  inv[best.kind]++;
  showToast("+1 " + PICK_KINDS[best.kind].label);
  return true;
}

// Inventory bar: 10 slots, bottom middle
const SLOTS = 10, SLOT = 62, SLOT_GAP = 6;

function drawHud() {
  const total = SLOTS * SLOT + (SLOTS - 1) * SLOT_GAP;
  const x0 = (VW - total) / 2, y0 = VH - SLOT - 18;
  const items = [];
  Object.keys(inv).forEach((k) => { if (inv[k] > 0) items.push(k); });

  for (let i = 0; i < SLOTS; i++) {
    const x = x0 + i * (SLOT + SLOT_GAP);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(x, y0, SLOT, SLOT);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y0, SLOT, SLOT);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 4, y0 + 4, SLOT - 8, SLOT - 8);

    const kind = items[i];
    if (!kind) continue;
    const k = PICK_KINDS[kind];
    if (k.ready) {
      const s = Math.min((SLOT - 18) / k.fw, (SLOT - 18) / k.fh);
      const dw = k.fw * s, dh = k.fh * s;
      ctx.drawImage(k.image, 0, 0, k.fw, k.fh,
        Math.round(x + (SLOT - dw) / 2), Math.round(y0 + (SLOT - dh) / 2), Math.round(dw), Math.round(dh));
    }
    ctx.font = "bold 20px 'Courier New', monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "#000";
    ctx.fillText(inv[kind], x + SLOT - 5, y0 + SLOT - 4);
    ctx.fillStyle = "#fff";
    ctx.fillText(inv[kind], x + SLOT - 7, y0 + SLOT - 6);
    ctx.textAlign = "start";
  }
}

/* ================= A BUTTON (interact) ================= */

let toast = { text: "", until: 0 };

function showToast(text) {
  toast.text = text;
  toast.until = performance.now() + 1400;
}

// A tile looked at: add your own actions here later
function onInteract(info) {
  // info.tile = the tile data, info.ch = its letter, info.col / info.row = position
  // Example for later:  if (info.ch === "T") { ...do something with the tree... }
  if (info.tile.name) showToast(info.tile.name);   // delete this line for "no effect"
}

function interact() {
  if (state !== "play") return;
  if (tryPickup()) return;
  const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[player.dir];
  // A point just in front of the character
  const fx = player.x + v[0] * (player.r + 30);
  const fy = player.y + v[1] * (player.r + 30);
  const col = Math.floor(fx / TILE), row = Math.floor(fy / TILE);
  const tile = tileAt(col, row);
  onInteract({ tile, ch: getCh(col, row), col, row });
}

function drawToast() {
  if (performance.now() > toast.until || !toast.text) return;
  ctx.font = "bold 34px sans-serif";
  const w = ctx.measureText(toast.text).width + 48;
  const h = 62;
  const x = (VW - w) / 2, y = VH - h - 100;
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 14);
  else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(toast.text, VW / 2, y + h / 2 + 2);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

/* ================= SMOOTH SHAPES (lake) ================= */

const layer = document.createElement("canvas");
layer.width = VW;
layer.height = VH;
const lctx = layer.getContext("2d");

function smooth01(x) {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
}

// Turns all tiles that pass test(tile) into one smooth shape.
//   ms    = mask pixels per tile (higher = sharper, more memory)
//   soft  = how round the edge is (in tiles)
//   sharp = how crisp the edge is
//   cfg   = soft shading next to the edge (dark) and a faint line (foam)
function buildSmooth(test, ms, soft, sharp, cfg) {
  const cols = MAP[0].length, rows = MAP.length;
  const W = cols * ms, H = rows * ms;

  // 1) Draw every matching tile as a white square
  const raw = document.createElement("canvas");
  raw.width = W; raw.height = H;
  const rc = raw.getContext("2d");
  rc.fillStyle = "#fff";
  let any = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = TILES[getCh(c, r)];
      if (t && test(t, c, r)) { rc.fillRect(c * ms, r * ms, ms, ms); any = true; }
    }
  }
  if (!any) return null;

  // 2) Blur it: sharp square corners become smooth curves
  const blur = document.createElement("canvas");
  blur.width = W; blur.height = H;
  const bc = blur.getContext("2d");
  bc.filter = "blur(" + (ms * soft) + "px)";
  bc.drawImage(raw, 0, 0);
  raw.width = 0;
  const src = bc.getImageData(0, 0, W, H).data;
  blur.width = 0;

  // 3) Cut the blur at 50% -> smooth shape, plus the soft edge shading
  const shapeImg = new ImageData(W, H);
  const edgeImg = new ImageData(W, H);
  const sh = shapeImg.data, ed = edgeImg.data;
  const D = cfg.dark, F = cfg.foam || cfg.dark;

  for (let p = 0; p < src.length; p += 4) {
    const a = src[p + 3] / 255;

    let m = (a - 0.5) * sharp + 0.5;
    m = m < 0 ? 0 : m > 1 ? 1 : m;
    sh[p] = sh[p + 1] = sh[p + 2] = 255;
    sh[p + 3] = m * 255;

    const dark = a < 0.5 ? cfg.darkStrength * smooth01((a - 0.06) / 0.44) : 0;
    const foam = cfg.foamStrength
      ? cfg.foamStrength * Math.max(0, 1 - Math.abs(a - 0.56) / 0.12)
      : 0;
    const alpha = Math.max(dark, foam);
    const mix = foam / (foam + dark + 0.0001);
    ed[p]     = D[0] + (F[0] - D[0]) * mix;
    ed[p + 1] = D[1] + (F[1] - D[1]) * mix;
    ed[p + 2] = D[2] + (F[2] - D[2]) * mix;
    ed[p + 3] = alpha * 255;
  }

  const shape = document.createElement("canvas");
  shape.width = W; shape.height = H;
  shape.getContext("2d").putImageData(shapeImg, 0, 0);

  const edge = document.createElement("canvas");
  edge.width = W; edge.height = H;
  edge.getContext("2d").putImageData(edgeImg, 0, 0);

  return { ms, shape, edge };
}

// Paints something on the layer, keeps only the smooth shape, then puts it
// on the screen with its soft edge on top.
function drawSmooth(sm, paint) {
  const sx = (camera.x / TILE) * sm.ms, sy = (camera.y / TILE) * sm.ms;
  const sw = (VW / TILE) * sm.ms,       sh = (VH / TILE) * sm.ms;

  lctx.globalCompositeOperation = "source-over";
  lctx.clearRect(0, 0, VW, VH);
  paint();

  lctx.globalCompositeOperation = "destination-in";
  lctx.imageSmoothingEnabled = true;
  lctx.drawImage(sm.shape, sx, sy, sw, sh, 0, 0, VW, VH);
  lctx.globalCompositeOperation = "source-over";

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0);
  ctx.drawImage(sm.edge, sx, sy, sw, sh, 0, 0, VW, VH);
  ctx.imageSmoothingEnabled = false;
}

/* ---------- Lake: mostly deep water, with a few shallow spots you can wade in ---------- */

const WATER_SHALLOW_PERCENT = 5;   // about 5% of the water is shallow (walkable), the rest is deep
const WADE_MULT = 0.7;             // walking speed in shallow water (1 = normal)
const WP = 3;                      // one water "pixel" = 3 screen pixels (same chunky size as the grass tufts)
const WTS = 64;                    // size of the repeating wave patterns, in water pixels
const WTM = 128;                   // size of the repeating colour patches, in water pixels

const WATER_COLS = MAP[0].length;
const isWaterTile = (c, r) => { const t = TILES[getCh(c, r)]; return !!(t && t.water); };

// Distance from every water tile to the nearest shore (1 = right at the shore)
const WATER_DEPTH = (() => {
  const rows = MAP.length, d = new Uint8Array(rows * WATER_COLS);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < WATER_COLS; c++) {
      if (!isWaterTile(c, r)) continue;
      let depth = 3;
      search:
      for (let k = 1; k <= 2; k++) {
        for (let dy = -k; dy <= k; dy++) {
          for (let dx = -k; dx <= k; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== k) continue;
            if (!isWaterTile(c + dx, r + dy)) { depth = k; break search; }
          }
        }
      }
      d[r * WATER_COLS + c] = depth;
    }
  }
  return d;
})();

// Smooth random 0..1 (value noise): neighbouring tiles get similar numbers
function waterNoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const v = (i, j) => (hash(i * 7 + seed * 131, j * 13 + seed * 71) % 1000) / 1000;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = v(x0, y0), b = v(x0 + 1, y0), c = v(x0, y0 + 1), d = v(x0 + 1, y0 + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

// 0 = no water, 1 = shallow (walkable), 2 = deep (blocked)
// Shallow spots are irregular patches along the shore, plus a few sandbar bumps next to them.
const WATER_KIND = (() => {
  const rows = MAP.length, kind = new Uint8Array(rows * WATER_COLS);
  const shore = [], mid = [];
  let total = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < WATER_COLS; c++) {
      if (!isWaterTile(c, r)) continue;
      const i = r * WATER_COLS + c;
      kind[i] = 2;
      total++;
      const dpt = WATER_DEPTH[i];
      if (dpt === 1) shore.push({ i, c, r, n: waterNoise(c / 3, r / 3, 1) });
      else if (dpt === 2) mid.push({ i, c, r, n: waterNoise(c / 2.5, r / 2.5, 2) });
    }
  }
  const target = Math.ceil(total * WATER_SHALLOW_PERCENT / 100);
  let count = 0;
  shore.sort((a, b) => a.n - b.n);
  for (const s of shore) { if (count >= target * 0.8) break; kind[s.i] = 1; count++; }
  mid.sort((a, b) => a.n - b.n);
  for (const m of mid) {
    if (count >= target) break;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cc = m.c + dx, rr = m.r + dy;
        if (cc >= 0 && rr >= 0 && cc < WATER_COLS && rr < rows && kind[rr * WATER_COLS + cc] === 1) { near = true; break; }
      }
    }
    if (near) { kind[m.i] = 1; count++; }
  }
  return kind;
})();

function waterDepth(c, r) {
  if (c < 0 || r < 0 || c >= WATER_COLS || r >= MAP.length) return 0;
  return WATER_DEPTH[r * WATER_COLS + c];
}
function waterKind(c, r) {
  if (c < 0 || r < 0 || c >= WATER_COLS || r >= MAP.length) return 0;
  return WATER_KIND[r * WATER_COLS + c];
}
const isDeepWater = (c, r) => waterKind(c, r) === 2;

// True while the player's feet are in shallow water
function feetInWater() {
  return waterKind(Math.floor(player.x / TILE), Math.floor((player.y + player.r) / TILE)) > 0;
}

// Soft shapes: whole lake, the shallow patches, and a band along the shore (for foam)
const NO_EDGE = { dark: [0, 0, 0], darkStrength: 0, foamStrength: 0 };
const waterSm = buildSmooth((t) => t.water, 16, 0.35, 12, {
  dark: [44, 62, 36],      // wet, darker ground just outside the water
  darkStrength: 0.30,      // 0 = none, higher = darker
  foamStrength: 0,
});
const shallowSm = buildSmooth((t, c, r) => waterKind(c, r) === 1, 16, 0.8, 1.8, NO_EDGE);
const foamSm = buildSmooth((t, c, r) => waterDepth(c, r) === 1, 16, 0.4, 2.6, NO_EDGE);

// ---- water pictures, drawn in code once (no image files needed) ----
let wl = null, wlx = null, wd = null, wdx = null;   // two small working layers
const wpat = {};

// Colours: deep and shallow are close, so they blend like real water
const DEEP_COLORS = ["#1f6f8f", "#23799a", "#2884a3", "#2e8fac", "#369ab4"];
const SHALLOW_COLORS = ["#348fa8", "#3d9bad", "#48a7b2", "#55b2b4", "#64bdb6"];

function waterInit() {
  const mkC = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  wl = mkC(Math.ceil(VW / WP) + 2, Math.ceil(VH / WP) + 2); wlx = wl.getContext("2d");
  wd = mkC(wl.width, wl.height); wdx = wd.getContext("2d");

  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const tile = (draw) => { const c = mkC(WTS, WTS); draw(c.getContext("2d")); return c; };
  // rectangle that wraps around the edges, so every pattern repeats seamlessly
  const px = (g, x, y, w, h) => {
    x = ((x % WTS) + WTS) % WTS; y = ((y % WTS) + WTS) % WTS;
    for (const ox of [0, -WTS]) for (const oy of [0, -WTS]) g.fillRect(x + ox, y + oy, w, h);
  };
  // a long thin wave line that rises and falls a little
  const crest = (g, x, y, len) => {
    const ph = rnd() * 6.28, fr = 0.35 + rnd() * 0.25;
    for (let i = 0; i < len; i++) px(g, x + i, y + Math.round(Math.sin(i * fr + ph) * 0.9), 1, 1);
  };

  // Big soft colour patches in a few flat shades: this is the "body" of the water
  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mottle = (palette, G1x, G1y, G2x, G2y) => {
    const S = WTM, c = mkC(S, S), g = c.getContext("2d"), im = g.createImageData(S, S);
    const grid = (Gx, Gy) => { const a = new Float32Array(Gx * Gy); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
    const g1 = grid(G1x, G1y), g2 = grid(G2x, G2y);
    const lerp = (a, b, t) => a + (b - a) * t;
    const sample = (a, Gx, Gy, x, y) => {
      const fx = x / S * Gx, fy = y / S * Gy, x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const w = (i, j) => a[(((j % Gy) + Gy) % Gy) * Gx + (((i % Gx) + Gx) % Gx)];
      return lerp(lerp(w(x0, y0), w(x0 + 1, y0), tx), lerp(w(x0, y0 + 1), w(x0 + 1, y0 + 1), tx), ty);
    };
    const cols = palette.map(hexRgb), n = cols.length;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let v = 0.62 * sample(g1, G1x, G1y, x, y) + 0.38 * sample(g2, G2x, G2y, x, y);
        v = Math.max(0, Math.min(0.999, (v - 0.22) / 0.56));
        const col = cols[Math.floor(v * n)], i = (y * S + x) * 4;
        im.data[i] = col[0]; im.data[i + 1] = col[1]; im.data[i + 2] = col[2]; im.data[i + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
    return c;
  };
  wpat.deepA = mottle(DEEP_COLORS, 2, 4, 4, 9);       // patches are wider than tall, like water
  wpat.deepB = mottle(DEEP_COLORS, 2, 5, 4, 8);
  wpat.shalA = mottle(SHALLOW_COLORS, 2, 4, 4, 9);

  // Sparse wave lines (light crests and dark troughs), two layers that drift apart
  wpat.waveA = tile((g) => {
    g.fillStyle = "rgba(8,60,92,0.30)";
    for (let i = 0; i < 7; i++) crest(g, ri(0, 63), ri(0, 63), ri(8, 18));
    g.fillStyle = "rgba(205,238,240,0.50)";
    for (let i = 0; i < 9; i++) crest(g, ri(0, 63), ri(0, 63), ri(10, 22));
  });
  wpat.waveB = tile((g) => {
    g.fillStyle = "rgba(8,60,92,0.25)";
    for (let i = 0; i < 5; i++) crest(g, ri(0, 63), ri(0, 63), ri(8, 16));
    g.fillStyle = "rgba(205,238,240,0.42)";
    for (let i = 0; i < 6; i++) crest(g, ri(0, 63), ri(0, 63), ri(8, 18));
  });
  // a few twinkling glints (three frames)
  wpat.sparkle = [0, 1, 2].map(() => tile((g) => {
    for (let i = 0; i < 7; i++) {
      const x = ri(0, 63), y = ri(0, 63);
      g.fillStyle = "#fff";
      px(g, x, y, 1, 1);
      if (rnd() < 0.4) {
        g.fillStyle = "rgba(255,255,255,0.5)";
        px(g, x - 1, y, 1, 1); px(g, x + 1, y, 1, 1);
      }
    }
  }));
  // broken, uneven foam
  wpat.foam = tile((g) => {
    for (let i = 0; i < 14; i++) {
      const x = ri(0, 63), y = ri(0, 63), len = ri(3, 9);
      g.fillStyle = "rgba(240,252,250,0.85)"; px(g, x, y, len, 1);
      g.fillStyle = "rgba(240,252,250,0.35)"; px(g, x + 1, y + 1, Math.max(1, len - 3), 1);
    }
  });
  // sand and pebbles seen through the shallow water
  wpat.pebble = tile((g) => {
    g.fillStyle = "rgba(226,214,160,0.30)";
    for (let i = 0; i < 10; i++) px(g, ri(0, 63), ri(0, 63), ri(2, 3), 2);
    g.fillStyle = "rgba(40,100,104,0.28)";
    for (let i = 0; i < 8; i++) px(g, ri(0, 63), ri(0, 63), 2, 2);
  });
}

// Fills the layer with a repeating pattern that is fixed to the world (plus a drift)
function wTile(g, img, ox, oy, alpha) {
  const S = img.width;
  g.globalAlpha = alpha;
  const sx = -(((ox % S) + S) % S), sy = -(((oy % S) + S) % S);
  for (let y = sy; y < wl.height; y += S) {
    for (let x = sx; x < wl.width; x += S) g.drawImage(img, x, y);
  }
  g.globalAlpha = 1;
}

// Keeps only the part of g that is inside a soft shape
function wMask(g, sm, X0, Y0) {
  const k = sm.ms / TILE;
  g.globalCompositeOperation = "destination-in";
  g.imageSmoothingEnabled = true;
  g.drawImage(sm.shape, X0 * WP * k, Y0 * WP * k, wl.width * WP * k, wl.height * WP * k,
    0, 0, wl.width, wl.height);
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;
}

// If the water code ever fails, the game keeps running (just without water drawing)
let waterBroken = false;
function waterSafe(t) {
  if (waterBroken) return;
  try { drawWater(t); } catch (e) { waterBroken = true; console.error("water disabled:", e); }
}

function drawWater(t) {
  if (!waterSm) return;
  if (!wl) waterInit();
  const X0 = Math.floor(camera.x / WP), Y0 = Math.floor(camera.y / WP);
  const g = wlx, W = wl.width, H = wl.height;
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;

  // 1) Deep water everywhere: flat shades of blue that slowly shift
  wTile(g, wpat.deepA, X0 + ((t * 0.0015) | 0), Y0 + ((t * 0.001) | 0), 1);
  wTile(g, wpat.deepB, X0 - ((t * 0.002) | 0) + 40, Y0 + ((t * 0.0012) | 0) + 25, 0.38);

  // 2) Shallow spots: only slightly lighter, soft edges, sandy bottom
  if (shallowSm) {
    wdx.globalCompositeOperation = "source-over";
    wdx.clearRect(0, 0, W, H);
    wTile(wdx, wpat.shalA, X0 + ((t * 0.0015) | 0), Y0 + ((t * 0.001) | 0), 1);
    wTile(wdx, wpat.pebble, X0, Y0, 1);
    wMask(wdx, shallowSm, X0, Y0);
    g.drawImage(wd, 0, 0);
  }

  // 3) Moving waves (two thin layers drifting in different directions)
  wTile(g, wpat.waveA, X0 + ((t * 0.005) | 0), Y0 + ((t * 0.0012) | 0), 1);
  wTile(g, wpat.waveB, X0 - ((t * 0.0035) | 0), Y0 + ((t * 0.0018) | 0), 0.55 + 0.3 * Math.sin(t / 1500));

  // 4) Foam along the shore that washes in and out
  if (foamSm) {
    wdx.globalCompositeOperation = "source-over";
    wdx.clearRect(0, 0, W, H);
    wTile(wdx, wpat.foam, X0 + Math.round(Math.sin(t / 1100) * 4), Y0 + ((t * 0.002) | 0), 1);
    wMask(wdx, foamSm, X0, Y0);
    g.globalAlpha = 0.35 + 0.3 * Math.sin(t / 800);
    g.drawImage(wd, 0, 0);
    g.globalAlpha = 1;
  }

  // 5) A few twinkling glints
  wTile(g, wpat.sparkle[Math.floor(t / 300) % 3], X0 + ((t * 0.0015) | 0), Y0, 0.9);

  // 6) Cut to the lake shape and draw it chunky (nearest-neighbour), then the soft wet-ground edge
  wMask(g, waterSm, X0, Y0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(wl, Math.round(X0 * WP - camera.x), Math.round(Y0 * WP - camera.y), W * WP, H * WP);

  const sx = (camera.x / TILE) * waterSm.ms, sy = (camera.y / TILE) * waterSm.ms;
  const sw = (VW / TILE) * waterSm.ms, sh = (VH / TILE) * waterSm.ms;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(waterSm.edge, sx, sy, sw, sh, 0, 0, VW, VH);
  ctx.imageSmoothingEnabled = false;
}

// The lower part of the player looks under water while wading
let wlineC = null;
function drawWaterline(sx, sy, fw, fh, dx, dy, dw) {
  const srcH = Math.round(fh * 0.2), dstH = Math.round(SPRITE_H * 0.2);
  if (!wlineC) wlineC = document.createElement("canvas");
  wlineC.width = fw; wlineC.height = srcH;
  const g = wlineC.getContext("2d");
  g.drawImage(sprite, sx, sy + fh - srcH, fw, srcH, 0, 0, fw, srcH);
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = "rgba(96,196,200,0.6)";
  g.fillRect(0, 0, fw, srcH);
  const top = dy + SPRITE_H - dstH;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(wlineC, dx, top, Math.round(dw), dstH);
  ctx.imageSmoothingEnabled = false;

  // little foam lines lapping at the legs
  const tm = performance.now();
  ctx.fillStyle = "rgba(235,255,250,0.75)";
  for (let i = 0; i < 3; i++) {
    const x = dx + dw * 0.5 - 18 + i * 13 + Math.sin(tm / 300 + i * 2) * 4;
    ctx.fillRect(Math.round(x), top + 2 + (i % 2) * 3, 10 + ((i * 7) % 6), 2);
  }
}

/* ================= OBJECTS (bushes, trees) + PLAYER ================= */

// Extra tiles to check around the screen, because trees are wide and tall
const OBJ_MARGIN_X = 4;     // left / right
const OBJ_MARGIN_DOWN = 5;  // below the screen (their tops reach up into view)

// Everything that stands up is drawn from back to front.
// Things further up the screen are drawn first, so the player walks
// behind a tree when he is above it, and in front when he is below it.
function drawObjects() {
  const c0 = Math.floor(camera.x / TILE) - OBJ_MARGIN_X;
  const c1 = Math.ceil((camera.x + VW) / TILE) + OBJ_MARGIN_X;
  const r0 = Math.floor(camera.y / TILE);
  const r1 = Math.ceil((camera.y + VH) / TILE) + OBJ_MARGIN_DOWN;

  const items = [];
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const tile = TILES[getCh(c, r)];
      if (tile && tile.sprite) {
        items.push({
          y: objectBaseY(r, c),
          x: c,
          draw: () => { drawObject(ctx, tile, c, r, camera.x, camera.y); if (tile.sprite === "bush") drawBushItem(c, r); },
        });
      }
    }
  }

  items.push({ y: player.y + player.r, x: player.x / TILE, draw: drawPlayer });

  items.sort((a, b) => (a.y - b.y) || (a.x - b.x));
  for (const it of items) it.draw();
}

/* ================= HOME SCREEN + SAVE ================= */

const SAVE_KEY = "my-rpg-save-v1";
const START = { x: 2.5 * TILE, y: 1.5 * TILE, dir: "down", inv: { ...EMPTY_INV }, taken: [], day: 1, time: 0 };

let state = "home";   // "home" or "play"

// Everything that must survive closing the app goes in here.
// Later (hearts, items, keys...) just add them to this object.
function getSaveData() {
  return {
    x: player.x,
    y: player.y,
    dir: player.dir,
    inv: inv,
    taken: Array.from(taken),
    time: gameTime,
    day: dayCount,
    savedAt: Date.now(),
  };
}

function applySaveData(d) {
  player.x = d.x;
  player.y = d.y;
  player.dir = d.dir || "down";
  inv = { ...EMPTY_INV, ...(d.inv || {}) };
  dayCount = d.day || 1;
  taken = new Set(d.taken || []);
  gameTime = d.time || 0;
  fxReset();
  player.moving = false;
  player.dist = 0;
  // Put the camera on the player right away (no one-frame jump)
  camera.x = Math.max(0, Math.min(world.w - VW, player.x - VW / 2));
  camera.y = Math.max(0, Math.min(world.h - VH, player.y - VH / 2));
}

function hasSave() {
  try { return localStorage.getItem(SAVE_KEY) !== null; }
  catch (e) { return false; }
}

function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(getSaveData()));
    showToast("Game saved!");
  } catch (e) {
    showToast("Could not save");
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (typeof d.x !== "number" || typeof d.y !== "number") return false;
    applySaveData(d);
    return true;
  } catch (e) {
    return false;
  }
}

function stopMoving() {
  for (const k in keys) keys[k] = false;
}

function showHome() {
  state = "home";
  stopMoving();
  document.body.classList.add("home-open");
  document.getElementById("btnContinue").disabled = !hasSave();
}

function startGame() {
  state = "play";
  stopMoving();
  document.body.classList.remove("home-open");
}

function newGame() {
  // Starting over: old save is replaced the next time you press Save
  applySaveData(START);
  startGame();
}

function continueGame() {
  if (loadGame()) startGame();
  else showToast("No saved game");
}

function bindClick(id, fn) {
  const btn = document.getElementById(id);
  if (!btn) return;
  let last = 0;
  const handler = (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - last < 300) return;   // touch + mouse can both fire
    last = now;
    fn();
  };
  btn.addEventListener("touchend", handler, { passive: false });
  btn.addEventListener("click", handler);
}

bindClick("btnNew", newGame);
bindClick("btnContinue", continueGame);
bindClick("btnSave", saveGame);

showHome();

/* ================= GAME ================= */

function update() {
  const sp = player.speed * (keys.run ? RUN_MULT : 1) * (feetInWater() ? WADE_MULT : 1);

  let dx = 0, dy = 0;
  if (keys.left) dx -= sp;
  if (keys.right) dx += sp;
  if (keys.up) dy -= sp;
  if (keys.down) dy += sp;

  const oldX = player.x, oldY = player.y;

  if (!blocked(player.x + dx, player.y)) player.x += dx;
  if (!blocked(player.x, player.y + dy)) player.y += dy;

  // Which way to face (follows the buttons, even when pushing a wall)
  if (dx !== 0 && dy !== 0) {
    // Diagonal: keep the current direction if it is one of the two
    const ok = (dx < 0 && player.dir === "left") || (dx > 0 && player.dir === "right") ||
               (dy < 0 && player.dir === "up")   || (dy > 0 && player.dir === "down");
    if (!ok) player.dir = dx < 0 ? "left" : "right";
  } else if (dx !== 0) {
    player.dir = dx < 0 ? "left" : "right";
  } else if (dy !== 0) {
    player.dir = dy < 0 ? "up" : "down";
  }

  // Animation follows the distance really walked, so it matches the speed
  const moved = Math.hypot(player.x - oldX, player.y - oldY);
  player.moving = moved > 0;
  if (player.moving) player.dist += moved;
  else player.dist = 0;
  fxSafe(fxStep, moved);

  camera.x = Math.max(0, Math.min(world.w - VW, player.x - VW / 2));
  camera.y = Math.max(0, Math.min(world.h - VH, player.y - VH / 2));
}

function draw(t) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, VW, VH);

  const c0 = Math.floor(camera.x / TILE), c1 = Math.ceil((camera.x + VW) / TILE);
  const r0 = Math.floor(camera.y / TILE), r1 = Math.ceil((camera.y + VH) / TILE);
  let anyWater = false;

  // 1) Ground
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const tile = tileAt(c, r);
      if (tile.water) anyWater = true;
      drawGround(
        ctx,
        tile,
        Math.round(c * TILE - camera.x),
        Math.round(r * TILE - camera.y),
        TILE,
        c,
        r
      );
    }
  }

  // 2) Grass patches, blades and flowers, then water (smooth shape)
  fxSafe(fxTerrain, t);
  if (anyWater) waterSafe(t);

  // 3) Footprints, shadows and dust on the ground, then pickups
  fxSafe(fxGround);
  drawPickups();

  // 4) Bushes, trees and the player (back to front)
  drawObjects();

  // 5) Day / night light, floating lights, soft dark edges
  fxSafe(fxLighting, t);
  fxSafe(fxAtmosphere);
  fxSafe(fxSparkles, t);
  fxSafe(fxVignette);

  // 6) Time icon, item bar and messages (these are not tinted)
  fxSafe(drawClock);
  drawHud();
  drawToast();
}

/* ================= DAY / NIGHT, SHADOWS AND EFFECTS ================= */
/* Everything visual-only lives in this block. If anything in here ever
   throws an error, fxSafe() switches the effects off and the game keeps running. */

const DAY_MS = 8 * 60 * 1000;     // length of the day   (8 minutes)
const NIGHT_MS = 8 * 60 * 1000;   // length of the night (8 minutes)
const CYCLE_MS = DAY_MS + NIGHT_MS;
let gameTime = 0;                 // ms into the cycle, 0 = sunrise (saved with the game)

// Screen colour over the cycle: [position 0..1, r, g, b]
// 0 to 0.5 = day, 0.5 to 1 = night. 255,255,255 = no tint.
const FX_TINT = [
  [0.00, 255, 214, 170],   // sunrise
  [0.08, 255, 246, 232],
  [0.38, 255, 255, 255],   // full day
  [0.46, 255, 190, 130],   // sunset
  [0.53, 130, 112, 170],   // dusk
  [0.59,  78,  96, 160],   // night
  [0.88,  78,  96, 160],
  [0.95, 170, 130, 160],   // before sunrise
  [1.00, 255, 214, 170],
];

const fxState = { p: 0, r: 255, g: 255, b: 255, night: 0, sx: -1, len: 1, sa: 0.3, horizon: 0 };
const fxLerp = (a, b, u) => a + (b - a) * u;
const fxRnd = (a, b) => a + Math.random() * (b - a);
const fxWrap = (v, m) => ((v % m) + m) % m;

let fxBroken = false;
function fxSafe(fn, arg) {
  if (fxBroken) return;
  try { fn(arg); }
  catch (e) {
    fxBroken = true;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    console.error("effects disabled:", e);
  }
}

function fxCompute() {
  const s = fxState;
  s.p = gameTime < DAY_MS
    ? (gameTime / DAY_MS) * 0.5
    : 0.5 + ((gameTime - DAY_MS) / NIGHT_MS) * 0.5;

  // Smooth colour blend between the key colours
  let i = 1;
  while (i < FX_TINT.length - 1 && FX_TINT[i][0] < s.p) i++;
  const a = FX_TINT[i - 1], b = FX_TINT[i];
  let u = (s.p - a[0]) / (b[0] - a[0]);
  u = u * u * (3 - 2 * u);
  s.r = fxLerp(a[1], b[1], u);
  s.g = fxLerp(a[2], b[2], u);
  s.b = fxLerp(a[3], b[3], u);
  const lum = s.r * 0.3 + s.g * 0.59 + s.b * 0.11;
  s.night = Math.max(0, Math.min(1, (255 - lum) / 165));

  // Sun (day) and moon (night): shadows swing from side to side and change length
  if (s.p < 0.5) {
    const u2 = s.p / 0.5, h = Math.sin(u2 * Math.PI);
    s.sx = -Math.cos(u2 * Math.PI);
    s.len = 1 - 0.6 * h;
    s.sa = 0.20 + 0.14 * h;
    s.horizon = Math.pow(1 - h, 2);          // 1 at sunrise / sunset, 0 at noon
  } else {
    const u2 = (s.p - 0.5) / 0.5, h = Math.sin(u2 * Math.PI);
    s.sx = Math.cos(u2 * Math.PI);
    s.len = 1 - 0.35 * h;
    s.sa = 0.20 - 0.11 * h;
    s.horizon = 0;
  }
}
fxCompute();

let fxParts = [];      // dust puffs
let fxPrints = [];     // footprints
let fxPhase = null;
let fxStepAcc = 0, fxStepSide = 1;

function fxReset() {
  fxParts = [];
  fxPrints = [];
  fxPhase = null;
  fxStepAcc = 0;
  fxCompute();
}

let fxIdleRipple = 0;

function fxUpdate(dt) {
  gameTime = (gameTime + dt) % CYCLE_MS;

  // Standing in water: a slow ripple now and then
  fxIdleRipple -= dt;
  if (fxIdleRipple <= 0 && !player.moving && feetInWater()) {
    fxIdleRipple = 1200;
    fxPrints.push({ ring: true, x: player.x, y: player.y + player.r - 4, age: 0, life: 1100 });
  }
  fxCompute();

  const ph = gameTime < DAY_MS ? "day" : "night";
  if (fxPhase && ph !== fxPhase) {
    if (ph === "day") dayCount++;
    showToast(ph === "night" ? "Night falls..." : "Day " + dayCount + " begins");
  }
  fxPhase = ph;

  for (const list of [fxParts, fxPrints]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) { list.splice(i, 1); continue; }
      if (p.g) p.vy += p.g * dt / 16;
      if (p.vx !== undefined) { p.x += p.vx * dt / 16; p.y += p.vy * dt / 16; }
    }
  }
}

// Called every frame with the distance walked: footprints + small dust at the feet
function fxStep(moved) {
  if (!moved) { fxStepAcc = STEP_DIST * 0.5; return; }
  fxStepAcc += moved;
  if (fxStepAcc < STEP_DIST) return;
  fxStepAcc -= STEP_DIST;
  fxStepSide = -fxStepSide;

  const vert = player.dir === "up" || player.dir === "down";
  const feetY = player.y + player.r;

  // In water: ripple rings and splashes instead of footprints and dust
  if (feetInWater()) {
    fxPrints.push({ ring: true, x: player.x, y: feetY - 4, age: 0, life: 900 });
    for (let i = 0; i < (keys.run ? 5 : 3); i++) {
      fxParts.push({
        drop: true, x: player.x + fxRnd(-14, 14), y: feetY - 4,
        vx: fxRnd(-0.6, 0.6), vy: -fxRnd(1.2, 2.0), g: 0.12, age: 0, life: fxRnd(380, 520),
      });
    }
    return;
  }

  fxPrints.push({
    x: player.x + (vert ? fxStepSide * 9 : 0),
    y: feetY - 6 + (vert ? 0 : fxStepSide * 5),
    rx: vert ? 4 : 6, ry: vert ? 6 : 4, age: 0, life: 5000,
  });
  if (fxPrints.length > 100) fxPrints.shift();

  // Dust: low, flat puffs at the heels. Walking = one tiny puff, running = a few.
  // They are drawn UNDER the player (see fxGround), so they never cover the body.
  const back = player.dir === "right" ? -1 : player.dir === "left" ? 1 : 0;
  const n = keys.run ? 3 : 1;
  for (let i = 0; i < n; i++) {
    fxParts.push({
      x: player.x + back * 12 + fxRnd(-9, 9),
      y: feetY - fxRnd(0, 4),
      vx: back * fxRnd(0.1, 0.35) + fxRnd(-0.15, 0.15),
      vy: -fxRnd(0.02, 0.1),
      s: keys.run ? fxRnd(3, 5.5) : fxRnd(2, 3.5),
      age: 0, life: fxRnd(350, 550),
    });
  }
  if (fxParts.length > 60) fxParts.splice(0, fxParts.length - 60);
}

/* ---------- shadows: soft blobs that stay attached to the object ---------- */

// One soft dark blob (made once). Stretched into an ellipse when drawn.
let fxBlobC = null;
function fxBlobSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0.00, "rgba(6,16,8,1)");
  gr.addColorStop(0.40, "rgba(6,16,8,0.85)");
  gr.addColorStop(0.70, "rgba(6,16,8,0.38)");
  gr.addColorStop(1.00, "rgba(6,16,8,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}
function fxBlob(x, y, rx, ry, a) {
  ctx.globalAlpha = Math.min(0.6, a);
  ctx.drawImage(fxBlobC, x - rx, y - ry, rx * 2, ry * 2);
}

function fxGround() {
  if (!fxBlobC) fxBlobC = fxBlobSprite();
  const S = fxState.sx, L = fxState.len, A = fxState.sa;

  // Footprints
  for (const p of fxPrints) {
    if (p.ring) {
      const u = p.age / p.life, rx = 6 + 24 * u;
      ctx.strokeStyle = "rgba(235,255,250," + (0.6 * (1 - u)).toFixed(3) + ")";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x - camera.x, p.y - camera.y, rx, rx * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    const a = 0.22 * (1 - p.age / p.life);
    ctx.fillStyle = "rgba(12,36,10," + a.toFixed(3) + ")";
    ctx.beginPath();
    ctx.ellipse(p.x - camera.x, p.y - camera.y, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.imageSmoothingEnabled = true;

  // Trees and bushes: a soft canopy shadow around the base, pushed a little
  // away from the sun, with a darker core and a dark spot at the trunk.
  const c0 = Math.floor(camera.x / TILE) - OBJ_MARGIN_X;
  const c1 = Math.ceil((camera.x + VW) / TILE) + OBJ_MARGIN_X;
  const r0 = Math.floor(camera.y / TILE);
  const r1 = Math.ceil((camera.y + VH) / TILE) + OBJ_MARGIN_DOWN;
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      const tile = TILES[getCh(c, r)];
      if (!tile || !tile.sprite) continue;
      const sp = SPRITES[tile.sprite];
      if (!sp || !sp.ready) continue;
      const off = treeOffset(c, r);
      const cx = (c + 0.5) * TILE + off.x - camera.x;
      const base = objectBaseY(r, c) - camera.y;
      const dw = sp.fw * sizeFactor(sp, c, r);
      if (tile.sprite === "tree") {
        const rx = dw * 0.34, ry = rx * 0.40;
        fxBlob(cx + S * L * dw * 0.16, base - 2 + ry * 0.35, rx, ry, A * 1.7);
        fxBlob(cx + S * L * dw * 0.07, base - 2 + ry * 0.2, rx * 0.5, ry * 0.55, A * 1.4);
        fxBlob(cx, base - 1, 22, 8, A * 1.5);
      } else {
        const rx = dw * 0.42;
        fxBlob(cx + S * L * dw * 0.10, base - 3, rx, rx * 0.32, A * 1.5);
      }
    }
  }

  // Sticks and rocks lying on the ground
  const pc0 = Math.floor(camera.x / TILE), pc1 = Math.ceil((camera.x + VW) / TILE);
  const pr0 = Math.floor(camera.y / TILE), pr1 = Math.ceil((camera.y + VH) / TILE);
  for (let r = pr0; r < pr1; r++) {
    for (let c = pc0; c < pc1; c++) {
      const it = pickupAt(c, r);
      if (!it) continue;
      fxBlob(it.x - camera.x + S * L * 4, it.y - camera.y + (it.kind === "rock" ? 9 : 5), 15, 5.5, A * 1.8);
    }
  }

  // Player
  const px = player.x - camera.x, feet = player.y + player.r - camera.y;
  if (!feetInWater()) {
    fxBlob(px + S * L * 10, feet - 3, 26 + 6 * L, 10, A * 1.8);
    fxBlob(px + S * L * 4, feet - 3, 15, 5.5, A * 1.5);
  }

  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;

  // Dust (under the player, flat and low)
  for (const p of fxParts) {
    const u = p.age / p.life;
    if (p.drop) {
      ctx.fillStyle = "rgba(215,245,255," + (0.9 * (1 - u)).toFixed(3) + ")";
      ctx.fillRect(Math.round(p.x - camera.x), Math.round(p.y - camera.y), 3, 3);
      continue;
    }
    const s = p.s * (1 + u * 1.2);
    ctx.fillStyle = "rgba(218,222,176," + (0.4 * (1 - u)).toFixed(3) + ")";
    ctx.beginPath();
    ctx.ellipse(p.x - camera.x, p.y - camera.y, s * 1.4, s * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------- richer grass: light / dark patches, blades, small flowers ---------- */

const FX_TUFTS = [];
const FX_FLOWERS = [];
let fxPatchLight = null, fxPatchDark = null;

function fxPatchSprite(rgb) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(" + rgb + ",1)");
  gr.addColorStop(1, "rgba(" + rgb + ",0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

function fxTerrainInit() {
  fxPatchLight = fxPatchSprite("255,255,150");
  fxPatchDark = fxPatchSprite("0,30,0");

  // Tiny pixel-art grass tufts, drawn in code (12 x 10 art pixels, 3x3 screen pixels each)
  const GREENS = ["#2a5a22", "#3e8032", "#62a843", "#98d466"];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const P = 3, W = 12, H = 10;
  for (let v = 0; v < 6; v++) {
    const c = document.createElement("canvas");
    c.width = W * P; c.height = H * P;
    const g = c.getContext("2d");
    const blades = 3 + Math.floor(rnd() * 3);
    for (let b = 0; b < blades; b++) {
      const x = 2 + Math.floor(rnd() * (W - 5));
      const hgt = 4 + Math.floor(rnd() * 5);
      const lean = rnd() < 0.5 ? -1 : 1;
      for (let y = 0; y < hgt; y++) {
        const t = y / hgt;
        const px = x + (y > hgt * 0.55 ? lean * Math.floor((y - hgt * 0.55) / 1.5) : 0);
        g.fillStyle = GREENS[Math.min(3, Math.floor(t * 4))];
        g.fillRect(px * P, (H - 1 - y) * P, P, P);
        if (y < hgt * 0.5) {
          g.fillStyle = GREENS[Math.max(0, Math.floor(t * 4) - 1)];
          g.fillRect((px + 1) * P, (H - 1 - y) * P, P, P);
        }
      }
    }
    FX_TUFTS.push(c);
  }

  // Tiny flowers (5 x 5 art pixels)
  for (const col of ["#ffffff", "#ffe066", "#8ec5ff", "#ff9ec4"]) {
    const c = document.createElement("canvas");
    c.width = c.height = 5 * P;
    const g = c.getContext("2d");
    g.fillStyle = "#3e8032"; g.fillRect(2 * P, 3 * P, P, 2 * P);
    g.fillStyle = col;
    g.fillRect(2 * P, 0, P, P); g.fillRect(P, P, P, P); g.fillRect(3 * P, P, P, P); g.fillRect(2 * P, 2 * P, P, P);
    g.fillStyle = "#ffcc33"; g.fillRect(2 * P, P, P, P);
    FX_FLOWERS.push(c);
  }
}

const GRASS_COVER = 80;   // % of grass tiles that get tufts
const GRASS_MAX = 3;      // most tufts on one tile

function fxTerrain(t) {
  if (!fxPatchLight) fxTerrainInit();

  // Big soft light and dark patches: the ground looks uneven and rolling
  const CELL = 220;
  const cx0 = Math.floor(camera.x / CELL) - 1, cx1 = Math.ceil((camera.x + VW) / CELL) + 1;
  const cy0 = Math.floor(camera.y / CELL) - 1, cy1 = Math.ceil((camera.y + VH) / CELL) + 1;
  ctx.imageSmoothingEnabled = true;
  for (let cy = cy0; cy < cy1; cy++) {
    for (let cx = cx0; cx < cx1; cx++) {
      const h = hash(cx * 7 + 101, cy * 13 + 53);
      if (h % 3 === 0) continue;
      const rad = 90 + ((h >>> 4) % 90);
      const x = cx * CELL + ((h >>> 9) % CELL) - camera.x;
      const y = cy * CELL + ((h >>> 15) % CELL) - camera.y;
      const light = h % 2 === 0;
      ctx.globalAlpha = light ? 0.15 : 0.17;
      ctx.drawImage(light ? fxPatchLight : fxPatchDark, x - rad, y - rad * 0.7, rad * 2, rad * 1.4);
    }
  }
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;

  // Grass tufts (they sway in the wind) and a few flowers, only on plain grass tiles
  const c0 = Math.floor(camera.x / TILE) - 1, c1 = Math.ceil((camera.x + VW) / TILE) + 1;
  const r0 = Math.floor(camera.y / TILE) - 1, r1 = Math.ceil((camera.y + VH) / TILE) + 2;
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      if (getCh(c, r) !== ".") continue;
      const h = hash(c * 31 + 7, r * 17 + 3);
      const n = h % 100 < GRASS_COVER ? 1 + ((h >>> 5) % GRASS_MAX) : 0;   // tufts on this tile
      for (let i = 0; i < n; i++) {
        const hh = hash(c * 5 + i * 97, r * 11 + i * 59);
        const x = c * TILE + 8 + (hh % 84) - camera.x;
        const y = r * TILE + 22 + ((hh >>> 7) % 72) - camera.y;
        const spr = FX_TUFTS[(hh >>> 14) % FX_TUFTS.length];
        const sway = Math.sin(t / 700 + c * 0.8 + r * 0.5 + i) * 0.14;
        ctx.setTransform(1, 0, sway, 1, Math.round(x), Math.round(y));
        ctx.drawImage(spr, -spr.width / 2, -spr.height);
      }
      if (h % 100 < 7) {
        const f = FX_FLOWERS[(h >>> 8) % FX_FLOWERS.length];
        const x = c * TILE + 10 + ((h >>> 12) % 80) - camera.x;
        const y = r * TILE + 20 + ((h >>> 19) % 70) - camera.y;
        const sway = Math.sin(t / 800 + c + r) * 0.1;
        ctx.setTransform(1, 0, sway, 1, Math.round(x), Math.round(y));
        ctx.drawImage(f, -f.width / 2, -f.height);
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/* ---------- day / night light ---------- */

let fxLightC = null, fxLightX = null;

function fxLighting(t) {
  const s = fxState;
  if (s.r > 251 && s.g > 251 && s.b > 251) return;   // full daylight: nothing to do

  // A small canvas (1/4 size) keeps this cheap and makes the light soft
  if (!fxLightC) {
    fxLightC = document.createElement("canvas");
    fxLightC.width = VW / 4;
    fxLightC.height = VH / 4;
    fxLightX = fxLightC.getContext("2d");
  }
  const g = fxLightX, W = fxLightC.width, H = fxLightC.height;
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "rgb(" + (s.r | 0) + "," + (s.g | 0) + "," + (s.b | 0) + ")";
  g.fillRect(0, 0, W, H);

  // Warm lantern glow around the player at night (smooth falloff, tiny flicker)
  if (s.night > 0.05) {
    g.globalCompositeOperation = "lighter";
    const px = (player.x - camera.x) / 4, py = (player.y - camera.y - 36) / 4;
    const R = (340 + 7 * Math.sin(t / 170) + 4 * Math.sin(t / 61)) / 4;
    const I = Math.min(1, s.night * 1.15);
    const gr = g.createRadialGradient(px, py, 0, px, py, R);
    gr.addColorStop(0.00, "rgba(255,226,170," + (0.90 * I).toFixed(3) + ")");
    gr.addColorStop(0.25, "rgba(255,208,140," + (0.70 * I).toFixed(3) + ")");
    gr.addColorStop(0.55, "rgba(255,182,110," + (0.34 * I).toFixed(3) + ")");
    gr.addColorStop(0.80, "rgba(255,160,90," + (0.10 * I).toFixed(3) + ")");
    gr.addColorStop(1.00, "rgba(255,150,80,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }

  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fxLightC, 0, 0, VW, VH);
  ctx.restore();
}

// Warm glow from the sun side at sunrise / sunset, cool moonlight at night
function fxAtmosphere() {
  const s = fxState;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  if (s.p < 0.5 && s.horizon > 0.02) {
    const fromLeft = s.p < 0.25;
    const gr = ctx.createLinearGradient(fromLeft ? 0 : VW, 0, fromLeft ? VW * 0.75 : VW * 0.25, 0);
    gr.addColorStop(0, "rgba(255,170,90," + (0.26 * s.horizon).toFixed(3) + ")");
    gr.addColorStop(1, "rgba(255,170,90,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, VW, VH);
  } else if (s.night > 0.1) {
    const gr = ctx.createLinearGradient(0, 0, 0, VH * 0.7);
    gr.addColorStop(0, "rgba(120,150,255," + (0.12 * s.night).toFixed(3) + ")");
    gr.addColorStop(1, "rgba(120,150,255,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, VW, VH);
  }
  ctx.restore();
}

/* ---------- pollen by day, fireflies by night ---------- */

const FX_MOTES = Array.from({ length: 26 }, () => ({
  x: Math.random() * VW, y: Math.random() * VH,
  vx: fxRnd(0.01, 0.03), vy: fxRnd(-0.012, 0.004), ph: fxRnd(0, 6.3), s: Math.random() < 0.3 ? 4 : 3,
}));
const FX_FLIES = Array.from({ length: 20 }, () => ({
  x: Math.random() * VW, y: Math.random() * VH, sp: fxRnd(0.6, 1.4), ph: fxRnd(0, 6.3),
}));

let fxGlow = null;
function fxGlowSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, "rgba(240,255,150,1)");
  gr.addColorStop(0.25, "rgba(190,255,90,0.55)");
  gr.addColorStop(1, "rgba(160,255,60,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}

function fxSparkles(t) {
  const night = fxState.night, day = 1 - night;

  if (day > 0.05) {
    ctx.fillStyle = "#fffbd0";
    for (const m of FX_MOTES) {
      const x = fxWrap(m.x + t * m.vx - camera.x * 0.5, VW);
      const y = fxWrap(m.y + t * m.vy + Math.sin(t / 900 + m.ph) * 12 - camera.y * 0.5, VH);
      const tw = Math.sin(t / 600 + m.ph);
      ctx.globalAlpha = day * (0.22 + 0.28 * tw * tw);
      ctx.fillRect(x | 0, y | 0, m.s, m.s);
    }
    ctx.globalAlpha = 1;
  }

  if (night > 0.15) {
    if (!fxGlow) fxGlow = fxGlowSprite();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    for (const f of FX_FLIES) {
      const x = fxWrap(f.x + Math.sin(t / 1700 * f.sp + f.ph) * 60 - camera.x, VW);
      const y = fxWrap(f.y + Math.cos(t / 1300 * f.sp + f.ph) * 40 - camera.y, VH);
      const blink = Math.max(0, Math.sin(t / 500 * f.sp + f.ph));
      ctx.globalAlpha = Math.min(1, night * (0.3 + 0.7 * blink));
      ctx.drawImage(fxGlow, x - 14, y - 14, 28, 28);
    }
    ctx.restore();
  }
}

/* ---------- soft dark edges (light by day, stronger at night) ---------- */

let fxVig = null;
function fxVignette() {
  if (!fxVig) {
    fxVig = document.createElement("canvas");
    fxVig.width = VW;
    fxVig.height = VH;
    const g = fxVig.getContext("2d");
    const gr = g.createRadialGradient(VW / 2, VH / 2, VH * 0.5, VW / 2, VH / 2, VW * 0.72);
    gr.addColorStop(0, "rgba(0,0,10,0)");
    gr.addColorStop(1, "rgba(0,0,10,0.5)");
    g.fillStyle = gr;
    g.fillRect(0, 0, VW, VH);
  }
  ctx.globalAlpha = 0.3 + 0.5 * fxState.night;
  ctx.drawImage(fxVig, 0, 0);
  ctx.globalAlpha = 1;
}

/* ---------- time indicator (top left): sun / moon, minutes left (8 to 1), day number ---------- */

function drawClock() {
  const isDay = gameTime < DAY_MS;
  const left = isDay ? DAY_MS - gameTime : CYCLE_MS - gameTime;
  const mins = Math.max(1, Math.ceil(left / 60000));

  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(14, 14, 190, 44);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 190, 44);

  const ix = 40, iy = 36;
  if (isDay) {
    ctx.fillStyle = "#ffd84a";
    ctx.beginPath(); ctx.arc(ix, iy, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(ix - 1, iy - 14, 3, 5); ctx.fillRect(ix - 1, iy + 9, 3, 5);
    ctx.fillRect(ix - 14, iy - 1, 5, 3); ctx.fillRect(ix + 9, iy - 1, 5, 3);
  } else {
    ctx.save();
    ctx.beginPath(); ctx.arc(ix, iy, 10, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "#dfe8ff";
    ctx.beginPath();
    ctx.arc(ix, iy, 10, 0, Math.PI * 2);
    ctx.arc(ix + 6, iy - 3, 9, 0, Math.PI * 2);
    ctx.fill("evenodd");
    ctx.restore();
  }
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.font = "bold 32px 'Courier New', monospace";
  ctx.textAlign = "center";
  ctx.fillText(String(mins), 78, 37);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(100, 24, 2, 24);
  ctx.fillStyle = "#ffe27a";
  ctx.font = "bold 22px 'Courier New', monospace";
  ctx.fillText("DAY " + dayCount, 155, 37);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

let lastT = 0;
function loop(t) {
  const dt = Math.min(100, (t || 0) - lastT);
  lastT = t || 0;
  if (state === "play") { update(); fxSafe(fxUpdate, dt); }
  draw(t || 0);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
