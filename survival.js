/* ================= SURVIVAL: hunger, water, drinking, eating, starving =================
   Load this file AFTER wood.js. It adds to the game without changing the other files. */

/* ---- settings (change these numbers to tune the game) ---- */
const DRAIN_MS = 40000;        // every 40 seconds, hunger and water go down
const DRAIN_STEP = 0.5;        // by this much (0.5 = half an icon, 1 = a whole icon)
const HUNGER_RUN = 1.5;        // hunger drains 1.5x faster while running
const WATER_RUN = 1.4;         // water drains 1.4x faster while running
const STARVE_MS = 4000;        // at 0 hunger or water: lose half a heart this often
const BERRY_FOOD = 1;          // one berry gives back 1 food icon
const DRINK_WATER = 1;         // one drink gives back 1 water icon
const NEED_WATER = true;       // true = you must be at a lake or river to drink
const DOUBLE_TAP_MS = 400;

let hungerClock = 0, waterClock = 0, starveClock = 0, lastTick = 0;
let hurtAt = -9999, eatAt = -9999, drinkAt = -9999;
let lastTap = { id: "", t: 0 };

/* ---------- pixel sprites ---------- */
// . = empty   K = outline   A = main colour   B = dark shade   W = shine   N = bone
const ICONS = {
  hp: { pal: { A: "#e53935", B: "#9c1c24", W: "#ffc1c1" }, rows: [
    ".KK...KK.",
    "KAAK.KAAK",
    "KAWAKAAAK",
    "KAAAAAAAK",
    "KAAAAAABK",
    ".KAAAABK.",
    "..KAABK..",
    "...KBK...",
    "....K...."] },
  hunger: { pal: { A: "#c9772e", B: "#8a4a1c", W: "#f6c07a", N: "#f4ead2" }, rows: [
    "...KKKK..",
    "..KAWAAK.",
    ".KAWAAAAK",
    ".KAAAAABK",
    ".KAAAABBK",
    "..KBBBBK.",
    ".KNKKKK..",
    "KNNK.....",
    "KNKK....."] },
  water: { pal: { A: "#2f9be0", B: "#1a5fa8", W: "#d0efff" }, rows: [
    "....K....",
    "...KAK...",
    "..KAAAK..",
    ".KAWAAAK.",
    "KAWAAAAAK",
    "KAWAAAABK",
    "KAAAAAABK",
    ".KAAABBK.",
    "..KKKKK.."] },
};

// fill: 1 = full icon, 0.5 = half, 0 = empty
function drawIcon(g, name, x, y, p, fill) {
  const a = ICONS[name];
  a.rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === ".") continue;
      let col = "#000";
      if (ch !== "K") col = fill >= 1 || (fill > 0 && rx < 5) ? a.pal[ch] : "#3a3a42";
      g.fillStyle = col;
      g.fillRect(x + rx * p, y + ry * p, p, p);
    }
  });
}

function drawStatBar(name, x, y) {
  const now = performance.now();
  for (let n = 0; n < 10; n++) {
    const fill = Math.max(0, Math.min(1, stats[name] - n));
    let jy = 0;
    if (stats[name] <= 2) jy = Math.round(Math.sin(now / 60 + n * 2) * 2);          // shake when low
    if (name === "hp" && now - hurtAt < 500) jy = Math.round(Math.sin(now / 30 + n) * 4);
    drawIcon(ctx, name, Math.round(x + n * 26), y + jy, 3, fill);
  }
}

/* ---------- drink button (with its own bottle picture) ---------- */
function bottleArt() {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  const r = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  r("#14101c", 5, 0, 6, 3); r("#b07a42", 6, 1, 4, 2);          // cork
  r("#14101c", 5, 3, 6, 3); r("#cfefff", 6, 3, 4, 3);          // neck
  r("#14101c", 3, 6, 10, 10); r("#cfefff", 4, 6, 8, 9);        // glass
  r("#2f9be0", 4, 9, 8, 6); r("#6fc4f5", 4, 9, 8, 1);          // water
  r("#1a5fa8", 10, 10, 2, 5); r("#ffffff", 5, 7, 1, 6);        // shade and shine
  return c;
}
const BOTTLE = bottleArt();

