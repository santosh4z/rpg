const TILE = 100;
const COLS = 100, ROWS = 100;

// Empty grass map
const grid = Array.from({ length: ROWS }, () => Array(COLS).fill("."));

// fill(column, row, width, height, tile) -> solid rectangle
function fill(c, r, w, h, ch) {
  for (let y = r; y < r + h; y++)
    for (let x = c; x < c + w; x++)
      if (grid[y] && grid[y][x] !== undefined) grid[y][x] = ch;
}

// box(column, row, width, height, tile) -> hollow rectangle
function box(c, r, w, h, ch) {
  fill(c, r, w, 1, ch);
  fill(c, r + h - 1, w, 1, ch);
  fill(c, r, 1, h, ch);
  fill(c + w - 1, r, 1, h, ch);
}

// ===== STARTING MAP (used only until you paste a map into mapdata.js) =====

box(0, 0, COLS, ROWS, "#");
fill(20, 10, 15, 8, "~");
box(60, 20, 10, 8, "#");
fill(64, 27, 2, 1, ".");
fill(10, 40, 30, 20, "#");
fill(20, 45, 4, 15, ".");
fill(8, 10, 1, 1, "T");
fill(14, 12, 1, 1, "T");
fill(10, 20, 1, 1, "T");
fill(40, 30, 1, 1, "T");

// ===== END STARTING MAP =====

const MAP = (typeof MAPDATA !== "undefined" && MAPDATA)
  ? MAPDATA
  : grid.map((row) => row.join(""));

// Path blocks were removed: any old "," in the map becomes grass
for (let i = 0; i < MAP.length; i++) MAP[i] = MAP[i].replace(/,/g, ".");

// name   = shown when you press A on it
// color  = shown if the picture is missing
// file   = flat texture picture
// under  = tile drawn first
// rotate = random rotate/flip
// water  = smooth animated lake (game.js)
// smooth = smooth rounded edges, like the lake (game.js)
// sprite = standing object (bush or tree), sorted so you can walk behind it
// solid  = true: you can not walk through it
const TILES = {
  "#": { name: "Bush",  color: "#2f7d32", solid: false, under: ".", sprite: "bush" },
  "T": { name: "Tree",  color: "#0d4d18", solid: true,  under: ".", sprite: "tree" },
  "R": { name: "Rock",  color: "#8a8579", solid: true,  under: ".", sprite: "rock" },
  ".": { name: "Grass", color: "#2e7d32", solid: false, file: "grass.png", rotate: true },
  "~": { name: "Water", color: "#1c8fc4", solid: false, file: "water.png", under: ".", water: true },  // shallow edge is walkable, deep middle is blocked in game.js
};

// Standing objects
// frames  = how many pictures are in the file (side by side, counting from 0)
// scale   = base size in the game (bigger number = bigger objects)
// sizeMin / sizeMax = random size range. Each object gets its own size
//           between scale*sizeMin and scale*sizeMax.
// use     = pictures used most of the time
// rare    = pictures used only sometimes (rareChance = how often, 0.2 = 20%)
//
// Bush pictures: 0 cattails, 1 leafy, 2 golden grass, 3 broad leaves, 4 fern,
// 5 white flowers, 6 pink flowers, 7 red berries, 8 yellow flowers,
// 9 purple flowers, 10 striped leaves, 11 spiky, 12 blue flowers
const SPRITES = {
  bush: {
    file: "bushes.png", frames: 13,
    scale: 0.45, sizeMin: 0.7, sizeMax: 1.1,
    use: [0, 1, 3, 4, 11],              // plain green, no flowers (80%)
    rare: [5, 6, 7, 8, 9, 12],          // colorful flowers and berries (20%)
    rareChance: 0.2,
  },
  tree: {
    file: "trees.png", frames: 5,
    scale: 1.35, sizeMin: 1, sizeMax: 1,
    use: [0, 1, 2, 3, 4],
  },
  // Big rocks: 4 pictures. Every rock gets its own random size (45% to 125%)
  // and its own random spot inside its tile (see objectOffset below).
  rock: {
    file: "bigrocks.png", frames: 4,
    scale: 0.5, sizeMin: 0.45, sizeMax: 1.25,
    use: [0, 1, 2, 3],
  },
};

// Load flat texture pictures
Object.keys(TILES).forEach((ch) => {
  const t = TILES[ch];
  t.ch = ch;
  t.ready = false;
  if (!t.file) return;
  t.image = new Image();
  t.image.onload = () => {
    t.ready = true;
    if (typeof onTexturesLoaded === "function") onTexturesLoaded();
  };
  t.image.src = t.file;
});

// Load object pictures
Object.keys(SPRITES).forEach((name) => {
  const sp = SPRITES[name];
  sp.ready = false;
  sp.image = new Image();
  sp.image.onload = () => {
    sp.fw = sp.image.width / sp.frames;
    sp.fh = sp.image.height;
    sp.ready = true;
    if (typeof onTexturesLoaded === "function") onTexturesLoaded();
  };
  sp.image.src = sp.file;
});

// Same number every time for the same tile position
function hash(c, r) {
  let n = Math.imul(c, 73856093) ^ Math.imul(r, 19349663);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return n >>> 0;
}

