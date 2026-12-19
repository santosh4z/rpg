/* ================= WORLD GENERATOR (seed + 16x16 chunks) =================
   Every seed makes a different 1000 x 1000 tile world.
   The world is cut into 16 x 16 chunks. A chunk is only built the first
   time you walk near it, then it is kept in memory.
   Same seed = exactly the same world every time.

   Tile letters (same as map.js):  .  grass   ~  water   T  tree   #  bush   R  rock
*/

const WORLD_TILES = 1000;                       // world is 1000 x 1000 tiles
const CHUNK = 16;                               // a chunk is 16 x 16 tiles
const CHUNK_SHIFT = 4;                          // 2^4 = 16
const CHUNK_MASK = 15;
const WORLD_CHUNKS = Math.ceil(WORLD_TILES / CHUNK);   // 63 chunks per side

/* ---------- tuning numbers (change these to change the world) ---------- */
const GEN = {
  seaLevel: 0.34,        // higher = more lakes and sea
  lakeScale: 90,         // bigger = bigger lakes / continents
  riverScale: 190,       // bigger = longer, lazier rivers (more space between rivers)
  meander: 120,          // size of the big bends (domain warp wavelength)
  meanderAmp: 110,       // how far bends swing, in tiles (bigger = curvier rivers)
  riverHalf: 0.9,        // half width of a river in tiles (narrow parts, you can wade across)
  riverVar: 1.6,         // extra half width in the wide parts (deep, blocks you)
  tribHalf: 0.55,        // half width of small streams
  tribVar: 0.7,
  springLow: 0.42,       // rivers only exist where a slow noise is above this (higher = fewer rivers)
  springHigh: 0.56,
  minPond: 8,            // water bodies of this many tiles or fewer are removed (max 10)
  mouthWiden: 1.7,       // rivers get wider where they reach a lake or the sea
  rocksMin: 1,           // big rocks per chunk (16 x 16 tiles): at least this many...
  rocksMax: 3,           // ...and at most this many (rocky areas lean toward the max)
  rockScale: 38,         // size of the rocky areas
  forestScale: 70,       // bigger = bigger forests
  treeBase: 0.047,       // tree chance on open grass (was 0.027, +2%)
  treeForest: 0.26,      // extra tree chance inside forests (was 0.24, +2%)
  bushBase: 0.042,       // bush chance on open grass (was 0.022, +2%)
  bushForest: 0.06,      // extra bush chance in forests (was 0.04, +2%)
  bushShore: 0.12,       // bush (reeds) chance next to water
  edgeOcean: 0.86,       // where the ocean starts at the world edge (0..1)
  spawnClear: 3,         // tiles around the spawn point kept free
};

const World = {
  seed: 0,
  seedText: "0",
  salt: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  chunks: new Map(),
  lastKey: -1,
  last: null,
};

/* ---------- seed ---------- */

// Text or number -> a whole number. Same text always gives the same number.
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

/* ---------- noise (smooth random hills, same for the same seed) ---------- */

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

// Several layers of noise added together: big shapes + small details (0..1)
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

/* ---------- terrain rules ---------- */

// One river line: where a smooth noise crosses 0.5. Because we also measure how
// steep the noise is, we know the distance to the line in real tiles, so we can
// say "river is exactly this many tiles wide" instead of guessing.
function riverNoise(px, py, salt, scale) {
  return fbm((px * 0.8 - py * 0.6) / scale, (px * 0.6 + py * 0.8) / scale, salt, 3);
}
function riverLine(wx, wy, salt, scale, halfWidth) {
  const g = (px, py) => riverNoise(px, py, salt, scale);
  const n = g(wx, wy);
  const off = Math.abs(n - 0.5);
  if (off > 0.09) return false;                       // far from any river: skip the slow part
  const gx = g(wx + 1, wy) - n;
  const gy = g(wx, wy + 1) - n;
  const slope = Math.max(0.0008, Math.hypot(gx, gy)); // noise change per tile
  return off / slope < halfWidth;                     // distance to the river line in tiles
}

// ---- slow smooth fields (cheap to sample on a coarse grid, see lattice() below) ----
function fieldHeight(x, y) {
  const half = WORLD_TILES / 2;
  let e = fbm(x / GEN.lakeScale, y / GEN.lakeScale, World.salt[0], 4);
  const d = Math.max(Math.abs(x - half), Math.abs(y - half)) / half;   // 0 centre .. 1 edge
  return e - smoothStep(GEN.edgeOcean, 1, d) * 0.6;                    // ocean grows toward the edge
}
// Bend the map a little before drawing the river line: this makes natural curves
const fieldWarpX = (x, y) => (fbm(x / GEN.meander, y / GEN.meander, World.salt[6], 3) - 0.5) * GEN.meanderAmp;
const fieldWarpY = (x, y) => (fbm(x / GEN.meander + 31.7, y / GEN.meander - 17.3, World.salt[7], 3) - 0.5) * GEN.meanderAmp;
// Width changes along the river: narrow parts, wide parts
const fieldWidth = (x, y) => smoothStep(0.30, 0.70, fbm(x / 55, y / 55, World.salt[8], 2));
// Rivers start as thin springs and grow: a slow noise fades them in and out,
// so there are no strange closed rings and the network is not too crowded
const fieldSpring = (x, y) => smoothStep(GEN.springLow, GEN.springHigh, fbm(x / 230, y / 230, World.salt[11], 2));

