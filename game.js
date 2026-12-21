const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false; // keeps pixel art sharp

// View size. Bigger numbers = more zoomed out.
// 1200 x 900 shows 12 x 9 tiles. Keep the 4:3 ratio.
const VW = 1200, VH = 900;
const world = { w: WORLD_TILES * TILE, h: WORLD_TILES * TILE };   // 1000 x 1000 tiles (worldgen.js)

const RUN_MULT = 1.5;   // speed while B is held (1.5 = 50% faster)

const player = {
  x: 2.5 * TILE, y: 1.5 * TILE, r: 34, speed: 10,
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
const RUN_STRIDE = 70;                // distance per running pose (bigger = slower legs while running)
const RUN_POSES = [0, 1, 2, 1];       // foot down, passing, other foot down, passing
let runBlend = 0, runLeanLast = 0;    // eases the lean in and out so starting / stopping is smooth
let playerAir = 0;                    // 0 = on the ground, 1 = top of the bounce (the shadow uses this)

const sprite = new Image();
sprite.ready = false;
sprite.onload = () => { sprite.ready = true; };
sprite.src = "player.png";

/* ================= SWIMMING (deep water) ================= */

const SWIM_MULT = 0.55;      // swimming speed (1 = normal walking)
const SWIM_STROKE = 520;     // ms per arm stroke (smaller = faster arms)
const SWIM_SHOW = 0.78;      // how much of the body stays above water (head + shoulders)

// True while the player's feet are over deep water
function isSwimming() {
  return isDeepWater(Math.floor(player.x / TILE), Math.floor((player.y + player.r) / TILE));
}

// One arm: navy sleeve + hand. Positions are relative to the body centre at the water line.
function swimArm(x, y, under) {
  ctx.globalAlpha = under ? 0.35 : 1;
  ctx.fillStyle = "#14182b";
  ctx.fillRect(Math.round(x) - 8, Math.round(y) - 6, 16, 13);
  ctx.fillStyle = "#2b3458";
  ctx.fillRect(Math.round(x) - 5, Math.round(y) - 3, 10, 7);
  ctx.fillStyle = "#f0b98a";
  ctx.fillRect(Math.round(x) - 5, Math.round(y) + 4, 10, 8);
  ctx.globalAlpha = 1;
}

function drawSwimmer(px, py) {
  const fw = sprite.width / 3, fh = sprite.height / 4;
  const dw = Math.round(fw * SPRITE_H / fh);
  const side = player.dir === "left" ? -1 : player.dir === "right" ? 1 : 0;
  const moving = player.moving;
  const tm = performance.now();
  const ph = (tm / (moving ? SWIM_STROKE * (keys.run ? 0.65 : 1) : 1400)) * Math.PI * 2;

  const water = Math.round(py + player.r - 8);              // where the water cuts the body
  const bob = Math.sin(moving ? ph * 2 : ph) * 3;
  const srcH = fh * SWIM_SHOW, dstH = SPRITE_H * SWIM_SHOW;

  // dark shape of the body under the surface, with kicking feet
  ctx.fillStyle = "rgba(12,40,70,0.35)";
  ctx.beginPath();
  ctx.ellipse(px - side * 16, water + 8, side ? 42 : 28, side ? 13 : 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // arms: the two take turns (one reaches while the other pulls)
  const arms = [-1, 1].map((n) => {
    const a = ph + (n > 0 ? Math.PI : 0);
    if (!moving) return { x: n * (34 + Math.sin(ph) * 6), y: -4 + Math.cos(ph) * 2, under: false };
    if (side) return { x: side * (8 + Math.cos(a) * 34), y: -6 - Math.max(0, Math.sin(a)) * 22 + (n > 0 ? 3 : -3), under: Math.sin(a) < 0 };
    const fwd = player.dir === "up" ? -1 : 1;
    return { x: n * (34 + Math.max(0, Math.sin(a)) * 6), y: -6 + fwd * Math.cos(a) * 14 - Math.max(0, Math.sin(a)) * 10, under: Math.sin(a) < 0 };
  });

  swimArm(px + arms[0].x, water + arms[0].y, arms[0].under);   // far arm, behind the body

  // head and shoulders
  ctx.save();
  ctx.translate(Math.round(px), water);
  ctx.rotate(side * (moving ? 0.28 : 0.04) + (moving && !side ? Math.sin(ph) * 0.06 : 0));
  ctx.beginPath();
  ctx.rect(-dw, -SPRITE_H, dw * 2, SPRITE_H);               // nothing is drawn below the water
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sprite, IDLE_FRAME * fw, DIR_ROW[player.dir] * fh, fw, srcH, -dw / 2, -dstH + bob + 3, dw, dstH);
  ctx.imageSmoothingEnabled = false;
  ctx.restore();

  swimArm(px + arms[1].x, water + arms[1].y, arms[1].under);   // near arm, in front

  // foam along the water line
  ctx.fillStyle = "rgba(235,255,250,0.85)";
  for (let i = -3; i <= 3; i++) {
    const w = 10 + ((i + 3) * 7) % 7;
    ctx.fillRect(Math.round(px + i * 11 + Math.sin(tm / 220 + i) * 3 - w / 2), water + (i & 1) * 3 - 1, w, 3);
  }

  // splashes from the kicking feet
  if (moving) {
    const bx = side ? -side * 46 : 0;
    const by = side ? 0 : player.dir === "up" ? 18 : -dstH * 0.15;
    for (let i = 0; i < 4; i++) {
      const u = (tm / 260 + i * 0.25) % 1;
      ctx.globalAlpha = 1 - u;
      ctx.fillRect(Math.round(px + bx + (i - 1.5) * 9), Math.round(water + by - Math.sin(u * Math.PI) * 14), 5, 5);
    }
    ctx.globalAlpha = 1;
  }
}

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

  if (isSwimming()) {
    runBlend = 0;
    playerAir = 0;
    drawSwimmer(px, py);
    return;
  }

  const fw = sprite.width / 3;
  const fh = sprite.height / 4;
  const scale = SPRITE_H / fh;
  const dw = fw * scale;

  const row = DIR_ROW[player.dir];
  const running = player.moving && keys.run;

  runBlend += ((running ? 1 : 0) - runBlend) * 0.22;
  if (runBlend < 0.01) runBlend = 0;

  let col, bob = 0, sx = 1, sy = 1, hop = 0;
  if (running) {
    // Running = a bounding stride: four poses (foot down, passing, other foot down, passing),
    // one bounce per footstep, a forward lean, and a little squash and stretch.
    // Every step covers more ground, so the legs move slower than the walk cycle.
    const ph = player.dist / RUN_STRIDE;                       // 1 = one pose
    hop = Math.abs(Math.sin(ph * Math.PI / 2));                // 0 = foot on the ground, 1 = top of the bounce
    col = RUN_POSES[Math.floor(ph + 0.5) % 4];
    bob = -hop * 10;
    sy = 1 + (0.97 + 0.06 * hop - 1) * runBlend;               // squash on landing, stretch in the air
    sx = 1 + (1.015 - 0.03 * hop - 1) * runBlend;
    const sway = Math.cos(ph * Math.PI / 2);                   // +1 / -1 on each footfall
    if (player.dir === "right") runLeanLast = 0.11 + 0.015 * hop;
    else if (player.dir === "left") runLeanLast = -0.11 - 0.015 * hop;
    else runLeanLast = 0.035 * sway;                           // up / down: sways with each step
  } else {
    col = player.moving ? WALK[Math.floor(player.dist / STEP_DIST) % WALK.length] : IDLE_FRAME;
    // Small up-down bounce while walking
    bob = player.moving ? -Math.abs(Math.sin(player.dist / STEP_DIST * Math.PI)) * 3 : 0;
  }
  playerAir = hop;
  const lean = runLeanLast * runBlend;

  // Feet sit at the bottom of the collision box
  const dx = Math.round(px - dw / 2);
  const dy = Math.round(py + player.r - SPRITE_H + bob);

  ctx.imageSmoothingEnabled = true;
  if (runBlend > 0) {
    ctx.save();
    ctx.translate(Math.round(px), Math.round(py + player.r));   // pivot at the feet
    ctx.rotate(lean);
    ctx.scale(sx, sy);
    ctx.drawImage(sprite, col * fw, row * fh, fw, fh, -Math.round(dw) / 2, -SPRITE_H + bob, Math.round(dw), SPRITE_H);
    ctx.restore();
  } else {
    ctx.drawImage(sprite, col * fw, row * fh, fw, fh, dx, dy, Math.round(dw), SPRITE_H);
  }
  ctx.imageSmoothingEnabled = false;
  if (feetInWater()) drawWaterline(col * fw, row * fh, fw, fh, dx, dy, dw);
}

