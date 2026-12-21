/* ================= WOOD v3: axe, logs, planks, bushes =================
   - Select the Stone Axe, face a tree, press A -> chop. Bigger trees take more hits.
   - The axe also cuts bushes (2 hits): they drop fiber / berries (sometimes a stick).
   - Logs slide to you. 1 Log -> 2 Planks (recipes).
   - Select a Log or Plank: A places a square block in front of you,
     or TAP the ground (within reach) to place it exactly where you tap.
   - Placed blocks only come back with the AXE (face the block, press A).
   - Every item you select is shown in the player's hand.
   Loaded after game.js (index.html). */

/* ---------- tuning numbers ---------- */
const SWING_MS = 480;          // length of one axe swing
const HIT_AT = 0.56;           // the axe touches at this point of the swing (0..1)
const FALL_MS = 1000;          // how long a tree takes to fall
const CHOP_REACH = 80;         // how far from the trunk your axe reaches
const BLOCK = 50;              // size of a placed log / plank (a square). 50 = quarter tile, 100 = full tile
const PLACE_REACH = 450;       // how far you can tap to place a block
// Hits to cut a tree, by tree picture (0..4). Bigger trees need more hits.
const TREE_HITS = [6, 4, 9, 6, 3];
// Logs a tree drops, by tree picture
const TREE_LOGS = [3, 2, 5, 3, 2];
// Hits with the axe to take a placed block back
const BLOCK_HITS = { log: 2, plank: 1, door: 2, floor: 1, roof: 1, table: 2 };
const BUSH_HITS = 2;           // hits to cut a bush
const HELD_SIZE = 26;          // size of an item in the hand
const AXE_SIZE = 46;           // size of the axe (in the hand and while swinging)

/* ---------- the extra items ---------- */
CRAFTED.log   = { label: "Log",   icon: "🪵" };
CRAFTED.plank = { label: "Plank", icon: "🟫" };
RECIPES.push({ out: "plank", n: 2, in: ["log"] });
CRAFTED.floor = { label: "Floor", icon: "▦" };
CRAFTED.door  = { label: "Door",  icon: "🚪" };
CRAFTED.table = { label: "Table", icon: "🛠" };
RECIPES.push({ out: "table", n: 1, in: ["plank", "plank", "plank", "plank"] });
CRAFTED.roof  = { label: "Roof",  icon: "🔺" };
RECIPES.push({ out: "floor", n: 4, in: ["plank", "plank"] });
RECIPES.push({ out: "door",  n: 1, in: ["plank", "plank", "plank"] });
RECIPES.push({ out: "roof",  n: 4, in: ["plank", "fiber", "fiber"] });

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

// 16 x 16 pixel art of a square log block (end of a log, seen from above) and a plank block
function blockArt(kind) {
  return woodCanvas(16, 16, (g) => {
    if (kind === "log") {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const edge = Math.min(x, y, 15 - x, 15 - y);
          let c;
          if (edge === 0) c = "#3b2412";
          else if (edge === 1) c = (y === 1 || x === 1) ? "#93602f" : "#6b4020";
          else {
            const r = Math.hypot(x - 7.5, y - 7.5);
            c = r < 1.6 ? "#b9833f" : r < 2.8 ? "#e0b072" : r < 3.8 ? "#b9833f" : r < 5.0 ? "#e0b072" : r < 6.0 ? "#b9833f" : "#d9a566";
          }
          px(g, c, x, y, 1, 1);
        }
      }
    } else {
      px(g, "#4a2f14", 0, 0, 16, 16);
      [[1, "#d9a85f"], [6, "#c4914a"], [11, "#d9a85f"]].forEach(([x, col]) => {
        px(g, col, x, 1, 4, 14);
        px(g, "#ecc680", x, 1, 1, 14);                // light edge
        px(g, "#a87534", x + 2, 5, 1, 3);             // grain
        px(g, "#a87534", x + 1, 10, 1, 2);
        px(g, "#5b3a18", x + 1, 2, 1, 1);             // nails
        px(g, "#5b3a18", x + 2, 13, 1, 1);
      });
      px(g, "#8a5a26", 5, 1, 1, 14); px(g, "#8a5a26", 10, 1, 1, 14);   // gaps
    }
  });
}
const BLOCK_ART = { log: blockArt("log"), plank: blockArt("plank") };
// icons (inventory, hand, ground) and the placed block are the same square picture
ITEM_ICONS.log = woodCanvas(32, 32, (g) => g.drawImage(BLOCK_ART.log, 0, 0, 32, 32));
ITEM_ICONS.plank = woodCanvas(32, 32, (g) => g.drawImage(BLOCK_ART.plank, 0, 0, 32, 32));
const PIECE_IMG = {
  log: woodCanvas(BLOCK, BLOCK, (g) => g.drawImage(BLOCK_ART.log, 0, 0, BLOCK, BLOCK)),
  plank: woodCanvas(BLOCK, BLOCK, (g) => g.drawImage(BLOCK_ART.plank, 0, 0, BLOCK, BLOCK)),
};

