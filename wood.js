/* WOOD: axe, logs, planks. Loaded after game.js. */
const CHOP_HITS = 4, CHOP_REACH = 80, SWING_MS = 440, HIT_AT = 0.56, FALL_MS = 1000;
const HALF_W = TILE, HALF_H = TILE / 2;

CRAFTED.log   = { label: "Log",   icon: "🪵" };
CRAFTED.plank = { label: "Plank", icon: "🟫" };
RECIPES.push({ out: "plank", n: 2, in: ["log"] });

function woodCanvas(w, h, fn) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  fn(g);
  c.ready = true;
  return c;
}
function px(g, col, x, y, w, h) { g.fillStyle = col; g.fillRect(x, y, w, h); }

ITEM_ICONS.log = woodCanvas(32, 32, (g) => {
  px(g, "#3b2412", 3, 9, 26, 15); px(g, "#7a4a24", 4, 10, 22, 13);
  px(g, "#8f5a2d", 4, 10, 22, 4); px(g, "#5e3818", 4, 19, 22, 4);
  px(g, "#4a2c14", 9, 12, 1, 9); px(g, "#4a2c14", 15, 11, 1, 10); px(g, "#4a2c14", 20, 12, 1, 9);
  px(g, "#3b2412", 22, 7, 8, 19); px(g, "#d9a566", 23, 8, 6, 17);
  px(g, "#b9833f", 24, 11, 4, 11); px(g, "#d9a566", 25, 14, 2, 5);
});
ITEM_ICONS.plank = woodCanvas(32, 32, (g) => {
  px(g, "#4a2f14", 2, 7, 28, 18); px(g, "#d9a85f", 3, 8, 26, 7); px(g, "#c4914a", 3, 16, 26, 8);
  px(g, "#e9c07a", 3, 8, 26, 2); px(g, "#ddb26a", 3, 16, 26, 2); px(g, "#a87534", 3, 14, 26, 2);
  px(g, "#a87534", 8, 11, 7, 1); px(g, "#a87534", 18, 12, 6, 1);
  px(g, "#9a6a2c", 6, 20, 8, 1); px(g, "#9a6a2c", 17, 21, 7, 1);
  px(g, "#5b3a18", 5, 10, 2, 2); px(g, "#5b3a18", 25, 10, 2, 2);
  px(g, "#5b3a18", 5, 19, 2, 2); px(g, "#5b3a18", 25, 19, 2, 2);
});

const PIECE_IMG = {};
PIECE_IMG.log = woodCanvas(HALF_W, HALF_H + 6, (g) => {
  const W = HALF_W, H = HALF_H;
  px(g, "rgba(0,0,0,0.28)", 4, H - 8, W - 6, 14);
  px(g, "#3b2412", 3, 5, W - 6, H - 10);
  px(g, "#7a4a24", 5, 7, W - 10, H - 14);
  px(g, "#93602f", 5, 7, W - 10, 8);
  px(g, "#5e3818", 5, H - 17, W - 10, 8);
  for (let x = 14; x < W - 18; x += 11) px(g, "#4a2c14", x, 10 + ((x * 7) % 5), 2, H - 24);
  px(g, "#3b2412", W - 20, 3, 17, H - 6);
  px(g, "#d9a566", W - 18, 5, 13, H - 10);
  px(g, "#b9833f", W - 15, 9, 7, H - 18);
  px(g, "#d9a566", W - 13, 14, 3, H - 28);
});
PIECE_IMG.plank = woodCanvas(HALF_W, HALF_H + 6, (g) => {
  const W = HALF_W, H = HALF_H;
  px(g, "rgba(0,0,0,0.28)", 4, H - 8, W - 6, 14);
  px(g, "#4a2f14", 3, 3, W - 6, H - 6);
  px(g, "#d9a85f", 5, 5, W - 10, 12);
  px(g, "#c4914a", 5, 18, W - 10, 12);
  px(g, "#a87534", 5, 17, W - 10, 1); px(g, "#a87534", 5, 30, W - 10, 1);
  px(g, "#ecc680", 5, 5, W - 10, 2); px(g, "#ddb26a", 5, 18, W - 10, 2);
  for (let x = 14; x < W - 20; x += 23) { px(g, "#a87534", x, 10, 12, 1); px(g, "#9a6a2c", x + 7, 24, 10, 1); }
  [[8, 8], [W - 12, 8], [8, 22], [W - 12, 22]].forEach(([x, y]) => px(g, "#5b3a18", x, y, 3, 3));
});