/* ================= INPUT ================= */

const keyMap = {
  ArrowUp: "up", w: "up", ArrowDown: "down", s: "down",
  ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right",
};

window.addEventListener("keydown", (e) => {
  if (e.target && e.target.tagName === "INPUT") return;   // typing the seed
  if (e.key === "e" || e.key === "i") { toggleInventory(); e.preventDefault(); return; }
  if (e.key === "Escape" && invOpen) { closeInventory(); return; }
  if (state === "play" && /^[0-9]$/.test(e.key)) { selectSlot(e.key === "0" ? 9 : +e.key - 1); return; }
  if (keyMap[e.key]) { keys[keyMap[e.key]] = true; e.preventDefault(); }
  if (e.key === "x" || e.key === "Shift") keys.run = true;                 // B
  if ((e.key === "z" || e.key === "Enter" || e.key === " ") && !e.repeat) { // A
    interact();
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => {
  if (e.target && e.target.tagName === "INPUT") return;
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

// getCh(col, row) = the letter at a tile. It lives in worldgen.js (chunk based, made from the seed).

// Outside the map = blocked, so you can never walk off the edge
const OUTSIDE = { name: "", color: "#000", solid: true };

function tileAt(col, row) {
  return TILES[getCh(col, row)] || OUTSIDE;
}

// Trees only block their trunk (small box at the bottom of the tile),
// not the whole tile. Change these numbers to resize it.
// The 5 tree pictures have different trunks, so every picture has its own collision box.
// hw = half width of the trunk and roots, depth = how far the box reaches up from the roots.
// (Numbers measured from trees.png. Make them bigger to make trees more solid.)
const TRUNK_BOX = [
  { hw: 32, depth: 28 },   // picture 0
  { hw: 16, depth: 24 },   // picture 1 (thin trunk)
  { hw: 44, depth: 30 },   // picture 2 (big roots)
  { hw: 36, depth: 28 },   // picture 3
  { hw: 16, depth: 24 },   // picture 4 (thin trunk)
];
const TRUNK_FOOT = 6;       // the roots end this far above the bottom of the picture

// Only the player's FEET block (a small box), not the whole body. That lets you slip
// between trunks and rocks and walk close to them. Bigger numbers = harder to fit through gaps.
const COL_HALF_W = 15;      // half width of the box (about as wide as the body)
const COL_TOP = 2;          // the box starts this far below player.y (so it covers legs and hips) ...
const COL_BOTTOM = 34;      // ... and ends here (the sprite's feet are at player.y + 34)

function blocked(x, y) {
  const L = x - COL_HALF_W, R = x + COL_HALF_W, T = y + COL_TOP, B = y + COL_BOTTOM;
  const pts = [[L, T], [R, T], [L, B], [R, B]];
  const hitTile = pts.some(([px, py]) => {
    const t = tileAt(Math.floor(px / TILE), Math.floor(py / TILE));
    // trees are handled below; water never blocks (shallow = wade, deep = swim)
    return t.solid && !t.sprite;
  });
  if (hitTile) return true;

  // Trunk and rock boxes of nearby trees / rocks (box-to-box check)
  const c0 = Math.floor(L / TILE) - 1, c1 = Math.floor(R / TILE) + 1;
  const r0 = Math.floor(T / TILE) - 1, r1 = Math.floor(B / TILE) + 1;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const t = tileAt(col, row);
      if (!(t.solid && t.sprite)) continue;
      const off = treeOffset(col, row);
      const cx = (col + 0.5) * TILE + off.x;
      const base = objectBaseY(row, col);
      let left, right, top, bottom;
      if (t.sprite === "rock") {
        // rocks block about as wide as their base looks (small ones are small, big ones are big)
        const sp = SPRITES.rock, k = sizeFactor(sp, col, row);
        const w = sp.ready ? sp.fw * k : 50, h = sp.ready ? sp.fh * k : 40;
        left = cx - w * 0.34; right = cx + w * 0.34;
        top = base - h * 0.30; bottom = base;
      } else {
        // the real trunk of this tree's picture
        const tb = TRUNK_BOX[pickFrame(SPRITES.tree, col, row)] || TRUNK_BOX[0];
        left = cx - tb.hw; right = cx + tb.hw;
        bottom = base - TRUNK_FOOT; top = bottom - tb.depth;
      }
      if (R > left && L < right && B > top && T < bottom) return true;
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
  if (addItem(best.kind, 1) > 0) {
    showToast("Inventory full");
    return true;
  }
  taken.add(best.key);
  showToast("+1 " + PICK_KINDS[best.kind].label);
  return true;
}

/* ================= INVENTORY (4 x 10 bag, 2 x 2 crafting) ================= */

// Bottom bar = the first row of the bag (hotbar). Open the bag with the BAG button (or E / I).
const SLOTS = 10, SLOT = 62, SLOT_GAP = 6;
const BAG_ROWS = 4;                        // 4 rows x 10 = 40 slots (row 1 = hotbar)
const SLOT_COUNT = SLOTS * BAG_ROWS;
const STACK_MAX = 50;                      // one slot holds at most 50 of the same item

// Items made by crafting. rope.png and axe.png (32 x 32) are the pictures;
// the emoji is only used if a picture file is missing.
const CRAFTED = {
  rope:  { label: "Rope",      icon: "🧵" },
  axe:   { label: "Stone Axe", icon: "🪓" },
  torch: { label: "Torch",     icon: "🔥" },     // not craftable now, kept so old saves still load
  jam:   { label: "Berry Jam", icon: "🍯" },
};
const ITEM_ICONS = {};
["rope", "axe"].forEach((k) => {
  const im = new Image();
  im.ready = false;
  im.onload = () => { im.ready = true; };
  im.src = k + ".png";
  ITEM_ICONS[k] = im;
});

// Crafting recipes. Put the ingredients in any spot of the 2 x 2 grid.
// Add your own lines here:  { out: "item", n: how many you get, in: ["a", "b"] }
const RECIPES = [
  { out: "rope", n: 1, in: ["fiber", "fiber"] },
  { out: "axe",  n: 1, in: ["stick", "rock", "fiber"] },
];

let slots = new Array(SLOT_COUNT).fill(null);   // each slot: null or { kind, count }
let atTable = false;                            // true = using a crafting table (3 x 3)
let craft = new Array(9).fill(null);            // the 2 x 2 crafting grid
let pick = null;                                // the item you tapped first: { type: "slot" | "craft", i }
let invOpen = false;
let selSlot = 0;                                // selected hotbar slot (0 to 9)
let invView = "bag";                            // "bag" or "recipes" (the two tabs)
let recipePage = 0;
const RPP = 4;                                  // recipes shown per page

function isItemKind(k) { return !!(PICK_KINDS[k] || CRAFTED[k]); }
function itemLabel(k) { return (PICK_KINDS[k] && PICK_KINDS[k].label) || (CRAFTED[k] && CRAFTED[k].label) || k; }
function selectedItem() { return slots[selSlot]; }   // use this later for tools / placing things

function countInBag(kind) {
  let n = 0;
  for (let i = 0; i < SLOT_COUNT; i++) if (slots[i] && slots[i].kind === kind) n += slots[i].count;
  return n;
}

// Adds n items. Returns how many did NOT fit (0 = everything fit).
function addItem(kind, n) {
  for (let i = 0; i < SLOT_COUNT && n > 0; i++) {
    const s = slots[i];
    if (s && s.kind === kind && s.count < STACK_MAX) {
      const m = Math.min(n, STACK_MAX - s.count);
      s.count += m; n -= m;
    }
  }
  for (let i = 0; i < SLOT_COUNT && n > 0; i++) {
    if (!slots[i]) {
      const m = Math.min(n, STACK_MAX);
      slots[i] = { kind, count: m }; n -= m;
    }
  }
  return n;
}

function cleanStack(s) {
  if (!s || !isItemKind(s.kind)) return null;
  const c = Math.floor(Number(s.count));
  if (!(c > 0)) return null;
  return { kind: s.kind, count: Math.min(c, STACK_MAX) };
}

// Used when loading a save (new saves have slots, old saves only had inv counts)
function loadInventory(d) {
  slots = new Array(SLOT_COUNT).fill(null);
  craft = new Array(9).fill(null);
  atTable = false;
  pick = null;
  invOpen = false;
  if (Array.isArray(d.slots)) {
    for (let i = 0; i < SLOT_COUNT; i++) slots[i] = cleanStack(d.slots[i]);
  } else if (d.inv) {
    Object.keys(d.inv).forEach((k) => { if (isItemKind(k) && d.inv[k] > 0) addItem(k, d.inv[k]); });
  }
  if (Array.isArray(d.craft)) for (let i = 0; i < 9; i++) craft[i] = cleanStack(d.craft[i]);
  const h = cleanStack(d.held);
  if (h) addItem(h.kind, h.count);
  selSlot = Math.max(0, Math.min(SLOTS - 1, d.sel | 0));
}

/* ---------- crafting ---------- */

function craftResult() {
  const have = craft.filter(Boolean).map((c) => c.kind).sort().join(",");
  if (!have) return null;
  for (const r of RECIPES) if (r.in.slice().sort().join(",") === have) return r;
  return null;
}

// How many more of this item fit in the bag
function freeSpace(kind) {
  let n = 0;
  for (let i = 0; i < SLOT_COUNT; i++) {
    const s = slots[i];
    if (!s) n += STACK_MAX;
    else if (s.kind === kind) n += STACK_MAX - s.count;
  }
  return n;
}

// Tapping the result slot puts the finished item straight into your bag
// How many times the recipe can be made with what is in the grid and fits in the bag
function craftTimes(rec) {
  const most = Math.min(...craft.filter(Boolean).map((c) => c.count));
  return Math.min(most, Math.floor(freeSpace(rec.out) / rec.n));
}
function takeCraftResult() {
  const rec = craftResult();
  if (!rec) return;
  const times = craftTimes(rec);
  if (times < 1) { showToast("Bag full"); return; }
  for (let i = 0; i < 9; i++) {
    if (craft[i]) { craft[i].count -= times; if (craft[i].count <= 0) craft[i] = null; }
  }
  let todo = rec.n * times;
  addItem(rec.out, todo);
  pick = null;
  showToast("Crafted " + todo + " " + itemLabel(rec.out));
}

/* ---------- open / close ---------- */

function toggleInventory() {
  if (state !== "play") return;
  if (invOpen) closeInventory();
  else { invOpen = true; invView = "bag"; recipePage = 0; pick = null; stopMoving(); }
}

function closeInventory() {
  pick = null;
  for (let i = 0; i < 9; i++) {
    const c = craft[i];
    if (!c) continue;
    const left = addItem(c.kind, c.count);
    if (left === 0) craft[i] = null; else c.count = left;
  }
  invOpen = false;
  atTable = false;
}

/* ---------- layout (shared by drawing and touching) ---------- */

function invLayout() {
  const PAD = 22, TITLE = 46, STEP = SLOT + SLOT_GAP;
  const gw = SLOTS * SLOT + (SLOTS - 1) * SLOT_GAP;
  const cols = atTable ? 3 : 2;
  const craftH = cols * SLOT + (cols - 1) * SLOT_GAP;
  const pw = gw + PAD * 2;
  const ph = PAD + TITLE + craftH + 20 + (3 * SLOT + 2 * SLOT_GAP) + 16 + SLOT + PAD;
  const px = Math.round((VW - pw) / 2), py = Math.round((VH - ph) / 2) - 10;
  const gx = px + PAD, cy = py + PAD + TITLE;
  const my = cy + craftH + 20;
  const hy = my + 3 * SLOT + 2 * SLOT_GAP + 16;
  const cx = gx + 4 * STEP;                       // crafting grid x
  return { px, py, pw, ph, gx, cy, my, hy, cx, craftH, STEP, PAD, cols };
}

function invRects() {
  const L = invLayout(), out = [];
  const R = (type, i, x, y, w, h) => out.push({ type, i, x, y, w: w || SLOT, h: h || w || SLOT });
  R("close", 0, L.px + L.pw - L.PAD - 42, L.py + 14, 42);
  R("tab", 0, L.gx + 196, L.py + 14, 92, 42);          // BAG tab
  R("tab", 1, L.gx + 196 + 100, L.py + 14, 150, 42);   // RECIPES tab
  if (invView === "recipes") {
    if (RECIPES.length > RPP) {
      const by = L.py + L.ph - L.PAD - 38;
      R("page", -1, L.px + L.pw - L.PAD - 190, by, 60, 38);
      R("page", 1, L.px + L.pw - L.PAD - 60, by, 60, 38);
    }
    return out;
  }
  for (let c = 0; c < SLOTS; c++) R("slot", c, L.gx + c * L.STEP, L.hy);                       // hotbar row
  for (let r = 0; r < 3; r++) for (let c = 0; c < SLOTS; c++)
    R("slot", SLOTS + r * SLOTS + c, L.gx + c * L.STEP, L.my + r * L.STEP);                  // bag rows
  for (let k = 0; k < L.cols * L.cols; k++) R("craft", k, L.cx + (k % L.cols) * L.STEP, L.cy + Math.floor(k / L.cols) * L.STEP);
  R("out", 0, L.cx + L.cols * L.STEP + 56, L.cy + (L.craftH - SLOT) / 2);
  return out;
}

/* ---------- touching ---------- */

// Tap an item (it stays where it is and lights up), then tap another slot:
//   empty slot  -> the item moves there
//   filled slot -> the two items swap (same kind of item = they merge, max 50)
// The crafting cells take ONE item per tap, so a stack of 5 fiber can make 5 ropes.
function tapCell(type, i) {
  const arr = type === "slot" ? slots : craft;
  const here = arr[i];

  if (!pick) { if (here) pick = { type, i }; return; }                 // 1st tap: choose an item
  if (pick.type === type && pick.i === i) { pick = null; return; }     // tap it again: let go

  const srcArr = pick.type === "slot" ? slots : craft;
  const src = srcArr[pick.i];
  if (!src) { pick = here ? { type, i } : null; return; }

  if (type === "craft") {
    if (here && here.kind !== src.kind) { arr[i] = src; srcArr[pick.i] = here; pick = null; return; }
    // Move the WHOLE stack in, shared evenly between the cells that hold this item
    const cells = [];
    for (let k = 0; k < 9; k++) if (k === i || (craft[k] && craft[k].kind === src.kind)) cells.push(k);
    let total = cells.reduce((n, k) => n + (craft[k] ? craft[k].count : 0), 0);
    if (pick.type === "slot") total += src.count;
    if (total < cells.length) { showToast("Not enough to split"); return; }
    const each = Math.floor(total / cells.length);
    let extra = total % cells.length, left = 0;
    cells.forEach((k) => {
      const want = each + (extra-- > 0 ? 1 : 0);
      craft[k] = { kind: src.kind, count: Math.min(want, STACK_MAX) };
      left += want - craft[k].count;
    });
    if (pick.type === "slot") slots[pick.i] = left ? { kind: src.kind, count: left } : null;
    pick = { type: "craft", i };       // stays lit: tap more empty cells to split it
    return;
  }

  // picked from crafting, then tapped a different item in the bag: just select that one
  if (pick.type === "craft" && here && here.kind !== src.kind) { pick = { type, i }; return; }

  if (!here) { arr[i] = src; srcArr[pick.i] = null; }                           // move
  else if (here.kind === src.kind) {                                            // merge
    const m = Math.min(STACK_MAX - here.count, src.count);
    here.count += m; src.count -= m;
    if (src.count <= 0) srcArr[pick.i] = null;
  } else { arr[i] = src; srcArr[pick.i] = here; }                               // swap
  pick = null;
}

function invTap(x, y) {
  for (const r of invRects()) {
    if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
    if (r.type === "close") closeInventory();
    else if (r.type === "tab") { invView = r.i === 0 ? "bag" : "recipes"; pick = null; }
    else if (r.type === "page") {
      const pages = Math.ceil(RECIPES.length / RPP);
      recipePage = Math.max(0, Math.min(pages - 1, recipePage + r.i));
    }
    else if (r.type === "out") takeCraftResult();
    else tapCell(r.type, r.i);
    return;
  }
}

function hotbarRect(i) {
  const total = SLOTS * SLOT + (SLOTS - 1) * SLOT_GAP;
  return { x: (VW - total) / 2 + i * (SLOT + SLOT_GAP), y: VH - SLOT - 18 };
}

function hotbarTap(x, y) {
  for (let i = 0; i < SLOTS; i++) {
    const r = hotbarRect(i);
    if (x >= r.x && x <= r.x + SLOT && y >= r.y - 6 && y <= r.y + SLOT + 6) {
      selSlot = i;
      const s = slots[i];
      showToast(s ? itemLabel(s.kind) : "Empty slot " + (i + 1));
      return;
    }
  }
}

function selectSlot(i) {
  selSlot = i;
  const s = slots[i];
  showToast(s ? itemLabel(s.kind) : "Empty slot " + (i + 1));
}

canvas.addEventListener("pointerdown", (e) => {
  if (state !== "play") return;
  const b = canvas.getBoundingClientRect();
  const x = (e.clientX - b.left) * VW / b.width, y = (e.clientY - b.top) * VH / b.height;
  e.preventDefault();
  if (invOpen) invTap(x, y); else hotbarTap(x, y);
});

/* ---------- drawing ---------- */

function drawStack(s, x, y) {
  if (!s) return;
  const k = PICK_KINDS[s.kind];
  if (k) {
    if (k.ready) {
      const sc = Math.min((SLOT - 18) / k.fw, (SLOT - 18) / k.fh);
      const dw = k.fw * sc, dh = k.fh * sc;
      ctx.drawImage(k.image, 0, 0, k.fw, k.fh,
        Math.round(x + (SLOT - dw) / 2), Math.round(y + (SLOT - dh) / 2), Math.round(dw), Math.round(dh));
    }
  } else if (ITEM_ICONS[s.kind] && ITEM_ICONS[s.kind].ready) {
    const z = 48;                                    // 32 x 32 art drawn 1.5x, kept sharp
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ITEM_ICONS[s.kind], Math.round(x + (SLOT - z) / 2), Math.round(y + (SLOT - z) / 2 - 1), z, z);
  } else if (CRAFTED[s.kind]) {
    ctx.font = "34px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(CRAFTED[s.kind].icon, x + SLOT / 2, y + SLOT / 2 - 2);
    ctx.textBaseline = "alphabetic";
  }
  if (s.count > 1) {
    ctx.font = "bold 20px 'Courier New', monospace";
    ctx.textAlign = "right";
    ctx.fillStyle = "#000";
    ctx.fillText(s.count, x + SLOT - 5, y + SLOT - 4);
    ctx.fillStyle = "#fff";
    ctx.fillText(s.count, x + SLOT - 7, y + SLOT - 6);
  }
  ctx.textAlign = "start";
}

function drawSlotBox(x, y, stack, selected) {
  // selected can be true (yellow) or a colour string
  const edge = typeof selected === "string" ? selected : selected ? "#ffe27a" : null;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(x, y, SLOT, SLOT);
  ctx.strokeStyle = edge || "#000";
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, SLOT, SLOT);
  ctx.strokeStyle = edge ? edge : "rgba(255,255,255,0.35)";
  ctx.globalAlpha = edge ? 0.6 : 1;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 4, y + 4, SLOT - 8, SLOT - 8);
  ctx.globalAlpha = 1;
  drawStack(stack, x, y);
}

function drawRecipes(L) {
  const top = L.cy - 8, RH = 98;
  const first = recipePage * RPP;
  RECIPES.slice(first, first + RPP).forEach((r, idx) => {
    const ry = top + idx * RH, by = ry + 14;
    if (idx > 0) { ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(L.gx, ry - 1, L.pw - L.PAD * 2, 2); }
    const need = {};
    r.in.forEach((k) => { need[k] = (need[k] || 0) + 1; });
    r.in.forEach((k, j) => {
      const x = L.gx + j * 92;
      drawSlotBox(x, by, { kind: k, count: 1 }, countInBag(k) >= need[k] ? "#5fd35f" : "#e05050");
      ctx.font = "bold 14px 'Courier New', monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#cfd8e8";
      ctx.fillText(itemLabel(k), x + SLOT / 2, by + SLOT + 15);
      if (j > 0) {
        ctx.font = "bold 32px 'Courier New', monospace";
        ctx.fillStyle = "#fff";
        ctx.fillText("+", x - 15, by + SLOT / 2 + 11);
      }
    });
    const n = r.in.length, rx = L.gx + n * 92 + 30;
    ctx.font = "bold 34px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#cfd8e8";
    ctx.fillText("▶", L.gx + n * 92 + 2, by + SLOT / 2 + 12);
    drawSlotBox(rx, by, { kind: r.out, count: r.n }, "#ffe27a");
    ctx.textAlign = "start";
    ctx.font = "bold 26px 'Courier New', monospace";
    ctx.fillStyle = "#fff";
    ctx.fillText(itemLabel(r.out), rx + SLOT + 16, by + SLOT / 2 + (r.n > 1 ? -2 : 9));
    if (r.n > 1) {
      ctx.font = "18px 'Courier New', monospace";
      ctx.fillStyle = "#9fb0c8";
      ctx.fillText("makes " + r.n, rx + SLOT + 16, by + SLOT / 2 + 22);
    }
  });
  ctx.font = "15px 'Courier New', monospace";
  ctx.fillStyle = "#9fb0c8";
  ctx.fillText("GREEN = you have it    RED = missing", L.gx, L.py + L.ph - L.PAD - 10);
  const pages = Math.ceil(RECIPES.length / RPP);
  if (pages > 1) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.font = "bold 18px 'Courier New', monospace";
    ctx.fillText((recipePage + 1) + "/" + pages, L.px + L.pw - L.PAD - 125, L.py + L.ph - L.PAD - 13);
    ctx.textAlign = "start";
  }
}