const drinkBtn = document.createElement("button");
drinkBtn.id = "btnDrink";
drinkBtn.setAttribute("aria-label", "Drink water");
const bottleImg = document.createElement("img");
bottleImg.src = BOTTLE.toDataURL();
bottleImg.alt = "";
drinkBtn.appendChild(bottleImg);
document.getElementById("buttons").appendChild(drinkBtn);

const survivalCss = document.createElement("style");
survivalCss.textContent = `
  #btnDrink { position:absolute; left:8px; bottom:96px; width:58px; height:58px; padding:0;
    background:#1c7f9e; box-shadow: inset 3px 3px 0 #55c8e0, inset -3px -3px 0 #0e4a60, 0 0 0 4px #062430; }
  #btnDrink img { width:40px; height:40px; image-rendering:pixelated; pointer-events:none; }
  #btnDrink:active { transform: translate(3px,3px); }
  #btnDrink.off { filter: grayscale(.8) brightness(.6); }
`;
document.head.appendChild(survivalCss);

function nearWater() {
  if (isSwimming() || feetInWater()) return true;
  const fx = player.x, fy = player.y + player.r, d = 70;      // a bit of reach from the shore
  return [[d, 0], [-d, 0], [0, d], [0, -d]].some(
    ([dx, dy]) => isWaterTile(Math.floor((fx + dx) / TILE), Math.floor((fy + dy) / TILE)));
}

function drinkWater() {
  if (state !== "play" || invOpen) return;
  const now = performance.now();
  if (now - drinkAt < 800) return;
  if (NEED_WATER && !nearWater()) { showToast("Go to a lake or river to drink"); return; }
  if (stats.water >= 10) { showToast("Not thirsty"); return; }
  stats.water = Math.min(10, stats.water + DRINK_WATER);
  waterClock = 0;
  drinkAt = now;
  showToast("Gulp! +water");
}
bindButton("btnDrink", drinkWater);
window.addEventListener("keydown", (e) => {
  if (e.target && e.target.tagName === "INPUT") return;
  if (e.key === "q" && !e.repeat) drinkWater();
});

/* ---------- double tap a berry to eat one ---------- */
function eatBerry(i) {
  const s = slots[i];
  if (!s || s.kind !== "berry") return;
  if (performance.now() - eatAt < 500) return;
  if (stats.hunger >= 10) { showToast("Not hungry"); return; }
  stats.hunger = Math.min(10, stats.hunger + BERRY_FOOD);
  s.count--;
  if (s.count <= 0) slots[i] = null;
  eatAt = performance.now();
  showToast("Yum! +food");
}

// True when this is the second quick tap on the same berry
function isDoubleTap(id, i) {
  const now = performance.now();
  const berry = slots[i] && slots[i].kind === "berry";
  const dbl = berry && lastTap.id === id && now - lastTap.t < DOUBLE_TAP_MS;
  lastTap = dbl || !berry ? { id: "", t: 0 } : { id, t: now };
  return dbl;
}

// bottom item bar
const _hotbarTap = hotbarTap;
hotbarTap = function (x, y) {
  _hotbarTap(x, y);
  for (let i = 0; i < SLOTS; i++) {
    const r = hotbarRect(i);
    if (x >= r.x && x <= r.x + SLOT && y >= r.y - 6 && y <= r.y + SLOT + 6) {
      if (isDoubleTap("bar" + i, i)) eatBerry(i);
      return;
    }
  }
};

// inside the backpack
const _tapCell = tapCell;
tapCell = function (type, i) {
  if (type === "slot" && (!pick || (pick.type === "slot" && pick.i === i))) {
    if (isDoubleTap("bag" + i, i)) { pick = null; eatBerry(i); return; }
  } else {
    lastTap = { id: "", t: 0 };
  }
  _tapCell(type, i);
};