// near1 / near2 (optional): quick "is a river line anywhere close" answers from the coarse grid
function riverHere(x, y, e, warpX, warpY, wmod, spring, near1, near2) {
  if (spring <= 0) return false;
  const S = World.salt;
  const wx = x + warpX, wy = y + warpY;
  // Wider near lakes and the sea (like a river mouth)
  const mouth = 1 + GEN.mouthWiden * (1 - smoothStep(GEN.seaLevel + 0.02, GEN.seaLevel + 0.16, e));
  if (near1 !== false && riverLine(wx, wy, S[1], GEN.riverScale, (GEN.riverHalf + GEN.riverVar * wmod) * mouth * spring)) return true;
  // Small streams that branch off (different line, smaller)
  if (near2 === false) return false;
  return riverLine(wx + 400, wy - 250, S[9], GEN.riverScale * 0.62, (GEN.tribHalf + GEN.tribVar * wmod) * mouth * spring * spring);
}

// Is this tile water? (lakes, sea at the edge, and rivers). Exact version, used for the spawn search.
function genIsWater(x, y) {
  const e = fieldHeight(x, y);
  if (e < GEN.seaLevel) return true;
  return riverHere(x, y, e, fieldWarpX(x, y), fieldWarpY(x, y), fieldWidth(x, y), fieldSpring(x, y));
}

// Samples a field on a coarse grid (every `step` tiles). The chunk then blends
// between these points, which is many times faster than asking the noise for every tile.
// The grid points are the same for every chunk, so neighbour chunks always agree.
function lattice(fn, ox, oy, n, step) {
  const a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = fn(ox + i * step, oy + j * step);
  return a;
}
function latAt(a, n, ox, oy, step, x, y) {
  const fx = (x - ox) / step, fy = (y - oy) / step;
  const i = Math.floor(fx), j = Math.floor(fy);
  const tx = fx - i, ty = fy - j;
  const k = j * n + i;
  const top = a[k] + (a[k + 1] - a[k]) * tx;
  const bot = a[k + n] + (a[k + n + 1] - a[k + n]) * tx;
  return top + (bot - top) * ty;
}

// 0..1, how much forest is at this tile
function genForest(x, y) {
  const m = fbm(x / GEN.forestScale, y / GEN.forestScale, World.salt[3], 3);
  return smoothStep(0.46, 0.62, m);
}

// 0..1, how rocky the ground is here
function genRocky(x, y) {
  return smoothStep(0.50, 0.66, fbm(x / GEN.rockScale, y / GEN.rockScale, World.salt[10], 3));
}