function drawInventory() {
  const L = invLayout();
  if (pick && !(pick.type === "slot" ? slots : craft)[pick.i]) pick = null;   // its item was used up
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(0, 0, VW, VH);

  // panel
  ctx.fillStyle = "rgba(28,30,40,0.96)";
  ctx.fillRect(L.px, L.py, L.pw, L.ph);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 6;
  ctx.strokeRect(L.px, L.py, L.pw, L.ph);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 2;
  ctx.strokeRect(L.px + 6, L.py + 6, L.pw - 12, L.ph - 12);

  ctx.font = "bold 30px 'Courier New', monospace";
  ctx.fillStyle = "#ffe27a";
  ctx.fillText("BACKPACK", L.gx, L.py + L.PAD + 30);

  if (invView === "bag") {
    // left of the crafting grid: what to do next
    const ps = pick && (pick.type === "slot" ? slots : craft)[pick.i];
    ctx.font = "bold 19px 'Courier New', monospace";
    if (ps) {
      ctx.fillStyle = "#6fe3ff";
      ctx.fillText("SELECTED", L.gx, L.cy + 30);
      ctx.fillStyle = "#fff";
      ctx.fillText(itemLabel(ps.kind) + (ps.count > 1 ? " x" + ps.count : ""), L.gx, L.cy + 58);
      ctx.fillStyle = "#9fb0c8";
      ctx.font = "17px 'Courier New', monospace";
      ctx.fillText("Tap a slot: empty", L.gx, L.cy + 88);
      ctx.fillText("= move, full = swap", L.gx, L.cy + 108);
    } else {
      ctx.fillStyle = "#9fb0c8";
      ctx.fillText("Tap an item,", L.gx, L.cy + 40);
      ctx.fillText("then tap a slot", L.gx, L.cy + 66);
      ctx.font = "17px 'Courier New', monospace";
      ctx.fillText("to move or swap", L.gx, L.cy + 92);
    }
    ctx.fillStyle = "#9fb0c8";
    ctx.font = "bold 14px 'Courier New', monospace";
    ctx.fillText(atTable ? "CRAFTING TABLE 3x3" : "CRAFTING 2x2", L.cx, L.cy - 6);
    // thin line between the bag rows and the hotbar row
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(L.gx, L.hy - 9, L.pw - L.PAD * 2, 2);
  } else {
    drawRecipes(L);
  }

  // slots, crafting cells, result, tabs, buttons
  const res = craftResult();
  for (const r of invRects()) {
    const lit = pick && pick.type === r.type && pick.i === r.i;
    if (r.type === "slot") drawSlotBox(r.x, r.y, slots[r.i], lit ? "#6fe3ff" : r.i === selSlot);
    else if (r.type === "craft") drawSlotBox(r.x, r.y, craft[r.i], lit ? "#6fe3ff" : false);
    else if (r.type === "out") {
      ctx.fillStyle = "#cfd8e8";
      ctx.font = "bold 34px 'Courier New', monospace";
      ctx.textAlign = "center";
      ctx.fillText("▶", r.x - 34, r.y + SLOT / 2 + 12);
      ctx.textAlign = "start";
      drawSlotBox(r.x, r.y, res ? { kind: res.out, count: res.n * Math.max(1, craftTimes(res)) } : null, !!res);
    } else {
      let label = "X", fill = "rgba(160,40,40,0.9)", size = 28;
      if (r.type === "tab") {
        const on = (r.i === 0) === (invView === "bag");
        label = r.i === 0 ? "BAG" : "RECIPES";
        fill = on ? "#2f6b34" : "rgba(60,64,80,0.95)";
        size = 20;
      } else if (r.type === "page") {
        label = r.i < 0 ? "◀" : "▶";
        fill = "rgba(60,64,80,0.95)";
      }
      ctx.fillStyle = fill;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 4;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = "#fff";
      ctx.font = "bold " + size + "px 'Courier New', monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + size * 0.35);
      ctx.textAlign = "start";
    }
  }
}