/* ---------- world changes (cut trees become grass) ---------- */
World.edits = new Map();
const tileNo = (c, r) => r * 1024 + c;
const _getCh = getCh;
getCh = function (c, r) {
  if (World.edits.size) {
    const e = World.edits.get(tileNo(c, r));
    if (e !== undefined) return e;
  }
  return _getCh(c, r);
};

let placed = new Map();
let drops = [];
let fallers = [];
let particles = [];
let treeHits = new Map();
let shake = { no: -1, t0: 0, dir: 1 };
const _setWorldSeed = setWorldSeed;
setWorldSeed = function (text) {
  _setWorldSeed(text);
  World.edits = new Map(); placed = new Map(); drops = []; fallers = []; particles = []; treeHits = new Map();
  swing.t0 = 0;
};

/* ---------- axe swing ---------- */
const swing = { t0: 0, dir: "right", hit: false };
function swingActive() { return swing.t0 > 0 && performance.now() - swing.t0 < SWING_MS; }
const AXE_ICON = ITEM_ICONS.axe;
const AXE_SIZE = 84;
const HAND = { right: [30, -58], left: [-30, -58], down: [26, -52], up: [-24, -60] };
const SWING_ANG = { right: [-60, -135, 35], left: [-60, -135, 35], down: [-70, -125, 60], up: [-70, -125, 60] };
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeIn = (t) => t * t;
const lerpN = (a, b, t) => a + (b - a) * t;

function swingAngle(p, dir) {
  const [a0, a1, a2] = SWING_ANG[dir];
  if (p < 0.34) return lerpN(a0, a1, easeOut(p / 0.34));
  if (p < HIT_AT) return lerpN(a1, a2, easeIn((p - 0.34) / (HIT_AT - 0.34)));
  if (p < 0.72) return a2;
  return lerpN(a2, a0, easeOut((p - 0.72) / 0.28));
}
function startSwing() {
  swing.t0 = performance.now(); swing.dir = player.dir; swing.hit = false;
  stopMovingKeys();
}
function stopMovingKeys() { keys.up = keys.down = keys.left = keys.right = false; }

function swingPose() {
  const p = (performance.now() - swing.t0) / SWING_MS;
  let lean = 0, squash = 1;
  if (p < 0.34) { lean = -0.07 * easeOut(p / 0.34); squash = 1 + 0.03 * p; }
  else if (p < HIT_AT) { const q = easeIn((p - 0.34) / (HIT_AT - 0.34)); lean = lerpN(-0.07, 0.15, q); squash = lerpN(1.01, 0.95, q); }
  else if (p < 0.72) { lean = 0.15; squash = 0.95; }
  else { const q = easeOut((p - 0.72) / 0.28); lean = lerpN(0.15, 0, q); squash = lerpN(0.95, 1, q); }
  return { p, lean, squash };
}

const _drawPlayer = drawPlayer;
drawPlayer = function () {
  if (!swingActive()) { _drawPlayer(); return; }
  const { lean, squash } = swingPose();
  const d = swing.dir, sgn = d === "left" ? -1 : 1;
  const feetX = Math.round(player.x - camera.x), feetY = Math.round(player.y + player.r - camera.y);
  ctx.save();
  ctx.translate(feetX, feetY);
  if (d === "up" || d === "down") ctx.scale(1, squash); else ctx.rotate(lean * sgn);
  ctx.translate(-feetX, -feetY);
  _drawPlayer();
  ctx.restore();
};

function drawAxeOverlay() {
  if (!swingActive()) return;
  const { p, lean } = swingPose();
  drawAxeSwing(p, Math.round(player.x - camera.x), Math.round(player.y + player.r - camera.y), lean);
}

