/* ================= WORLD GENERATOR (seed + 16x16 chunks) =================
   Every seed makes a different 1000 x 1000 tile world.
   The world is cut into 16 x 16 chunks. A chunk is only built the first
   time you walk near it, then it is kept in memory.
   Same seed = exactly the same world every time.

   Tile letters: . grass, ~ water, T tree, # bush, R rock
*/

const WORLD_TILES = 1000;
const CHUNK = 16;
const CHUNK_SHIFT = 4;
const CHUNK_MASK = 15;
const WORLD_CHUNKS = Math.ceil(WORLD_TILES / CHUNK);

const GEN = {
  seaLevel: 0.34,
  lakeScale: 90,
  riverScale: 190,
  meander: 120,
  meanderAmp: 110,
  riverHalf: 0.9,
  riverVar: 1.6,
  tribHalf: 0.55,
  tribVar: 0.7,
  springLow: 0.42,
  springHigh: 0.56,
  minPond: 8,
  mouthWiden: 1.7,
  rocksMin: 1,
  rocksMax: 3,
  rockScale: 38,
  forestScale: 70,
  treeBase: 0.047,
  treeForest: 0.26,
  bushBase: 0.042,
  bushForest: 0.06,
  bushShore: 0.12,
  edgeOcean: 0.86,
  spawnClear: 3
};

const World = {
  seed: 0,
  seedText: "0",
  salt: [0,0,0,0,0,0,0,0,0,0,0,0],
  chunks: new Map(),
  lastKey: -1,
  last: null
};

function seedToNumber(text) {
  text = String(text).trim();
  if (/^-?\d{1,9}$/.test(text)) return parseInt(text, 10) | 0;
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function setWorldSeed(text) {
  World.seedText = String(text).trim() || "0";
  World.seed = seedToNumber(World.seedText);
  for (let i = 0; i < World.salt.length; i++) {
    World.salt[i] = Math.imul(World.seed ^ (0x9e3779b1 * (i + 1)), 0x85ebca6b) ^ (i * 0x27d4eb2f);
  }
  World.chunks.clear();
  World.lastKey = -1;
  World.last = null;
}

function randomSeedText() {
  return String((Math.random() * 1e9) | 0);
}

function noiseHash(x, y, s) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ s;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function valueNoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = noiseHash(xi, yi, s), b = noiseHash(xi + 1, yi, s);
  const c = noiseHash(xi, yi + 1, s), d = noiseHash(xi + 1, yi + 1, s);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}

function fbm(x, y, s, octaves) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq, y * freq, s + o * 1013);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

const smoothStep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function riverNoise(px, py, salt, scale) {
  return fbm((px * 0.8 - py * 0.6) / scale, (px * 0.6 + py * 0.8) / scale, salt, 3);
}

function riverLine(wx, wy, salt, scale, halfWidth) {
  const g = (px, py) => riverNoise(px, py, salt, scale);
  const n = g(wx, wy);
  const off = Math.abs(n - 0.5);
  if (off > 0.09) return false;
  const gx = g(wx + 1, wy) - n;
  const gy = g(wx, wy + 1) - n;
  const slope = Math.max(0.0008, Math.hypot(gx, gy));
  return off / slope < halfWidth;
}

function fieldHeight(x, y) {
  const half = WORLD_TILES / 2;
  let e = fbm(x / GEN.lakeScale, y / GEN.lakeScale, World.salt[0], 4);
  const d = Math.max(Math.abs(x - half), Math.abs(y - half)) / half;
  return e - smoothStep(GEN.edgeOcean, 1, d) * 0.6;
}