// Which picture this object uses (same every time for the same position)
function pickFrame(sp, col, row) {
  const h = hash(col * 3 + 1, row * 7 + 2);
  if (sp.rare && sp.rare.length) {
    const roll = (h % 1000) / 1000;
    const list = roll < sp.rareChance ? sp.rare : sp.use;
    return list[(h >>> 10) % list.length];
  }
  return sp.use[h % sp.use.length];
}

// Random size for this object (same every time for the same position)
function sizeFactor(sp, col, row) {
  const h = hash(col * 5 + 3, row * 11 + 7);
  const t = (h % 1000) / 1000;
  return sp.scale * (sp.sizeMin + (sp.sizeMax - sp.sizeMin) * t);
}

// Draws the flat picture (rotated/flipped if allowed) or the plain color
function paintTexture(g, tile, x, y, size, col, row) {
  if (!tile.ready) {
    g.fillStyle = tile.color;
    g.fillRect(x, y, size, size);
    return;
  }
  if (!tile.rotate) {
    g.drawImage(tile.image, x, y, size, size);
    return;
  }
  const h = hash(col, row);
  g.save();
  g.translate(x + size / 2, y + size / 2);
  g.rotate((h & 3) * Math.PI / 2);
  if ((h >> 2) & 1) g.scale(-1, 1);
  g.drawImage(tile.image, -size / 2, -size / 2, size, size);
  g.restore();
}

// Small picture of an object inside one square (used by the editor)
function drawSpriteIcon(g, tile, x, y, size, col, row) {
  const sp = SPRITES[tile.sprite];
  if (!sp || !sp.ready) {
    g.fillStyle = tile.color;
    g.fillRect(x, y, size, size);
    return;
  }
  const f = pickFrame(sp, col, row);
  const k = Math.min(size / sp.fw, size / sp.fh);
  const dw = sp.fw * k, dh = sp.fh * k;
  g.drawImage(sp.image, f * sp.fw, 0, sp.fw, sp.fh, x + (size - dw) / 2, y + size - dh, dw, dh);
}

// Draws one full tile (used by the editor)
function drawTile(g, tile, x, y, size, col, row) {
  if (tile.under && TILES[tile.under]) {
    drawTile(g, TILES[tile.under], x, y, size, col, row);
  }
  if (tile.sprite) {
    drawSpriteIcon(g, tile, x, y, size, col, row);
    return;
  }
  paintTexture(g, tile, x, y, size, col, row);
}

// Draws the ground only (used by the game). Water, paths and objects are
// drawn later, so here they only show the ground under them.
function drawGround(g, tile, x, y, size, col, row) {
  if (tile.water || tile.smooth || tile.sprite) {
    if (tile.under && TILES[tile.under]) {
      drawTile(g, TILES[tile.under], x, y, size, col, row);
    }
    return;
  }
  drawTile(g, tile, x, y, size, col, row);
}

// The line used to decide who is in front: the bottom of the tile row
function objectBaseY(row, col) {
  return (row + 1) * TILE - 6 + treeOffset(col, row).y;
}

// Trees sit in one of the 4 corners of their tile (random but fixed per tile).
// Rocks sit anywhere inside their tile (random but fixed per tile).
const TREE_OFF_X = 24, TREE_OFF_Y = 16;
const ROCK_OFF_X = 36, ROCK_OFF_Y = 26;     // how far a rock can move from the tile centre
function treeOffset(col, row) {
  if (col === undefined) return { x: 0, y: 0 };
  const ch = (typeof getCh === "function") ? getCh(col, row) : (MAP[row] || "")[col];   // game: chunk world, editor: MAP
  if (ch === "T") {
    const h = hash(col * 13 + 7, row * 29 + 3);
    return { x: (h & 1) ? TREE_OFF_X : -TREE_OFF_X, y: (h & 2) ? TREE_OFF_Y : -TREE_OFF_Y };
  }
  if (ch === "R") {
    const h = hash(col * 19 + 11, row * 31 + 5);
    return {
      x: (((h & 0xff) / 255) * 2 - 1) * ROCK_OFF_X,
      y: ((((h >>> 8) & 0xff) / 255) * 2 - 1) * ROCK_OFF_Y,
    };
  }
  return { x: 0, y: 0 };
}

// Draws a standing object (bush or tree) on its tile
function drawObject(g, tile, col, row, camX, camY) {
  const sp = SPRITES[tile.sprite];
  const off = treeOffset(col, row);
  const cx = (col + 0.5) * TILE - camX + off.x;
  const base = objectBaseY(row, col) - camY;

  if (!sp || !sp.ready) {
    g.fillStyle = tile.color;
    g.fillRect(cx - TILE / 2, base - TILE + 6, TILE, TILE - 6);
    return;
  }

  const f = pickFrame(sp, col, row);
  const k = sizeFactor(sp, col, row);
  const dw = sp.fw * k, dh = sp.fh * k;
  // Gentle wind sway: the sprite leans a little around its base
  const sway = Math.sin(performance.now() / 900 + col * 1.7 + row * 0.9) *
    (tile.sprite === "tree" ? 0.012 : tile.sprite === "rock" ? 0 : 0.02);
  g.imageSmoothingEnabled = true;
  g.save();
  g.translate(Math.round(cx), Math.round(base));
  g.transform(1, 0, sway, 1, 0, 0);
  g.drawImage(
    sp.image, f * sp.fw, 0, sp.fw, sp.fh,
    Math.round(-dw / 2), Math.round(-dh), Math.round(dw), Math.round(dh)
  );
  g.restore();
  g.imageSmoothingEnabled = false;
}
