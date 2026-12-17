const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false; // keeps pixel art sharp

// View size. Bigger numbers = more zoomed out.
// 1200 x 900 shows 12 x 9 tiles. Keep the 4:3 ratio.
const VW = 1200, VH = 900;
const world = { w: MAP[0].length * TILE, h: MAP.length * TILE };

const player = { x: 2.5 * TILE, y: 1.5 * TILE, r: 34, speed: 8 };
const camera = { x: 0, y: 0 };
const keys = { up: false, down: false, left: false, right: false };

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

let waterMask = null;     // shape of the lake
let shoreMask = null;     // wet-shore glow + foam line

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
  //    Also make a soft glow outside and a thin foam line at the edge.
  const wImg = new ImageData(W, H);
  const sImg = new ImageData(W, H);
  const w = wImg.data, s = sImg.data;

  for (let p = 0; p < src.length; p += 4) {
    const a = src[p + 3] / 255;

    // water shape
    let m = (a - 0.5) * 10 + 0.5;
    m = m < 0 ? 0 : m > 1 ? 1 : m;
    w[p] = w[p + 1] = w[p + 2] = 255;
    w[p + 3] = m * 255;

    // wet-shore glow (outside) + foam (right at the edge)
    const halo = a < 0.5 ? 0.4 * smooth01((a - 0.06) / 0.44) : 0;
    const foam = 0.7 * Math.max(0, 1 - Math.abs(a - 0.56) / 0.1);
    const alpha = Math.max(halo, foam);
    const mix = foam / (foam + halo + 0.0001);
    s[p]     = 140 + (255 - 140) * mix;
    s[p + 1] = 205 + (255 - 205) * mix;
    s[p + 2] = 225 + (255 - 225) * mix;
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

  // Put lake on screen, then shore glow + foam on top
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer, 0, 0);
  ctx.drawImage(shoreMask, sx, sy, sw, sh, 0, 0, VW, VH);
  ctx.imageSmoothingEnabled = false;
}

buildWaterMasks();

/* ================= GAME ================= */

function update() {
  let dx = 0, dy = 0;
  if (keys.left) dx -= player.speed;
  if (keys.right) dx += player.speed;
  if (keys.up) dy -= player.speed;
  if (keys.down) dy += player.speed;

  if (!blocked(player.x + dx, player.y)) player.x += dx;
  if (!blocked(player.x, player.y + dy)) player.y += dy;

  camera.x = Math.max(0, Math.min(world.w - VW, player.x - VW / 2));
  camera.y = Math.max(0, Math.min(world.h - VH, player.y - VH / 2));
}

function draw(t) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, VW, VH);

  const c0 = Math.floor(camera.x / TILE), c1 = Math.ceil((camera.x + VW) / TILE);
  const r0 = Math.floor(camera.y / TILE), r1 = Math.ceil((camera.y + VH) / TILE);
  let anyWater = false;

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

  if (anyWater) drawWater(t);

  ctx.beginPath();
  ctx.arc(player.x - camera.x, player.y - camera.y, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e53935";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
}

function loop(t) {
  update();
  draw(t || 0);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