const WALL_H = 34;             // how tall walls look
const floorArt = woodCanvas(BLOCK, BLOCK, (g) => {
  px(g, "#9a6a3a", 0, 0, 50, 50);
  for (let i = 0; i < 5; i++) {
    px(g, i % 2 ? "#a8774a" : "#946234", 0, i * 10, 50, 9);
    px(g, "#6e4522", 0, i * 10 + 9, 50, 1);
    px(g, "#6e4522", (i * 17 + 8) % 50, i * 10, 1, 9);
  }
});
const roofArt = woodCanvas(BLOCK, BLOCK, (g) => {
  px(g, "#8e3b2c", 0, 0, 50, 50);
  for (let row = 0; row < 5; row++) {
    for (let x = -(row % 2) * 6; x < 50; x += 12) {
      px(g, "#b4533c", x + 1, row * 10, 10, 8);
      px(g, "#cf6c4e", x + 1, row * 10, 10, 2);
    }
    px(g, "#5e241b", 0, row * 10 + 8, 50, 2);
  }
});
const doorArt = (open) => woodCanvas(BLOCK, BLOCK + WALL_H, (g) => {
  px(g, "#4a2f14", 0, 0, 50, 84);
  px(g, "#c4914a", 3, 3, 44, 30);                       // beam above the door
  px(g, "#1c120a", 7, 36, 36, 48);
  const w = open ? 8 : 34;
  px(g, "#a86b30", 8, 37, w, 47);
  px(g, "#c98a48", 8, 37, 3, 47);
  if (!open) { px(g, "#7c4a1e", 24, 37, 2, 47); px(g, "#ffd968", 34, 61, 4, 4); }
});
const DOOR_IMG = [doorArt(false), doorArt(true)];
ITEM_ICONS.floor = woodCanvas(32, 32, (g) => g.drawImage(floorArt, 0, 0, 32, 32));
ITEM_ICONS.roof = woodCanvas(32, 32, (g) => g.drawImage(roofArt, 0, 0, 32, 32));
ITEM_ICONS.door = woodCanvas(32, 32, (g) => g.drawImage(DOOR_IMG[0], 6, 0, 20, 32));
PIECE_IMG.floor = floorArt; PIECE_IMG.roof = roofArt; PIECE_IMG.door = DOOR_IMG[0];
// crafting table: green work mat and tools on top, drawers on the front
const TABLE_IMG = woodCanvas(BLOCK, BLOCK + WALL_H, (g) => {
  px(g, "#3a2412", 0, 0, 50, 84);
  px(g, "#d9b77a", 2, 2, 46, 46);
  px(g, "#2f6f62", 7, 7, 36, 36);
  px(g, "#4b978a", 7, 7, 36, 3);
  px(g, "#d8dde2", 12, 16, 16, 6); px(g, "#7a4a22", 18, 22, 4, 16);   // hammer
  px(g, "#e8c24a", 33, 13, 5, 25); px(g, "#3a2412", 33, 34, 5, 4);    // pencil
  px(g, "#8a5a2e", 3, 52, 44, 30);
  [6, 27].forEach((x) => { px(g, "#b07a42", x, 56, 17, 20); px(g, "#f0d08a", x + 6, 63, 5, 4); });
});
ITEM_ICONS.table = woodCanvas(32, 32, (g) => g.drawImage(TABLE_IMG, 6, 0, 20, 32));
PIECE_IMG.table = TABLE_IMG;
let floors = new Map(), roofs = new Map();
const mapFor = (kind) => (kind === "floor" ? floors : kind === "roof" ? roofs : placed);
const isPlaceable = (kind) => ["log", "plank", "table", "door", "floor", "roof"].includes(kind);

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

let placed = new Map();          // "cx,cy" -> "log" | "plank"   (cells are BLOCK x BLOCK)
let drops = [];                  // items lying on the ground
let fallers = [];                // trees that are falling right now
let particles = [];
let treeHits = new Map();        // tile number -> hits so far
let pieceHits = new Map();       // block key -> hits so far
let bushHits = new Map();        // bush tile number -> hits so far
let shake = { no: -1, t0: 0, dir: 1 };
let pieceShake = { key: "", t0: 0 };
let hpBar = null;                // little health bar of the tree you are chopping
const _setWorldSeed = setWorldSeed;
setWorldSeed = function (text) {
  _setWorldSeed(text);
  World.edits = new Map(); placed = new Map(); drops = []; fallers = []; particles = [];
  treeHits = new Map(); pieceHits = new Map(); bushHits = new Map(); hpBar = null;
  swing.t0 = 0;
};