const fieldWarpX = (x, y) => (fbm(x / GEN.meander, y / GEN.meander, World.salt[6], 3) - 0.5) * GEN.meanderAmp;
const fieldWarpY = (x, y) => (fbm(x / GEN.meander + 31.7, y / GEN.meander - 17.3, World.salt[7], 3) - 0.5) * GEN.meanderAmp;
const fieldWidth = (x, y) => smoothStep(0.30, 0.70, fbm(x / 55, y / 55, World.salt[8], 2));
const fieldSpring = (x, y) => smoothStep(GEN.springLow, GEN.springHigh, fbm(x / 230, y / 230, World.salt[11], 2));

function riverHere(x, y, e, warpX, warpY, wmod, spring, near1, near2) {
  if (spring <= 0) return false;
  const S = World.salt;
  const wx = x + warpX, wy = y + warpY;
  const mouth = 1 + GEN.mouthWiden * (1 - smoothStep(GEN.seaLevel + 0.02, GEN.seaLevel + 0.16, e));
  if (near1 !== false && riverLine(wx, wy, S[1], GEN.riverScale, (GEN.riverHalf + GEN.riverVar * wmod) * mouth * spring)) return true;
  if (near2 === false) return false;
  return riverLine(wx + 400, wy - 250, S[9], GEN.riverScale * 0.62, (GEN.tribHalf + GEN.tribVar * wmod) * mouth * spring * spring);
}

function genIsWater(x, y) {
  const e = fieldHeight(x, y);
  if (e < GEN.seaLevel) return true;
  return riverHere(x, y, e, fieldWarpX(x, y), fieldWarpY(x, y), fieldWidth(x, y), fieldSpring(x, y));
}

function lattice(fn, ox, oy, n, step) {
  const a = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      a[j * n + i] = fn(ox + i * step, oy + j * step);
  return a;
}

// Smooth (bilinear) lookup in a lattice made by lattice()
function latAt(a, n, ox, oy, step, x, y) {
  const fx = (x - ox) / step, fy = (y - oy) / step;
  let i = Math.floor(fx), j = Math.floor(fy);
  if (i < 0) i = 0; else if (i > n - 2) i = n - 2;
  if (j < 0) j = 0; else if (j > n - 2) j = n - 2;
  const tx = fx - i, ty = fy - j, p = j * n + i;
  const top = a[p] + (a[p + 1] - a[p]) * tx;
  const bot = a[p + n] + (a[p + n + 1] - a[p + n]) * tx;
  return top + (bot - top) * ty;
}