function drawAxeSwing(p, feetX, feetY, lean) {
  const d = swing.dir, sgn = d === "left" ? -1 : 1;
  const hand = HAND[d];
  const ang = swingAngle(p, d);
  const fade = p < 0.06 ? p / 0.06 : p > 0.9 ? (1 - p) / 0.1 : 1;
  const hx = feetX + hand[0] + lean * sgn * 40, hy = feetY + hand[1] - (p > 0.34 && p < 0.7 ? 4 : 0);
  const ready = AXE_ICON && AXE_ICON.ready;
  if (p > 0.34 && p < 0.78) {
    const a = Math.max(0, 1 - Math.abs(p - 0.52) / 0.26) * 0.55;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(sgn, 1);
    ctx.strokeStyle = "rgba(255,255,255," + a.toFixed(2) + ")";
    ctx.lineWidth = 7; ctx.lineCap = "round";
    const R = AXE_SIZE * 0.95;
    ctx.beginPath(); ctx.arc(0, 0, R, (-135 * Math.PI) / 180, (Math.min(ang, 40) * Math.PI) / 180 - 0.15); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.78, (-125 * Math.PI) / 180, (Math.min(ang, 40) * Math.PI) / 180 - 0.25); ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(hx, hy);
  ctx.scale(sgn, 1);
  ctx.rotate(((ang + 48) * Math.PI) / 180);
  const s = AXE_SIZE / 32;
  ctx.imageSmoothingEnabled = false;
  if (ready) ctx.drawImage(AXE_ICON, -7 * s, -28 * s, 32 * s, 32 * s);
  else { ctx.fillStyle = "#8a8579"; ctx.fillRect(-4, -AXE_SIZE, 8, AXE_SIZE); }
  ctx.restore();
}

/* ---------- chopping ---------- */
const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
function trunkOf(col, row) {
  const off = treeOffset(col, row);
  return { x: (col + 0.5) * TILE + off.x, y: objectBaseY(row, col) - 8 };
}
function findTreeInFront() {
  const v = DIRV[player.dir];
  const hx = player.x + v[0] * 50, hy = player.y + 24 + v[1] * 50;
  const pc = Math.floor(player.x / TILE), pr = Math.floor(player.y / TILE);
  let best = null, bd = CHOP_REACH;
  for (let r = pr - 2; r <= pr + 2; r++) {
    for (let c = pc - 2; c <= pc + 2; c++) {
      if (getCh(c, r) !== "T") continue;
      const t = trunkOf(c, r);
      const d = Math.hypot(t.x - hx, t.y - hy);
      if (d < bd) { bd = d; best = { c, r, x: t.x, y: t.y }; }
    }
  }
  return best;
}
function particleBurst(x, y, n, kind) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 5;
    particles.push({
      kind, x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(a) * sp, vy: -Math.abs(Math.sin(a)) * sp - 2, g: 0.45,
      life: 0, max: 500 + Math.random() * 400, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      size: kind === "dust" ? 10 + Math.random() * 12 : 4 + Math.random() * 5,
    });
  }
}
function hitTree() {
  const tree = findTreeInFront();
  if (!tree) return;
  const no = tileNo(tree.c, tree.r);
  const n = (treeHits.get(no) || 0) + 1;
  treeHits.set(no, n);
  const side = player.x < tree.x ? 1 : -1;
  shake = { no, t0: performance.now(), dir: side };
  particleBurst(tree.x - side * 14, tree.y - 50, 7, "chip");
  particleBurst(tree.x, tree.y - 150, 4 + n * 2, "leaf");
  if (n >= CHOP_HITS) { treeHits.delete(no); fellTree(tree, side); }
}
function fellTree(tree, side) {
  fallers.push({
    c: tree.c, r: tree.r, x: tree.x, y: tree.y, side, t0: performance.now(), landed: false,
    frame: pickFrame(SPRITES.tree, tree.c, tree.r), k: sizeFactor(SPRITES.tree, tree.c, tree.r),
  });
  World.edits.set(tileNo(tree.c, tree.r), ".");
  particleBurst(tree.x, tree.y, 10, "dust");
}
function treeLanded(f) {
  f.landed = true;
  const h = hash(f.c * 7 + 1, f.r * 13 + 5);
  const count = 2 + (h % 2);
  for (let i = 0; i < count; i++) {
    const dist = 55 + i * 42;
    const tx = f.x + f.side * dist, ty = f.y + 14 + (i % 2 ? 18 : -10) + ((h >>> (i * 3)) % 14);
    drops.push({ kind: "log", x: tx, y: ty, sx: f.x, sy: f.y - 20, t0: performance.now() + i * 70 });
  }
  particleBurst(f.x + f.side * 70, f.y, 14, "dust");
  particleBurst(f.x + f.side * 60, f.y - 30, 12, "leaf");
  shake = { no: -2, t0: performance.now(), dir: 1 };
}

