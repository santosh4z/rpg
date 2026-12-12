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

const TILES = {
  "#": { color: "#1b5e20", solid: true },
  ".": { color: "#2e7d32", solid: false },
  "~": { color: "#1565c0", solid: true },
  ",": { color: "#d7b56d", solid: false },
};
