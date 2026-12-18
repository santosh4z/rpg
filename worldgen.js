/* Seeded procedural world + 32x32 chunk manager. */
(() => {
  const CHUNK_SIZE = 32;
  const WORLD_TILES = 1000;
  const CACHE_RADIUS = 2;
  const chunkCache = new Map();
  let activeWorld = null;
  const edits = new Map();

  function hash2(x, y, seed) {
    let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
  }
  const smooth = t => t * t * (3 - 2 * t);
  function noise(x, y, seed, scale) {
    const gx = Math.floor(x / scale), gy = Math.floor(y / scale);
    const tx = smooth((x / scale) - gx), ty = smooth((y / scale) - gy);
    const a = hash2(gx, gy, seed), b = hash2(gx + 1, gy, seed);
    const c = hash2(gx, gy + 1, seed), d = hash2(gx + 1, gy + 1, seed);
    const top = a + (b - a) * tx, bottom = c + (d - c) * tx;
    return top + (bottom - top) * ty;
  }
  function terrainAt(x, y, seed) {
    const elevation = noise(x, y, seed, 115) * .55 + noise(x, y, seed ^ 0x51ed, 48) * .3 + noise(x, y, seed ^ 0xabc1, 20) * .15;
    const moisture = noise(x + 1900, y - 700, seed ^ 0x7721, 95);
    const detail = noise(x, y, seed ^ 0x9137, 13);
    // Seed-shaped meandering river corridors, with sandy banks.
    const phase = hash2(7, 11, seed) * Math.PI * 2;
    const slope = (hash2(13, 3, seed) - .5) * .55;
    const riverX = 120 + hash2(19, 5, seed) * 760 + y * slope + Math.sin(y / 88 + phase) * 48;
    const riverDistance = Math.abs(x - riverX);
    if (riverDistance < 2.1 && elevation > .30) return '~';
    if (riverDistance < 4.0 && elevation > .30) return 's';
    if (elevation < .285) return '~';
    if (elevation < .315) return 's';
    if (elevation > .76 && detail > .42) return 'R';
    if (elevation > .69 && detail > .67) return 'R';
    if (moisture > .54 && detail > .35) return 'T';
    if (moisture > .64 && detail > .22) return '#';
    if (elevation < .36) return 's';
    return '.';
  }
  function getChunk(cx, cy) {
    const key = cx + ',' + cy;
    if (chunkCache.has(key)) return chunkCache.get(key);
    const data = new Array(CHUNK_SIZE * CHUNK_SIZE);
    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const x = cx * CHUNK_SIZE + lx, y = cy * CHUNK_SIZE + ly;
        data[ly * CHUNK_SIZE + lx] = (x < 0 || y < 0 || x >= WORLD_TILES || y >= WORLD_TILES) ? 'X' : terrainAt(x, y, activeWorld.seedNumber);
      }
    }
    chunkCache.set(key, data);
    return data;
  }
  function getTileChar(x, y) {
    if (!activeWorld || x < 0 || y < 0 || x >= WORLD_TILES || y >= WORLD_TILES) return 'X';
    const edit = edits.get(x + ',' + y);
    if (edit !== undefined) return edit;
    const cx = Math.floor(x / CHUNK_SIZE), cy = Math.floor(y / CHUNK_SIZE);
    const chunk = getChunk(cx, cy);
    return chunk[(y - cy * CHUNK_SIZE) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)];
  }
  function preloadAround(px, py) {
    const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    const cx = Math.floor(tx / CHUNK_SIZE), cy = Math.floor(ty / CHUNK_SIZE);
    for (let y = cy - CACHE_RADIUS; y <= cy + CACHE_RADIUS; y++)
      for (let x = cx - CACHE_RADIUS; x <= cx + CACHE_RADIUS; x++) getChunk(x, y);
    for (const key of chunkCache.keys()) {
      const [x, y] = key.split(',').map(Number);
      if (Math.abs(x - cx) > CACHE_RADIUS + 1 || Math.abs(y - cy) > CACHE_RADIUS + 1) chunkCache.delete(key);
    }
  }
  function startWorld(meta) {
    activeWorld = meta;
    activeWorld.seedNumber = Number.isFinite(Number(meta.seed)) ? (Number(meta.seed) >>> 0) : hashString(String(meta.seed));
    edits.clear(); chunkCache.clear();
  }
  function hashString(s) { let h = 2166136261; for (let i=0;i<s.length;i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function setTile(x, y, ch) { if (x >= 0 && y >= 0 && x < WORLD_TILES && y < WORLD_TILES) edits.set(x + ',' + y, ch); }
  function exportEdits() { return Array.from(edits.entries()); }
  function importEdits(list) { edits.clear(); (list || []).forEach(([k,v]) => edits.set(k,v)); chunkCache.clear(); }
  function findSpawn() {
    for (let radius = 0; radius < 100; radius++) {
      for (let y = 500-radius; y <= 500+radius; y++) for (let x = 500-radius; x <= 500+radius; x++) {
        if (x < 1 || y < 1 || x >= WORLD_TILES-1 || y >= WORLD_TILES-1) continue;
        const ch = getTileChar(x,y);
        if ((ch === '.' || ch === 's') && getTileChar(x+1,y) !== 'T' && getTileChar(x,y+1) !== 'T') return {x:(x+.5)*TILE,y:(y+.5)*TILE};
      }
    }
    return {x:500.5*TILE,y:500.5*TILE};
  }
  window.WorldGen = { CHUNK_SIZE, WORLD_TILES, startWorld, getTileChar, preloadAround, findSpawn, setTile, exportEdits, importEdits, get activeWorld(){return activeWorld;} };
})();
// Additional terrain definitions used by generated worlds.
Object.assign(TILES, {
  's': { name: 'Sand', color: '#c8b477', solid: false },
  'R': { name: 'Rock', color: '#777d78', solid: true },
  'X': { name: 'World edge', color: '#101713', solid: true }
});
