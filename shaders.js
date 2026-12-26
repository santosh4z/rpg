/* ================= SHADERS (WebGL) : depth, light, bloom, water, cloud shadows =================
   Load this file AFTER sound.js. Only the world is filtered; clock, bars and items stay sharp. */

const SHADER = {          // tune these (0 = off)
  blur: 1.0,              // soft far / near edges (3D depth)
  relief: 0.9,            // light and shade on edges (3D shape)
  bloom: 0.35,            // glow around bright things
  clouds: 0.16,           // moving cloud shadows
  water: 1.0,             // ripples and sparkles
};

let fxOn = true;
try { fxOn = localStorage.getItem("moonvale-shaders") !== "0"; } catch (e) {}

const glCanvas = document.createElement("canvas");
glCanvas.width = VW; glCanvas.height = VH;
const gl = glCanvas.getContext("webgl", { alpha: false, antialias: false });
let glUni = null;

const VERT = `
attribute vec2 p;
varying vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision mediump float;
varying vec2 uv;
uniform sampler2D img;
uniform vec2 cam, focus;
uniform float time, night, sun;
uniform float uBlur, uRelief, uBloom, uClouds, uWater;
const vec2 RES = vec2(1200.0, 900.0);
const vec3 LUM = vec3(0.299, 0.587, 0.114);

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 px = 1.0 / RES;
  vec2 screen = vec2(uv.x, 1.0 - uv.y) * RES;
  vec2 world = cam + screen;

  vec3 base = texture2D(img, uv).rgb;
  float water = smoothstep(0.06, 0.2, base.b - base.r) * step(base.g * 1.04, base.b);

  // water ripples
  vec2 p = uv;
  p.x += sin(world.y * 0.055 + time * 2.0) * px.x * 4.0 * water * uWater;
  p.y += cos(world.x * 0.045 + time * 1.6) * px.y * 3.0 * water * uWater;
  vec3 col = texture2D(img, p).rgb;

  // depth of field: sharp around the player, soft far up and far down
  float d = abs(screen.y - focus.y) / RES.y;
  float soft = smoothstep(0.24, 0.62, d) * uBlur;
  if (soft > 0.01) {
    vec2 o = px * 3.5 * soft;
    vec3 b = texture2D(img, p + vec2(o.x, o.y)).rgb + texture2D(img, p + vec2(-o.x, o.y)).rgb
           + texture2D(img, p + vec2(o.x, -o.y)).rgb + texture2D(img, p - o).rgb;
    col = mix(col, (b + col) / 5.0, min(soft, 1.0));
  }

  // relief: edges facing the sun get bright, the other side dark
  vec2 L = normalize(vec2(sun, 0.8)) * px * 3.0;
  float h = dot(texture2D(img, p + L).rgb, LUM) - dot(texture2D(img, p - L).rgb, LUM);
  col *= 1.0 - h * 0.55 * uRelief * (1.0 - soft) * (1.0 - water);

  // bloom
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    vec3 s = texture2D(img, p + vec2(cos(a), sin(a)) * px * 9.0).rgb;
    glow += s * smoothstep(0.55, 0.95, dot(s, LUM));
  }
  col += glow / 8.0 * uBloom * (1.0 + night);

  // drifting cloud shadows (day) 
  float c = noise(world * 0.0022 + vec2(time * 0.045, time * 0.018));
  c += 0.5 * noise(world * 0.005 + vec2(time * 0.08, 0.0));
  col *= 1.0 - smoothstep(0.7, 1.1, c) * uClouds * (1.0 - night);

  // sun sparkles on water
  vec2 cell = floor(world / 9.0);
  float tw = hash(cell + floor(time * 2.5 + hash(cell) * 7.0));
  col += water * step(0.988, tw) * uWater * mix(0.55, 0.3, night);

  // colour: more contrast and life, warm light, cool shadows
  float g = dot(col, LUM);
  col = mix(vec3(g), col, 1.14);
  col = (col - 0.5) * 1.06 + 0.5;
  col += mix(vec3(-0.012, 0.0, 0.03), vec3(0.035, 0.018, -0.015), smoothstep(0.2, 0.75, g)) * (1.0 - night * 0.6);

  gl_FragColor = vec4(col, 1.0);
}`;

function setupShader() {
  if (!gl) return false;
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((k) => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  glUni = {};
  ["cam", "focus", "time", "night", "sun", "uBlur", "uRelief", "uBloom", "uClouds", "uWater"]
    .forEach((n) => { glUni[n] = gl.getUniformLocation(prog, n); });
  return true;
}
let shaderReady = setupShader();

function applyShader(t) {
  if (!fxOn || !shaderReady || gl.isContextLost()) return;
  const day = gameTime < DAY_MS;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, canvas);
  gl.uniform2f(glUni.cam, camera.x, camera.y);
  gl.uniform2f(glUni.focus, player.x - camera.x, player.y - camera.y);
  gl.uniform1f(glUni.time, (t / 1000) % 600);
  gl.uniform1f(glUni.night, fxState.night || 0);
  gl.uniform1f(glUni.sun, day ? (gameTime / DAY_MS) * 2 - 1 : -0.5);    // sun moves left to right
  gl.uniform1f(glUni.uBlur, SHADER.blur);
  gl.uniform1f(glUni.uRelief, SHADER.relief);
  gl.uniform1f(glUni.uBloom, SHADER.bloom);
  gl.uniform1f(glUni.uClouds, SHADER.clouds);
  gl.uniform1f(glUni.uWater, SHADER.water);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(glCanvas, 0, 0);
}

glCanvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
glCanvas.addEventListener("webglcontextrestored", () => { shaderReady = setupShader(); });

// Run right after the last world effect, before the clock and bars are drawn
const _fxVignette = fxVignette;
fxVignette = function () {
  _fxVignette();
  try { applyShader(performance.now()); }
  catch (e) { shaderReady = false; console.error("shaders off:", e); }
};

/* ---------- FX ON / OFF button (turn off if the phone lags) ---------- */
const fxBtn = document.createElement("button");
fxBtn.className = "small";
const fxLabel = () => { fxBtn.textContent = fxOn ? "FX ON" : "FX OFF"; };
fxLabel();
fxBtn.addEventListener("click", () => {
  fxOn = !fxOn;
  try { localStorage.setItem("moonvale-shaders", fxOn ? "1" : "0"); } catch (e) {}
  fxLabel();
});
document.getElementById("topbar").prepend(fxBtn);

// four buttons now: keep the top bar compact
const barCss = document.createElement("style");
barCss.textContent = "#topbar{gap:9px} #topbar button.small{height:30px;padding:0 8px;font-size:12px;letter-spacing:1px}";
document.head.appendChild(barCss);