const _drawObject = drawObject;
drawObject = function (g, tile, col, row, camX, camY) {
  if (tile.sprite === "tree" && shake.no === tileNo(col, row)) {
    const age = performance.now() - shake.t0;
    if (age < 420) {
      const amp = 0.07 * (1 - age / 420);
      const rot = Math.sin(age / 28) * amp + shake.dir * 0.02 * (1 - age / 420);
      const off = treeOffset(col, row);
      const bx = Math.round((col + 0.5) * TILE - camX + off.x), by = Math.round(objectBaseY(row, col) - camY);
      g.save();
      g.translate(bx, by); g.rotate(rot); g.translate(-bx, -by);
      _drawObject(g, tile, col, row, camX, camY);
      g.restore();
      return;
    }
  }
  _drawObject(g, tile, col, row, camX, camY);
};

function drawFaller(f) {
  const sp = SPRITES.tree;
  if (!sp.ready) return;
  const age = performance.now() - f.t0;
  const p = Math.min(1, age / FALL_MS);
  let ang = easeIn(Math.min(1, p / 0.8)) * 86;
  if (p > 0.8) ang = 86 + Math.sin(((p - 0.8) / 0.2) * Math.PI) * 3;
  if (p >= 0.8 && !f.landed) treeLanded(f);
  const alpha = age > FALL_MS + 250 ? Math.max(0, 1 - (age - FALL_MS - 250) / 350) : 1;
  const dw = sp.fw * f.k, dh = sp.fh * f.k;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.translate(Math.round(f.x - camera.x), Math.round(f.y + 8 - camera.y));
  ctx.rotate((f.side * ang * Math.PI) / 180);
  ctx.drawImage(sp.image, f.frame * sp.fw, 0, sp.fw, sp.fh, Math.round(-dw / 2), Math.round(-dh), Math.round(dw), Math.round(dh));
  ctx.restore();
  ctx.imageSmoothingEnabled = false;
}
function dropPos(d) {
  const now = performance.now();
  const t = Math.max(0, Math.min(1, (now - d.t0) / 520));
  const x = lerpN(d.sx, d.x, t);
  const y = lerpN(d.sy, d.y, t) - Math.sin(t * Math.PI) * 70;
  const bounce = t >= 1 ? Math.max(0, Math.sin(((now - d.t0 - 520) / 180) * Math.PI)) * 8 * Math.max(0, 1 - (now - d.t0 - 520) / 180) : 0;
  return { x, y: y - bounce, t };
}
function drawDrop(d) {
  if (performance.now() < d.t0) return;
  const pos = dropPos(d);
  const img = ITEM_ICONS[d.kind];
  const W = 54;
  const gy = lerpN(d.sy, d.y, pos.t);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.ellipse(Math.round(pos.x - camera.x), Math.round(gy - camera.y + 12), W * 0.4, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.save();
  ctx.translate(Math.round(pos.x - camera.x), Math.round(pos.y - camera.y));
  if (pos.t < 1) ctx.rotate(pos.t * 6.28 * 1.5);
  ctx.drawImage(img, -W / 2, -W / 2, W, W);
  ctx.restore();
}
function drawParticles() {
  const now = performance.now();
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    if (!q.t) q.t = now;
    const dt = Math.min(40, now - (q.last || q.t)) / 16.7; q.last = now;
    q.life = now - q.t;
    if (q.life > q.max) { particles.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.kind === "dust") { q.vx *= 0.94; q.vy *= 0.94; q.vy -= 0.02; } else { q.vy += q.g * dt; q.vx *= 0.985; }
    q.rot += q.vr * dt;
    const a = 1 - q.life / q.max;
    ctx.save();
    ctx.translate(Math.round(q.x - camera.x), Math.round(q.y - camera.y));
    if (q.kind === "dust") {
      ctx.globalAlpha = a * 0.45; ctx.fillStyle = "#cdbf9a";
      ctx.beginPath(); ctx.arc(0, 0, q.size * (1.3 - a * 0.5), 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.rotate(q.rot);
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.fillStyle = q.kind === "chip" ? (i % 2 ? "#c4914a" : "#7a4a24") : (i % 3 ? "#4f9a3a" : "#79b84a");
      if (q.kind === "chip") ctx.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
      else { ctx.beginPath(); ctx.ellipse(0, 0, q.size * 0.8, q.size * 0.45, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
}

/* ---------- pick up logs with A (they also slide to you, see collectLogs) ---------- */
const _tryPickup = tryPickup;
tryPickup = function () {
  const cx = player.x, cy = player.y + player.r / 2;
  let best = -1, bd = PICK_RANGE + 10;
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    if (dropPos(d).t < 1) continue;
    const dist = Math.hypot(d.x - cx, d.y - cy);
    if (dist < bd) { bd = dist; best = i; }
  }
  if (best < 0) return _tryPickup();
  if (player.moving || keys.left || keys.right || keys.up || keys.down) { showToast("Stand still to pick up"); return true; }
  const d = drops[best];
  if (addItem(d.kind, 1) > 0) { showToast("Inventory full"); return true; }
  drops.splice(best, 1);
  showToast("+1 " + itemLabel(d.kind));
  return true;
};

/* ---------- placing logs and planks (half tile pieces) ---------- */
const cellKey = (cx, cy) => cx + "," + cy;
function cellRect(cx, cy) { return { l: cx * HALF_W, r: (cx + 1) * HALF_W, t: cy * HALF_H, b: (cy + 1) * HALF_H }; }
function overlapsPlayer(rc) {
  const L = player.x - COL_HALF_W, R = player.x + COL_HALF_W, T = player.y + COL_TOP, B = player.y + COL_BOTTOM;
  return R > rc.l && L < rc.r && B > rc.t && T < rc.b;
}
function objectHits(rc) {
  const c0 = Math.floor(rc.l / TILE) - 1, c1 = Math.floor(rc.r / TILE) + 1;
  const r0 = Math.floor(rc.t / TILE) - 1, r1 = Math.floor(rc.b / TILE) + 1;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const ch = getCh(c, r);
      if (ch !== "T" && ch !== "R") continue;
      const off = treeOffset(c, r), cx = (c + 0.5) * TILE + off.x, base = objectBaseY(r, c);
      let left, right, top, bottom;
      if (ch === "R") {
        const sp = SPRITES.rock, k = sizeFactor(sp, c, r);
        const w = sp.ready ? sp.fw * k : 50, h = sp.ready ? sp.fh * k : 40;
        left = cx - w * 0.34; right = cx + w * 0.34; top = base - h * 0.3; bottom = base;
      } else {
        const tb = TRUNK_BOX[pickFrame(SPRITES.tree, c, r)] || TRUNK_BOX[0];
        left = cx - tb.hw; right = cx + tb.hw; bottom = base - TRUNK_FOOT; top = bottom - tb.depth;
      }
      if (rc.r > left && rc.l < right && rc.b > top && rc.t < bottom) return true;
    }
  }
  return false;
}
function whyNot(cx, cy) {
  if (cx < 0 || cy < 0 || cx >= WORLD_TILES || cy >= WORLD_TILES * 2) return "Edge of the world";
  if (getCh(cx, cy >> 1) !== ".") return "Can't place here";
  if (objectHits(cellRect(cx, cy))) return "Can't place here";
  return "";
}
function rayCells() {
  const v = DIRV[player.dir];
  const ox = player.x, oy = player.y + 20, out = [];
  let last = "";
  for (let d = 40; d <= 175; d += 10) {
    const cx = Math.floor((ox + v[0] * d) / HALF_W), cy = Math.floor((oy + v[1] * d) / HALF_H);
    const k = cellKey(cx, cy);
    if (k === last) continue;
    last = k;
    if (!overlapsPlayer(cellRect(cx, cy))) out.push({ cx, cy, key: k });
  }
  return out;
}
function frontCell() { return rayCells().find((c) => !placed.has(c.key)) || null; }
function frontPiece() { return rayCells().find((c) => placed.has(c.key)) || null; }
function usePlaceable(kind) {
  const cell = frontCell();
  if (!cell) { showToast("No room here"); return true; }
  const why = whyNot(cell.cx, cell.cy);
  if (why) { showToast(why); return true; }
  const s = selectedItem();
  if (!s || s.kind !== kind) return false;
  s.count--; if (s.count <= 0) slots[selSlot] = null;
  placed.set(cell.key, kind);
  particleBurst((cell.cx + 0.5) * HALF_W, (cell.cy + 0.5) * HALF_H, 4, "dust");
  return true;
}
function takePlaced(key) {
  const kind = placed.get(key);
  if (!kind) return false;
  if (addItem(kind, 1) > 0) { showToast("Inventory full"); return true; }
  placed.delete(key);
  showToast("+1 " + itemLabel(kind));
  return true;
}

const _blocked = blocked;
blocked = function (x, y) {
  if (_blocked(x, y)) return true;
  if (!placed.size) return false;
  const L = x - COL_HALF_W, R = x + COL_HALF_W, T = y + COL_TOP, B = y + COL_BOTTOM;
  const c0 = Math.floor(L / HALF_W), c1 = Math.floor(R / HALF_W);
  const r0 = Math.floor(T / HALF_H), r1 = Math.floor(B / HALF_H);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) if (placed.has(cellKey(cx, cy))) return true;
  return false;
};

/* ---------- A button ---------- */
const _interact = interact;
interact = function () {
  if (state !== "play" || invOpen) return;
  if (swingActive()) return;
  const s = selectedItem();
  if (s && s.kind === "axe" && findTreeInFront()) { startSwing(); return; }
  if (s && (s.kind === "log" || s.kind === "plank")) {
    if (usePlaceable(s.kind)) return;
  } else {
    const pc = frontPiece();
    if (pc && !_pickupNearby()) { takePlaced(pc.key); return; }
  }
  _interact();
};
function _pickupNearby() {
  const cx = player.x, cy = player.y + player.r / 2;
  return drops.some((d) => dropPos(d).t >= 1 && Math.hypot(d.x - cx, d.y - cy) < PICK_RANGE + 10);
}

const _update = update;
update = function () {
  if (swing.t0 > 0 && !swing.hit && performance.now() - swing.t0 >= SWING_MS * HIT_AT) {
    swing.hit = true;
    hitTree();
  }
  if (swingActive()) stopMovingKeys();
  _update();
  collectLogs();
};
let fullToastAt = 0;
function collectLogs() {
  if (!drops.length || invOpen) return;
  const cx = player.x, cy = player.y + 20, now = performance.now();
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    if (dropPos(d).t < 1) continue;
    const dx = cx - d.x, dy = cy - d.y, dist = Math.hypot(dx, dy);
    if (dist > 150) continue;
    if (freeSpace(d.kind) < 1) {
      if (dist < 60 && now - fullToastAt > 2500) { fullToastAt = now; showToast("Inventory full"); }
      continue;
    }
    if (dist < 40) {
      addItem(d.kind, 1);
      drops.splice(i, 1);
      showToast("+1 " + itemLabel(d.kind));
    } else {
      const step = Math.min(dist, 5 + (150 - dist) * 0.09);
      d.x += (dx / dist) * step; d.y += (dy / dist) * step;
    }
  }
}