const stats = { hp: 10, hunger: 10, water: 10 };   // 0 to 10 each
const BAR_ART = {
  hp:     { color: "#e53935", shine: "#ff9a9a", rows: ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"] },
  hunger: { color: "#c9772e", shine: "#f2b56b", rows: ["0011110", "0111111", "0111111", "0011110", "0110000", "1100000"] },
  water:  { color: "#2f9be0", shine: "#a5dcff", rows: ["0001000", "0011100", "0111110", "1111111", "1111111", "0111110"] },
};
function drawBar(name, x, y) {
  const a = BAR_ART[name], P = 3;
  for (let n = 0; n < 10; n++) {
    const ix = Math.round(x + n * 25);
    a.rows.forEach((row, ry) => {
      for (let rx = 0; rx < 7; rx++) {
        if (row[rx] !== "1") continue;
        ctx.fillStyle = "#000";
        ctx.fillRect(ix + rx * P - 2, y + ry * P - 2, P + 4, P + 4);
      }
    });
    a.rows.forEach((row, ry) => {
      for (let rx = 0; rx < 7; rx++) {
        if (row[rx] !== "1") continue;
        ctx.fillStyle = n < stats[name] ? (ry === 1 && rx === 2 ? a.shine : a.color) : "#3a3a42";
        ctx.fillRect(ix + rx * P, y + ry * P, P, P);
      }
    });
  }
}

function drawHud() {
  if (invOpen) { drawInventory(); return; }
  for (let i = 0; i < SLOTS; i++) {
    const r = hotbarRect(i);
    drawSlotBox(r.x, r.y, slots[i], i === selSlot);
  }
  const left = hotbarRect(0).x + 2, right = hotbarRect(SLOTS - 1).x + SLOT - 248;
  const y = hotbarRect(0).y - 28;
  drawBar("hp", left, y);
  drawBar("hunger", right, y);
  drawBar("water", right, y - 28);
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
  if (state !== "play" || invOpen) return;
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
  const x = (VW - w) / 2, y = VH - h - 170;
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

// Smooth shapes (the lake edge) can not be made for a 1000 x 1000 world at once.
// So they are built for a WINDOW of 3 x 3 chunks around the camera, and built
// again when the camera moves into another chunk (see ensureSmooth below).
//   ms    = mask pixels per tile (higher = sharper, more memory)
//   soft  = how round the edge is (in tiles)
//   sharp = how crisp the edge is
//   cfg   = soft shading next to the edge (dark) and a faint line (foam)
const SM_PAD = 2;    // extra tiles around the window, so the blur is right at its border

function buildSmooth(test, ms, soft, sharp, cfg) {
  return { test, ms, soft, sharp, cfg, shape: null, edge: null, ox: 0, oy: 0 };
}

function rebuildSmooth(sm, ccx, ccy) {
  const ms = sm.ms, cfg = sm.cfg, soft = sm.soft, sharp = sm.sharp;
  const size = CHUNK * 3 + SM_PAD * 2;                 // window size in tiles
  const ox = (ccx - 1) * CHUNK - SM_PAD, oy = (ccy - 1) * CHUNK - SM_PAD;
  const W = size * ms, H = size * ms;
  sm.ox = ox; sm.oy = oy; sm.shape = null; sm.edge = null;

  // 1) Draw every matching tile as a white square
  const raw = document.createElement("canvas");
  raw.width = W; raw.height = H;
  const rc = raw.getContext("2d");
  rc.fillStyle = "#fff";
  let any = false;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = TILES[getCh(ox + c, oy + r)];
      if (t && sm.test(t, ox + c, oy + r)) { rc.fillRect(c * ms, r * ms, ms, ms); any = true; }
    }
  }
  if (!any) return;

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

  sm.shape = shape;
  sm.edge = edge;
}

