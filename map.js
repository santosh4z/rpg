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
fill(5, 5, 40, 2, ",");
fill(20, 10, 15, 8, "~");
box(60, 20, 10, 8, "#");
fill(64, 27, 2, 1, ".");
fill(10, 40, 30, 20, "#");
fill(20, 45, 4, 15, ".");

// ===== END STARTING MAP =====

const MAP = (typeof MAPDATA !== "undefined" && MAPDATA)
  ? MAPDATA
  : grid.map((row) => row.join(""));

// color  = shown if the picture is missing
// file   = your texture picture
// under  = tile drawn first (so see-through pictures sit on top of it)
// rotate = true: each tile is randomly rotated/flipped (hides repeating)
// water  = true: drawn as one smooth animated lake in game.js
const TILES = {
  "#": { color: "#1b5e20", solid: true,  file: "tree.png",  under: "." },
  ".": { color: "#2e7d32", solid: false, file: "grass.png", rotate: true },
  "~": { color: "#1c8fc4", solid: true,  file: "water.png", under: ".", water: true },
  ",": { color: "#d7b56d", solid: false, file: "path.png",  rotate: true },
};

// Load the pictures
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

// Same number every time for the same tile position
function hash(c, r) {
  let n = Math.imul(c, 73856093) ^ Math.imul(r, 19349663);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return n >>> 0;
}

// Draws the picture (rotated/flipped if allowed) or the plain color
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

// Draws one full tile (used by the editor)
function drawTile(g, tile, x, y, size, col, row) {
  if (tile.under && TILES[tile.under]) {
    drawTile(g, TILES[tile.under], x, y, size, col, row);
  }
  paintTexture(g, tile, x, y, size, col, row);
}

// Draws the ground only (used by the game). Water tiles show only what is
// under them, because the lake itself is drawn smoothly on top later.
function drawGround(g, tile, x, y, size, col, row) {
  if (tile.water) {
    if (tile.under && TILES[tile.under]) {
      drawTile(g, TILES[tile.under], x, y, size, col, row);
    }
    return;
  }
  drawTile(g, tile, x, y, size, col, row);
}
