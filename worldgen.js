/* ================= WORLD GENERATOR (seed + 16x16 chunks) =================
   Every seed makes a different 1000 x 1000 tile world.
   The world is cut into 16 x 16 chunks. A chunk is only built the first
   time you walk near it, then it is kept in memory.
   Same seed = exactly the same world every time.

   Tile letters (same as map.js):  .  grass   ~  water   T  tree   #  bush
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
  riverScale: 150,       // bigger = longer, lazier rivers
  riverWidth: 0.0075,    // bigger = wider rivers
  fordScale: 26,         // size of the shallow gaps in rivers you can cross
  fordLevel: 0.60,       // lower = more crossings
  forestScale: 70,       // bigger = bigger forests
  treeBase: 0.035,       // tree chance on open grass
  treeForest: 0.32,      // extra tree chance inside forests
  bushBase: 0.022,       // bush chance on open grass
  bushForest: 0.04,      // extra bush chance in forests
  bushShore: 0.12,       // bush (reeds) chance next to water
  edgeOcean: 0.86,       // where the ocean starts at the world edge (0..1)
  spawnClear: 3,         // tiles around the spawn point kept free
};

const World = {
  seed: 0,
  seedText: "0",
  salt: [0, 0, 0, 0, 0, 0],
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

// Is this tile water? (lakes, sea at the edge, and rivers)
function genIsWater(x, y) {
  const S = World.salt;
  const half = WORLD_TILES / 2;

  // Height: lakes where the land is low. The ocean grows toward the world edge.
  let e = fbm(x / GEN.lakeScale, y / GEN.lakeScale, S[0], 4);
  const d = Math.max(Math.abs(x - half), Math.abs(y - half)) / half;   // 0 centre .. 1 edge
  e -= smoothStep(GEN.edgeOcean, 1, d) * 0.6;
  if (e < GEN.seaLevel) return true;

  // Rivers: thin lines where a second noise crosses 0.5.
  // Only on land that is not too low, and with gaps (fords) you can walk across.
  const r = Math.abs(fbm(x / GEN.riverScale, y / GEN.riverScale, S[1], 3) - 0.5);
  if (r < GEN.riverWidth && e > GEN.seaLevel + 0.03) {
    const ford = fbm(x / GEN.fordScale, y / GEN.fordScale, S[2], 2);
    if (ford < GEN.fordLevel) return true;
  }
  return false;
}

// 0..1, how much forest is at this tile
function genForest(x, y) {
  const m = fbm(x / GEN.forestScale, y / GEN.forestScale, World.salt[3], 3);
  return smoothStep(0.46, 0.62, m);
}

// Builds one chunk as a 256 letter string
function buildChunk(cx, cy) {
  const S = World.salt;
  const x0 = cx * CHUNK, y0 = cy * CHUNK;

  // Water map with a 1 tile border, so shore checks work across chunk edges
  const P = CHUNK + 2;
  const water = new Uint8Array(P * P);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      water[j * P + i] = genIsWater(x0 + i - 1, y0 + j - 1) ? 1 : 0;
    }
  }

  const out = new Array(CHUNK * CHUNK);
  for (let j = 0; j < CHUNK; j++) {
    for (let i = 0; i < CHUNK; i++) {
      const x = x0 + i, y = y0 + j;
      const k = (j + 1) * P + (i + 1);

      if (x >= WORLD_TILES || y >= WORLD_TILES) { out[j * CHUNK + i] = "."; continue; }
      if (water[k]) { out[j * CHUNK + i] = "~"; continue; }

      const nearWater =
        water[k - 1] || water[k + 1] || water[k - P] || water[k + P] ||
        water[k - P - 1] || water[k - P + 1] || water[k + P - 1] || water[k + P + 1];

      const forest = genForest(x, y);
      // clumps: trees bunch together instead of being spread evenly
      const clump = 0.45 + fbm(x / 9, y / 9, S[4], 2) * 1.1;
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
        for (let j = -5; j <= 5 && ok; j += 1) {
          for (let i = -5; i <= 5; i += 1) {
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
