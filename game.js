const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false; // keeps pixel art sharp

// View size. Bigger numbers = more zoomed out.
// 1200 x 900 shows 12 x 9 tiles. Keep the 4:3 ratio.
const VW = 1200, VH = 900;
const world = { w: MAP[0].length * TILE, h: MAP.length * TILE };

const player = {
  x: 2.5 * TILE, y: 1.5 * TILE, r: 34, speed: 8,
  dir: "down",    // which way the character faces
  dist: 0,        // distance walked since the last stop (drives the animation)
  moving: false,
};
const camera = { x: 0, y: 0 };
const keys = { up: false, down: false, left: false, right: false };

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
});
window.addEventListener("keyup", (e) => {
  if (keyMap[e.key]) keys[keyMap[e.key]] = false;
});

["up", "down", "left", "right"].forEach((dir) => {
  const btn = document.getElementById(dir);
  const press = (e) => { e.preventDefault(); keys[dir] = true; };
  const release = (e) => { e.preventDefault(); keys[dir] = false; };
  btn.addEventListener("touchstart", press, { passive: false });
  btn.addEventListener("touchend", release);
  btn.addEventListener("touchcancel", release);
  btn.addEventListener("mousedown", press);
  btn.addEventListener("mouseup", release);
  btn.addEventListener("mouseleave", release);
});

// Letter at a map position (undefined outside the map)
const getCh = (c, r) => (MAP[r] || "")[c];

function tileAt(col, row) {
  return TILES[getCh(col, row)] || TILES["#"]; // outside the map = blocked
}

function blocked(x, y) {
  const r = player.r;
  const pts = [[x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r]];
  return pts.some(([px, py]) =>
    tileAt(Math.floor(px / TILE), Math.floor(py / TILE)).solid);
}

/* ================= SMOOTH WATER ================= */

const MS = 16;            // mask pixels per tile (higher = sharper, more memory)
const SHORE_SOFT = 0.35;  // how round the shoreline is (in tiles)

// Shore colors. They are soft and dark so the edge blends into the grass.
const SHORE_DARK = [22, 82, 92];     // wet, darker ground just outside the water
const SHORE_FOAM = [170, 220, 226];  // faint light line at the water's edge
const SHORE_DARK_STRENGTH = 0.30;    // 0 = none, higher = darker
const SHORE_FOAM_STRENGTH = 0.20;    // 0 = none, higher = brighter

let waterMask = null;     // shape of the lake
let shoreMask = null;     // wet-shore shading + faint foam

const waterTile = Object.values(TILES).find((t) => t.water);

const layer = document.createElement("canvas");
layer.width = VW;
layer.height = VH;
const lctx = layer.getContext("2d");

function smooth01(x) {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
}

function buildWaterMasks() {
  const cols = MAP[0].length, rows = MAP.length;
  const W = cols * MS, H = rows * MS;

  // 1) Draw every water tile as a white square
  const raw = document.createElement("canvas");
  raw.width = W; raw.height = H;
  const rc = raw.getContext("2d");
  rc.fillStyle = "#fff";
  let any = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = TILES[getCh(c, r)];
      if (t && t.water) { rc.fillRect(c * MS, r * MS, MS, MS); any = true; }
    }
  }
  if (!any) return;

  // 2) Blur it: sharp square corners become smooth curves
  const blur = document.createElement("canvas");
  blur.width = W; blur.height = H;
  const bc = blur.getContext("2d");
  bc.filter = "blur(" + (MS * SHORE_SOFT) + "px)";
  bc.drawImage(raw, 0, 0);
  raw.width = 0;
  const src = bc.getImageData(0, 0, W, H).data;
  blur.width = 0;

  // 3) Cut the blur at 50% -> smooth shoreline shape.
  //    Also make the soft shading outside and a faint foam line at the edge.
  const wImg = new ImageData(W, H);
  const sImg = new ImageData(W, H);
  const w = wImg.data, s = sImg.data;

  for (let p = 0; p < src.length; p += 4) {
    const a = src[p + 3] / 255;

    // water shape (slightly soft edge so it melts into the shore)
    let m = (a - 0.5) * 7 + 0.5;
    m = m < 0 ? 0 : m > 1 ? 1 : m;
    w[p] = w[p + 1] = w[p + 2] = 255;
    w[p + 3] = m * 255;

    // dark wet-shore (outside) + faint foam (right at the edge)
    const dark = a < 0.5 ? SHORE_DARK_STRENGTH * smooth01((a - 0.06) / 0.44) : 0;
    const foam = SHORE_FOAM_STRENGTH * Math.max(0, 1 - Math.abs(a - 0.56) / 0.12);
    const alpha = Math.max(dark, foam);
    const mix = foam / (foam + dark + 0.0001);
    s[p]     = SHORE_DARK[0] + (SHORE_FOAM[0] - SHORE_DARK[0]) * mix;
    s[p + 1] = SHORE_DARK[1] + (SHORE_FOAM[1] - SHORE_DARK[1]) * mix;
    s[p + 2] = SHORE_DARK[2] + (SHORE_FOAM[2] - SHORE_DARK[2]) * mix;
    s[p + 3] = alpha * 255;
  }

  waterMask = document.createElement("canvas");
  waterMask.width = W; waterMask.height = H;
  waterMask.getContext("2d").putImageData(wImg, 0, 0);

  shoreMask = document.createElement("canvas");
  shoreMask.width = W; shoreMask.height = H;
  shoreMask.getContext("2d").putImageData(sImg, 0, 0);
}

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
  if (!waterMask) return;

  // Part of the big mask that is on screen
  const sx = (camera.x / TILE) * MS, sy = (camera.y / TILE) * MS;
  const sw = (VW / TILE) * MS,       sh = (VH / TILE) * MS;

  // Moving water picture on its own layer
  lctx.globalCompositeOperation = "source-over";
  lctx.clearRect(0, 0, VW, VH);
  waterTexture(200,  t * 0.012,  t * 0.007, 1);
  waterTexture(280, -t * 0.009,  t * 0.011, 0.4);

  // Keep only the lake shape
  lctx.globalCompositeOperation = "destination-in";
  lctx.imageSmoothingEnabled = true;
  lctx.drawImage(waterMask, sx, sy, sw, sh, 0, 0, VW, VH);

  // Put lake on screen, then the soft shore shading on top
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0);
  ctx.drawImage(shoreMask, sx, sy, sw, sh, 0, 0, VW, VH);
  ctx.imageSmoothingEnabled = false;
}

buildWaterMasks();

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
          y: objectBaseY(r),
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

/* ================= GAME ================= */

function update() {
  let dx = 0, dy = 0;
  if (keys.left) dx -= player.speed;
  if (keys.right) dx += player.speed;
  if (keys.up) dy -= player.speed;
  if (keys.down) dy += player.speed;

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

  // 2) Water
  if (anyWater) drawWater(t);

  // 3) Bushes, trees and the player (back to front)
  drawObjects();
}

function loop(t) {
  update();
  draw(t || 0);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
