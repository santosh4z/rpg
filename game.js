const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const VIEW = 320;                      // screen size (canvas)
const world = { w: 4800, h: 4800 };    // map is 20x bigger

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

  // Keep the ball inside the world
  player.x = Math.max(player.r, Math.min(world.w - player.r, player.x));
  player.y = Math.max(player.r, Math.min(world.h - player.r, player.y));

  // Camera follows the ball, stops at the map edges
  camera.x = Math.max(0, Math.min(world.w - VIEW, player.x - VIEW / 2));
  camera.y = Math.max(0, Math.min(world.h - VIEW, player.y - VIEW / 2));
}

function draw() {
  // Grass
  ctx.fillStyle = "#2e7d32";
  ctx.fillRect(0, 0, VIEW, VIEW);

  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  // Grid lines every 80px so you can see movement
  const grid = 80;
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(camera.x / grid) * grid; x <= camera.x + VIEW; x += grid) {
    ctx.moveTo(x, camera.y);
    ctx.lineTo(x, camera.y + VIEW);
  }
  for (let y = Math.floor(camera.y / grid) * grid; y <= camera.y + VIEW; y += grid) {
    ctx.moveTo(camera.x, y);
    ctx.lineTo(camera.x + VIEW, y);
  }
  ctx.stroke();

  // Map border
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, world.w, world.h);

  // Player ball
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
  ctx.fillStyle = "#e53935";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  // Position text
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

// Lets the game install as an app
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