/* ---------- drawing an item (used for the hand) ---------- */
function drawItemIcon(kind, cx, cy, size, rot) {
  const k = PICK_KINDS[kind];
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (rot) ctx.rotate(rot);
  ctx.imageSmoothingEnabled = false;
  if (k && k.ready) {
    const sc = Math.min(size / k.fw, size / k.fh);
    const w = k.fw * sc, h = k.fh * sc;
    ctx.drawImage(k.image, 0, 0, k.fw, k.fh, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  } else if (ITEM_ICONS[kind] && ITEM_ICONS[kind].ready) {
    ctx.drawImage(ITEM_ICONS[kind], -size / 2, -size / 2, size, size);
  } else if (CRAFTED[kind]) {
    ctx.font = Math.round(size * 0.8) + "px sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(CRAFTED[kind].icon, 0, 0);
  }
  ctx.restore();
}

/* ---------- axe swing + item in hand ---------- */
const swing = { t0: 0, dir: "right", hit: false, target: null, contact: null };
function swingActive() { return swing.t0 > 0 && performance.now() - swing.t0 < SWING_MS; }

const AXE_ICON = ITEM_ICONS.axe;               // axe.png (grip bottom left, head top right)
// Hand position relative to the feet: [carried, raised over the head, end of the chop].
// (left is the mirror image of right)
const HAND_PATH = {
  right: [[5, -32], [-4, -92], [34, -30]],
  left:  [[5, -32], [-4, -92], [34, -30]],
  down:  [[23, -32], [10, -96], [18, -20]],
  up:    [[-23, -32], [-10, -96], [-18, -34]],
};
const HAND = { right: [5, -32], left: [-5, -32], down: [23, -32], up: [-23, -32] };   // the real hands in player.png
// Axe angle (degrees): carried, raised, end of the strike
const SWING_ANG = {
  right: [-60, -150, 42], left: [-60, -150, 42],
  down: [-70, -135, 72],  up: [-70, -135, 72],
};
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeIn = (t) => t * t;
const lerpN = (a, b, t) => a + (b - a) * t;

// One value that goes  a0 (rest) -> a1 (wind up) -> a2 (strike) -> stays -> back to a0
function swingBlend(p, a0, a1, a2) {
  if (p < 0.34) return lerpN(a0, a1, easeOut(p / 0.34));
  if (p < HIT_AT) return lerpN(a1, a2, easeIn((p - 0.34) / (HIT_AT - 0.34)));
  if (p < 0.72) return a2;
  return lerpN(a2, a0, easeOut((p - 0.72) / 0.28));
}
function swingAngle(p, dir) { const a = SWING_ANG[dir]; return swingBlend(p, a[0], a[1], a[2]); }

// Where the hand is at progress p (on screen, relative to the feet), already mirrored for left
function handAt(p, d) {
  const h = HAND_PATH[d], sgn = d === "left" ? -1 : 1;
  return { x: sgn * swingBlend(p, h[0][0], h[1][0], h[2][0]), y: swingBlend(p, h[0][1], h[1][1], h[2][1]) };
}

function startSwing(target) {
  swing.t0 = performance.now();
  swing.dir = player.dir;
  swing.hit = false;
  swing.target = target;
  swing.contact = target && target.contact ? target.contact : null;
  keys.run = false;
  stopMovingKeys();
}
function stopMovingKeys() { keys.up = keys.down = keys.left = keys.right = false; }

// The whole body moves with the chop: crouch + step back, then lunge forward
function swingPose() {
  const p = (performance.now() - swing.t0) / SWING_MS;
  const d = swing.dir, v = DIRV[d];
  const lungeAmt = swingBlend(p, 0, -7, 13);                   // back, then forward
  const lunge = (d === "up" || d === "down") ? 0.6 : 1;
  const lean = swingBlend(p, 0, -0.10, 0.20);                  // tips back, then forward
  const squash = swingBlend(p, 1, 1.05, 0.93);                 // stretches up, then crouches
  const rise = swingBlend(p, 0, -6, 4);                        // up on the wind up, down on the hit
  // which leg is forward: feet apart for the whole chop
  const idx = p < 0.12 ? 1 : p < HIT_AT ? 0 : p < 0.82 ? 2 : 1;
  return { p, lean, squash, idx, ox: v[0] * lungeAmt * lunge, oy: v[1] * lungeAmt * lunge + rise };
}

// The axe, drawn with its grip at (hx, hy), pointing at angle `ang`
function drawAxeAt(hx, hy, ang, sgn, size, alpha) {
  ctx.save();
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.translate(hx, hy);
  ctx.scale(sgn, 1);
  ctx.rotate(((ang + 48) * Math.PI) / 180);        // axe.png points up-right (about -48 degrees)
  const s = size / 32;
  ctx.imageSmoothingEnabled = false;
  if (AXE_ICON && AXE_ICON.ready) ctx.drawImage(AXE_ICON, -7 * s, -28 * s, 32 * s, 32 * s);
  else { ctx.fillStyle = "#8a8579"; ctx.fillRect(-4, -size, 8, size); }
  ctx.restore();
}

// Walking bounce of the hand (same rhythm as the body)
function heldBob() {
  if (!player.moving) return 0;
  if (keys.run) return -Math.abs(Math.sin(player.dist / RUN_STRIDE * Math.PI / 2)) * 10;
  return -Math.abs(Math.sin(player.dist / STEP_DIST * Math.PI)) * 3;
}

// Draws the selected item in the player's hand, with the fingers on top of it
function drawHeld(s) {
  const d = player.dir, sgn = d === "left" ? -1 : 1;
  const feetX = Math.round(player.x - camera.x), feetY = Math.round(player.y + player.r - camera.y);
  const h = HAND[d], bob = heldBob();
  ctx.save();
  ctx.translate(feetX, feetY);
  ctx.rotate(runLeanLast * runBlend);              // lean with the body while running
  const hx = h[0], hy = h[1] + bob;
  if (s.kind === "axe") drawAxeAt(hx, hy, SWING_ANG[d][0], sgn, AXE_SIZE);
  else drawItemIcon(s.kind, hx + sgn * 2, hy - 5, HELD_SIZE, 0.15 * sgn);
  if (d !== "up") {                                // little fist wrapped around the item
    ctx.fillStyle = "#24140c"; ctx.fillRect(hx - 5, hy - 4, 10, 9);
    ctx.fillStyle = "#f0b886"; ctx.fillRect(hx - 3, hy - 2, 6, 5);
  }
  ctx.restore();
}

const _drawPlayer = drawPlayer;
drawPlayer = function () {
  if (isSwimming()) { _drawPlayer(); return; }   // hands are busy: no held item while swimming
  const s = state === "play" ? selectedItem() : null;
  const swinging = swingActive();
  const showHeld = s && !swinging;
  if (showHeld && player.dir === "up") drawHeld(s);            // facing away: the item is behind the body
  if (swinging) {
    const { lean, squash, idx, ox, oy } = swingPose();
    const d = swing.dir, sgn = d === "left" ? -1 : 1;
    const feetX = Math.round(player.x - camera.x + ox), feetY = Math.round(player.y + player.r - camera.y + oy);
    // use a walking picture (feet apart) so the legs show a real stance
    const mv = player.moving, ds = player.dist, rn = keys.run;
    player.moving = true; player.dist = idx * STEP_DIST + 1; keys.run = false;
    ctx.save();
    ctx.translate(feetX, feetY);
    if (d === "up" || d === "down") ctx.scale(1 + (1 - squash) * 0.6, squash); else ctx.rotate(lean * sgn);
    ctx.translate(-(feetX - ox), -(feetY - oy));
    _drawPlayer();
    ctx.restore();
    player.moving = mv; player.dist = ds; keys.run = rn;
  } else {
    _drawPlayer();
  }
  if (showHeld && player.dir !== "up") drawHeld(s);
};

// The swinging axe, the speed trail and the hit flash are drawn after everything else
function drawAxeOverlay() {
  if (!swingActive()) return;
  const { p, ox, oy } = swingPose();
  const d = swing.dir, sgn = d === "left" ? -1 : 1;
  const feetX = Math.round(player.x - camera.x + ox), feetY = Math.round(player.y + player.r - camera.y + oy);
  const hand = handAt(p, d), hx = feetX + hand.x, hy = feetY + hand.y;
  const ang = swingAngle(p, d);
  if (p > 0.3 && p < HIT_AT + 0.1) {                  // speed trail: faint copies of the axe a moment ago
    for (let k = 3; k >= 1; k--) {
      const pk = p - k * 0.03;
      if (pk < 0.3) continue;
      const hh = handAt(pk, d);
      drawAxeAt(feetX + hh.x, feetY + hh.y, swingAngle(pk, d), sgn, AXE_SIZE, 0.16 * (4 - k));
    }
  }
  if (p > 0.34 && p < 0.78) {                         // white "whoosh" arc
    const a = Math.max(0, 1 - Math.abs(p - 0.52) / 0.26) * 0.5;
    ctx.save();
    ctx.translate(feetX + HAND_PATH[d][0][0] * sgn, feetY - 55); ctx.scale(sgn, 1);
    ctx.strokeStyle = "rgba(255,255,255," + a.toFixed(2) + ")";
    ctx.lineCap = "round";
    const R = AXE_SIZE * 1.15, end = (Math.min(ang, 50) * Math.PI) / 180;
    ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, R, (-150 * Math.PI) / 180, end - 0.15); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R * 0.8, (-140 * Math.PI) / 180, end - 0.3); ctx.stroke();
    ctx.restore();
  }
  drawAxeAt(hx, hy, ang, sgn, AXE_SIZE);
  // flash where the axe hits
  if (swing.contact && p >= HIT_AT && p < HIT_AT + 0.16) {
    const t = (p - HIT_AT) / 0.16;
    const cx = Math.round(swing.contact.x - camera.x), cy = Math.round(swing.contact.y - camera.y);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = "#fff6c8"; ctx.lineWidth = 4; ctx.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3, r0 = 8 + 10 * t, r1 = 18 + 34 * t;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
    }
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(0, 0, 12 * (1 - t), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/* ---------- finding something to chop ---------- */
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
      if (d < bd) { bd = d; best = { c, r, x: t.x, y: t.y, d }; }
    }
  }
  return best;
}
// A bush the axe can reach
function findBushInFront() {
  const v = DIRV[player.dir];
  const hx = player.x + v[0] * 45, hy = player.y + 30 + v[1] * 45;
  const pc = Math.floor(player.x / TILE), pr = Math.floor(player.y / TILE);
  let best = null, bd = 64;
  for (let r = pr - 2; r <= pr + 2; r++) {
    for (let c = pc - 2; c <= pc + 2; c++) {
      if (getCh(c, r) !== "#") continue;
      const bx = (c + 0.5) * TILE, by = (r + 0.65) * TILE;
      const d = Math.hypot(bx - hx, by - hy);
      if (d < bd) { bd = d; best = { c, r, x: bx, y: by, d }; }
    }
  }
  return best;
}
// A placed block the axe can reach (nearest one in front)
function pieceInReach(maps) {
  const v = DIRV[player.dir];
  for (const m of maps || [placed]) {
    for (let d = 0; d <= 100; d += 10) {
      const cx = Math.floor((player.x + v[0] * d) / BLOCK), cy = Math.floor((player.y + 18 + v[1] * d) / BLOCK);
      const key = cellKey(cx, cy);
      if (m.has(key)) return { cx, cy, key, map: m };
    }
  }
  return null;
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

/* ---------- hitting a tree ---------- */
const treeFrame = (c, r) => pickFrame(SPRITES.tree, c, r);
const treeNeed = (c, r) => TREE_HITS[treeFrame(c, r)] || 5;

function hitTree() {
  const tree = findTreeInFront();
  if (!tree) return;
  const no = tileNo(tree.c, tree.r);
  const need = treeNeed(tree.c, tree.r);
  const n = (treeHits.get(no) || 0) + 1;
  treeHits.set(no, n);
  const side = player.x < tree.x ? 1 : -1;
  shake = { no, t0: performance.now(), dir: side };
  particleBurst(tree.x - side * 14, tree.y - 50, 7, "chip");
  particleBurst(tree.x, tree.y - 150, 4 + Math.min(n, 6) * 2, "leaf");
  hpBar = { x: tree.x, y: tree.y, n, need, t0: performance.now() };
  if (n >= need) {
    treeHits.delete(no);
    hpBar = null;
    fellTree(tree, side);
  }
}
function fellTree(tree, side) {
  const fr = treeFrame(tree.c, tree.r);
  fallers.push({
    c: tree.c, r: tree.r, x: tree.x, y: tree.y, side, t0: performance.now(), landed: false,
    frame: fr, k: sizeFactor(SPRITES.tree, tree.c, tree.r), logs: TREE_LOGS[fr] || 3,
  });
  World.edits.set(tileNo(tree.c, tree.r), ".");
  particleBurst(tree.x, tree.y, 10, "dust");
}
function treeLanded(f) {
  f.landed = true;
  const h = hash(f.c * 7 + 1, f.r * 13 + 5);
  for (let i = 0; i < f.logs; i++) {
    const dist = 50 + i * 34;
    const tx = f.x + f.side * dist, ty = f.y + 14 + (i % 2 ? 18 : -10) + ((h >>> (i * 3)) % 14);
    drops.push({ kind: "log", x: tx, y: ty, sx: f.x, sy: f.y - 20, t0: performance.now() + i * 70 });
  }
  particleBurst(f.x + f.side * 70, f.y, 14, "dust");
  particleBurst(f.x + f.side * 60, f.y - 30, 12, "leaf");
  shake = { no: -2, t0: performance.now(), dir: 1 };
}

// Tree wiggles when hit
const _drawObject = drawObject;
drawObject = function (g, tile, col, row, camX, camY) {
  if ((tile.sprite === "tree" || tile.sprite === "bush") && shake.no === tileNo(col, row)) {
    const age = performance.now() - shake.t0;
    if (age < 420) {
      const amp = (tile.sprite === "bush" ? 0.14 : 0.07) * (1 - age / 420);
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

/* ---------- hitting a placed block (only the axe takes it back) ---------- */
function hitPiece(key, map) {
  const kind = map.get(key);
  if (!kind) return;
  const [cx, cy] = key.split(",").map(Number);
  const mx = (cx + 0.5) * BLOCK, my = (cy + 0.5) * BLOCK;
  const n = (pieceHits.get(key) || 0) + 1;
  particleBurst(mx, my, 6, "chip");
  if (n < (BLOCK_HITS[kind] || 1)) {
    pieceHits.set(key, n);
    pieceShake = { key, t0: performance.now() };
    return;
  }
  pieceHits.delete(key);
  map.delete(key);
  particleBurst(mx, my, 6, "dust");
  if (addItem(kind, 1) > 0) drops.push({ kind, x: mx, y: my, sx: mx, sy: my - 30, t0: performance.now() });   // bag full: it drops on the ground
  else showToast("+1 " + itemLabel(kind));
}

function applyHit() {
  const t = swing.target || {};
  const v = DIRV[swing.dir];
  particleBurst(player.x + v[0] * 22, player.y + player.r, 4, "dust");     // dust at the feet from the stamp
  if (t.type === "piece") hitPiece(t.key, t.map);
  else if (t.type === "bush") hitBush();
  else hitTree();
}

/* ---------- cutting bushes ---------- */
function hitBush() {
  const b = findBushInFront();
  if (!b) return;
  const no = tileNo(b.c, b.r);
  const n = (bushHits.get(no) || 0) + 1;
  const side = player.x < b.x ? 1 : -1;
  shake = { no, t0: performance.now(), dir: side };
  particleBurst(b.x, b.y - 30, 7, "leaf");
  if (n < BUSH_HITS) { bushHits.set(no, n); return; }
  bushHits.delete(no);
  cutBush(b, side);
}
function cutBush(b, side) {
  const fr = pickFrame(SPRITES.bush, b.c, b.r);
  const red = RED_BUSH_FRAMES.includes(fr);
  const now = performance.now();
  fallers.push({ sprite: "bush", c: b.c, r: b.r, x: b.x, y: b.y, t0: now, frame: fr, k: sizeFactor(SPRITES.bush, b.c, b.r), side });
  World.edits.set(tileNo(b.c, b.r), ".");
  particleBurst(b.x, b.y - 20, 14, "leaf");
  particleBurst(b.x, b.y, 5, "dust");
  const h = hash(b.c * 11 + 3, b.r * 5 + 9);
  const list = [red ? "berry" : "fiber"];
  if (h % 2) list.push(red ? "berry" : "fiber");        // 1 or 2 of the main item
  if (((h >>> 4) % 100) < 35) list.push("stick");        // sometimes a stick too
  list.forEach((kind, i) => {
    drops.push({ kind, x: b.x + (i % 2 ? 30 : -26), y: b.y + 8 + i * 8, sx: b.x, sy: b.y - 40, t0: now + 80 + i * 70 });
  });
}

/* ---------- falling tree, ground items, particles ---------- */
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
// A cut bush tips over and fades
function drawBushCut(f) {
  const sp = SPRITES.bush;
  if (!sp.ready) return;
  const p = Math.min(1, (performance.now() - f.t0) / 380);
  const dw = sp.fw * f.k, dh = sp.fh * f.k;
  ctx.save();
  ctx.globalAlpha = 1 - p;
  ctx.imageSmoothingEnabled = true;
  ctx.translate(Math.round(f.x - camera.x), Math.round(objectBaseY(f.r, f.c) - camera.y));
  ctx.rotate(f.side * easeOut(p) * 0.6);
  ctx.scale(1 - 0.25 * p, 1 - 0.45 * p);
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
  const W = 40;
  const gy = lerpN(d.sy, d.y, pos.t);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.ellipse(Math.round(pos.x - camera.x), Math.round(gy - camera.y + 14), W * 0.45, 7, 0, 0, Math.PI * 2); ctx.fill();
  drawItemIcon(d.kind, pos.x - camera.x, pos.y - camera.y, W, pos.t < 1 ? pos.t * 6.28 * 1.5 : 0);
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
// Small health bar over the tree you are chopping
function drawHpBar() {
  if (!hpBar) return;
  const age = performance.now() - hpBar.t0;
  if (age > 2200) { hpBar = null; return; }
  const a = age > 1700 ? 1 - (age - 1700) / 500 : 1;
  const ratio = Math.max(0, 1 - hpBar.n / hpBar.need);
  const w = 70, h = 10, x = Math.round(hpBar.x - camera.x - w / 2), y = Math.round(hpBar.y - camera.y - 120);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = "#3a2a1a"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ratio > 0.5 ? "#7ed957" : ratio > 0.25 ? "#f2b630" : "#e05050";
  ctx.fillRect(x, y, Math.round(w * ratio), h);
  ctx.restore();
}

/* ---------- picking up with A (logs also slide to you, see collectLogs) ---------- */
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

/* ---------- placing logs and planks ---------- */
const cellKey = (cx, cy) => cx + "," + cy;
function cellRect(cx, cy) { return { l: cx * BLOCK, r: (cx + 1) * BLOCK, t: cy * BLOCK, b: (cy + 1) * BLOCK }; }

// Boxes of tree trunks and rocks that touch this rectangle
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
// "" if a block fits in this cell, otherwise the reason it does not
function whyNot(cx, cy) {
  const maxC = (WORLD_TILES * TILE) / BLOCK;
  if (cx < 0 || cy < 0 || cx >= maxC || cy >= maxC) return "Edge of the world";
  if (getCh(Math.floor((cx * BLOCK) / TILE), Math.floor((cy * BLOCK) / TILE)) !== ".") return "Can't place here";
  if (objectHits(cellRect(cx, cy))) return "Can't place here";
  return "";
}

// The 3 cells in a row in front of the player, nearest first.
// They line up with the cell the player stands in, so the block goes right next to you.
function frontCells() {
  const v = DIRV[player.dir];
  const pcx = Math.floor(player.x / BLOCK), pcy = Math.floor((player.y + 18) / BLOCK);
  const out = [];
  for (let k = 1; k <= 3; k++) {
    const cx = pcx + v[0] * k, cy = pcy + v[1] * k;
    out.push({ cx, cy, key: cellKey(cx, cy) });
  }
  return out;
}
function frontCell() { const s = selectedItem(); const m = mapFor(s && s.kind); return frontCells().find((c) => !m.has(c.key)) || null; }

function putBlock(cx, cy, kind) {
  const s = selectedItem();
  if (!s || s.kind !== kind) return false;
  s.count--; if (s.count <= 0) slots[selSlot] = null;
  mapFor(kind).set(cellKey(cx, cy), kind);
  particleBurst((cx + 0.5) * BLOCK, (cy + 0.5) * BLOCK, 4, "dust");
  return true;
}
// A button: place in front of the player
function usePlaceable(kind) {
  const cell = frontCell();
  if (!cell) { showToast("No room here"); return true; }
  const why = whyNot(cell.cx, cell.cy);
  if (why) { showToast(why); return true; }
  putBlock(cell.cx, cell.cy, kind);
  return true;
}
// Tap on the ground: place exactly there (must be close enough)
function placeAtTap(wx, wy, kind) {
  const cx = Math.floor(wx / BLOCK), cy = Math.floor(wy / BLOCK);
  const mx = (cx + 0.5) * BLOCK, my = (cy + 0.5) * BLOCK;
  if (Math.hypot(mx - player.x, my - (player.y + 18)) > PLACE_REACH) { showToast("Too far"); return; }
  const rc = cellRect(cx, cy);
  if ((kind === "log" || kind === "plank" || kind === "table") && rc.r > player.x - COL_HALF_W && rc.l < player.x + COL_HALF_W &&
      rc.b > player.y + COL_TOP && rc.t < player.y + COL_BOTTOM) { showToast("You are standing there"); return; }
  if (mapFor(kind).has(cellKey(cx, cy))) { showToast("Use the axe to take it back"); return; }
  const why = whyNot(cx, cy);
  if (why) { showToast(why); return; }
  putBlock(cx, cy, kind);
}
function openTable() {
  toggleInventory();
  atTable = true;
}
// A table you can reach at this spot of the world (top or front of it)
function tableAt(wx, wy) {
  const cx = Math.floor(wx / BLOCK);
  for (const cy of [Math.floor(wy / BLOCK), Math.floor((wy + WALL_H) / BLOCK)]) {
    if (placed.get(cellKey(cx, cy)) !== "table") continue;
    if (Math.hypot((cx + 0.5) * BLOCK - player.x, (cy + 0.5) * BLOCK - player.y - 18) < 150) return true;
  }
  return false;
}
let paint = null;                 // the finger that is building right now
canvas.style.touchAction = "none";
function touchWorld(e) {
  const b = canvas.getBoundingClientRect();
  const x = ((e.clientX - b.left) * VW) / b.width, y = ((e.clientY - b.top) * VH) / b.height;
  return { y, wx: x + camera.x, wy: y + camera.y };
}
canvas.addEventListener("pointerdown", (e) => {
  if (state !== "play" || invOpen || swingActive()) return;
  const t = touchWorld(e);
  if (t.y >= VH - SLOT - 30) return;                      // that is the item bar
  if (tableAt(t.wx, t.wy)) { openTable(); return; }
  const s = selectedItem();
  if (!s || !isPlaceable(s.kind)) return;
  paint = { id: e.pointerId, kind: s.kind };
  placeAtTap(t.wx, t.wy, s.kind);
});
// Slide your finger to build a whole row
canvas.addEventListener("pointermove", (e) => {
  if (!paint || e.pointerId !== paint.id || invOpen) return;
  const s = selectedItem();
  if (!s || s.kind !== paint.kind) { paint = null; return; }
  const t = touchWorld(e);
  const key = cellKey(Math.floor(t.wx / BLOCK), Math.floor(t.wy / BLOCK));
  if (t.y < VH - SLOT - 30 && !mapFor(s.kind).has(key)) placeAtTap(t.wx, t.wy, s.kind);
});
["pointerup", "pointercancel"].forEach((n) => window.addEventListener(n, (e) => { if (paint && e.pointerId === paint.id) paint = null; }));

// Placed blocks block the player (like trees and rocks do)
const _blocked = blocked;
blocked = function (x, y) {
  if (_blocked(x, y)) return true;
  if (!placed.size) return false;
  const L = x - COL_HALF_W, R = x + COL_HALF_W, T = y + COL_TOP, B = y + COL_BOTTOM;
  const c0 = Math.floor(L / BLOCK), c1 = Math.floor(R / BLOCK);
  const r0 = Math.floor(T / BLOCK), r1 = Math.floor(B / BLOCK);
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) { const k = placed.get(cellKey(cx, cy)); if (k && k !== "door") return true; }
  return false;
};

/* ---------- the A button ---------- */
const _interact = interact;
interact = function () {
  if (state !== "play" || invOpen) return;
  if (swingActive()) return;
  const s = selectedItem();
  const near = pieceInReach();
  if (near && placed.get(near.key) === "table" && !(s && s.kind === "axe")) { openTable(); return; }
  if (s && s.kind === "axe") {
    const pc = pieceInReach();
    if (pc) {                                                             // take a block back
      startSwing({ type: "piece", key: pc.key, map: pc.map, contact: { x: (pc.cx + 0.5) * BLOCK, y: (pc.cy + 0.5) * BLOCK } });
      return;
    }
    const tr = findTreeInFront(), bu = findBushInFront();
    if (tr && (!bu || tr.d <= bu.d)) { startSwing({ type: "tree", contact: { x: tr.x, y: tr.y - 45 } }); return; }   // chop
    if (bu) { startSwing({ type: "bush", contact: { x: bu.x, y: bu.y - 25 } }); return; }                            // cut a bush
    const fl = pieceInReach([roofs, floors]);
    if (fl) { startSwing({ type: "piece", key: fl.key, map: fl.map, contact: { x: (fl.cx + 0.5) * BLOCK, y: (fl.cy + 0.5) * BLOCK } }); return; }
  } else if (s && isPlaceable(s.kind)) {
    if (usePlaceable(s.kind)) return;
  }
  _interact();
};

const _update = update;
update = function () {
  if (swing.t0 > 0 && !swing.hit && performance.now() - swing.t0 >= SWING_MS * HIT_AT) {
    swing.hit = true;
    applyHit();
  }
  if (swingActive()) stopMovingKeys();
  _update();
  collectLogs();
};

// Logs on the ground slide to you when you are close, and go into your bag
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

/* ---------- drawing everything in the right order ---------- */
function eachVisible(map, fn) {
  const c0 = Math.floor(camera.x / BLOCK) - 1, c1 = Math.ceil((camera.x + VW) / BLOCK) + 1;
  const r0 = Math.floor(camera.y / BLOCK) - 1, r1 = Math.ceil((camera.y + VH) / BLOCK) + 3;
  for (let cy = r0; cy < r1; cy++) for (let cx = c0; cx < c1; cx++) {
    const key = cellKey(cx, cy), kind = map.get(key);
    if (kind) fn(cx, cy, kind, key, Math.round(cx * BLOCK - camera.x), Math.round(cy * BLOCK - camera.y));
  }
}
function drawWall(cx, cy, kind, key, x, y) {
  const now = performance.now();
  if (pieceShake.key === key && now - pieceShake.t0 < 250) x += Math.round(Math.sin((now - pieceShake.t0) / 20) * 3);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  // see through a wall that stands in front of you
  if (cy * BLOCK >= player.y + player.r && cy * BLOCK < player.y + 70 && Math.abs((cx + 0.5) * BLOCK - player.x) < 55) ctx.globalAlpha = 0.6;
  if (kind === "table") {
    ctx.drawImage(TABLE_IMG, x, y - WALL_H);
  } else if (kind === "door") {
    const near = Math.hypot((cx + 0.5) * BLOCK - player.x, (cy + 0.5) * BLOCK - player.y - 18) < 75;
    ctx.drawImage(DOOR_IMG[near ? 1 : 0], x, y - WALL_H);
  } else {
    const art = PIECE_IMG[kind];
    ctx.drawImage(art, x, y + BLOCK - WALL_H, BLOCK, WALL_H);        // front side
    ctx.fillStyle = "rgba(20,8,0,0.38)"; ctx.fillRect(x, y + BLOCK - WALL_H, BLOCK, WALL_H);
    ctx.drawImage(art, x, y - WALL_H);                               // top side
    ctx.fillStyle = "rgba(255,240,200,0.14)"; ctx.fillRect(x, y - WALL_H, BLOCK, BLOCK);
  }
  ctx.restore();
}
// Roofs are drawn above everything. The house you are in (or behind) turns see-through.
function drawRoofs() {
  if (!roofs.size) return;
  const open = new Set(), pcx = Math.floor(player.x / BLOCK), pcy = Math.floor((player.y + 18) / BLOCK);
  const todo = [[pcx, pcy], [pcx, pcy + 1]];
  while (todo.length && open.size < 400) {
    const [a, b] = todo.pop(), k = cellKey(a, b);
    if (open.has(k) || !roofs.has(k)) continue;
    open.add(k);
    todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
  const s = selectedItem(), editing = s && isPlaceable(s.kind);
  eachVisible(roofs, (cx, cy, kind, key, x, y) => {
    ctx.save();
    ctx.globalAlpha = open.has(key) ? 0.18 : editing ? 0.6 : 1;
    ctx.drawImage(roofArt, x, y - WALL_H);
    if (!roofs.has(cellKey(cx, cy + 1))) { ctx.fillStyle = "#4a1c14"; ctx.fillRect(x, y + BLOCK - WALL_H, BLOCK, 10); }
    if (!roofs.has(cellKey(cx, cy - 1))) { ctx.fillStyle = "#e08a66"; ctx.fillRect(x, y - WALL_H, BLOCK, 5); }
    ctx.restore();
  });
}

drawObjects = function () {
  ctx.imageSmoothingEnabled = false;
  eachVisible(floors, (cx, cy, kind, key, x, y) => ctx.drawImage(floorArt, x, y));
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  eachVisible(placed, (cx, cy, kind, key, x, y) => { if (!placed.has(cellKey(cx, cy + 1))) ctx.fillRect(x + 4, y + BLOCK, BLOCK, 10); });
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
  for (const f of fallers) {
    if (f.sprite === "bush") items.push({ y: objectBaseY(f.r, f.c), x: f.c, draw: () => drawBushCut(f) });
    else items.push({ y: f.y + 20, x: f.x / TILE, draw: () => drawFaller(f) });
  }
  for (const d of drops) items.push({ y: dropPos(d).t < 1 ? d.y + 200 : d.y, x: d.x / TILE, draw: () => drawDrop(d) });
  eachVisible(placed, (cx, cy, kind, key, x, y) => items.push({ y: (cy + 1) * BLOCK, x: cx * BLOCK / TILE, draw: () => drawWall(cx, cy, kind, key, x, y) }));
  items.push({ y: player.y + player.r, x: player.x / TILE, draw: drawPlayer });
  items.sort((a, b) => (a.y - b.y) || (a.x - b.x));
  for (const it of items) it.draw();
  drawAxeOverlay();
  drawRoofs();
  drawParticles();
  drawHpBar();
  fallers = fallers.filter((f) => performance.now() - f.t0 < (f.sprite === "bush" ? 450 : FALL_MS + 650));
};

// A see-through block shows where the next one will go (green = fits, red = does not)
function drawPlacePreview() {
  const s = selectedItem();
  if (!s || !isPlaceable(s.kind) || state !== "play" || invOpen || swingActive()) return;
  const cell = frontCell();
  if (!cell) return;
  const ok = !whyNot(cell.cx, cell.cy);
  const x = Math.round(cell.cx * BLOCK - camera.x), y = Math.round(cell.cy * BLOCK - camera.y);
  const pulse = 0.5 + 0.2 * Math.sin(performance.now() / 160);
  ctx.save();
  ctx.globalAlpha = pulse;
  if (ok) ctx.drawImage(PIECE_IMG[s.kind], x, y);
  ctx.fillStyle = ok ? "rgba(120,255,140,0.22)" : "rgba(255,90,90,0.35)";
  ctx.fillRect(x, y, BLOCK, BLOCK);
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = ok ? "#8dff9a" : "#ff6b6b";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(x + 1.5, y + 1.5, BLOCK - 3, BLOCK - 3);
  ctx.restore();
}

/* ---------- saving ---------- */
const _getSaveData = getSaveData;
getSaveData = function () {
  const d = _getSaveData();
  d.edits = Array.from(World.edits.entries());
  d.placed = Array.from(placed.entries());
  d.block = BLOCK;
  d.floors = Array.from(floors.keys());
  d.roofs = Array.from(roofs.keys());
  d.drops = drops.filter((q) => dropPos(q).t >= 1).map((q) => ({ kind: q.kind, x: q.x, y: q.y }));
  return d;
};
const _applySaveData = applySaveData;
applySaveData = function (d) {
  _applySaveData(d);
  World.edits = new Map(Array.isArray(d.edits) ? d.edits.filter((e) => Array.isArray(e) && e[1] === ".") : []);
  floors = new Map((Array.isArray(d.floors) ? d.floors : []).map((k) => [k, "floor"]));
  roofs = new Map((Array.isArray(d.roofs) ? d.roofs : []).map((k) => [k, "roof"]));
  placed = new Map();
  (Array.isArray(d.placed) ? d.placed : []).forEach((e) => {
    if (!Array.isArray(e) || !PIECE_IMG[e[1]]) return;
    const [a, b] = String(e[0]).split(",").map(Number);
    if (d.block === BLOCK) { placed.set(e[0], e[1]); return; }
    // old saves: pieces were 100 x 50. Turn each into the new squares that cover it.
    const l = a * 100, t = b * 50, r = l + 100, bt = t + 50;
    for (let nx = Math.floor(l / BLOCK); nx < Math.ceil(r / BLOCK); nx++) {
      for (let ny = Math.floor(t / BLOCK); ny < Math.ceil(bt / BLOCK); ny++) {
        const mx = (nx + 0.5) * BLOCK, my = (ny + 0.5) * BLOCK;
        if (mx >= l && mx < r && my >= t && my < bt) placed.set(cellKey(nx, ny), e[1]);
      }
    }
  });
  drops = (Array.isArray(d.drops) ? d.drops : []).filter((q) => q && isItemKind(q.kind) && isFinite(q.x) && isFinite(q.y))
    .map((q) => ({ kind: q.kind, x: q.x, y: q.y, sx: q.x, sy: q.y, t0: 0 }));
  fallers = []; particles = []; treeHits = new Map(); pieceHits = new Map(); bushHits = new Map(); hpBar = null;
  resetSmooth();
};