// Rebuilds the smooth shapes when the camera is over another chunk
let smCx = -999, smCy = -999;
function resetSmooth() { smCx = -999; smCy = -999; }
function ensureSmooth() {
  const ccx = Math.floor((camera.x + VW / 2) / TILE / CHUNK);
  const ccy = Math.floor((camera.y + VH / 2) / TILE / CHUNK);
  if (ccx === smCx && ccy === smCy) return;
  smCx = ccx; smCy = ccy;
  rebuildSmooth(waterSm, ccx, ccy);
  rebuildSmooth(foamSm, ccx, ccy);
}

/* ---------- Lake: deep water in the middle, a thin shallow outline you can wade in ---------- */

const SHALLOW_TINT = 0.08;         // how much lighter the walkable outline is (0 = same as deep water)
const WADE_MULT = 0.7;             // walking speed in shallow water (1 = normal)
const WP = 3;                      // one water "pixel" = 3 screen pixels (same chunky size as the grass tufts)
const WTS = 64;                    // size of the repeating wave patterns, in water pixels
const WTM = 128;                   // size of the repeating colour patches, in water pixels

const isWaterTile = (c, r) => { const t = TILES[getCh(c, r)]; return !!(t && t.water); };
// outside the world counts as water, so the sea at the world edge is deep
const isWaterOrOutside = (c, r) =>
  (c < 0 || r < 0 || c >= WORLD_TILES || r >= WORLD_TILES) ? true : isWaterTile(c, r);

