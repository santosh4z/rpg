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
// round  = true: corners next to other tiles are smoothly rounded
const TILES = {
  "#": { color: "#1b5e20", solid: true,  file: "tree.png",  under: "." },
  ".": { color: "#2e7d32", solid: false, file: "grass.png", rotate: true },
  "~": { color: "#1565c0", solid: true,  file: "water.png", rotate: true, round: true, under: "." },
  ",": { color: "#d7b56d", solid: false, file: "path.png",  rotate: true },
};

// How round the water corners are (0.5 = very round, 0.25 = slightly round)
const ROUND = 0.5;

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

// Draws one tile.
// col, row = tile position. getCh(c, r) = gives the letter at any position.
function drawTile(g, tile, x, y, size, col, row, getCh) {
  if (tile.under && TILES[tile.under]) {
    drawTile(g, TILES[tile.under], x, y, size, col, row, getCh);
  }

  if (!tile.round || !getCh) {
    paintTexture(g, tile, x, y, size, col, row);
    return;
  }

  // Is the neighbor the same kind of tile? (outside the map counts as same)
  const same = (c, r) => {
    const ch = getCh(c, r);
    return ch === undefined || ch === tile.ch;
  };
  const n = same(col, row - 1), s = same(col, row + 1);
  const w = same(col - 1, row), e = same(col + 1, row);
  const R = size * ROUND;

  // Rounded outer corners
  const tl = !n && !w, tr = !n && !e, br = !s && !e, bl = !s && !w;

  g.save();
  g.beginPath();
  g.moveTo(x + (tl ? R : 0), y);
  g.lineTo(x + size - (tr ? R : 0), y);
  if (tr) g.arcTo(x + size, y, x + size, y + R, R); else g.lineTo(x + size, y);
  g.lineTo(x + size, y + size - (br ? R : 0));
  if (br) g.arcTo(x + size, y + size, x + size - R, y + size, R); else g.lineTo(x + size, y + size);
  g.lineTo(x + (bl ? R : 0), y + size);
  if (bl) g.arcTo(x, y + size, x, y + size - R, R); else g.lineTo(x, y + size);
  g.lineTo(x, y + (tl ? R : 0));
  if (tl) g.arcTo(x, y, x + R, y, R); else g.lineTo(x, y);
  g.closePath();
  g.clip();
  paintTexture(g, tile, x, y, size, col, row);
  g.restore();

  // Inner corners: land curves into the water
  const land = tile.under ? TILES[tile.under] : null;
  if (!land) return;

  const bite = (cx, cy, a0, a1) => {
    g.save();
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, R, a0, a1);
    g.closePath();
    g.clip();
    paintTexture(g, land, x, y, size, col, row);
    g.restore();
  };
  const P = Math.PI;
  if (n && w && !same(col - 1, row - 1)) bite(x, y, 0, P / 2);
  if (n && e && !same(col + 1, row - 1)) bite(x + size, y, P / 2, P);
  if (s && e && !same(col + 1, row + 1)) bite(x + size, y + size, P, 1.5 * P);
  if (s && w && !same(col - 1, row + 1)) bite(x, y + size, 1.5 * P, 2 * P);
}
