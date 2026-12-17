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

function draw() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, VW, VH);

  const c0 = Math.floor(camera.x / TILE), c1 = Math.ceil((camera.x + VW) / TILE);
  const r0 = Math.floor(camera.y / TILE), r1 = Math.ceil((camera.y + VH) / TILE);
  for (let r = r0; r < r1; r++) {
    for (let c = c0; c < c1; c++) {
      drawTile(
        ctx,
        tileAt(c, r),
        Math.round(c * TILE - camera.x),
        Math.round(r * TILE - camera.y),
        TILE,
        c,
        r,
        getCh
      );
    }
  }

  ctx.beginPath();
  ctx.arc(player.x - camera.x, player.y - camera.y, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e53935";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}
loop();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