// 0 = no water, 1 = shallow (wade), 2 = deep (swim)
// Shallow is the thin outline of water right at the shore of lakes and rivers.
// Narrow rivers are shallow all the way across, so you can wade through them.
function waterDepth(c, r) {
  if (!isWaterTile(c, r)) return 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!isWaterOrOutside(c + dx, r + dy)) return 1;
    }
  }
  return 2;
}
const waterKind = waterDepth;
const isDeepWater = (c, r) => waterDepth(c, r) === 2;

// True while the player's feet are in shallow water
function feetInWater() {
  return waterKind(Math.floor(player.x / TILE), Math.floor((player.y + player.r) / TILE)) > 0;
}

// Soft shapes: the whole lake and the shallow outline along the shore (also used for foam)
const NO_EDGE = { dark: [0, 0, 0], darkStrength: 0, foamStrength: 0 };
const waterSm = buildSmooth((t) => t.water, 16, 0.35, 12, {
  dark: [44, 62, 36],      // wet, darker ground just outside the water
  darkStrength: 0.30,      // 0 = none, higher = darker
  foamStrength: 0,
});
const foamSm = buildSmooth((t, c, r) => waterDepth(c, r) === 1, 16, 0.4, 2.6, NO_EDGE);

// ---- water pictures, drawn in code once (no image files needed) ----
let wl = null, wlx = null, wd = null, wdx = null;   // two small working layers
const wpat = {};