/* ---------- drawing ---------- */
drawObjects = function () {
  if (placed.size) {
    const c0 = Math.floor(camera.x / HALF_W) - 1, c1 = Math.ceil((camera.x + VW) / HALF_W) + 1;
    const r0 = Math.floor(camera.y / HALF_H) - 1, r1 = Math.ceil((camera.y + VH) / HALF_H) + 1;
    ctx.imageSmoothingEnabled = false;
    for (let cy = r0; cy < r1; cy++) {
      for (let cx = c0; cx < c1; cx++) {
        const kind = placed.get(cellKey(cx, cy));
        if (kind) ctx.drawImage(PIECE_IMG[kind], Math.round(cx * HALF_W - camera.x), Math.round(cy * HALF_H - camera.y));
      }
    }
  }
  drawPlacePreview();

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
          y: objectBaseY(r, c), x: c,
          draw: () => { drawObject(ctx, tile, c, r, camera.x, camera.y); if (tile.sprite === "bush") drawBushItem(c, r); },
        });
      }
    }
  }
  for (const f of fallers) items.push({ y: f.y + 20, x: f.x / TILE, draw: () => drawFaller(f) });
  for (const d of drops) items.push({ y: dropPos(d).t < 1 ? d.y + 200 : d.y, x: d.x / TILE, draw: () => drawDrop(d) });
  items.push({ y: player.y + player.r, x: player.x / TILE, draw: drawPlayer });
  items.sort((a, b) => (a.y - b.y) || (a.x - b.x));
  for (const it of items) it.draw();
  drawParticles();
  drawAxeOverlay();
  fallers = fallers.filter((f) => performance.now() - f.t0 < FALL_MS + 650);
};

