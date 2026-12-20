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

function latAt(a, n, ox