/* ---------- build one 16 x 16 chunk (returns a string of 256 tile letters) ---------- */
function makeChunk(cx, cy) {
  const S = World.salt;
  const x0 = cx * CHUNK, y0 = cy * CHUNK;
  const P = CHUNK + 2;                         // 1 tile margin around the chunk (for shore bushes)
  const step = 4, n = 6, ox = x0 - 2, oy = y0 - 2;   // lattice covers x0-2 .. x0+18
  const hA = lattice(fieldHeight, ox, oy, n, step);
  const wxA = lattice(fieldWarpX, ox, oy, n, step);
  const wyA = lattice(fieldWarpY, ox, oy, n, step);
  const wmA = lattice(fieldWidth, ox, oy, n, step);
  const spA = lattice(fieldSpring, ox, oy, n, step);

  // water map with margin
  const water = new Uint8Array(P * P);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const x = x0 + i - 1, y = y0 + j - 1;
      if (x < 0 || y < 0 || x >= WORLD_TILES || y >= WORLD_TILES) { water[j * P + i] = 1; continue; }
      const e = latAt(hA, n, ox, oy, step, x, y);
      let w = e < GEN.seaLevel;
      if (!w) {
        w = riverHere(x, y, e,
          latAt(wxA, n, ox, oy, step, x, y), latAt(wyA, n, ox, oy, step, x, y),
          latAt(wmA, n, ox, oy, step, x, y), latAt(spA, n, ox, oy, step, x, y));
      }
      water[j * P + i] = w ? 1 : 0;
    }
  }

  const sp = World.spawn, clear = GEN.spawnClear;
  const out = new Array(CHUNK * CHUNK);
  for (let ty = 0; ty < CHUNK; ty++) {
    for (let tx = 0; tx < CHUNK; tx++) {
      const x = x0 + tx, y = y0 + ty, wi = (ty + 1) * P + (tx + 1);
      let ch = ".";
      if (x >= WORLD_TILES || y >= WORLD_TILES) ch = "~";
      else if (water[wi]) ch = "~";
      else if (sp && Math.abs(x - sp.c) <= clear && Math.abs(y - sp.r) <= clear) ch = ".";
      else {
        const forest = smoothStep(0.45, 0.70, fbm(x / GEN.forestScale, y / GEN.forestScale, S[2], 3));
        const shore = water[wi - 1] || water[wi + 1] || water[wi - P] || water[wi + P];
        const treeP = GEN.treeBase + GEN.treeForest * forest;
        const bushP = GEN.bushBase + GEN.bushForest * forest + (shore ? GEN.bushShore : 0);
        if (!shore && noiseHash(x, y, S[3]) < treeP) ch = "T";
        else if (noiseHash(x, y, S[4]) < bushP) ch = "#";
      }
      out[ty * CHUNK + tx] = ch;
    }
  }

  // a few rocks per chunk, on free grass
  const rockCount = GEN.rocksMin + Math.floor(noiseHash(cx, cy, S[5]) * (GEN.rocksMax - GEN.rocksMin + 1));
  for (let k = 0, placed = 0; k < 12 && placed < rockCount; k++) {
    const rx = Math.floor(noiseHash(cx * 31 + k, cy, S[10]) * CHUNK);
    const ry = Math.floor(noiseHash(cx, cy * 31 + k, S[10] ^ 0x5bd1e995) * CHUNK);
    const x = x0 + rx, y = y0 + ry;
    if (sp && Math.abs(x - sp.c) <= clear + 1 && Math.abs(y - sp.r) <= clear + 1) continue;
    if (out[ry * CHUNK + rx] === ".") { out[ry * CHUNK + rx] = "R"; placed++; }
  }
  return out.join("");
}

function getChunk(cx, cy) {
  const key = cy * WORLD_CHUNKS + cx;
  if (key === World.lastKey) return World.last;
  let ch = World.chunks.get(key);
  if (!ch) { ch = makeChunk(cx, cy); World.chunks.set(key, ch); }
  World.lastKey = key;
  World.last = ch;
  return ch;
}

// The letter at a tile. (Declared with "function" because wood.js wraps it.)
function getCh(c, r) {
  if (c < 0 || r < 0 || c >= WORLD_TILES || r >= WORLD_TILES) return "";
  return getChunk(c >> CHUNK_SHIFT, r >> CHUNK_SHIFT).charAt(((r & CHUNK_MASK) << CHUNK_SHIFT) | (c & CHUNK_MASK));
}

/* ---------- spawn: dry land as close to the middle of the world as possible ---------- */
function findSpawn() {
  const half = WORLD_TILES >> 1, R = GEN.spawnClear + 1, stride = 3;
  const dry = (x, y) => {
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (genIsWater(x + i, y + j)) return false;
    return true;
  };
  for (let d = 0; d < 450; d += stride) {
    for (let dy = -d; dy <= d; dy += stride) {
      for (let dx = -d; dx <= d; dx += stride) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        if (dry(half + dx, half + dy)) return { c: half + dx, r: half + dy };
      }
    }
  }
  return { c: half, r: half };
}

// Make (or rebuild) the world for a seed. Returns the spawn tile {c, r}.
function createWorld(text) {
  setWorldSeed(text);          // looked up at call time, so wood.js's wrapped version runs too
  World.spawn = findSpawn();
  World.chunks.clear();
  World.lastKey = -1;
  World.last = null;
  return World.spawn;
}

// Same seed = same world (used when loading a save)
function loadWorld(text) {
  return createWorld(text);
}
