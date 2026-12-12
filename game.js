const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// Map: the walkable box
const map = { x: 40, y: 40, w: 240, h: 240 };

// Player: a ball
const player = { x: 160, y: 160, r: 14, speed: 2.5 };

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

  player.x = Math.max(map.x + player.r, Math.min(map.x + map.w - player.r, player.x));
  player.y = Math.max(map.y + player.r, Math.min(map.y + map.h - player.r, player.y));
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#2e7d32";
  ctx.fillRect(map.x, map.y, map.w, map.h);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.strokeRect(map.x, map.y, map.w, map.h);

  ctx.beginPath();
  ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e53935";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

loop();

// Lets the game install as an app
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