/* ---------- time passing ---------- */
function respawn() {
  const sp = World.spawn;
  player.x = (sp.c + 0.5) * TILE;
  player.y = (sp.r + 0.5) * TILE;
  stopMoving();
  resetStats();
  resetSmooth();
  showToast("You died! Back to the start");
}

function resetStats() {
  stats.hp = stats.hunger = stats.water = 10;
  hungerClock = waterClock = starveClock = 0;
}

function survivalTick() {
  const now = performance.now();
  const dt = Math.min(250, now - lastTick);    // no big jump after the app was in the background
  lastTick = now;
  const running = player.moving && keys.run;

  hungerClock += dt * (running ? HUNGER_RUN : 1);
  waterClock += dt * (running ? WATER_RUN : 1);
  if (hungerClock >= DRAIN_MS) { hungerClock -= DRAIN_MS; stats.hunger = Math.max(0, stats.hunger - DRAIN_STEP); }
  if (waterClock >= DRAIN_MS) { waterClock -= DRAIN_MS; stats.water = Math.max(0, stats.water - DRAIN_STEP); }

  if (stats.hunger <= 0 || stats.water <= 0) {
    starveClock += dt;
    if (starveClock >= STARVE_MS) {
      starveClock = 0;
      stats.hp = Math.max(0, stats.hp - 0.5);
      hurtAt = now;
      if (navigator.vibrate) navigator.vibrate(80);
      if (stats.hp <= 0) respawn();
    }
  } else {
    starveClock = 0;
  }
  drinkBtn.classList.toggle("off", NEED_WATER && !nearWater());
}

const _survivalUpdate = update;
update = function () {
  _survivalUpdate();
  survivalTick();
};

// New game / Continue: start the timers again
const _survivalApply = applySaveData;
applySaveData = function (d) {
  _survivalApply(d);
  hungerClock = waterClock = starveClock = 0;
  hurtAt = eatAt = drinkAt = -9999;
};

/* ---------- drawing ---------- */
function drawEffects() {
  const now = performance.now();
  const mx = Math.round(player.x - camera.x), my = Math.round(player.y + player.r - camera.y - 62);

  const e = (now - eatAt) / 600;
  if (e >= 0 && e < 1) {
    const k = PICK_KINDS.berry, size = 34 * (1 - e * 0.6);
    if (k.ready) ctx.drawImage(k.image, mx + 8, my - size / 2 + Math.sin(e * 25) * 3, size, size);
    ctx.fillStyle = "#e0303c";
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(mx + Math.cos(i * 1.7) * 36 * e, my + Math.sin(i * 2.3) * 14 + 50 * e * e, 5, 5);
    }
  }

  const d = (now - drinkAt) / 700;
  if (d >= 0 && d < 1) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(mx + 24, my - 4);
    ctx.rotate(-0.5 - Math.min(1, d * 3) * 0.9);                // tip the bottle
    ctx.drawImage(BOTTLE, -20, -20, 40, 40);
    ctx.restore();
    ctx.fillStyle = "#7fd0ff";
    for (let i = 0; i < 5; i++) {
      const p = (d * 2 + i * 0.2) % 1;
      ctx.fillRect(mx + 4 + i * 3, my + p * 34, 4, 6);
    }
  }

  const h = (now - hurtAt) / 500;
  if (h >= 0 && h < 1) {
    ctx.save();
    ctx.strokeStyle = "rgba(220,20,20," + (0.6 * (1 - h)).toFixed(2) + ")";
    ctx.lineWidth = 60;
    ctx.strokeRect(0, 0, VW, VH);
    ctx.restore();
  }
}

drawHud = function () {
  if (invOpen) { drawInventory(); return; }
  if (state === "play") drawEffects();
  for (let i = 0; i < SLOTS; i++) {
    const r = hotbarRect(i);
    drawSlotBox(r.x, r.y, slots[i], i === selSlot);
  }
  const left = hotbarRect(0).x + 2, right = hotbarRect(SLOTS - 1).x + SLOT - 263;
  const y = hotbarRect(0).y - 36;
  drawStatBar("hp", left, y);
  drawStatBar("hunger", right, y);
  drawStatBar("water", right, y - 32);
};