// Water colours (deep and shallow use the same water, no separate texture)
const DEEP_COLORS = ["#1f6f8f", "#23799a", "#2884a3", "#2e8fac", "#369ab4"];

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
  g.drawImage(sm.shape, X0 * WP * k - sm.ox * sm.ms, Y0 * WP * k - sm.oy * sm.ms,
    wl.width * WP * k, wl.height * WP * k, 0, 0, wl.width, wl.height);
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
  ensureSmooth();
  if (!waterSm.shape) return;
  if (!wl) waterInit();
  const X0 = Math.floor(camera.x / WP), Y0 = Math.floor(camera.y / WP);
  const g = wlx, W = wl.width, H = wl.height;
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;

  // 1) Deep water everywhere: flat shades of blue that slowly shift
  wTile(g, wpat.deepA, X0 + ((t * 0.0015) | 0), Y0 + ((t * 0.001) | 0), 1);
  wTile(g, wpat.deepB, X0 - ((t * 0.002) | 0) + 40, Y0 + ((t * 0.0012) | 0) + 25, 0.38);

  // 2) The walkable outline: same water, just a touch lighter so you can see where to wade
  if (foamSm.shape && SHALLOW_TINT > 0) {
    wdx.globalCompositeOperation = "source-over";
    wdx.clearRect(0, 0, W, H);
    wdx.fillStyle = "#fff";
    wdx.fillRect(0, 0, W, H);
    wMask(wdx, foamSm, X0, Y0);
    g.globalAlpha = SHALLOW_TINT;
    g.drawImage(wd, 0, 0);
    g.globalAlpha = 1;
  }

  // 3) Moving waves (two thin layers drifting in different directions)
  wTile(g, wpat.waveA, X0 + ((t * 0.005) | 0), Y0 + ((t * 0.0012) | 0), 1);
  wTile(g, wpat.waveB, X0 - ((t * 0.0035) | 0), Y0 + ((t * 0.0018) | 0), 0.55 + 0.3 * Math.sin(t / 1500));

  // 4) Foam along the shore that washes in and out
  if (foamSm.shape) {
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

  const sx = (camera.x / TILE - waterSm.ox) * waterSm.ms, sy = (camera.y / TILE - waterSm.oy) * waterSm.ms;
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

const SAVE_KEY = "my-rpg-save-v2";   // v2 = seeded world (old v1 saves are not used)

// Start values for a new game, standing on the spawn tile of the world
function makeStart(sp) {
  return { x: (sp.c + 0.5) * TILE, y: (sp.r + 0.5) * TILE, dir: "down", inv: { ...EMPTY_INV }, taken: [], day: 1, time: 0 };
}

let state = "home";   // "home" or "play"

// Everything that must survive closing the app goes in here.
// Later (hearts, items, keys...) just add them to this object.
function getSaveData() {
  return {
    x: player.x,
    y: player.y,
    dir: player.dir,
    slots: slots,
    craft: craft,
    sel: selSlot,
    taken: Array.from(taken),
    time: gameTime,
    day: dayCount,
    seed: World.seedText,
    stats: Object.assign({}, stats),
    savedAt: Date.now(),
  };
}

function applySaveData(d) {
  player.x = d.x;
  player.y = d.y;
  player.dir = d.dir || "down";
  loadInventory(d);   // also reads old saves that only had counts
  dayCount = d.day || 1;
  taken = new Set(d.taken || []);
  gameTime = d.time || 0;
  Object.assign(stats, { hp: 10, hunger: 10, water: 10 }, d.stats);
  fxReset();
  resetSmooth();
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
    if (typeof d.x !== "number" || typeof d.y !== "number" || d.seed === undefined) return false;
    loadWorld(d.seed);      // same seed = same world again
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
  // Seed box on the home screen. Empty = random seed.
  const box = document.getElementById("seedInput");
  const text = (box && box.value.trim()) || randomSeedText();
  const spawn = createWorld(text);
  // Starting over: old save is replaced the next time you press Save
  applySaveData(makeStart(spawn));
  startGame();
  showToast("Seed: " + World.seedText);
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
bindClick("btnBag", toggleInventory);

showHome();

/* ================= GAME ================= */

function update() {
  if (invOpen) { player.moving = false; player.dist = 0; return; }
  const sp = player.speed * (keys.run ? RUN_MULT : 1) * (isSwimming() ? SWIM_MULT : feetInWater() ? WADE_MULT : 1);

  let dx = 0, dy = 0;
  if (keys.left) dx -= sp;
  if (keys.right) dx += sp;
  if (keys.up) dy -= sp;
  if (keys.down) dy += sp;

  const oldX = player.x, oldY = player.y;

  if (blocked(player.x, player.y)) {
    // Trapped inside a tree or rock (for example an old save): walk out freely
    player.x += dx; player.y += dy;
  } else {
    if (!blocked(player.x + dx, player.y)) player.x += dx;
    if (!blocked(player.x, player.y + dy)) player.y += dy;

    // Door helper: if you bump the edge of a doorway or gap, slide into it
    const stuckX = dx && !dy && player.x === oldX, stuckY = dy && !dx && player.y === oldY;
    if (stuckX || stuckY) {
      search: for (let n = 2; n <= 30; n += 2) {
        for (const side of [-1, 1]) {
          const ox = stuckY ? side : 0, oy = stuckX ? side : 0, step = Math.min(n, sp);
          if (!blocked(player.x + ox * n + dx, player.y + oy * n + dy) && !blocked(player.x + ox * step, player.y + oy * step)) {
            player.x += ox * step; player.y += oy * step;
            break search;
          }
        }
      }
    }
  }
  player.x = Math.max(0, Math.min(world.w, player.x));
  player.y = Math.max(0, Math.min(world.h, player.y));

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
let fxStepAcc = 0, fxStepSide = 1, fxRunContact = 0;

function fxReset() {
  fxParts = [];
  fxPrints = [];
  fxPhase = null;
  fxStepAcc = 0;
  fxRunContact = 0;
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
  if (!moved) { fxStepAcc = STEP_DIST * 0.5; fxRunContact = 0; return; }
  if (keys.run) {
    // Running: one footfall each time a foot hits the ground (in time with the animation)
    const c = Math.floor(player.dist / (RUN_STRIDE * 2));
    if (c === fxRunContact) return;
    fxRunContact = c;
  } else {
    fxStepAcc += moved;
    if (fxStepAcc < STEP_DIST) return;
    fxStepAcc -= STEP_DIST;
  }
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
  const n = keys.run ? 2 : 1;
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
    const sh = 1 - 0.18 * playerAir, sa = 1 - 0.35 * playerAir;      // smaller and lighter in the air
    fxBlob(px + S * L * 10, feet - 3, (26 + 6 * L) * sh, 10 * sh, A * 1.8 * sa);
    fxBlob(px + S * L * 4, feet - 3, 15 * sh, 5.5 * sh, A * 1.5 * sa);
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

  // Soft light around the player at night: small, dim and slightly warm, with a very
  // gentle flicker. It lets you see a little around you, like faint moonlight, not a torch.
  // Make it brighter: raise GLOW_POWER. Make it bigger: raise GLOW_RADIUS.
  if (s.night > 0.05) {
    const GLOW_RADIUS = 230;   // game pixels (the old torch look was 340)
    const GLOW_POWER = 0.34;   // 0 = off, old torch look was about 0.9
    g.globalCompositeOperation = "lighter";
    const px = (player.x - camera.x) / 4, py = (player.y - camera.y - 20) / 4;
    const R = GLOW_RADIUS * (1 + 0.012 * Math.sin(t / 420) + 0.008 * Math.sin(t / 130)) / 4;
    const I = Math.min(1, s.night * 1.1) * GLOW_POWER;
    const gr = g.createRadialGradient(px, py, 0, px, py, R);
    gr.addColorStop(0.00, "rgba(255,226,190," + (I).toFixed(3) + ")");
    gr.addColorStop(0.20, "rgba(255,222,185," + (I * 0.78).toFixed(3) + ")");
    gr.addColorStop(0.45, "rgba(240,210,180," + (I * 0.42).toFixed(3) + ")");
    gr.addColorStop(0.70, "rgba(215,195,180," + (I * 0.15).toFixed(3) + ")");
    gr.addColorStop(1.00, "rgba(200,190,185,0)");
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