// Builds one chunk as a 256 letter string
function buildChunk(cx, cy) {
  const S = World.salt;
  const x0 = cx * CHUNK, y0 = cy * CHUNK;

  // Coarse grids of the slow fields, covering the chunk plus a border
  const n4 = 7, o4x = x0 - 4, o4y = y0 - 4;
  const gF = lattice(genForest, o4x, o4y, n4, 4);
  const gR = lattice(genRocky, o4x, o4y, n4, 4);
  const gC = lattice((x, y) => fbm(x / 9, y / 9, S[4], 2), x0 - 2, y0 - 2, 10, 2);   // tree clumps

  // Grids for the water. b = border in tiles. Every grid point sits at the same place
  // in the world for every chunk, so neighbour chunks always agree.
  function waterGrids(b) {
    const ox = x0 - b, oy = y0 - b, m4 = (CHUNK + 2 * b) / 4 + 1, m8 = (CHUNK + 2 * b) / 8 + 1;
    const G = { ox, oy, m4, m8 };
    G.H = lattice(fieldHeight, ox, oy, m4, 4);
    G.WX = lattice(fieldWarpX, ox, oy, m8, 8);
    G.WY = lattice(fieldWarpY, ox, oy, m8, 8);
    G.W = lattice(fieldWidth, ox, oy, m8, 8);
    G.S = lattice(fieldSpring, ox, oy, m8, 8);
    // river lines on the step 8 grid (re-using the bend we just measured)
    G.N1 = new Float32Array(m8 * m8);
    G.N2 = new Float32Array(m8 * m8);
    for (let j = 0; j < m8; j++) {
      for (let i = 0; i < m8; i++) {
        const k = j * m8 + i, px = ox + i * 8 + G.WX[k], py = oy + j * 8 + G.WY[k];
        G.N1[k] = riverNoise(px, py, S[1], GEN.riverScale);
        G.N2[k] = riverNoise(px + 400, py - 250, S[9], GEN.riverScale * 0.62);
      }
    }
    return G;
  }
  const gridsSmall = waterGrids(8);       // enough for the chunk and a 1 tile ring
  let gridsBig = null;                    // only built when the pond check needs to look further out

  // Water map. It has a border of M tiles, so shore checks and the tiny-pond check
  // give the same answer on both sides of a chunk edge.
  const POND = Math.max(0, Math.min(10, GEN.minPond | 0));
  const M = POND + 1;
  const P = CHUNK + 2 * M;
  const water = new Uint8Array(P * P), known = new Uint8Array(P * P);

  // Is the tile (i, j) of the water map water? Worked out on demand and remembered.
  function wat(i, j) {
    const k = j * P + i;
    if (known[k]) return water[k];
    known[k] = 1;
    const x = x0 + i - M, y = y0 + j - M, rx = x - x0, ry = y - y0;
    const g = (rx >= -8 && rx <= 23 && ry >= -8 && ry <= 23) ? gridsSmall : (gridsBig || (gridsBig = waterGrids(16)));
    const e = latAt(g.H, g.m4, g.ox, g.oy, 4, x, y);
    let w = 0;
    if (e < GEN.seaLevel) w = 1;
    else {
      const spring = latAt(g.S, g.m8, g.ox, g.oy, 8, x, y);
      if (spring > 0) {
        const near1 = Math.abs(latAt(g.N1, g.m8, g.ox, g.oy, 8, x, y) - 0.5) < 0.13;
        const near2 = Math.abs(latAt(g.N2, g.m8, g.ox, g.oy, 8, x, y) - 0.5) < 0.13;
        if (near1 || near2) {
          w = riverHere(x, y, e,
            latAt(g.WX, g.m8, g.ox, g.oy, 8, x, y), latAt(g.WY, g.m8, g.ox, g.oy, 8, x, y),
            latAt(g.W, g.m8, g.ox, g.oy, 8, x, y), spring, near1, near2) ? 1 : 0;
        }
      }
    }
    water[k] = w;
    return w;
  }

  // The chunk plus a 1 tile ring
  const lo = M - 1, hi = M + CHUNK;
  for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) wat(i, j);

  // Remove tiny ponds: any water body of POND tiles or fewer (touching corners count).
  // A body that small always fits inside the border, so every chunk decides the same way.
  if (POND > 0) {
    const seen = new Uint8Array(P * P);        // 1 = being looked at, 2 = part of a big water body
    for (let j = lo; j <= hi; j++) {
      for (let i = lo; i <= hi; i++) {
        const k0 = j * P + i;
        if (!water[k0] || seen[k0]) continue;
        const comp = [k0];
        seen[k0] = 1;
        let big = false;
        for (let q = 0; q < comp.length && !big; q++) {
          const ci = comp[q] % P, cj = (comp[q] / P) | 0;
          for (let dj = -1; dj <= 1 && !big; dj++) {
            for (let di = -1; di <= 1; di++) {
              const ni = ci + di, nj = cj + dj;
              if (ni < 0 || nj < 0 || ni >= P || nj >= P) continue;
              if (!wat(ni, nj)) continue;
              const nk = nj * P + ni;
              if (seen[nk] === 2) { big = true; break; }
              if (seen[nk]) continue;
              seen[nk] = 1;
              comp.push(nk);
              if (comp.length > POND) { big = true; break; }
            }
          }
        }
        if (big) for (const c of comp) seen[c] = 2;
        else for (const c of comp) water[c] = 0;
      }
    }
  }

  const out = new Array(CHUNK * CHUNK);
  for (let j = 0; j < CHUNK; j++) {
    for (let i = 0; i < CHUNK; i++) {
      const x = x0 + i, y = y0 + j;
      const k = (j + M) * P + (i + M);

      if (x >= WORLD_TILES || y >= WORLD_TILES) { out[j * CHUNK + i] = "."; continue; }
      if (water[k]) { out[j * CHUNK + i] = "~"; continue; }

      const nearWater =
        water[k - 1] || water[k + 1] || water[k - P] || water[k + P] ||
        water[k - P - 1] || water[k - P + 1] || water[k + P - 1] || water[k + P + 1];

      const forest = latAt(gF, n4, o4x, o4y, 4, x, y);
      // clumps: trees bunch together instead of being spread evenly
      const clump = 0.45 + latAt(gC, 10, x0 - 2, y0 - 2, 2, x, y) * 1.1;
      const roll = noiseHash(x, y, S[5]);

      let ch = ".";
      if (nearWater) {
        if (roll < GEN.bushShore) ch = "#";
      } else {
        const treeChance = (GEN.treeBase + GEN.treeForest * forest) * clump;
        const bushChance = (GEN.bushBase + GEN.bushForest * forest) * clump;
        if (roll < treeChance) ch = "T";
        else if (roll < treeChance + bushChance) ch = "#";
      }
      out[j * CHUNK + i] = ch;
    }
  }

  // Keep the spawn area clear (so you never start inside a tree or a lake)
  const sp = World.spawnTile;
  if (sp) {
    for (let j = 0; j < CHUNK; j++) {
      for (let i = 0; i < CHUNK; i++) {
        if (Math.abs(x0 + i - sp.c) <= GEN.spawnClear && Math.abs(y0 + j - sp.r) <= GEN.spawnClear) {
          out[j * CHUNK + i] = ".";
        }
      }
    }
  }
  // Big rocks: every chunk gets GEN.rocksMin to GEN.rocksMax of them (1 to 3).
  // Rockier areas lean toward 3. Same seed = same rocks every time.
  const rockyHere = latAt(gR, n4, o4x, o4y, 4, x0 + CHUNK / 2, y0 + CHUNK / 2);
  const span = GEN.rocksMax - GEN.rocksMin;
  const t = noiseHash(cx, cy, S[10] ^ 0x1234567) * 0.7 + rockyHere * 0.3;       // 0..1
  const want = GEN.rocksMin + Math.min(span, Math.floor(t * (span + 1)));
  const spots = [];
  for (let a = 0; a < 80 && spots.length < want; a++) {
    const i = Math.floor(noiseHash(cx * 97 + a, cy, S[10] ^ 0x2545f491) * CHUNK);
    const j = Math.floor(noiseHash(cx, cy * 97 + a, S[10] ^ 0x68e31da4) * CHUNK);
    const x = x0 + i, y = y0 + j, k = j * CHUNK + i, kp = (j + M) * P + (i + M);
    if (x >= WORLD_TILES || y >= WORLD_TILES) continue;
    if (out[k] !== ".") continue;                                // only on free grass
    if (water[kp - 1] || water[kp + 1] || water[kp - P] || water[kp + P]) continue;   // not on the shore
    if (sp && Math.abs(x - sp.c) <= GEN.spawnClear + 1 && Math.abs(y - sp.r) <= GEN.spawnClear + 1) continue;
    if (spots.some((q) => Math.abs(q[0] - i) < 3 && Math.abs(q[1] - j) < 3)) continue;   // keep rocks apart
    out[k] = "R";
    spots.push([i, j]);
  }
  return out.join("");
}

