/* ================= SOUND EFFECTS (made in code, no audio files) =================
   Load this file AFTER survival.js. */

const VOLUME = 0.5;            // master volume, 0 to 1
let audio = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem("moonvale-muted") === "1"; } catch (e) {}

// Phones only allow sound after the first touch
function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!audio) {
    audio = new AC();
    master = audio.createGain();
    master.gain.value = VOLUME;
    master.connect(audio.destination);
    noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (audio.state === "suspended") audio.resume();
}
["pointerdown", "touchstart", "touchend", "keydown"].forEach((n) => window.addEventListener(n, unlockAudio, true));

function envelope(vol, t, dur) {
  const g = audio.createGain();
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  g.connect(master);
  return g;
}
// A beep that slides from pitch f1 to f2
function tone(type, f1, f2, dur, vol, delay) {
  if (!audio || muted) return;
  const t = audio.currentTime + (delay || 0), o = audio.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  o.connect(envelope(vol, t, dur));
  o.start(t); o.stop(t + dur);
}
// A hiss / crunch / splash
function noise(type, freq, dur, vol, delay) {
  if (!audio || muted) return;
  const t = audio.currentTime + (delay || 0), s = audio.createBufferSource(), f = audio.createBiquadFilter();
  s.buffer = noiseBuf;
  f.type = type; f.frequency.value = freq;
  s.connect(f); f.connect(envelope(vol, t, dur));
  s.start(t, Math.random() * 0.5); s.stop(t + dur);
}

const SFX = {
  // 1) survival
  eat()   { [0, 0.13, 0.26].forEach((d) => noise("bandpass", 1400, 0.08, 0.7, d)); },
  drink() { [0, 0.16, 0.32].forEach((d) => tone("sine", 260, 560, 0.11, 0.5, d)); },
  hurt()  { tone("square", 220, 70, 0.22, 0.35); noise("lowpass", 700, 0.12, 0.5); },
  die()   { [392, 330, 262, 165].forEach((f, i) => tone("triangle", f, f * 0.9, 0.3, 0.5, i * 0.22)); },
  warn()  { tone("square", 660, 660, 0.09, 0.15); tone("square", 495, 495, 0.12, 0.15, 0.13); },
  // 2) actions
  swing()  { noise("highpass", 1800, 0.14, 0.18); },
  wood()   { tone("triangle", 190, 80, 0.12, 0.7); noise("lowpass", 1200, 0.07, 0.6); },
  leaf()   { noise("highpass", 2500, 0.18, 0.4); },
  stone()  { tone("square", 420, 180, 0.07, 0.25); noise("bandpass", 2600, 0.06, 0.5); },
  crash()  { noise("lowpass", 500, 0.6, 1); tone("sine", 110, 40, 0.5, 0.8); noise("highpass", 2200, 0.35, 0.3, 0.05); },
  pickup() { tone("square", 520, 1040, 0.09, 0.18); },
  place()  { tone("triangle", 140, 90, 0.1, 0.7); },
  // 3) footsteps
  step()   { noise("lowpass", 650, 0.06, 0.22); },
  splash() { noise("bandpass", 900, 0.16, 0.4); },
  // 4) menus
  open()  { tone("triangle", 300, 600, 0.1, 0.3); },
  close() { tone("triangle", 600, 300, 0.1, 0.3); },
  craft() { [523, 659, 784].forEach((f, i) => tone("square", f, f, 0.1, 0.18, i * 0.08)); },
  click() { tone("square", 700, 700, 0.05, 0.15); },
};

/* ---------- connect the sounds to the game ---------- */
const bagTotal = () => slots.concat(craft).reduce((n, s) => n + (s ? s.count : 0), 0);
let heard = { eat: -9999, drink: -9999, hurt: -9999, items: 0, inv: false, stride: 0, warn: 0 };

const _sndRespawn = respawn;
respawn = function () { SFX.die(); _sndRespawn(); heard.hurt = hurtAt; };

const _sndSwing = startSwing;
startSwing = function (target) { _sndSwing(target); SFX.swing(); };

const _sndHit = applyHit;
applyHit = function () {
  const type = (swing.target || {}).type;
  if (type === "bush") SFX.leaf();
  else if (type === "piece") SFX.wood();
  else if (findTreeInFront()) SFX.wood();
  _sndHit();
};

const _sndLanded = treeLanded;
treeLanded = function (f) { SFX.crash(); _sndLanded(f); };

const _sndPut = putBlock;
putBlock = function (cx, cy, kind) {
  const ok = _sndPut(cx, cy, kind);
  if (ok) { SFX.place(); heard.items = bagTotal(); }
  return ok;
};

const _sndCraft = takeCraftResult;
takeCraftResult = function () {
  const before = craft.reduce((n, s) => n + (s ? s.count : 0), 0);
  _sndCraft();
  if (craft.reduce((n, s) => n + (s ? s.count : 0), 0) < before) SFX.craft();
  heard.items = bagTotal();
};

function soundTick() {
  if (eatAt !== heard.eat)     { heard.eat = eatAt;     if (eatAt > 0) SFX.eat(); }
  if (drinkAt !== heard.drink) { heard.drink = drinkAt; if (drinkAt > 0) SFX.drink(); }
  if (hurtAt !== heard.hurt)   { heard.hurt = hurtAt;   if (hurtAt > 0) SFX.hurt(); }

  // low food or water reminder
  const now = performance.now();
  if ((stats.hunger <= 2 || stats.water <= 2) && now - heard.warn > 15000) { heard.warn = now; SFX.warn(); }

  if (invOpen !== heard.inv) { heard.inv = invOpen; if (invOpen) SFX.open(); else SFX.close(); }

  const items = bagTotal();
  if (items > heard.items && !invOpen) SFX.pickup();
  heard.items = items;

  const stride = player.moving ? Math.floor(player.dist / ((keys.run ? RUN_STRIDE : STEP_DIST) * 2)) : 0;
  if (player.moving && stride !== heard.stride) { if (isSwimming() || feetInWater()) SFX.splash(); else SFX.step(); }
  heard.stride = stride;
}

const _sndUpdate = update;
update = function () { _sndUpdate(); soundTick(); };

// Loading a game should not play "pickup"
const _sndApply = applySaveData;
applySaveData = function (d) {
  _sndApply(d);
  Object.assign(heard, { eat: eatAt, drink: drinkAt, hurt: hurtAt, items: bagTotal(), inv: invOpen, stride: 0, warn: 0 });
};

/* ---------- SOUND ON / OFF button, and menu clicks ---------- */
const sndBtn = document.createElement("button");
sndBtn.className = "small";
const sndLabel = () => { sndBtn.textContent = muted ? "SFX OFF" : "SFX ON"; };
sndLabel();
sndBtn.addEventListener("click", () => {
  muted = !muted;
  try { localStorage.setItem("moonvale-muted", muted ? "1" : "0"); } catch (e) {}
  sndLabel();
  SFX.click();
});
document.getElementById("topbar").prepend(sndBtn);
["btnSave", "btnNew", "btnContinue"].forEach((id) =>
  document.getElementById(id).addEventListener("touchstart", () => { unlockAudio(); SFX.click(); }, { passive: true }));