function drawPlacePreview() {
  const s = selectedItem();
  if (!s || (s.kind !== "log" && s.kind !== "plank") || state !== "play" || invOpen || swingActive()) return;
  const cell = frontCell();
  if (!cell) return;
  const ok = !whyNot(cell.cx, cell.cy);
  const x = cell.cx * HALF_W - camera.x, y = cell.cy * HALF_H - camera.y;
  ctx.save();
  ctx.globalAlpha = 0.55 + 0.25 * Math.sin(performance.now() / 160);
  ctx.fillStyle = ok ? "rgba(120,255,140,0.28)" : "rgba(255,90,90,0.30)";
  ctx.fillRect(Math.round(x), Math.round(y), HALF_W, HALF_H);
  ctx.strokeStyle = ok ? "#8dff9a" : "#ff6b6b";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(Math.round(x) + 2, Math.round(y) + 2, HALF_W - 4, HALF_H - 4);
  ctx.restore();
}

/* ---------- saving ---------- */
const _getSaveData = getSaveData;
getSaveData = function () {
  const d = _getSaveData();
  d.edits = Array.from(World.edits.entries());
  d.placed = Array.from(placed.entries());
  d.drops = drops.filter((q) => dropPos(q).t >= 1).map((q) => ({ kind: q.kind, x: q.x, y: q.y }));
  return d;
};
const _applySaveData = applySaveData;
applySaveData = function (d) {
  _applySaveData(d);
  World.edits = new Map(Array.isArray(d.edits) ? d.edits.filter((e) => Array.isArray(e) && e[1] === ".") : []);
  placed = new Map(Array.isArray(d.placed) ? d.placed.filter((e) => Array.isArray(e) && PIECE_IMG[e[1]]) : []);
  drops = (Array.isArray(d.drops) ? d.drops : []).filter((q) => q && PIECE_IMG[q.kind] && isFinite(q.x) && isFinite(q.y))
    .map((q) => ({ kind: q.kind, x: q.x, y: q.y, sx: q.x, sy: q.y, t0: 0 }));
  fallers = []; particles = []; treeHits = new Map();
  resetSmooth();
};
