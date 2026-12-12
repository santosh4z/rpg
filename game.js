const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const VW = 320;                        // screen width (4)
const VH = 240;                        // screen height (3)
const world = { w: 4800, h: 4800 };

const player = { x: world.w / 2, y: world.h / 2, r: 14, speed: 4 };
const camera = { x: 0, y: 0 };

const keys = { up: false, down: false, left: false, right: false };

const keyMap = {
  ArrowUp: "up", w: "up",
  ArrowDown: "down", s: "down",
  ArrowLeft: "left", a: "left",
  ArrowRight: "right", d: "right",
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

function update() {
  if (keys.up) player.y -= player.speed;
  if (keys.down) player.y += player.speed;
  if (keys.left) player.x -= player.speed;
  if (keys.right) player.x += player.speed;

  player.x = Math.max(player.r, Math.min(world.w - player.r, player.x));
  player.y = Math.max(player.r, Math.min(world.h - player.r, player.y));

  camera.x = Math.max(0, Math.min(world.w - VW, player.x - VW / 2));
  camera.y = Math.max(0, Math.min(world.h - VH, player.y - VH / 2));
}

function draw() {
  ctx.fillStyle = "#2e7d32";
  ctx.fillRect(0, 0, VW, VH);

  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  const grid = 80;
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(camera.x / grid) * grid; x <= camera.x + VW; x += grid) {
    ctx.moveTo(x, camera.y);
    ctx.lineTo(x, camera.y + VH);
  }
  for (let y = Math.floor(camera.y / grid) * grid; y <= camera.y + VH; y += grid) {
    ctx.moveTo(camera.x, y);
    ctx.lineTo(camera.x + VW, y);
  }
  ctx.stroke();

  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, world.w, world.h);

  ctx.beginPath();
  ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e53935";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  ctx.fillStyle = "#fff";
  ctx.font = "12px monospace";
  ctx.fillText(Math.round(player.x) + ", " + Math.round(player.y), 8, 16);
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

loop();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
