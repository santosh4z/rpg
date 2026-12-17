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

// color = shown if the picture is missing
// file  = your texture picture
// under = tile drawn first (so see-through pictures sit on top of it)
const TILES = {
  "#": { color: "#1b5e20", solid: true,  file: "tree.png", under: "." },
  ".": { color: "#2e7d32", solid: false, file: "grass.png" },
  "~": { color: "#1565c0", solid: true,  file: "water.png" },
  ",": { color: "#d7b56d", solid: false, file: "path.png" },
};

// Load the pictures
Object.keys(TILES).forEach((ch) => {
  const t = TILES[ch];
  t.ready = false;
  if (!t.file) return;
  t.image = new Image();
  t.image.onload = () => {
    t.ready = true;
    if (typeof onTexturesLoaded === "function") onTexturesLoaded();
  };
  t.image.src = t.file;
});

// Draws one tile: the tile under it first, then the picture (or plain color)
function drawTile(g, tile, x, y, size) {
  if (tile.under && TILES[tile.under]) {
    drawTile(g, TILES[tile.under], x, y, size);
  }
  if (tile.ready) {
    g.drawImage(tile.image, x, y, size, size);
  } else {
    g.fillStyle = tile.color;
    g.fillRect(x, y, size, size);
  }
}