function loadChunk(cx, cy) {
  const key = cy * WORLD_CHUNKS + cx;
  if (key === World.lastKey) return World.last;
  let ch = World.chunks.get(key);
  if (!ch) {
    ch = buildChunk(cx, cy);
    World.chunks.set(key, ch);
  }
  World.lastKey = key;
  World.last = ch;
  return ch;
}

// The letter at a tile. undefined outside the world.
function getCh(c, r) {
  if (c < 0 || r < 0 || c >= WORLD_TILES || r >= WORLD_TILES) return undefined;
  const chunk = loadChunk(c >> CHUNK_SHIFT, r >> CHUNK_SHIFT);
  return chunk[((r & CHUNK_MASK) << CHUNK_SHIFT) | (c & CHUNK_MASK)];
}

// Finds a safe grass tile near the middle of the world.
// Searches in growing squares and checks the water rules directly (not the chunks),
// so the spawn clearing can be made before any chunk is built.
function findSpawnTile() {
  const mid = WORLD_TILES / 2;
  World.spawnTile = null;
  for (let rad = 0; rad < 300; rad += 2) {
    for (let dy = -rad; dy <= rad; dy += 2) {
      for (let dx = -rad; dx <= rad; dx += 2) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const c = mid + dx, r = mid + dy;
        let ok = true;
        for (let j = -8; j <= 8 && ok; j += 2) {
          for (let i = -8; i <= 8; i += 2) {
            if (genIsWater(c + i, r + j)) { ok = false; break; }
          }
        }
        if (ok) { World.spawnTile = { c, r }; return World.spawnTile; }
      }
    }
  }
  World.spawnTile = { c: mid, r: mid };
  return World.spawnTile;
}

// Call this once for a new world: sets seed, finds the spawn, returns spawn tile
function createWorld(seedText) {
  setWorldSeed(seedText);
  World.spawnTile = null;
  const sp = findSpawnTile();   // sets World.spawnTile
  World.chunks.clear();
  World.lastKey = -1;
  World.last = null;
  return sp;
}

// Used when loading a save: same seed gives the same world and the same spawn
function loadWorld(seedText) {
  return createWorld(seedText);
}
