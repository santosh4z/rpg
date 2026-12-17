const KEY = "mapEditorData";
const cv = document.getElementById("ed");
const g = cv.getContext("2d");
let cell = 16;
let current = "#";
let paintMode = true;
let down = false;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.length === ROWS) return s.map((r) => r.split(""));
  } catch (e) {}
  return MAP.map((r) => r.split(""));
}
let data = load();

// Letter at a map position (undefined outside the map)
const getCh = (c, r) => (data[r] || [])[c];

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data.map((r) => r.join("")))); } catch (e) {}
}

function drawCell(c, r) {
  drawTile(g, TILES[data[r][c]] || TILES["#"], c * cell, r * cell, cell, c, r, getCh);
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.strokeRect(c * cell, r * cell, cell, cell);
}

function drawAll() {
  cv.width = COLS * cell;
  cv.height = ROWS * cell;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawCell(c, r);
  // player start marker
  g.beginPath();
  g.arc(2.5 * cell, 1.5 * cell, cell / 3, 0, Math.PI * 2);
  g.fillStyle = "#e53935";
  g.fill();
}

// Called by map.js when a texture picture finishes loading
function onTexturesLoaded() {
  drawAll();
}

// Tile palette
const tilesDiv = document.getElementById("tiles");
Object.keys(TILES).forEach((ch) => {
  const b = document.createElement("button");
  b.innerHTML = '<span class="sw" style="background:' + TILES[ch].color + '"></span>' + ch;
  b.onclick = () => {
    current = ch;
    [...tilesDiv.children].forEach((x) => x.classList.remove("sel"));
    b.classList.add("sel");
  };
  tilesDiv.appendChild(b);
  if (ch === current) b.classList.add("sel");
});

// Painting
function paint(e) {
  if (!paintMode) return;
  const rect = cv.getBoundingClientRect();
  const c = Math.floor((e.clientX - rect.left) / cell);
  const r = Math.floor((e.clientY - rect.top) / cell);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
  if (data[r][c] === current) return;
  data[r][c] = current;
  // redraw this tile and its neighbors (rounded corners depend on them)
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc >= 0 && rr >= 0 && cc < COLS && rr < ROWS) drawCell(cc, rr);
    }
}
cv.addEventListener("pointerdown", (e) => { down = true; paint(e); });
cv.addEventListener("pointermove", (e) => { if (down) paint(e); });
window.addEventListener("pointerup", () => { if (down) save(); down = false; });
window.addEventListener("pointercancel", () => { down = false; });

// Paint mode = draw on touch. Move mode = scroll the map with your finger.
function setMode() {
  cv.style.touchAction = paintMode ? "none" : "auto";
  document.getElementById("mode").textContent = "Mode: " + (paintMode ? "Paint" : "Move");
}
document.getElementById("mode").onclick = () => { paintMode = !paintMode; setMode(); };

// Zoom cycles through sizes
const sizes = [8, 16, 24, 32];
document.getElementById("zoom").onclick = () => {
  cell = sizes[(sizes.indexOf(cell) + 1) % sizes.length];
  drawAll();
};

// Copy map as code
document.getElementById("copy").onclick = () => {
  const text = "const MAPDATA = [\n" +
    data.map((r) => '  "' + r.join("") + '",').join("\n") + "\n];\n";
  const out = document.getElementById("out");
  out.value = text;
  navigator.clipboard.writeText(text)
    .then(() => alert("Copied! Paste it into mapdata.js on GitHub."))
    .catch(() => {
      out.hidden = false;
      out.select();
      alert("Select all, copy, then refresh the page to close this box.");
    });
};

// Reset to the file's map
document.getElementById("reset").onclick = () => {
  if (!confirm("Throw away your edits?")) return;
  localStorage.removeItem(KEY);
  data = MAP.map((r) => r.split(""));
  drawAll();
};

setMode();
drawAll();
