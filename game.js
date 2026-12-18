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
  const dy = Math.round(py + player.r - SPRITE_H);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sprite, col * fw, row * fh, fw, fh, dx, dy, Math.round(dw), SPRITE_H);
  ctx.imageSmoothingEnabled = false;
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
    return t.solid && !t.sprite;          // trees are handled below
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

const PICK_CHANCE = 20;     // percent of grass tiles that hold an item
const PICK_RANGE = 110;     // how close you must be to pick one up (A button)
const PICK_KINDS = {
  stick: { file: "sticks.png", frames: 6, width: 44, label: "Stick" },
  rock:  { file: "rocks.png",  frames: 6, width: 38, label: "Rock" },
};
Object.values(PICK_KINDS).forEach((k) => {
  k.ready = false;
  k.image = new Image();
  k.image.onload = () => { k.fw = k.image.width / k.frames; k.fh = k.image.height; k.ready = true; };
  k.image.src = k.file;
});

let inv = { stick: 0, rock: 0 };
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

// Picks up the closest item near the player. Returns true if it did.
function tryPickup() {
  const pc = Math.floor(player.x / TILE), pr = Math.floor(player.y / TILE);
  let best = null, bd = PICK_RANGE;
  for (let r = pr - 2; r <= pr + 2; r++) {
    for (let c = pc - 2; c <= pc + 2; c++) {
      const it = pickupAt(c, r);
      if (!it) continue;
      const d = Math.hypot(it.x - player.x, it.y - (player.y + player.r / 2));
      if (d < bd) { bd = d; best = it; }
    }
  }
  if (!best) return false;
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
      if (t && test(t)) { rc.fillRect(c * ms, r * ms, ms, ms); any = true; }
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

/* ---------- Lake ---------- */

const waterTile = Object.values(TILES).find((t) => t.water);

// Shore colors. Soft and dark so the edge blends into the grass.
const waterSm = buildSmooth((t) => t.water, 16, 0.35, 7, {
  dark: [22, 82, 92],      // wet, darker ground just outside the water
  darkStrength: 0.30,      // 0 = none, higher = darker
  foam: [170, 220, 226],   // faint light line at the water's edge
  foamStrength: 0.20,      // 0 = none, higher = brighter
});

// Draws the water picture over the whole screen, tiled and sliding slowly
function waterTexture(size, driftX, driftY, alpha) {
  lctx.globalAlpha = alpha;
  const sx = ((((driftX - camera.x) % size) + size) % size) - size;
  const sy = ((((driftY - camera.y) % size) + size) % size) - size;
  for (let y = sy; y < VH; y += size) {
    for (let x = sx; x < VW; x += size) {
      if (waterTile && waterTile.ready) {
        lctx.drawImage(waterTile.image, Math.round(x), Math.round(y), size, size);
      } else {
        lctx.fillStyle = waterTile ? waterTile.color : "#1c8fc4";
        lctx.fillRect(x, y, size, size);
      }
    }
  }
  lctx.globalAlpha = 1;
}

function drawWater(t) {
  if (!waterSm) return;
  drawSmooth(waterSm, () => {
    waterTexture(200,  t * 0.012,  t * 0.007, 1);
    waterTexture(280, -t * 0.009,  t * 0.011, 0.4);
  });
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
          draw: () => drawObject(ctx, tile, c, r, camera.x, camera.y),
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
const START = { x: 2.5 * TILE, y: 1.5 * TILE, dir: "down", inv: { stick: 0, rock: 0 }, taken: [] };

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
    savedAt: Date.now(),
  };
}

function applySaveData(d) {
  player.x = d.x;
  player.y = d.y;
  player.dir = d.dir || "down";
  inv = d.inv || { stick: 0, rock: 0 };
  taken = new Set(d.taken || []);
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
  const sp = player.speed * (keys.run ? RUN_MULT : 1);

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

  // 2) Water (smooth shape), then small pickups on the ground
  if (anyWater) drawWater(t);
  drawPickups();

  // 3) Bushes, trees and the player (back to front)
  drawObjects();

  // 4) Item counter and message from the A button
  drawHud();
  drawToast();
}

function loop(t) {
  if (state === "play") update();
  draw(t || 0);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
