// Nerves stackup hero: the Trellis Core 4-layer board as a WebGL2-rendered,
// explodable stack. Each copper layer stands for one layer of Nerves.
//
// Usage:
//   import { mountPcbHero } from './pcb-hero.js';
//   mountPcbHero(document.querySelector('#hero-stack'), { dataUrl: '/hero-pcb/pcb.json' });
// Options: dataUrl or data, layers, extras, config, pxPerMm, backdrop: an image URL drawn
// faded behind the board, centred on it and fitted inside the hero, demo: the live demo's
// hardware (DEMO_BOARD, or false for none), and partsUrl: the modelled parts (parts.bin beside
// this module; false for boxes only).
//
// The live demo (nerves-demo.js drives it): the board carries buttons, LEDs and a sensor, and a
// "Try Me" sign points at one of the buttons. The returned object has
//   onTry              called when the sign or a demo button is clicked
//   setDemo(on)        the plates smack together, the board turns top down and everything
//                      explanatory goes away; the buttons and the sensor can then be used
//   demoInset          css px on the hero's left that something covers while the demo is on
//   setLed(name, on)   light an LED;  onButton(name, pressed)  a button is held or let go, or
//                      a switch (the power switch, 'POWER') was moved;  setSwitch(name, on)  move it
//   sensorValue()      what the sensor's slider is set to;  onSensor(value)  it was moved
//   storageEl          an element kept under the board's storage chip, for the demo to fill

import { buildLayerCanvases, LAYER_SOURCES } from './textures.js';
import { drawLogo } from './logos.js';

export const DEFAULT_LAYERS = [
  // bottom -> top
  { name: 'Tooling', cu: 'B.Cu', text: 'Builds systems, assembles firmware, updates devices', accent: '#4fd18b' },
  { name: 'System', cu: 'In2.Cu', text: 'OS, drivers, minimal userspace, partition scheme', accent: '#f0a03c' },
  { name: 'BEAM', cu: 'In1.Cu', text: 'Init to Erlang VM, runtime robustness, runtime APIs', accent: '#a46fe0' },
  { name: 'Application', cu: 'F.Cu', text: 'Your Elixir application, unlimited possibilities', accent: '#42c6e8' },
];

// Things that sit on top of the stack. `part` anchors to a board reference, `at` to board mm.
export const DEFAULT_EXTRAS = {
  // projects on the Application layer, each a sticker floating over its part: `logo` names a
  // mark in logos.js (drawn in the accent), `image` a logo file; `float` overrides how high the
  // sticker floats (mm). Accents are the brand colours.
  apps: [
    { name: 'Phoenix', text: 'Web services', part: 'J1', logo: 'phoenix', accent: '#f05423', float: 14 },
    { name: 'Membrane', text: 'Media processing and streaming', part: 'J2', logo: 'membrane', accent: '#87cce8' },
    { name: 'Nx', text: 'Inference at the edge', part: 'U5', logo: 'nx', accent: '#b58491' },
    { name: 'BEAM Bots', text: 'Declarative robotics', part: 'J5', image: 'logos/beam-bots.svg', accent: '#af4bf9' },
    { name: 'Elixir Circuits', text: 'GPIO, SPI, I2C, UART, the usual suspects', part: 'U15', image: 'logos/elixir-circuits.png', accent: '#6b5487' },
  ],
  // technology slots, on the layer named by its copper (board mm; size is x by y)
  // (the plate above covers the far part of a plate in focus, about y < 20 right of x = 25:
  // a slot there shows through the faded plate but cannot be pointed at)
  slots: [
    { layer: 'In1.Cu', name: 'VintageNet', text: 'Networking APIs from Elixir', at: [10, 44], size: [10, 4.2] },
    { layer: 'In1.Cu', name: 'RingLogger', text: 'Flash-safe, memory-resilient logging', at: [22.5, 44], size: [10, 4.2] },
    { layer: 'In1.Cu', name: 'fwup', text: 'A/B updates and recovery', at: [35, 44], size: [10, 4.2] },
    { layer: 'In1.Cu', name: 'Nerves Heart', text: 'Watchdog for Erlang itself', at: [74.5, 40], size: [4.2, 9] },
    { layer: 'In1.Cu', name: 'Watchdog', text: 'Integrate heart with your hardware watchdog', at: [74.5, 29.5], size: [4.2, 9] },
    { layer: 'In1.Cu', name: 'KV store', text: 'Critical information, kept sanely', at: [47.5, 44], size: [10, 4.2] },
    { layer: 'In1.Cu', name: 'PubSub', text: 'Convenience without infrastructure', at: [60, 44], size: [10, 4.2] },
    { layer: 'In2.Cu', name: 'SquashFS/EroFS', text: 'Read-only root filesystem', at: [12, 43], size: [11, 4.2] },
    { layer: 'In2.Cu', name: 'Data partition', text: 'Separate data and system', at: [25, 43], size: [11, 4.2] },
    { layer: 'In2.Cu', name: 'A/B partitions', text: 'Safe updates', at: [38, 43], size: [11, 4.2] },
    { layer: 'In2.Cu', name: 'Minimal OS', text: 'Small attack surface, low complexity', at: [51, 43], size: [11, 4.2] },
    { layer: 'B.Cu', name: 'Mix tooling', text: 'Integrates with standard Elixir tooling', at: [74.5, 29], size: [4.2, 10] },
    { layer: 'B.Cu', name: 'fwup', text: 'Builds firmware and updates devices', at: [74.5, 40.5], size: [4.2, 10] },
  ],
  // NervesHub is reached over the radio: its puffs come and go at the board's antenna
  uplink: { name: 'NervesHub', text: 'Over-the-air updates and fleet management', at: [5.6, 20.5], size: [6, 14], accent: '#2f9fc4', down: '#3aa86b' },
  cluster: {
    name: 'Erlang distribution',
    text: 'Processes message each other across devices',
    nodes: 3,   // boards in the distance
  },
};

// The live demo's hardware: which of the board's own parts stand for the GPIO lines and the
// I2C sensor of the emulated machine (vm/board.js, nerves-demo.js). `part` is a board reference.
export const DEMO_BOARD = {
  buttons: [
    { name: 'BUTTON_1', label: '1', part: 'SW1' },
    { name: 'BUTTON_2', label: '2', part: 'SW4' },
    // the slide switch is the board's power switch: it stays where it is put
    { name: 'POWER', label: 'Power', part: 'SW3', toggle: true },
  ],
  leds: [
    { name: 'power', part: 'D18', color: '#fff1c4' },   // on VBUS on the real board too
    { name: 'ready', part: 'D2', color: '#30d158' },
    { name: 'slotA', part: 'D3', color: '#ff3b30' },
  ],
  // the SD NAND the firmware is on: a card under it holds the demo's update buttons
  storage: { part: 'U9' },
  // the TMP103 by the board's thermal slot
  sensor: { name: 'temp', part: 'U12', title: 'TMP103', unit: '°C', min: -10, max: 60, value: 23 },
  try: 'BUTTON_1',     // the button the "Try Me" sign points at
};

// the board data with the demo's parts marked
function withDemoParts(data, demo) {
  if (!demo) return data;
  const parts = data.parts.map((p) => ({ ...p }));
  for (const d of [...demo.buttons, ...demo.leds, ...(demo.sensor ? [demo.sensor] : [])]) {
    const p = parts.find((q) => q.ref === d.part);
    if (p) p.demo = d.name;
  }
  return { ...data, parts };
}

const INK_HEX = '#26221f';
const PAINT_PEN = '#fbfaf2';

const CFG = {
  slab: 0.6,          // visual thickness of each layer plate (mm)
  gapIdle: 2.6,       // gap between plates at rest
  gapOpen: 8,         // gap when the pointer is over the hero
  lift: 14,           // extra room above the focused plate: it and those below it drop this far
  azimuth: -40,       // degrees, camera swung toward the left, where the buttons show
  elevation: 27,      // degrees above the board plane (isometric is ~35)
  fov: 20,
  labelColumn: 300,   // css px reserved to the right for callouts
  pulsePeriod: 14,    // mm between pulses along a trace
  pulseSpeed: 16,     // mm/s
  paper: '#f4efe4',   // the page colour; distant boards and unfocused plates fade into it
  ink: 1.6,           // fine ink line width in css px
  brush: 3.2,         // half-width of the brush line round the front board, css px
  nodeBrush: 0.45,    // the boards in the distance, while the cluster is in focus: this much of it
  highlighter: '#d9ff3a',
  maxPixels: 6e6,     // the scene is drawn at 2x a css pixel on any screen, up to this many pixels
  boil: 8,            // hand-drawn marks are re-drawn this many times a second (PAINT_GLSL matches)
  stickerHeight: 8.5, // project stickers float this far above the top plate (mm)
  stickerSize: 6.2,
  // shadow nodes of the cluster: x, y = where the node's centre lands in the hero (0..1),
  // depth = distance from the camera in multiples of the hero board's distance, yaw in degrees
  nodes: [
    { x: 0.13, y: 0.22, depth: 2.8, yaw: 18 },
    { x: 0.86, y: 0.2, depth: 3.0, yaw: -22 },
    { x: 0.33, y: 0.09, depth: 3.7, yaw: 36 },
  ],
  // on a narrow hero they stand further off, along the top right, and fainter
  nodesNarrow: [
    { x: 0.55, y: 0.06, depth: 4.2, yaw: 18 },
    { x: 0.8, y: 0.11, depth: 3.8, yaw: -22 },
    { x: 0.93, y: 0.23, depth: 4.6, yaw: 36 },
  ],
  shadowNarrow: { fade: 0.68, alpha: 0.65 },
  shadowFade: 0.62,   // how far the boards in the distance fade into the paper
  shadowAlpha: 0.88,  // and how much of the page behind them shows through
  ports: [[30, 36], [46, 33], [62, 22]], // where cluster links land on the runtime plate (board mm)
};

// ---------------------------------------------------------------------------
// small math helpers (column-major mat4, clip space z in [0,1]; the shaders stretch it for GL)

const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; },
};

function perspective(fovy, aspect, near, far, shiftX = 0, shiftY = 0) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  // shiftX and shiftY move the image in NDC (lens shift) without rotating the camera
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    -shiftX, -shiftY, far * nf, -1,
    0, 0, far * near * nf, 0,
  ]);
}

function lookAt(eye, target, up) {
  const z = v3.norm(v3.sub(eye, target));
  const x = v3.norm(v3.cross(up, z));
  const y = v3.cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -v3.dot(x, eye), -v3.dot(y, eye), -v3.dot(z, eye), 1,
  ]);
}

function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

function invert(m) {
  const inv = new Float32Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return inv;
}

function xform(m, p) {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [x / w, y / w, z / w];
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function hexLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => srgbToLinear(v / 255));
}

// ---------------------------------------------------------------------------
// GLSL (ES 3.00, for WebGL2)
//
// Every program is { vary, vs, fs }: glProgram() puts the header in front of each stage, with
// VARY as `out` in the vertex stage and `in` in the fragment stage, so the varyings are written
// once. The matrices give clip space z in [0,1]; clipz() stretches it to GL's [-1,1].

const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

const SCENE_GLSL = /* glsl */ `
layout(std140) uniform Scene {
  mat4 viewProj;
  vec4 camPos;
  vec4 lightDir;
  vec4 layerY;
  vec4 focus;
  vec4 dim;
  vec4 params;    // time, explode 0..1, slab thickness, pulse period
  vec4 params2;   // pulse speed, top-layer pulse colour (rgb)
  vec4 accents[4];
  vec4 motion;    // x: 1 animated, 0 reduced motion; y: the live demo, 0..1
  vec4 clock;     // per-layer time: only the active layer's clock runs
} S;

// one board of the cluster: the hero board or a shadow node in the distance
layout(std140) uniform Node {
  vec4 xf;     // offset xyz, yaw (radians)
  vec4 look;   // -, alpha, -, how far it fades into the paper
  vec4 haze;   // paper rgb, time offset (also seeds surface ids)
} NODE;

const vec3 INK = vec3(0.016, 0.014, 0.013);

vec4 clipz(vec4 p) { p.z = 2.0 * p.z - p.w; return p; }
vec3 rotY(vec3 p) {
  float c = cos(NODE.xf.w), s = sin(NODE.xf.w);
  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}
vec3 toWorld(vec3 p) { return rotY(p) + NODE.xf.xyz; }
vec3 paper() { return NODE.haze.rgb; }
// distant boards fade toward the paper, as if only sketched in
vec4 finish(vec3 col) {
  vec4 L = NODE.look;
  return vec4(mix(col, paper(), L.w) * L.y, L.y);
}

// nearly cel-shaded: three flat tones, the shade side leaning cool, and a hard glint on metal
vec3 toon(vec3 base, vec3 n, vec3 v, float metal, float rough) {
  vec3 l = normalize(S.lightDir.xyz);
  float ndl = dot(n, l);
  float lit = smoothstep(0.48, 0.52, ndl);
  float mid = smoothstep(0.06, 0.1, ndl);
  vec3 shade = base * vec3(0.58, 0.6, 0.74);
  vec3 halfTone = base * vec3(0.8, 0.82, 0.9);
  vec3 c = mix(shade, mix(halfTone, base, lit), mid);
  vec3 h = normalize(l + v);
  float shin = mix(10.0, 48.0, 1.0 - rough);
  float glint = smoothstep(0.5, 0.56, pow(max(dot(n, h), 0.0), shin)) * metal;
  return mix(c, mix(base, vec3(1.0), 0.65), glint);
}

// g-buffer for the ink pass: octahedral normal, distance from the camera, surface id
vec2 oct(vec3 n) {
  vec2 p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * (step(vec2(0.0), p) * 2.0 - 1.0); }
  return p;
}
// front-board ids are positive, the boards in the distance negative, so even where
// multisampling blends an edge with the empty background the ink pass can tell them apart
vec4 gbuf(vec3 n, vec3 wp, float id) {
  float i = 0.05 + 0.95 * fract(id + NODE.haze.w);
  return vec4(oct(normalize(n)), length(S.camPos.xyz - wp), NODE.look.w > 0.0 ? -1.0 - i : i);
}
`;

// what the scene's fragment stages write: colour, and the g-buffer
const SCENE_OUT = /* glsl */ `
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oG;
`;

const SLAB_GLSL = {
  vary: /* glsl */ `
VARY vec2 vUv;
VARY vec3 vN;
VARY vec3 vWp;
flat VARY int vLayer;
flat VARY int vFace;
VARY float vDepth01;
`,
  vs: /* glsl */ `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aFace;

void main() {
  int li = gl_InstanceID;
  vec3 lp = vec3(aP.x, S.layerY[li] + aP.y * S.params.z, aP.z);
  vec3 wp = toWorld(lp);
  gl_Position = clipz(S.viewProj * vec4(wp, 1.0));
  vUv = aUv; vN = rotY(aN); vWp = wp; vLayer = li; vFace = int(aFace + 0.5);
  vDepth01 = -aP.y;
}
`,
  fs: /* glsl */ `
uniform sampler2DArray albedoTex;
uniform sampler2DArray matTex;

void main() {
  int li = vLayer;
  float layer = float(li);
  float texel = 1.0 / float(textureSize(matTex, 0).x);
  vec4 a = texture(albedoTex, vec3(vUv, layer));
  vec4 m = texture(matTex, vec3(vUv, layer));
  vec4 mx = texture(matTex, vec3(vUv + vec2(texel * 1.5, 0.0), layer));
  vec4 mz = texture(matTex, vec3(vUv + vec2(0.0, texel * 1.5), layer));
  if (vFace != 1 && a.a < 0.5) { discard; }

  vec3 v = normalize(S.camPos.xyz - vWp);
  float focus = S.focus[li];
  bool inner = li == 1 || li == 2;

  vec3 col = vec3(0.0);
  if (vFace == 0) {
    // a faint height field so pads and copper catch the glint; ink edges use the flat normal
    vec3 hgt = vec3(0.6, 0.35, 0.5);
    float h0 = dot(m.rgb, hgt), hx = dot(mx.rgb, hgt), hz = dot(mz.rgb, hgt);
    vec3 n = rotY(normalize(vec3(-(hx - h0) * 0.5, 1.0, -(hz - h0) * 0.5)));
    float metal = m.g;
    float rough = mix(0.5, 0.25, m.g);
    if (inner) { metal = max(metal, m.r * 0.6); }
    col = toon(a.rgb, n, v, metal, rough);
  } else if (vFace == 1) {
    // plate edge: FR4 with a copper (inner) or soldermask (outer) skin; the focused layer
    // gets its edge painted in its colour
    vec3 skin = inner ? vec3(0.78, 0.33, 0.13) : vec3(0.11, 0.26, 0.11);
    vec3 edge = mix(vec3(0.62, 0.47, 0.2), skin, vDepth01 < 0.2 ? 1.0 : 0.0);
    col = toon(mix(edge, S.accents[li].rgb, focus * 0.85), normalize(vN), v, 0.0, 0.8);
  } else {
    col = vec3(0.3, 0.24, 0.12);
  }
  oColor = finish(mix(paper(), col, S.dim[li]));
  oG = gbuf(vFace == 0 ? vec3(0.0, 1.0, 0.0) : vN, vWp, layer * 0.211 + 0.07);
}
`,
};

const BOX_GLSL = {
  vary: /* glsl */ `
VARY vec3 vN;
VARY vec3 vWp;
VARY vec4 vCol;
VARY vec4 vMat;
flat VARY int vLayer;
flat VARY float vId;
`,
  vs: /* glsl */ `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 iPos;
layout(location = 3) in vec4 iSize;
layout(location = 4) in vec4 iCol;
layout(location = 5) in vec4 iMat;

void main() {
  vec3 lp = aP * iSize.xyz;
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 rp = vec3(lp.x * c + lp.z * s, lp.y, -lp.x * s + lp.z * c);
  int li = int(iSize.w + 0.5);
  vec3 wp = toWorld(vec3(iPos.x, S.layerY[li] + iPos.y, iPos.z) + rp);
  gl_Position = clipz(S.viewProj * vec4(wp, 1.0));
  vN = rotY(vec3(aN.x * c + aN.z * s, aN.y, -aN.x * s + aN.z * c));
  vWp = wp; vCol = iCol; vMat = iMat; vLayer = li;
  vId = fract(float(gl_InstanceID) * 0.6180339 + 0.31);
}
`,
  fs: /* glsl */ `
void main() {
  vec3 v = normalize(S.camPos.xyz - vWp);
  int li = vLayer;
  vec3 base = vCol.rgb;
  if (vMat.z > 0.5 && vMat.z < 1.5) {
    // status LED: a slow heartbeat between off and lit, in flat colour; the live demo drives
    // its LEDs itself
    float t = fract(S.clock[3] * 0.6);
    bool still = S.motion.x < 0.5 || NODE.look.w > 0.0;
    float beat = still ? 1.0 : exp(-t * 18.0) + 0.6 * exp(-max(t - 0.18, 0.0) * 18.0) * step(0.18, t);
    base = mix(base, S.accents[3].rgb * 1.2 + vec3(0.15), clamp(beat, 0.0, 1.0) * (1.0 - S.motion.y));
  }
  // mat.w: a lit LED of the demo, in flat colour
  vec3 col = mix(toon(base, normalize(vN), v, vMat.y, vMat.x), base, vMat.w);
  oColor = finish(mix(paper(), col, S.dim[li]));
  oG = gbuf(vN, vWp, vId);
}
`,
};

// The parts as modelled (parts.bin, from the board's STEP export): one mesh in board mm, flat
// colours from the models. A demo part is drawn on its own with a Part of its own, which moves,
// tints or lights what is above a height: a button's cap, a switch's knob, an LED's lens.
const MESH_GLSL = {
  vary: /* glsl */ `
layout(std140) uniform Part {
  vec4 shift;  // offset (scene mm) for what is above the height
  vec4 tint;   // rgb, how much of it
  vec4 prm;    // half board width, half board height, the height (mm above the board), lit 0..1
} PART;

VARY vec3 vN;
VARY vec3 vWp;
VARY vec3 vCol;
flat VARY float vId;
VARY float vLit;
`,
  vs: /* glsl */ `
layout(location = 0) in ivec4 aP;
layout(location = 1) in vec4 aN;
layout(location = 2) in vec4 aC;

void main() {
  vec3 q = vec3(aP.xyz) / 100.0;   // board mm: x, y down the board, z up from its top face
  float above = step(PART.prm.z, q.z);
  vec3 lp = vec3(q.x - PART.prm.x, S.layerY[3] + q.z, q.y - PART.prm.y) + PART.shift.xyz * above;
  vec3 wp = toWorld(lp);
  gl_Position = clipz(S.viewProj * vec4(wp, 1.0));
  vN = rotY(vec3(aN.x, aN.z, aN.y));
  vWp = wp;
  vCol = mix(pow(aC.rgb, vec3(2.2)), PART.tint.rgb, PART.tint.w * above);
  vId = fract(float(aP.w) * 0.6180339 + 0.17);
  vLit = PART.prm.w * above;
}
`,
  fs: /* glsl */ `
void main() {
  vec3 v = normalize(S.camPos.xyz - vWp);
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  // bright and grey is metal: pins, cans, shells
  float hi = max(vCol.r, max(vCol.g, vCol.b)), lo = min(vCol.r, min(vCol.g, vCol.b));
  float metal = smoothstep(0.25, 0.45, hi) * (1.0 - smoothstep(0.08, 0.2, hi - lo));
  vec3 col = mix(toon(vCol, n, v, metal, mix(0.6, 0.28, metal)), vCol, vLit);
  oColor = finish(mix(paper(), col, S.dim[3]));
  oG = gbuf(n, vWp, vId);
}
`,
};

const PULSE_GLSL = {
  vary: /* glsl */ `
VARY vec2 vLocal;
flat VARY vec4 vSeg;   // length, half width, d0, d1
flat VARY int vLayer;
`,
  vs: /* glsl */ `
layout(location = 0) in vec4 aAb;
layout(location = 1) in vec4 aPrm;

const vec2 CORNERS[6] = vec2[6](vec2(0.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
                                vec2(0.0, -1.0), vec2(1.0, 1.0), vec2(0.0, 1.0));

void main() {
  vec2 a = aAb.xy, b = aAb.zw;
  vec2 d = b - a;
  float L = length(d);
  vec2 dir = L > 1e-6 ? d / max(L, 1e-6) : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float r = aPrm.x * 0.5 + 0.05;
  vec2 c = CORNERS[gl_VertexID];
  float along = mix(-r, L + r, c.x);
  float across = c.y * r;
  vec2 p = a + dir * along + nrm * across;
  int li = int(aPrm.w + 0.5);
  gl_Position = clipz(S.viewProj * vec4(toWorld(vec3(p.x, S.layerY[li] + 0.015, p.y)), 1.0));
  vLocal = vec2(along, across);
  vSeg = vec4(L, aPrm.x * 0.5, aPrm.y, aPrm.z);
  vLayer = li;
}
`,
  fs: /* glsl */ `
void main() {
  float L = vSeg.x, hw = vSeg.y;
  float t = clamp(vLocal.x, 0.0, L);
  float dist = length(vec2(vLocal.x - t, vLocal.y));
  float core = 1.0 - smoothstep(hw * 0.55, hw * 0.75, dist);
  if (core <= 0.001) { discard; }
  float dd = mix(vSeg.z, vSeg.w, t / max(L, 1e-4));
  float period = S.params.w;
  float u = fract(dd / period - S.clock[vLayer] * S.params2.x / period);
  float dash = smoothstep(0.76, 0.78, u) * (1.0 - smoothstep(0.98, 1.0, u));
  // the focused layer shows its signals; the top layer keeps a few going at rest
  float focus = S.focus[vLayer];
  float rest = (vLayer == 3 ? 0.55 : 0.0) * clamp((S.dim[vLayer] - 0.5) * 2.0, 0.0, 1.0);
  float a = dash * core * max(focus, rest) * NODE.look.y * (1.0 - NODE.look.w) * (1.0 - S.motion.y);
  // the top layer's signals take the colour of the hovered project
  vec3 col = vLayer == 3 ? S.params2.yzw : S.accents[vLayer].rgb;
  oColor = vec4(col * a, a);
  oG = vec4(0.0);
}
`,
};

// exploded-view guide lines: dashed ink through the mounting holes, from the bottom plate up
const GUIDE_GLSL = {
  vary: /* glsl */ `
VARY vec2 vQ;
VARY float vY;
`,
  vs: /* glsl */ `
layout(location = 0) in vec4 aHole;

const vec2 CORNERS[6] = vec2[6](vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(1.0, 1.0),
                                vec2(-1.0, 0.0), vec2(1.0, 1.0), vec2(-1.0, 1.0));

void main() {
  vec2 c = CORNERS[gl_VertexID];
  float y = mix(S.layerY[0] - S.params.z, S.layerY[3], c.y);
  vec3 base = toWorld(vec3(aHole.x, 0.0, aHole.y));
  vec3 toCam = S.camPos.xyz - base;
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
  gl_Position = clipz(S.viewProj * vec4(base + right * c.x * 0.13 + vec3(0.0, y, 0.0), 1.0));
  vQ = c;
  vY = y;
}
`,
  fs: /* glsl */ `
void main() {
  float dash = step(0.42, fract(vY / 1.3));
  float a = dash * 0.5 * smoothstep(0.35, 0.8, S.params.y) * (1.0 - smoothstep(0.6, 1.0, abs(vQ.x)));
  oColor = vec4(INK * a, a);
  oG = vec4(0.0);
}
`,
};

// value noise on an integer hash, for the paint and the brush
const NOISE_GLSL = /* glsl */ `
uint pcg(uint x) {
  uint v = x * 747796405u + 2891336453u;
  uint w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash(vec2 p) {
  ivec2 q = ivec2(floor(p));
  return float(pcg(uint(q.x) ^ pcg(uint(q.y)))) / 4294967295.0;
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

// Hand-drawn marks in the scene: marker, crayon and highlighter strokes and crayon dots.
// Quads arrive with world-space corners built on the CPU; marks drawn on a plate lie flat on
// it, the rest turn to face the camera. They are depth-tested, so plates in front hide them.
// With HIDDEN defined the fragment stage draws the hidden lines: where a stroke flagged in
// ext.z passes behind a plate it shows dashed and lighter, as a technical drawing would.
const PAINT = { marker: 0, crayon: 1, highlighter: 2, dot: 3 };
const PAINT_GLSL = {
  vary: /* glsl */ `
VARY vec2 vUv;
flat VARY vec4 vPrm;   // mode, alpha, d0, d1 (mm along the stroke)
flat VARY vec4 vCol;   // rgb, seed
flat VARY vec4 vExt;   // width (mm), stroke length (mm), x-ray flag, layer clock
`,
  vs: /* glsl */ `
layout(location = 0) in vec4 aC0;
layout(location = 1) in vec4 aC1;
layout(location = 2) in vec4 aC2;
layout(location = 3) in vec4 aC3;
layout(location = 4) in vec4 aCol;
layout(location = 5) in vec4 aExt;

const vec2 UVS[6] = vec2[6](vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(1.0, 1.0),
                            vec2(0.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0));

void main() {
  int vi = gl_VertexID;
  vec3 p = aC3.xyz;
  if (vi == 0 || vi == 3) { p = aC0.xyz; } else if (vi == 1) { p = aC1.xyz; } else if (vi == 2 || vi == 4) { p = aC2.xyz; }
  gl_Position = clipz(S.viewProj * vec4(p, 1.0));
  vUv = UVS[vi];
  vPrm = vec4(aC0.w, aC1.w, aC2.w, aC3.w);
  vCol = aCol; vExt = aExt;
}
`,
  fs: NOISE_GLSL + /* glsl */ `
vec4 paint() {
  int mode = int(vPrm.x + 0.5);
  float x = vUv.y * 2.0 - 1.0;                    // across the stroke
  float along = mix(vPrm.z, vPrm.w, vUv.x);
  float w = vExt.x;
  float len = vExt.y;
  float seed = vCol.w;
  float boil = floor(vExt.w * 8.0);               // its layer's clock: redrawn 8 times a second while active
  // the ends narrow like a pen landing on and leaving the page
  float ends = max(smoothstep(0.0, w * 0.8, along) * smoothstep(0.0, w * 0.8, len - along), 0.3);
  vec3 rgb = vCol.rgb;
  float a = 0.0;
  if (mode == 0) {
    // marker: solid, a little streaky, ink pooling at the edges
    float edge = 1.0 - smoothstep(0.72, 1.0, abs(x) / ends);
    a = edge * (0.84 + 0.16 * vnoise(vec2(along * 2.4, x * 2.0 + seed * 7.0)));
    rgb *= mix(1.0, 0.8, smoothstep(0.4, 0.9, abs(x)));
  } else if (mode == 1) {
    // crayon: wax catches the tooth of the paper and skips
    float rag = 0.7 + 0.3 * vnoise(vec2(along * 2.5, seed * 13.0 + boil));
    float body = 1.0 - smoothstep(rag - 0.15, rag, abs(x) / ends);
    float tooth = vnoise(vec2(along / w * 7.0, x * 2.2) + vec2(seed * 31.0 + boil * 3.7, boil))
                * 0.65 + hash(vec2(along / w * 20.0, x * 6.0) + vec2(boil * 17.0, seed * 5.0)) * 0.35;
    a = body * smoothstep(0.18, 0.42, tooth);
  } else if (mode == 2) {
    // highlighter: flat, translucent, square-ish ends
    a = (1.0 - smoothstep(0.86, 1.0, abs(x))) * 0.42
      * smoothstep(0.0, w * 0.25, along) * smoothstep(0.0, w * 0.25, len - along);
  } else {
    // crayon dot
    float r = length(vUv * 2.0 - 1.0);
    a = (1.0 - smoothstep(0.66, 1.0, r)) * smoothstep(0.18, 0.42, vnoise(vUv * 5.0 + vec2(seed * 17.0 + boil, boil)));
  }
  a *= vPrm.y;
  return vec4(rgb * a, a);
}

void main() {
#ifdef HIDDEN
  if (vExt.z < 0.5) { discard; }
  float along = mix(vPrm.z, vPrm.w, vUv.x);
  float dash = step(0.5, fract(along / (vExt.x * 2.4)));
  oColor = paint() * 0.45 * dash;
#else
  oColor = paint();
#endif
  oG = vec4(0.0);
}
`,
};

// Ink pass over the flat-shaded scene: fine lines where depth folds, normals turn or one
// surface meets another, and a heavy brush line round the front board's whole silhouette.
// The boards in the distance get no fine ink (too small, it speckles), only a lighter brush
// round their outline while the cluster is in focus. The canvas is transparent, so the page
// shows through. Pixels are counted from the top left here, as the brush's noise was drawn.
const COMPOSITE_GLSL = {
  vs: /* glsl */ `
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,
  fs: /* glsl */ `
uniform sampler2D sceneTex;
uniform sampler2D gTex;
// fine ink radius (px), brush half-width (px), distant outline strength (0..1), its half-width (px)
uniform vec4 P;
out vec4 oColor;

const vec3 INK = vec3(0.016, 0.014, 0.013);

vec3 unoct(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}
vec4 G(ivec2 p) {
  ivec2 size = textureSize(gTex, 0);
  ivec2 q = clamp(p, ivec2(0), size - 1);
  return texelFetch(gTex, ivec2(q.x, size.y - 1 - q.y), 0);
}
bool front(vec4 g) { return g.z > 0.0 && g.w > 0.0; }
// mask 0: the front board; mask 1: any board at all, so the outline runs where boards meet paper
bool occ(ivec2 p, int m) { vec4 g = G(p); return m == 1 ? g.z > 0.0 : front(g); }
float encode(float c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}
` + NOISE_GLSL + /* glsl */ `
const vec2 DIRS[16] = vec2[16](
  vec2(1.0, 0.0), vec2(0.924, 0.383), vec2(0.707, 0.707), vec2(0.383, 0.924),
  vec2(0.0, 1.0), vec2(-0.383, 0.924), vec2(-0.707, 0.707), vec2(-0.924, 0.383),
  vec2(-1.0, 0.0), vec2(-0.924, -0.383), vec2(-0.707, -0.707), vec2(-0.383, -0.924),
  vec2(0.0, -1.0), vec2(0.383, -0.924), vec2(0.707, -0.707), vec2(0.924, -0.383));

// a brush line along a mask's silhouette: distance to the edge, a width that swells and thins
// along it, and dry streaks running with the stroke toward its outer edge
float brushLine(ivec2 px, vec2 pf, float W, int m, float seed) {
  bool inside = occ(px, m);
  int R = int(ceil(W * 1.6));
  bool close = inside != occ(px + ivec2(1, 0), m) || inside != occ(px + ivec2(0, 1), m);
  for (int k = 0; k < 16; k += 2) {
    if (occ(px + ivec2(roundEven(DIRS[k] * float(R))), m) != inside) { close = true; }
  }
  if (!close) { return 0.0; }
  float d = float(R) + 1.0;
  vec2 nrm = vec2(0.0);
  for (int rr = 1; rr <= R; rr++) {
    bool hit = false;
    for (int k = 0; k < 16; k++) {
      if (occ(px + ivec2(roundEven(DIRS[k] * float(rr))), m) != inside) { hit = true; nrm += DIRS[k]; }
    }
    if (hit) { d = float(rr) - 0.5; break; }
  }
  float wv = W * (0.5 + 0.95 * (vnoise(pf / (W * 18.0) + seed) * 0.7 + vnoise(pf / (W * 5.0) + 11.0 + seed) * 0.3));
  float lim = inside ? wv * 0.4 : wv;   // the brush mostly rides outside the shape
  float b = 1.0 - smoothstep(lim - 0.8, lim + 0.6, d);
  vec2 n = normalize(nrm + vec2(1e-4, 0.0));
  vec2 t = vec2(-n.y, n.x);
  vec2 q = vec2(dot(pf, t) / (W * 7.0), dot(pf, n) / (W * 0.42));
  float streak = vnoise(q + seed) * 0.7 + vnoise(q * 2.3 + 7.0 + seed) * 0.3;
  b *= mix(1.0, smoothstep(0.2, 0.48, streak), smoothstep(lim * 0.3, lim, d) * (inside ? 0.0 : 1.0));
  return b;
}

void main() {
  vec2 pf = vec2(gl_FragCoord.x, float(textureSize(gTex, 0).y) - gl_FragCoord.y);
  ivec2 px = ivec2(pf);
  vec4 sc = texelFetch(sceneTex, ivec2(gl_FragCoord.xy), 0);
  vec4 c = G(px);
  bool inside = front(c);

  // fine ink: creases and part edges inside the front board
  float e = 0.0;
  if (inside) {
    int r = int(P.x);
    vec4 nb[4] = vec4[4](G(px + ivec2(-r, 0)), G(px + ivec2(r, 0)), G(px + ivec2(0, -r)), G(px + ivec2(0, r)));
    vec3 nc = unoct(c.xy);
    for (int k = 0; k < 2; k++) {
      vec4 a = nb[k * 2];
      vec4 b = nb[k * 2 + 1];
      if (front(a) && front(b)) {
        e = max(e, smoothstep(0.004, 0.012, abs(a.z + b.z - 2.0 * c.z) / min(c.z, min(a.z, b.z))));
      }
    }
    for (int k = 0; k < 4; k++) {
      vec4 g = nb[k];
      if (front(g)) {
        e = max(e, 1.0 - smoothstep(0.6, 0.82, dot(nc, unoct(g.xy))));
        e = max(e, step(0.004, abs(c.w - g.w)));
      }
    }
  }

  // the heavy brush round the front board, and a lighter one round the boards in the distance
  float brush = brushLine(px, pf, P.y, 0, 0.0);
  if (P.z > 0.0 && !inside) { brush = max(brush, brushLine(px, pf, P.w, 1, 37.0) * P.z * 0.8); }

  float k = max(e, brush);
  vec3 rgb = sc.rgb * (1.0 - k) + INK * k;
  float a = sc.a * (1.0 - k) + k;
  if (a <= 0.0) { oColor = vec4(0.0); return; }
  vec3 u = rgb / a;
  oColor = vec4(vec3(encode(u.r), encode(u.g), encode(u.b)) * a, a);
}
`,
};

// compile and link one of the programs above; scene programs get the scene's uniforms and
// functions and write colour and the g-buffer
function glProgram(gl, src, { scene = true, defines = '' } = {}) {
  const stage = (type, vary, body) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, `${GLSL_HEAD}${defines}#define VARY ${vary}\n${scene ? SCENE_GLSL : ''}${src.vary || ''}${body}`);
    gl.compileShader(sh);
    return sh;
  };
  const vs = stage(gl.VERTEX_SHADER, 'out', src.vs);
  const fs = stage(gl.FRAGMENT_SHADER, 'in', (scene ? SCENE_OUT : '') + src.fs);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = [gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(prog)].filter(Boolean).join('\n');
    throw new Error(`a shader did not build: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  // the uniform blocks keep fixed binding points: 0 the scene, 1 the node, 2 the part
  ['Scene', 'Node', 'Part'].forEach((name, slot) => {
    const i = gl.getUniformBlockIndex(prog, name);
    if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, i, slot);
  });
  return prog;
}

// ---------------------------------------------------------------------------
// geometry builders

function buildSlab(board, segsPerCorner = 8) {
  const hw = board.w / 2, hh = board.h / 2, r = board.r;
  const outline = [];
  const corners = [
    [hw - r, -hh + r, -Math.PI / 2], // back-right (board top-right)
    [hw - r, hh - r, 0],
    [-hw + r, hh - r, Math.PI / 2],
    [-hw + r, -hh + r, Math.PI],
  ];
  for (const [cx, cz, a0] of corners)
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = a0 + (i / segsPerCorner) * (Math.PI / 2);
      outline.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  const v = [];
  const push = (x, y, z, nx, ny, nz, u, w, f) => v.push(x, y, z, nx, ny, nz, u, w, f);
  const quad = (p) => { for (const i of [0, 1, 2, 0, 2, 3]) push(...p[i]); };
  // top (face 0) and bottom (face 2) cover the whole rectangle; the texture alpha trims them
  quad([[-hw, 0, -hh, 0, 1, 0, 0, 0, 0], [hw, 0, -hh, 0, 1, 0, 1, 0, 0], [hw, 0, hh, 0, 1, 0, 1, 1, 0], [-hw, 0, hh, 0, 1, 0, 0, 1, 0]]);
  quad([[-hw, -1, -hh, 0, -1, 0, 0, 0, 2], [hw, -1, -hh, 0, -1, 0, 1, 0, 2], [hw, -1, hh, 0, -1, 0, 1, 1, 2], [-hw, -1, hh, 0, -1, 0, 0, 1, 2]]);
  for (let i = 0; i < outline.length; i++) {
    const [x0, z0] = outline[i];
    const [x1, z1] = outline[(i + 1) % outline.length];
    const dx = x1 - x0, dz = z1 - z0;
    const l = Math.hypot(dx, dz) || 1;
    const nx = dz / l, nz = -dx / l;
    quad([[x0, 0, z0, nx, 0, nz, 0, 0, 1], [x1, 0, z1, nx, 0, nz, 0, 0, 1], [x1, -1, z1, nx, 0, nz, 0, 0, 1], [x0, -1, z0, nx, 0, nz, 0, 0, 1]]);
  }
  return new Float32Array(v);
}

function buildCube() {
  const v = [];
  const faces = [
    [[1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, 0, 1], [-1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, w] of faces) {
    const c = (su, sw) => [0, 1, 2].map((k) => n[k] * 0.5 + u[k] * su * 0.5 + w[k] * sw * 0.5);
    const p = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    for (const i of [0, 1, 2, 0, 2, 3]) v.push(p[i][0], p[i][1] + 0.5, p[i][2], ...n);
  }
  return new Float32Array(v);
}

const USBC_HEIGHT = 6.4;
// the slide switch: its knob's place along it (mm) as a box; on the model, the knob is what is
// above knobFrom of its height and travels `travel`
const SLIDE = { body: 3.2, off: -1.5, on: 1.5, knobFrom: 0.7, travel: 2 };
const LED_LENS = '#e8f4ff';
// a demo button's cap: as a box (up, pressed: its height) and on the model (the top `depth` mm, going down `travel`)
const BUTTON_CAP = { color: '#f2c230', down: '#c9961c', up: 0.6, pressed: 0.25, depth: 0.5, travel: 0.18 };

function buildParts(data) {
  const C = (hex) => hexLinear(hex);
  const out = [];
  const dyn = {};   // demo parts: the instance the demo changes (a button's cap, an LED's body)
  const halfW = data.board.w / 2, halfH = data.board.h / 2;
  // x, z are board-space mm; y is height above the plate
  const box = (x, z, y, sx, sy, sz, rot, col, { rough = 0.5, metal = 0, emit = 0, blink = 0 } = {}) =>
    out.push(x - halfW, y, z - halfH, rot, sx, sy, sz, 3, col[0], col[1], col[2], emit, rough, metal, blink, 0) / 16 - 1;
  const local = (p, lx, ly) => {
    const a = (p.rot * Math.PI) / 180;
    return [p.x + lx * Math.cos(a) + ly * Math.sin(a), p.y - lx * Math.sin(a) + ly * Math.cos(a)];
  };
  const tin = C('#c9cbcc');
  const chip = (p, bodyCol, ht, opts = {}) => {
    const rot = (p.rot * Math.PI) / 180;
    const term = p.w * 0.22;
    const body = box(p.x, p.y, 0, p.w - term * 2 + 0.02, ht, p.h * 0.98, rot, bodyCol, opts);
    if (p.demo) dyn[p.demo] = body;
    for (const s of [-1, 1]) {
      const [x, z] = local(p, s * (p.w / 2 - term / 2), 0);
      box(x, z, 0, term, ht * 1.02, p.h, rot, tin, { rough: 0.3, metal: 1 });
    }
  };
  const ranges = {};   // ref -> [first instance, one past the last]
  for (const p of data.parts) {
    const rot = (p.rot * Math.PI) / 180;
    const first = out.length / 16;
    ranges[p.ref] = [first, first];
    switch (p.kind) {
      case 'cap': chip(p, C('#a88660'), Math.min(p.h * 0.95, 0.9), { rough: 0.55 }); break;
      case 'res': chip(p, C('#141414'), p.h * 0.7, { rough: 0.6 }); break;
      case 'fuse': chip(p, C('#1c1c1c'), p.h * 0.6, { rough: 0.6 }); break;
      case 'led':
        // one LED has a heartbeat in the hero (blink 1); the others are dark until the demo lights them
        chip(p, C(LED_LENS), 0.6, { rough: 0.25, emit: 7, blink: p.demo && p.demo !== 'ready' ? 2 : 1 });
        break;
      case 'diode': chip(p, C('#18181a'), Math.min(p.h * 0.8, 0.9), { rough: 0.6 }); break;
      case 'fpc': {
        // flat-flex connector: a pale body with a dark latch along its mouth
        box(p.x, p.y, 0, p.w, 1.9, p.h * 0.62, rot, C('#e6dfcc'), { rough: 0.6 });
        const [x, z] = local(p, 0, -p.h * 0.36);
        box(x, z, 0, p.w * 0.94, 1.5, p.h * 0.2, rot, C('#2a2826'), { rough: 0.6 });
        break;
      }
      case 'jst': {
        // a cream shrouded header, its pins inside
        const ht = p.vertical ? 4.2 : p.pins <= 2 ? 4.8 : 2.9;
        box(p.x, p.y, 0, p.w, ht, p.h, rot, C('#ece4cf'), { rough: 0.65 });
        if (p.vertical) box(p.x, p.y, ht, p.w * 0.78, 0.04, p.h * 0.5, rot, C('#3a3632'), { rough: 0.9 });
        break;
      }
      case 'socket': {
        // 2.54 mm socket: a tall black body with a hole for every pin
        box(p.x, p.y, 0, p.w, 8.5, p.h, rot, C('#1d1d1f'), { rough: 0.6 });
        const rows = 2, n = Math.round((p.pins || 2) / rows);
        for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
          const [x, z] = local(p, (r - (rows - 1) / 2) * 2.54, (i - (n - 1) / 2) * 2.54);
          box(x, z, 8.5, 1.0, 0.04, 1.0, rot, C('#050505'), { rough: 0.9 });
        }
        break;
      }
      case 'slide': {
        // slide switch: a metal body, its knob on top to one side
        box(p.x, p.y, 0, p.w, SLIDE.body, p.h * 0.94, rot, C('#c4c6c8'), { rough: 0.3, metal: 1 });
        const [x, z] = local(p, 0, SLIDE.off);
        const knob = box(x, z, SLIDE.body, p.w * 0.5, 1.7, 2.0, rot, C('#151515'), { rough: 0.5 });
        if (p.demo) dyn[p.demo] = knob;
        break;
      }
      case 'module': {
        // radio module: its own little board under a shield can
        box(p.x, p.y, 0, p.w, 0.8, p.h, rot, C('#1f4f37'), { rough: 0.7 });
        box(p.x, p.y, 0.8, p.w * 0.86, 1.5, p.h * 0.84, rot, C('#cdd0d2'), { rough: 0.28, metal: 1 });
        break;
      }
      case 'ind': box(p.x, p.y, 0, p.w, 1.0, p.h, rot, C('#4a4a4c'), { rough: 0.7 }); break;
      case 'xtal': box(p.x, p.y, 0, p.w, 0.7, p.h, rot, C('#c4c6c8'), { rough: 0.3, metal: 1 }); break;
      case 'button': {
        box(p.x, p.y, 0, p.w, 0.9, p.h, rot, C('#b8babc'), { rough: 0.35, metal: 1 });
        // the demo's buttons have a yellow cap, to be found and pressed
        const s = Math.min(p.w, p.h) * (p.demo ? 0.62 : 0.5);
        const cap = box(p.x, p.y, 0.9, s, p.demo ? BUTTON_CAP.up : 0.45, s, rot, C(p.demo ? BUTTON_CAP.color : '#151515'), { rough: 0.4 });
        if (p.demo) dyn[p.demo] = cap;
        break;
      }
      case 'sensor': {
        // a little metal can with its port
        box(p.x, p.y, 0, p.w, 0.95, p.h, rot, C('#d2d4d6'), { rough: 0.25, metal: 1 });
        const [x, z] = local(p, p.w * 0.22, -p.h * 0.22);
        box(x, z, 0.95, 0.7, 0.04, 0.7, rot, C('#101010'), { rough: 0.9 });
        break;
      }
      case 'usbc': {
        // an upright receptacle: the plug goes in from above
        box(p.x, p.y, 0, p.w, USBC_HEIGHT, p.h * 0.64, rot, C('#cfd1d3'), { rough: 0.22, metal: 1 });
        box(p.x, p.y, USBC_HEIGHT, p.w * 0.86, 0.04, p.h * 0.36, rot, C('#050505'), { rough: 0.9 });
        break;
      }
      case 'ic': {
        const big = p.w >= 10, lga = p.w >= 6 && !big;
        const ht = big ? 1.4 : lga ? 0.9 : 1.0;
        box(p.x, p.y, big ? 0.1 : 0, p.w, ht, p.h, rot, C(lga ? '#26282b' : '#1b1c1e'), { rough: 0.6 });
        for (const [lx, ly, w, h, a] of p.leads || []) {
          if (Math.abs(lx) + w / 2 <= p.w / 2 + 0.01 && Math.abs(ly) + h / 2 <= p.h / 2 + 0.01) continue;
          const [x, z] = local(p, lx, ly);
          const sx = w < h ? w * 0.6 : w * 0.95;
          const sz = h < w ? h * 0.6 : h * 0.95;
          box(x, z, 0, sx, 0.22, sz, rot + (a * Math.PI) / 180, tin, { rough: 0.3, metal: 1 });
        }
        break;
      }
    }
    ranges[p.ref][1] = out.length / 16;
  }
  return { data: new Float32Array(out), dyn, ranges };
}

function buildPulses(data, layerDefs) {
  const out = [];
  layerDefs.forEach((L, li) => {
    for (const [x1, y1, x2, y2, w, d0, d1] of data.tracks[L.cu] || []) {
      const hx = data.board.w / 2, hz = data.board.h / 2;
      out.push(x1 - hx, y1 - hz, x2 - hx, y2 - hz, w, d0, d1, li);
    }
  });
  return new Float32Array(out);
}

// ---------------------------------------------------------------------------

export async function mountPcbHero(root, opts = {}) {
  const layerDefs = opts.layers || DEFAULT_LAYERS;
  const cfg = { ...CFG, ...(opts.config || {}) };
  root.classList.add('pcb-hero');

  const canvas = document.createElement('canvas');
  canvas.className = 'pcb-hero__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const ink = document.createElement('canvas');
  ink.className = 'pcb-hero__ink';
  ink.setAttribute('aria-hidden', 'true');
  const ictx = ink.getContext('2d');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('pcb-hero__leaders');
  svg.setAttribute('aria-hidden', 'true');
  const list = document.createElement('ol');
  list.className = 'pcb-hero__labels';
  const labels = [];
  const leaders = [];
  for (let i = layerDefs.length - 1; i >= 0; i--) {
    const L = layerDefs[i];
    const li = document.createElement('li');
    li.className = 'pcb-hero__label';
    li.style.setProperty('--accent', L.accent);
    li.tabIndex = 0;
    li.innerHTML = `<span class="pcb-hero__cu">L${layerDefs.length - i} · ${L.cu}</span>
      <span class="pcb-hero__name">${L.name}</span>
      <span class="pcb-hero__text">${L.text}</span>`;
    list.appendChild(li);
    labels[i] = li;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.style.setProperty('--accent', L.accent);
    svg.appendChild(path);
    leaders[i] = path;
  }
  // callouts for the projects, the uplink and the cluster
  const extras = opts.extras || DEFAULT_EXTRAS;
  const tagBox = document.createElement('div');
  tagBox.className = 'pcb-hero__tags';
  tagBox.setAttribute('aria-hidden', 'true');
  const mkTag = (name, text, accent, mod = '') => {
    const el = document.createElement('div');
    el.className = `pcb-hero__tag ${mod}`;
    el.style.setProperty('--accent', accent);
    el.innerHTML = `<b class="pcb-hero__tag-name"></b>${text ? '<span class="pcb-hero__tag-text"></span>' : ''}`;
    el.firstChild.textContent = name;
    if (text) el.lastChild.textContent = text;
    tagBox.appendChild(el);
    return { el, vis: 0 };
  };
  // the top plate carries the apps, the one below it (the runtime) the cluster links
  const TOP = layerDefs.length - 1;
  const RUNTIME = Math.max(0, layerDefs.length - 2);
  const appAccent = layerDefs[TOP].accent;
  const runtimeAccent = layerDefs[RUNTIME].accent;
  const appTags = extras.apps.map((a) => mkTag(a.name, a.text, a.accent || appAccent, 'is-app'));
  const slotLayer = (sl) => { const i = layerDefs.findIndex((L) => L.cu === sl.layer); return i >= 0 ? i : RUNTIME; };
  // handwriting on the plates matches the marks: black on the middle layers, white on the outer ones
  const markClass = (li) => (LAYER_SOURCES[li]?.kind === 'outer' ? 'is-pen' : 'is-marker');
  const slotTags = (extras.slots || []).map((sl) => mkTag(sl.name, sl.text, sl.accent || layerDefs[slotLayer(sl)].accent, `is-slot ${markClass(slotLayer(sl))}`));
  // hoverable things: hovering one shows its callout and focuses its layer
  const items = [
    ...appTags.map((tag, i) => ({ tag, i, layer: TOP, sx: -1e9, sy: -1e9, r: 0 })),
    ...slotTags.map((tag, i) => ({ tag, i, layer: slotLayer(extras.slots[i]), sx: -1e9, sy: -1e9, r: 0 })),
  ];
  // logo art on the layers (LAYER_SOURCES runs bottom to top like layerDefs) with hover callouts
  const artItems = LAYER_SOURCES.flatMap((src, li) => (li < layerDefs.length ? src.art || [] : [])
    .filter((a) => a.callout)
    .map((a) => ({ ...a.callout, layer: li, tag: mkTag('', a.callout.text, layerDefs[li].accent, `is-art ${markClass(li)}`), sx: -1e9, sy: -1e9, r: 0 })));
  items.push(...artItems);
  items.forEach((it) => {
    it.tag.el.addEventListener('pointerenter', () => { state.hotTag = it; state.hover = true; });
    it.tag.el.addEventListener('pointerleave', () => { if (state.hotTag === it) state.hotTag = null; });
  });
  const uplinkTag = extras.uplink && mkTag(extras.uplink.name, extras.uplink.text, extras.uplink.accent || appAccent, 'is-uplink');
  const clusterTag = extras.cluster && mkTag(extras.cluster.name, extras.cluster.text, runtimeAccent, 'is-cluster is-marker');
  const backdrop = opts.backdrop && document.createElement('div');
  if (backdrop) {
    backdrop.className = 'pcb-hero__backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.style.backgroundImage = `url("${new URL(opts.backdrop, document.baseURI).href}")`;
    root.append(backdrop);
  }
  root.append(canvas, ink, svg, list, tagBox);

  // --- the live demo: a "Try Me" sign, and controls over the board's buttons and sensor
  const demo = opts.demo === false ? null : opts.demo || DEMO_BOARD;
  const api = {
    el: root, demo, fallback: false, demoInset: 0,
    onTry: null, onButton: null, onSensor: null,
    setDemo() {}, setLed() {}, sensorValue: () => null, setFocus() {}, destroy() {},
  };
  const trySign = document.createElement('button');
  trySign.type = 'button';
  trySign.className = 'pcb-hero__try';
  trySign.textContent = 'Try Me';
  trySign.setAttribute('aria-label', 'Try Me: start a live Nerves demo');
  trySign.addEventListener('click', () => api.onTry?.());
  const controls = document.createElement('div');
  controls.className = 'pcb-hero__controls';
  const hold = (name, down) => { if (held[name] !== down) { held[name] = down; api.onButton?.(name, down); pressButton(name, down); } };
  const held = {};
  let pressButton = () => {};
  // put a switch where it belongs without reporting it as moved
  api.setSwitch = (name, on) => {
    on = !!on;
    if (!!held[name] === on) return;
    held[name] = on;
    pressButton(name, on);
    buttonEls[(demo?.buttons || []).findIndex((b) => b.name === name)]?.setAttribute('aria-pressed', String(on));
  };
  const buttonEls = (demo?.buttons || []).map((b) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pcb-hero__button';
    el.setAttribute('aria-label', `Button ${b.label}`);
    if (b.toggle) {
      // a switch: every click or key press flips it
      el.setAttribute('aria-label', `${b.label} switch`);
      el.setAttribute('aria-pressed', 'false');
      el.addEventListener('pointerdown', (e) => e.preventDefault());
      el.addEventListener('click', () => { hold(b.name, !held[b.name]); el.setAttribute('aria-pressed', String(!!held[b.name])); });
    } else {
      // the pointer holds it down; from the keyboard, space and enter do
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); hold(b.name, true); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => hold(b.name, false));
      el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(b.name, true); } });
      el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') hold(b.name, false); });
      el.addEventListener('blur', () => hold(b.name, false));
    }
    controls.appendChild(el);
    return el;
  });
  let sensorEl = null, sensorOut = null;
  if (demo?.sensor) {
    const sn = demo.sensor;
    sensorEl = document.createElement('div');
    sensorEl.className = 'pcb-hero__sensor';
    sensorEl.innerHTML = `<label><span class="pcb-hero__sensor-name"></span><output>–</output>
      <input type="range" min="${sn.min}" max="${sn.max}" step="1" value="${sn.value ?? sn.min}"></label>`;
    sensorEl.querySelector('.pcb-hero__sensor-name').textContent = sn.title;
    sensorOut = sensorEl.querySelector('output');
    const range = sensorEl.querySelector('input');
    range.setAttribute('aria-label', `${sn.title}: set what it reads`);
    const show = () => { sensorOut.textContent = `${range.value} ${sn.unit}`; };
    range.addEventListener('input', () => { show(); api.onSensor?.(Number(range.value)); });
    show();
    api.sensorValue = () => Number(range.value);
    controls.appendChild(sensorEl);
  }
  // a card under the storage chip: the demo puts the firmware's version and its updates there
  let storageEl = null;
  if (demo?.storage) {
    storageEl = api.storageEl = document.createElement('div');
    storageEl.className = 'pcb-hero__storage';
    controls.appendChild(storageEl);
  }
  if (demo) root.append(trySign, controls);

  // WebGL2, transparent and premultiplied over the page. The scene is drawn to half-float
  // targets, which take an extension to render to.
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return fail('WebGL2 is not available in this browser.');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return fail('This browser cannot draw to half-float textures.');

  const dataPromise = opts.data ? Promise.resolve(opts.data) : fetch(opts.dataUrl || new URL('./pcb.json', import.meta.url)).then((r) => r.json());
  const data = withDemoParts(await dataPromise, demo);


  // --- textures
  const pxPerMm = opts.pxPerMm || (devicePixelRatio > 1.5 ? 32 : 26);
  // logo files used as layer art are loaded up front; the canvases are drawn synchronously
  const artImages = new Map();
  await Promise.all(LAYER_SOURCES.flatMap((src) => src.art || []).filter((a) => a.image).map(async (a) => {
    const img = new Image();
    img.src = new URL(a.image, import.meta.url).href;
    try { await img.decode(); artImages.set(a.image, img); } catch (e) { console.warn('[pcb-hero] art failed to load', a.image); }
  }));
  // the handwriting, before the plates are drawn: some of it is written on them
  try { await document.fonts.load('700 16px Caveat'); } catch (e) { /* falls back to cursive */ }
  const { width: texW, height: texH, layers: canvases } = buildLayerCanvases(data, pxPerMm, artImages);
  // one array texture each for colour and material, a layer per plate, as the canvases are
  // (not premultiplied, first row first)
  const mipLevels = Math.floor(Math.log2(Math.max(texW, texH))) + 1;
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const mkArray = (format, pick) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mipLevels, format, texW, texH, canvases.length);
    canvases.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, texW, texH, 1, gl.RGBA, gl.UNSIGNED_BYTE, pick(c)));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt) gl.texParameterf(gl.TEXTURE_2D_ARRAY, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  };
  const albedoTex = mkArray(gl.SRGB8_ALPHA8, (c) => c.albedo);
  const matTex = mkArray(gl.RGBA8, (c) => c.mat);
  // project stickers: the logo on a white die-cut with a hard shadow, drawn once
  const STICKER_PX = 192, STICKER_BODY = 0.84;
  const stickers = await Promise.all(extras.apps.map(async (a) => {
    const P = STICKER_PX, c = new OffscreenCanvas(P, P), g = c.getContext('2d');
    const body = P * STICKER_BODY, pad = (P - body) / 2, r = body * 0.24, off = P * 0.035;
    g.fillStyle = 'rgba(38, 34, 31, 0.3)';
    g.beginPath(); g.roundRect(pad + off, pad + off, body, body, r); g.fill();
    g.fillStyle = '#fffdf7';
    g.beginPath(); g.roundRect(pad, pad, body, body, r); g.fill();
    g.lineWidth = P * 0.02; g.strokeStyle = 'rgba(38, 34, 31, 0.6)'; g.stroke();
    const inner = body * 0.72;
    if (a.image) {
      const img = new Image();
      img.src = new URL(a.image, import.meta.url).href;
      try {
        await img.decode();
        const k = inner / Math.max(img.naturalWidth, img.naturalHeight);
        g.drawImage(img, (P - img.naturalWidth * k) / 2, (P - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      } catch (e) { console.warn('[pcb-hero] logo failed to load', a.image); }
    } else if (a.logo) {
      // marks in the project's colour; knock-outs let the sticker show through
      const m = new OffscreenCanvas(P, P);
      drawLogo(m.getContext('2d'), a.logo, P / 2, P / 2, inner, { ink: a.accent || '#26221f', clear: null });
      g.drawImage(m, 0, 0);
    }
    return c;
  }));

  // --- buffers
  const mkBuf = (arr, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, usage);
    return b;
  };
  // a vertex array over one or more buffers: { buf, stride, instanced, attrs }, each attribute
  // [location, components, offset, type (float), 'int' or 'norm' (as it is)]
  const mkVao = (...streams) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const { buf, stride, instanced, attrs } of streams) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (const [loc, size, offset, type = gl.FLOAT, mode] of attrs) {
        gl.enableVertexAttribArray(loc);
        if (mode === 'int') gl.vertexAttribIPointer(loc, size, type, stride, offset);
        else gl.vertexAttribPointer(loc, size, type, mode === 'norm', stride, offset);
        if (instanced) gl.vertexAttribDivisor(loc, 1);
      }
    }
    gl.bindVertexArray(null);
    return vao;
  };
  const vec4s = (n, first = 0) => [...Array(n)].map((_, i) => [first + i, 4, i * 16]);
  const mkUniforms = (bytes) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, b);
    gl.bufferData(gl.UNIFORM_BUFFER, bytes, gl.DYNAMIC_DRAW);
    return b;
  };
  const writeUniforms = (b, data) => { gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data); };
  const slabVerts = buildSlab(data.board);
  const slabBuf = mkBuf(slabVerts);
  const cubeVerts = buildCube();
  const cubeBuf = mkBuf(cubeVerts);
  const { data: partData, dyn: partDyn, ranges: partRanges } = buildParts(data);
  const partBuf = mkBuf(partData, gl.DYNAMIC_DRAW);
  // a demo part's instance, changed in place: its height above the plate, colour and glow
  const setPart = (i, { x, y, z, sy, rgb, lit } = {}) => {
    if (i === undefined) return;
    const o = i * 16;
    if (x !== undefined) partData[o] = x;
    if (z !== undefined) partData[o + 2] = z;
    if (y !== undefined) partData[o + 1] = y;
    if (sy !== undefined) partData[o + 5] = sy;
    if (rgb) partData.set(rgb, o + 8);
    if (lit !== undefined) partData[o + 15] = lit;
    gl.bindBuffer(gl.ARRAY_BUFFER, partBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, partData, o, 16);
  };
  const pulseData = buildPulses(data, layerDefs);
  const pulseBuf = mkBuf(pulseData);
  const hx = data.board.w / 2, hz = data.board.h / 2;
  // mounting holes carry the exploded-view guide lines
  const holeData = new Float32Array(data.holes.filter(([, , d]) => d >= 2).flatMap(([x, y, d, w]) => [x - hx, y - hz, d, w]));
  const holeBuf = mkBuf(holeData);
  const sceneUBO = mkUniforms(272);

  // the hero board is node 0; shadow nodes follow, one slot each in the same buffer, as far
  // apart as uniform buffer ranges have to start
  const UBO_ALIGN = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT) || 1;
  const NODE_STRIDE = Math.ceil(256 / UBO_ALIGN) * UBO_ALIGN;
  const shadowNodes = cfg.nodes.slice(0, Math.max(0, extras.cluster?.nodes ?? cfg.nodes.length));
  const nodeCount = 1 + shadowNodes.length;
  const nodeUBO = mkUniforms(NODE_STRIDE * nodeCount);
  const MAX_PAINT = 4096;
  const PAINT_FLOATS = 24;
  const paintData = new Float32Array(MAX_PAINT * PAINT_FLOATS);
  const paintBuf = mkBuf(paintData.byteLength, gl.DYNAMIC_DRAW);

  // --- programs and vertex arrays
  // opaque surfaces write colour and the g-buffer; marks painted on top only blend colour
  let P;
  try {
    P = {
      slab: glProgram(gl, SLAB_GLSL), box: glProgram(gl, BOX_GLSL), mesh: glProgram(gl, MESH_GLSL),
      pulse: glProgram(gl, PULSE_GLSL), guide: glProgram(gl, GUIDE_GLSL),
      paint: glProgram(gl, PAINT_GLSL), paintHidden: glProgram(gl, PAINT_GLSL, { defines: '#define HIDDEN\n' }),
      comp: glProgram(gl, COMPOSITE_GLSL, { scene: false }),
    };
  } catch (e) {
    return fail(e.message);
  }
  // texture units: 0 and 1 the plates' colour and material, 2 and 3 the scene and its g-buffer
  const setSamplers = (prog, names) => {
    gl.useProgram(prog);
    for (const [name, unit] of Object.entries(names)) gl.uniform1i(gl.getUniformLocation(prog, name), unit);
  };
  setSamplers(P.slab, { albedoTex: 0, matTex: 1 });
  setSamplers(P.comp, { sceneTex: 2, gTex: 3 });
  const compP = gl.getUniformLocation(P.comp, 'P');

  const slabVao = mkVao({ buf: slabBuf, stride: 36, attrs: [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]] });
  const boxVao = (instances) => mkVao(
    { buf: cubeBuf, stride: 24, attrs: [[0, 3, 0], [1, 3, 12]] },
    { buf: instances, stride: 64, instanced: true, attrs: vec4s(4, 2) },
  );
  const partVao = boxVao(partBuf);
  // --- the modelled parts (parts.bin): loaded after the first frames; boxes stand in until then,
  // and for good for the boards in the distance and for any part without a model
  const PART_STRIDE = NODE_STRIDE;
  let mesh = null;
  async function loadMesh(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const headLen = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen)));
    const vOff = 4 + headLen, vBytes = head.vertices * head.stride, iBytes = head.indices * 4;
    const vbuf = mkBuf(new Uint8Array(buf, vOff, vBytes));
    const vao = mkVao({ buf: vbuf, stride: head.stride, attrs: [[0, 4, 0, gl.SHORT, 'int'], [1, 4, 8, gl.BYTE, 'norm'], [2, 4, 12, gl.UNSIGNED_BYTE, 'norm']] });
    // the index buffer belongs to the vertex array
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, vOff + vBytes, iBytes), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    // which model is which board part: the model whose footprint holds the part's centre
    // (the smallest, where several do)
    const modelOf = new Map();
    for (const p of data.parts) {
      let best = null, area = Infinity;
      for (const m of head.parts) {
        const [x0, y0, , x1, y1] = m.box;
        const a = (x1 - x0) * (y1 - y0);
        if (p.x >= x0 - 0.05 && p.x <= x1 + 0.05 && p.y >= y0 - 0.05 && p.y <= y1 + 0.05 && a < area) { best = m; area = a; }
      }
      if (best) modelOf.set(p.ref, best);
    }
    // the demo's parts are drawn on their own; everything else in runs between them
    const dynParts = [...demoButtons, ...demoLeds].filter((d) => d.part && modelOf.has(d.part.ref))
      .map((d, i) => ({ d, model: modelOf.get(d.part.ref), slot: i + 1 }));
    const cuts = dynParts.map((q) => q.model).sort((a, b) => a.first - b.first);
    const runs = [];
    let at = 0;
    for (const m of cuts) { if (m.first > at) runs.push([at, m.first - at]); at = m.first + m.count; }
    if (head.indices > at) runs.push([at, head.indices - at]);
    const ubo = mkUniforms(PART_STRIDE * (dynParts.length + 1));
    // boxes stay only for the parts that have no model
    const rest = [];
    for (const p of data.parts) if (!modelOf.has(p.ref)) { const [a, b] = partRanges[p.ref]; rest.push(...partData.subarray(a * 16, b * 16)); }
    const restData = new Float32Array(rest);
    mesh = { vao, runs, dynParts, ubo, uniform: new Float32Array((PART_STRIDE / 4) * (dynParts.length + 1)), restVao: boxVao(mkBuf(restData)), restCount: restData.length / 16, modelOf };
    state.dirty++;
  }
  // what a demo part shows: its top (cap, knob, lens) moved, tinted or lit
  const partLook = {};
  const lookOf = (name) => (partLook[name] ||= { move: [0, 0, 0], tint: [0, 0, 0], mix: 0, lit: 0 });
  function writeMeshParts() {
    const u = mesh.uniform, n = PART_STRIDE / 4;
    u.set([0, 0, 0, 0, 0, 0, 0, 0, hx, hz, 1e6, 0], 0);
    for (const q of mesh.dynParts) {
      const L = lookOf(q.d.name), top = q.model.box[5];
      // above this height is the part's top: an LED's body, a button's cap, a switch's knob
      const from = q.d.part.kind === 'led' ? 0.12 : q.d.part.kind === 'slide' ? top * SLIDE.knobFrom : top - BUTTON_CAP.depth;
      u.set([...L.move, 0, ...L.tint, L.mix, hx, hz, from, L.lit], q.slot * n);
    }
    writeUniforms(mesh.ubo, u);
  }

  const pulseVao = mkVao({ buf: pulseBuf, stride: 32, instanced: true, attrs: vec4s(2) });
  const guideVao = mkVao({ buf: holeBuf, stride: 16, instanced: true, attrs: vec4s(1) });
  const paintVao = mkVao({ buf: paintBuf, stride: PAINT_FLOATS * 4, instanced: true, attrs: vec4s(6) });
  const noVao = gl.createVertexArray(); // the ink pass draws one triangle from its vertex ids

  // --- size-dependent targets: the scene's colour and g-buffer (half float), multisampled as
  // far as this GPU takes them, and a texture each that they are resolved to for the ink pass
  const RT = gl.RGBA16F;
  const SAMPLES = Math.max(0, ...[...(gl.getInternalformatParameter(gl.RENDERBUFFER, RT, gl.SAMPLES) || [])].filter((s) => s <= 4));
  let T = null;
  function makeTargets(w, hgt) {
    T?.destroy();
    const made = { fb: [], rb: [], tex: [] };
    const fb = () => { const f = gl.createFramebuffer(); made.fb.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f); return f; };
    const rb = (format, attachment) => {
      const r = gl.createRenderbuffer();
      made.rb.push(r);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, format, w, hgt);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, r);
    };
    const resolved = () => {
      const t = gl.createTexture();
      made.tex.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, RT, w, hgt);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const f = fb();
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return [t, f];
    };
    const scene = fb();
    rb(RT, gl.COLOR_ATTACHMENT0);
    rb(RT, gl.COLOR_ATTACHMENT1);
    rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
    const [color, colorFb] = resolved();
    const [g, gFb] = resolved();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const t = { w, h: hgt, scene, color, colorFb, g, gFb };
    t.destroy = () => {
      made.fb.forEach((f) => gl.deleteFramebuffer(f));
      made.rb.forEach((r) => gl.deleteRenderbuffer(r));
      made.tex.forEach((x) => gl.deleteTexture(x));
    };
    if (!ok) { t.destroy(); throw new Error('This GPU cannot draw the scene\'s targets.'); }
    return t;
  }

  // --- interaction state
  const N = layerDefs.length;
  const state = {
    hover: false, pointerFocus: -1, labelFocus: -1, candidate: -1, candidateSince: 0, hot: null, hotTag: null,
    y: [...Array(N)].map((_, i) => i * (cfg.slab + cfg.gapIdle)),
    focusW: new Array(N).fill(0), dim: new Array(N).fill(1), explode: 0,
    viewProj: null, invViewProj: null, cssW: 1, cssH: 1,
    // the live demo: collapse closes the gaps between the plates, flip turns the camera top
    // down, deco is how much of the explanatory drawing still shows
    demoOn: false, demoAt: 0, collapse: 0, flip: 0, c0: 0, f0: 0, deco: 1, shake: 0, dirty: 0,
    yFree: [...Array(N)].map((_, i) => i * (cfg.slab + cfg.gapIdle)), leds: {}, tryHot: false,
  };
  // reduced motion: time stops and transitions are instant
  // and frames are only drawn when something changes
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motionQuery.matches;
  motionQuery.addEventListener('change', (e) => { reduceMotion = e.matches; root.classList.toggle('is-still', reduceMotion); });
  root.classList.toggle('is-still', reduceMotion);
  const hotItem = () => state.hotTag || state.hot;
  const focusTarget = () => (state.labelFocus >= 0 ? state.labelFocus : hotItem() ? hotItem().layer : state.pointerFocus);
  // The top plate stays where it is and the stack opens downward from it, so the board's
  // buttons and the "Try Me" sign hold still under a pointer on its way to them.
  const restY = (N - 1) * (cfg.slab + cfg.gapIdle);
  const targetY = (i, focus, open) => restY - (N - 1 - i) * (cfg.slab + (open ? cfg.gapOpen : cfg.gapIdle)) - (focus >= 0 && i <= focus && focus < N - 1 ? cfg.lift : 0);

  function pick(clientX, clientY) {
    if (!state.invViewProj) return -1;
    const r = canvas.getBoundingClientRect();
    const nx = ((clientX - r.left) / r.width) * 2 - 1;
    const ny = 1 - ((clientY - r.top) / r.height) * 2;
    const o = xform(state.invViewProj, [nx, ny, 0]);
    const f = xform(state.invViewProj, [nx, ny, 1]);
    const d = v3.sub(f, o);
    const hits = (Y) => {
      // the top face, and the plate's edge band so thin plates are still easy to hit
      for (const yy of [Y, Y - cfg.slab]) {
        const t = (yy - o[1]) / d[1];
        const x = o[0] + d[0] * t, z = o[2] + d[2] * t;
        if (Math.abs(x) <= hx && Math.abs(z) <= hz) return true;
      }
      return false;
    };
    // Focusing a plate moves it and the ones below it. Were every plate tested where it is, a
    // pointer lying still could be over one plate before the move and another after it, and the
    // two would take turns. So the plate in focus is tested where it has dropped to, all of what
    // shows of it, and the rest where they sit with the stack open and nothing in focus: a
    // change of focus then lands on a plate that the next test finds again.
    const held = state.pointerFocus;
    for (let i = N - 1; i >= 0; i--) {
      if (i === held && hits(targetY(i, i, true))) return i;
      if (hits(targetY(i, -1, true))) return i;
    }
    return -1;
  }

  root.addEventListener('pointerenter', () => { state.hover = true; });
  root.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return; // touch keeps its tapped focus
    state.hover = false; state.candidate = -1; state.pointerFocus = -1; state.hot = null;
  });
  function hitItem(clientX, clientY) {
    const r = root.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    let best = null, bd = Infinity;
    for (const it of items) {
      if (!it.live) continue;
      const d = Math.hypot(x - it.sx, y - it.sy);
      if (d < it.r && d < bd) { bd = d; best = it; }
    }
    return best;
  }
  // a click on one of the demo's buttons starts the demo, as the sign does
  const nearDemoButton = (e) => {
    if (!demo || state.demoOn) return false;
    const r = root.getBoundingClientRect();
    return demoButtons.some((b) => b.screen && Math.hypot(e.clientX - r.left - b.screen[0], e.clientY - r.top - b.screen[1]) < b.screen[2]);
  };
  canvas.addEventListener('click', (e) => { if (nearDemoButton(e)) api.onTry?.(); });
  canvas.addEventListener('pointermove', (e) => {
    if (state.demoOn) return;
    state.tryHot = nearDemoButton(e);
    canvas.style.cursor = state.tryHot ? 'pointer' : '';
    state.hot = hitItem(e.clientX, e.clientY);
    const c = state.hot ? state.hot.layer : pick(e.clientX, e.clientY);
    if (c !== state.candidate) { state.candidate = c; state.candidateSince = performance.now(); }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || state.demoOn) return;
    state.hover = true;
    const hit = hitItem(e.clientX, e.clientY);
    state.hot = hit && hit !== state.hot ? hit : null;
    const c = state.hot ? state.hot.layer : pick(e.clientX, e.clientY);
    state.pointerFocus = state.hot ? c : c === state.pointerFocus ? -1 : c;
    state.candidate = state.pointerFocus; state.candidateSince = -1e9;
  });
  labels.forEach((el, i) => {
    el.addEventListener('pointerenter', () => { state.labelFocus = i; });
    el.addEventListener('pointerleave', () => { state.labelFocus = -1; });
    el.addEventListener('focus', () => { state.hover = true; state.labelFocus = i; });
    el.addEventListener('blur', () => { state.labelFocus = -1; state.hover = root.matches(':hover'); });
  });

  // --- resize
  let dpr = 1;
  const ro = new ResizeObserver(() => resize());
  ro.observe(root);
  function resize() {
    const r = root.getBoundingClientRect();
    state.cssW = Math.max(1, r.width); state.cssH = Math.max(1, r.height);
    // Two samples each way for every css pixel, also on a 1x screen: the ink lines are found
    // pixel by pixel after the scene is drawn, so multisampling does not soften them, and the
    // browser averages the larger canvas down. Very large heroes get fewer, to bound the memory.
    const device = Math.min(devicePixelRatio || 1, 2);
    dpr = Math.max(device, Math.min(2, Math.sqrt(cfg.maxPixels / (state.cssW * state.cssH))));
    const w = Math.max(1, Math.round(state.cssW * dpr)), hh = Math.max(1, Math.round(state.cssH * dpr));
    if (canvas.width !== w || canvas.height !== hh || !T) {
      canvas.width = w; canvas.height = hh;
      ink.width = w; ink.height = hh;
      T = makeTargets(w, hh);
    }
  }
  resize();

  // --- camera
  function camera() {
    const W = state.cssW, H = state.cssH;
    const narrow = W < 720;
    const labelCol = narrow ? Math.min(W * 0.36, 200) : Math.min(cfg.labelColumn, W * 0.4);
    const aspect = W / H;
    // the live demo turns the camera to look straight down at the board (f: 0 hero, 1 demo)
    const f = state.flip, mix = (a, b) => a + (b - a) * f;
    const az = (mix(cfg.azimuth, 0) * Math.PI) / 180, el = (mix(cfg.elevation, 89.95) * Math.PI) / 180;
    const fov = (cfg.fov * Math.PI) / 180;
    const stackH = (N - 1) * (cfg.slab + cfg.gapOpen) + cfg.lift;
    const target = [0, mix(restY - stackH * 0.58, (N - 1) * cfg.slab) + state.shake, 0];
    // rough projected extents of the exploded stack
    // (for the hero's own angle; the demo's top-down distance is worked out below)
    const az0 = (cfg.azimuth * Math.PI) / 180, el0 = (cfg.elevation * Math.PI) / 180;
    const span = data.board.w * Math.abs(Math.cos(az0)) + data.board.h * Math.abs(Math.sin(az0));
    const depth = data.board.w * Math.abs(Math.sin(az0)) + data.board.h * Math.abs(Math.cos(az0));
    const diag = span + 4;
    const vExt = depth * Math.sin(el0) + stackH * Math.cos(el0) + 6;
    const tanV = Math.tan(fov / 2);
    const availAspect = (W - labelCol) / H;
    const distHero = Math.max((vExt / 2) / tanV, (diag / 2) / (tanV * availAspect)) * (narrow ? 1.18 : 1.04);
    // top down, the board fills what the demo's panel leaves free, above the credit line
    const inset = Math.min(Math.max(0, api.demoInset || 0), W * 0.7), foot = 40;
    const edge = narrow ? 3 : 5;
    const distDemo = Math.max(((hz + edge) / tanV) * (H / (H - foot)), ((hx + edge) / (tanV * aspect)) * (W / (W - inset)));
    const dist = mix(distHero, distDemo);
    root.classList.toggle('is-narrow', narrow);
    const eye = [target[0] + Math.sin(az) * Math.cos(el) * dist, target[1] + Math.sin(el) * dist, target[2] + Math.cos(az) * Math.cos(el) * dist];
    const shift = mix(-labelCol / W, inset / W);
    const proj = perspective(fov, aspect, dist * 0.5, dist * 6, shift, mix(0, foot / H));
    const view = lookAt(eye, target, [0, 1, 0]);
    state.viewProj = mul(proj, view);
    state.invViewProj = invert(state.viewProj);
    state.eye = eye;
    state.camRight = [view[0], view[4], view[8]];
    state.camUp = [view[1], view[5], view[9]];
    state.labelCol = labelCol;
    state.dist = dist;
    const key = `${W}x${H}`;
    // the far boards and the backdrop are placed for the hero's camera
    if (f === 0 && key !== state.nodesFor) { state.nodesFor = key; placeNodes(dist); placeBackdrop(target); }
  }

  // the backdrop is centred where the board sits (the camera target, which stays put while the
  // plates open) and gets the largest box around that point that still fits inside the hero
  function placeBackdrop(target) {
    if (!backdrop) return;
    const W = state.cssW, H = state.cssH;
    const [cx, cy] = project(target);
    const hw = Math.max(0, Math.min(cx, W - cx)) * 0.94, hh = Math.max(0, Math.min(cy, H - cy)) * 0.94;
    Object.assign(backdrop.style, { left: `${cx - hw}px`, top: `${cy - hh}px`, width: `${hw * 2}px`, height: `${hh * 2}px` });
  }

  // the hero board is node 0; shadow nodes are placed along the view rays through their
  // configured spots, so they stay in frame whatever the hero's aspect ratio
  const nodes = [{ x: 0, y: 0, z: 0, yaw: 0, look: [1, 1, 0, 0], t0: 0 }].concat(shadowNodes.map((n, i) => ({
    spec: n, x: 0, y: 0, z: 0, yaw: ((n.yaw || 0) * Math.PI) / 180, look: [1, cfg.shadowAlpha, 0, cfg.shadowFade], t0: 0.37 + i * 0.61,
  })));
  const haze = hexLinear(cfg.paper);
  function placeNodes(dist) {
    const narrow = state.cssW < 720;
    nodes.forEach((n, i) => {
      if (!n.spec) return;
      const spec = (narrow && cfg.nodesNarrow?.[i - 1]) || n.spec;
      n.yaw = ((spec.yaw || 0) * Math.PI) / 180;
      n.look = [1, narrow ? cfg.shadowNarrow.alpha : cfg.shadowAlpha, 0, narrow ? cfg.shadowNarrow.fade : cfg.shadowFade];
      place(n, spec);
    });
    writeNodes();
  }
  function place(n, spec) {
    {
      const nx = spec.x * 2 - 1, ny = 1 - spec.y * 2;
      const dir = v3.norm(v3.sub(xform(state.invViewProj, [nx, ny, 1]), xform(state.invViewProj, [nx, ny, 0])));
      const p = add(state.eye, dir, spec.depth * state.dist);
      n.x = p[0]; n.y = p[1] - 1.5 * (cfg.slab + cfg.gapIdle); n.z = p[2];
    }
  }
  // the boards in the distance fade away with the rest of the drawing when the demo starts
  function writeNodes() {
    const buf = new Float32Array((NODE_STRIDE / 4) * nodeCount);
    nodes.forEach((n, i) => {
      const look = i ? [n.look[0], n.look[1] * state.deco, n.look[2], n.look[3]] : n.look;
      buf.set([n.x, n.y, n.z, n.yaw, ...look, ...haze, n.t0], i * (NODE_STRIDE / 4));
    });
    writeUniforms(nodeUBO, buf);
    state.nodesDeco = state.deco;
  }
  const nodeToWorld = (n, x, y, z) => {
    const c = Math.cos(n.yaw), s = Math.sin(n.yaw);
    return [x * c + z * s + n.x, y + n.y, -x * s + z * c + n.z];
  };
  // where a link leaves node n toward a world point: on the plate edge that faces it, slid
  // along that edge toward the target but kept clear of the corners. Returns point + normal.
  function edgeAnchor(n, toward, y) {
    const dx = toward[0] - n.x, dz = toward[2] - n.z;
    const c = Math.cos(n.yaw), s = Math.sin(n.yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c; // inverse yaw
    const ex = hx - 0.3, ez = hz - 0.3;
    let px, pz, nx, nz;
    if (Math.abs(lx) * ez >= Math.abs(lz) * ex) {
      nx = Math.sign(lx); nz = 0; px = nx * ex;
      pz = Math.max(-ez * 0.55, Math.min(ez * 0.55, (lz / Math.abs(lx)) * ex * 0.6));
    } else {
      nz = Math.sign(lz); nx = 0; pz = nz * ez;
      px = Math.max(-ex * 0.55, Math.min(ex * 0.55, (lx / Math.abs(lz)) * ez * 0.6));
    }
    return { p: nodeToWorld(n, px, y, pz), n: [nx * c + nz * s, 0, -nx * s + nz * c] };
  }

  // --- where the annotations attach: apps, slots, the uplink and the cluster links
  const partTop = (p) => ({ usbc: USBC_HEIGHT, button: 1.5, ind: 1.0, xtal: 0.7, socket: 8.5, slide: SLIDE.body + 1.7, module: 2.3, fpc: 1.9, jst: p.vertical ? 4.2 : p.pins <= 2 ? 4.8 : 2.9 })[p.kind] ?? (p.kind === 'ic' ? (p.w >= 10 ? 1.5 : p.w >= 6 ? 0.9 : 1.0) : 0.6);
  const anchorOf = (spec) => {
    const p = spec.part && data.parts.find((q) => q.ref === spec.part);
    if (p) {
      const swap = Math.abs(Math.sin((p.rot * Math.PI) / 180)) > 0.5;
      return { x: p.x - hx, z: p.y - hz, w: swap ? p.h : p.w, d: swap ? p.w : p.h, top: partTop(p) };
    }
    const [x, y] = spec.at || [hx, hz];
    const [w, d] = spec.size || [6, 6];
    return { x: x - hx, z: y - hz, w, d, top: 0 };
  };
  // marks are drawn in the brand and layer colours taken a little toward the ink, to read on the board
  const inkLin = hexLinear(INK_HEX);
  const inkOf = (hex, k = 0.22) => hexLinear(hex).map((c, i) => c + (inkLin[i] - c) * k);
  // the demo's parts: where they are, and the state they show
  const demoPart = (name) => data.parts.find((p) => p.demo === name);
  const demoButtons = (demo?.buttons || []).map((b, i) => ({ ...b, part: demoPart(b.name), el: buttonEls[i], screen: null }));
  const demoLeds = (demo?.leds || []).map((l) => ({ ...l, part: demoPart(l.name), on: false, glow: 0 })).filter((l) => l.part);
  const demoSensor = demo?.sensor && { ...demo.sensor, part: demoPart(demo.sensor.name) };
  const lens = hexLinear(LED_LENS);
  function showLed(l) {
    // in the hero an LED is a plain lens; in the demo it is dark until lit
    const rgb = hexLinear(l.color);
    const off = lens.map((c, k) => c * 0.16 + rgb[k] * 0.1);
    const lit = state.demoOn && l.on;
    Object.assign(lookOf(l.name), { tint: lit ? rgb : [0.03, 0.03, 0.03], mix: lit ? 1 : state.demoOn ? 0.55 : 0, lit: lit ? 1 : 0 });
    setPart(partDyn[l.name], { rgb: lit ? rgb.map((c) => Math.min(1, c * 1.15 + 0.06)) : state.demoOn ? off : lens, lit: lit ? 1 : 0 });
  }
  pressButton = (name, down) => {
    const b = demoButtons.find((q) => q.name === name);
    if (b?.part?.kind === 'slide') {
      // the knob slides along the switch (its long side, the part's local y)
      const a = (b.part.rot * Math.PI) / 180, o = down ? SLIDE.on : SLIDE.off;
      setPart(partDyn[name], { x: b.part.x + o * Math.sin(a) - hx, z: b.part.y + o * Math.cos(a) - hz });
      lookOf(name).move = down ? [SLIDE.travel * Math.sin(a), 0, SLIDE.travel * Math.cos(a)] : [0, 0, 0];
    } else {
      Object.assign(lookOf(name), { move: [0, down ? -BUTTON_CAP.travel : 0, 0], tint: hexLinear(down ? BUTTON_CAP.down : BUTTON_CAP.color), mix: 1 });
      setPart(partDyn[name], { sy: down ? BUTTON_CAP.pressed : BUTTON_CAP.up, rgb: hexLinear(down ? BUTTON_CAP.down : BUTTON_CAP.color) });
    }
    b?.el.classList.toggle('is-down', down);
    state.dirty++;
  };
  // the demo's push buttons have yellow caps from the start, to be found
  for (const b of demoButtons) if (b.part?.kind === 'button') Object.assign(lookOf(b.name), { tint: hexLinear(BUTTON_CAP.color), mix: 1 });
  const tryTarget = demoButtons.find((b) => b.name === demo?.try) || demoButtons[0];

  const apps = extras.apps.map((a, i) => ({
    ...a, anchor: anchorOf(a), rgb: hexLinear(a.accent || appAccent), ink: inkOf(a.accent || appAccent, 0.12),
    tilt: (((i * 0.618) % 1) - 0.5) * 0.24,
  }));
  const uplink = extras.uplink && {
    ...extras.uplink, anchor: anchorOf(extras.uplink),
    up: inkOf(extras.uplink.accent || appAccent, 0.3), down: inkOf(extras.uplink.down || '#3aa86b', 0.3),
  };
  // marks on the middle layers are black marker and crayon; the bottom layer gets a white paint pen
  const isOuter = (i) => LAYER_SOURCES[i]?.kind === 'outer';
  const layerInk = layerDefs.map((L, i) => (isOuter(i) ? hexLinear(PAINT_PEN) : inkLin));
  const highlight = hexLinear(cfg.highlighter);
  const runtimeInk = inkLin;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const hotW = items.map(() => 0);
  const vis = { apps: 0, uplink: 0, links: 0, nodes: 0 };
  // world anchors for the callouts and the 2D ink layer
  const geo = { stickers: [], stickerScreen: [], beam: null, cloud: null, links: [], slots: [] };
  const slots = (extras.slots || []).map((sl) => ({ ...sl, layer: slotLayer(sl), anchor: anchorOf(sl), w: 0 }));
  function cubic(p0, p1, p2, p3, segs) {
    const out = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, u = 1 - t;
      out.push([0, 1, 2].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]));
    }
    return out;
  }
  const along = (pts, u) => {
    const x = Math.min(Math.max(u, 0), 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x));
    return add(pts[i], v3.sub(pts[i + 1], pts[i]), x - i);
  };

  // --- paint: hand-drawn marks, rebuilt every frame; their wobble is re-drawn cfg.boil times a second
  let paintN = 0;
  function paintQuad(c0, c1, c2, c3, mode, alpha, d0, d1, rgb, seed, ext) {
    if (paintN >= MAX_PAINT) return;
    const o = paintN++ * PAINT_FLOATS;
    paintData.set(c0, o); paintData[o + 3] = mode;
    paintData.set(c1, o + 4); paintData[o + 7] = alpha;
    paintData.set(c2, o + 8); paintData[o + 11] = d0;
    paintData.set(c3, o + 12); paintData[o + 15] = d1;
    paintData.set(rgb, o + 16); paintData[o + 19] = seed;
    paintData.set(ext, o + 20);
  }
  // a stroke through world points: `flat` strokes lie on a plate, the rest turn to the camera;
  // `even` keeps the width the same on screen however far away it runs; `xray` strokes show
  // dashed where something hides them
  function stroke(pts, rgb, { w = 0.42, mode = PAINT.marker, alpha = 1, flat = false, even = false, xray = false, seed = 0, layer = TOP } = {}) {
    alpha *= state.deco;
    if (alpha <= 0.004 || pts.length < 2) return;
    const n = pts.length;
    const ds = [0];
    for (let i = 1; i < n; i++) ds.push(ds[i - 1] + Math.hypot(...v3.sub(pts[i], pts[i - 1])));
    const sides = pts.map((p, i) => {
      const d = v3.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]);
      const sd = flat ? [-d[2], 0, d[0]] : v3.cross(d, v3.sub(state.eye, p));
      const k = even ? Math.hypot(...v3.sub(p, state.eye)) / state.dist : 1;
      const l = (Math.hypot(...sd) || 1) / (w * k / 2);
      return [sd[0] / l, sd[1] / l, sd[2] / l];
    });
    for (let i = 0; i < n - 1; i++) {
      paintQuad(add(pts[i], sides[i], -1), add(pts[i + 1], sides[i + 1], -1), add(pts[i + 1], sides[i + 1]), add(pts[i], sides[i]),
        mode, alpha, ds[i], ds[i + 1], rgb, seed, [w, ds[n - 1], xray ? 1 : 0, clocks[layer]]);
    }
  }
  function dot(p, r, rgb, alpha, seed, layer) {
    alpha *= state.deco;
    if (alpha <= 0.004) return;
    const R = state.camRight, U = state.camUp;
    paintQuad(add(add(p, R, -r), U, -r), add(add(p, R, r), U, -r), add(add(p, R, r), U, r), add(add(p, R, -r), U, r),
      PAINT.dot, alpha, 0, 0, rgb, seed, [r * 2, r * 2, 0, clocks[layer]]);
  }
  // seeded randomness: the same marks for one boil frame of their layer, fresh ones on the next
  const rand = (key, layer = TOP) => {
    let t = (key * 7919 + Math.floor(clocks[layer] * cfg.boil) * 104729) | 0;
    return () => {
      t = (t + 0x6d2b79f5) | 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  };
  // a quick loop around something on a plate; it runs on past where it started, as quick circles do
  function loop(cx, y, cz, rx, rz, rnd, turns = 1.12) {
    const a0 = rnd() * Math.PI * 2, p1 = rnd() * 6.3, p2 = rnd() * 6.3, tilt = (rnd() - 0.5) * 0.35;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const t = i / 44, a = a0 + t * turns * Math.PI * 2;
      const k = 1 + 0.045 * Math.sin(2 * a + p1) + 0.03 * Math.sin(3 * a + p2) + 0.08 * (t - 0.5);
      const x = Math.cos(a) * rx * k, z = Math.sin(a) * rz * k;
      pts.push([cx + x * ct - z * st, y, cz + x * st + z * ct]);
    }
    return pts;
  }
  // a sketched box on a plate: four strokes that each run a little past the corners
  function box(cx, y, cz, w, d, rnd) {
    const j = () => (rnd() - 0.5) * 0.35;
    const c = [[cx - w / 2 + j(), cz - d / 2 + j()], [cx + w / 2 + j(), cz - d / 2 + j()], [cx + w / 2 + j(), cz + d / 2 + j()], [cx - w / 2 + j(), cz + d / 2 + j()]];
    return c.map(([ax, az], i) => {
      const [bx, bz] = c[(i + 1) % 4];
      const L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L;
      const o0 = 0.3 + rnd() * 0.8, o1 = 0.3 + rnd() * 0.8, bow = (rnd() - 0.5) * 0.3;
      return [...Array(7)].map((_, k) => {
        const t = k / 6, s = -o0 + t * (L + o0 + o1), b = Math.sin(t * Math.PI) * bow;
        return [ax + ux * s - uz * b, y, az + uz * s + ux * b];
      });
    });
  }
  // a hand's tremor along a path (world mm), strongest mid-stroke
  function shake(pts, amp, rnd) {
    const p1 = rnd() * 6.3, p2 = rnd() * 6.3, p3 = rnd() * 6.3, f = 2 + rnd() * 2, n = pts.length - 1 || 1;
    return pts.map((p, i) => {
      const t = i / n, e = Math.sin(t * Math.PI) * amp;
      return [p[0] + Math.sin(t * f * 6.3 + p1) * e, p[1] + Math.sin(t * f * 5.1 + p2) * e, p[2] + Math.sin(t * f * 4.3 + p3) * e];
    });
  }
  function buildPaint(focus, k) {
    paintN = 0;
    const hot = hotItem();
    items.forEach((it, j) => { hotW[j] += ((hot === it ? 1 : 0) - hotW[j]) * k; });
    const ease = (key, target) => { vis[key] += (target - vis[key]) * k; return vis[key]; };
    const appI = ease('apps', focus === TOP ? 1 : focus < 0 ? 0.8 : 0.12);
    ease('uplink', focus === TOP ? 1 : focus < 0 ? 0.9 : 0.25);
    const linkI = ease('links', focus === RUNTIME ? 1 : focus < 0 ? 0.16 : 0.06);
    ease('nodes', focus === RUNTIME ? 1 : 0); // the boards in the distance get an outline
    const R = state.camRight, U = state.camUp;
    const topY = state.y[TOP];
    const tTop = clocks[TOP], tRun = clocks[RUNTIME];

    // a couple of highlighter swipes through a footprint on a plate
    const swipe = (cx, y, cz, w, d, alpha, rnd, layer, seed) => {
      const long = w >= d, L = (long ? w : d) - 0.6, wd = long ? d : w;
      for (let q = 0; q < 2; q++) {
        const off = (q - 0.5) * wd * 0.42, wob = (rnd() - 0.5) * 0.5;
        const ends = long
          ? [[cx - L / 2, y, cz + off], [cx + L / 2, y, cz + off + wob]]
          : [[cx + off, y, cz - L / 2], [cx + off + wob, y, cz + L / 2]];
        stroke(ends, highlight, { w: wd * 0.5, mode: PAINT.highlighter, flat: true, alpha, seed, layer });
      }
    };

    // technology slots: a sketched box on their layer while it is in focus; hovering one
    // swipes a highlighter through it
    geo.slots = slots.map((sl, j) => {
      sl.w += ((focus === sl.layer ? 1 : 0) - sl.w) * k;
      const A = sl.anchor, hw = hotW[apps.length + j], rnd = rand(100 + j, sl.layer);
      const y = state.y[sl.layer] + 0.04;
      if (hw > 0.02) swipe(A.x, y, A.z, A.w, A.d, sl.w * hw, rnd, sl.layer, j);
      for (const side of box(A.x, y, A.z, A.w, A.d, rnd)) {
        stroke(side, layerInk[sl.layer], { w: 0.4, flat: true, alpha: sl.w, seed: j + 0.3, layer: sl.layer });
      }
      return [A.x, y, A.z];
    });
    // the layer art (Linux, U-Boot, Buildroot) is written on the plate; hovering highlights it
    artItems.forEach((it, j) => {
      const hw = hotW[apps.length + slots.length + j];
      if (hw > 0.02) {
        const s = it.size * 0.8;
        swipe(it.at[0] - hx, state.y[it.layer] + 0.05, it.at[1] - hz, s, s * 0.45, hw, rand(200 + j, it.layer), it.layer, j);
      }
    });

    // projects on the Application layer: a loop round the part, a sticker floating above it and
    // a marker line between them
    apps.forEach((app, i) => {
      const A = app.anchor, hw = hotW[i], rnd = rand(1 + i);
      const yb = topY + 0.05, rx = A.w / 2 + 1.1, rz = A.d / 2 + 1.1;
      stroke(loop(A.x, yb, A.z, rx, rz, rnd), app.ink, { w: 0.62 + hw * 0.2, flat: true, alpha: appI, seed: i });
      if (hw > 0.02) stroke(loop(A.x, yb, A.z, rx * 1.15, rz * 1.15, rnd, 1.04), app.ink, { w: 0.45, flat: true, alpha: appI * hw, seed: i + 0.5 });
      const C = [A.x, topY + (app.float ?? cfg.stickerHeight) + Math.sin(tTop * 1.1 + i * 2.1) * 0.3, A.z];
      geo.stickers[i] = C;
      const from = [A.x, topY + A.top + 0.3, A.z];
      const to = add(C, U, -cfg.stickerSize * 0.48);
      const mid = add(add(from, v3.sub(to, from), 0.5), R, (rnd() - 0.5) * 1.4);
      stroke(shake(cubic(from, mid, mid, to, 12), 0.1, rnd), app.ink, { w: 0.34, alpha: appI * 0.9, seed: i + 0.2 });
    });

    // NervesHub: the module gets a loop; the cloud and its puffs are drawn in 2D
    if (uplink) {
      const A = uplink.anchor;
      geo.beam = [A.x, topY + A.top + 0.05, A.z];
      stroke(loop(A.x, topY + 0.05, A.z, A.w / 2 + 1, A.d / 2 + 1, rand(300)), uplink.up, { w: 0.42, flat: true, alpha: vis.uplink, seed: 3 });
    }

    // Erlang distribution: black crayon from pads on the runtime plate out to the other boards,
    // rising through the gap under the plate above, with messages going both ways
    geo.links = [];
    const yMid = state.y[RUNTIME] - cfg.slab * 0.5;
    const yTop = state.y[RUNTIME] + 0.04;
    const rise = Math.min(6, Math.max(1, (state.y[TOP] - state.y[RUNTIME] - cfg.slab) * 0.55));
    const across = (p) => p[0] * R[0] + p[2] * R[2];
    const ports = cfg.ports.map(([x, z]) => [x - hx, yTop, z - hz]).sort((a, b) => across(a) - across(b));
    const byScreen = nodes.slice(1).map((n, i) => i + 1).sort((a, b) => across([nodes[a].x, 0, nodes[a].z]) - across([nodes[b].x, 0, nodes[b].z]));
    const run = { layer: RUNTIME };
    byScreen.forEach((ni, kk) => {
      const P = ports[Math.min(kk, ports.length - 1)], rnd = rand(400 + ni, RUNTIME);
      const Bq = edgeAnchor(nodes[ni], [0, 0, 0], yMid);
      const len = Math.hypot(Bq.p[0] - P[0], Bq.p[2] - P[2]);
      const pts = shake(cubic(P, add(P, [0, rise, 0]), add(add(Bq.p, Bq.n, len * 0.3), [0, len * 0.04, 0]), Bq.p, 40), 0.5, rnd);
      geo.links[ni - 1] = pts;
      stroke(pts, runtimeInk, { ...run, w: 0.4 + 0.4 * linkI, mode: PAINT.crayon, alpha: linkI, even: true, xray: true, seed: ni });
      stroke(loop(P[0], yTop, P[2], 1.3, 1.3, rnd), runtimeInk, { ...run, w: 0.4, flat: true, alpha: linkI, seed: ni + 0.4 });
      if (!reduceMotion && focus === RUNTIME) for (const [sp, off, dir] of [[0.16, 0, 1], [0.11, 0.5, -1]]) {
        const t = (tRun * sp + off + ni * 0.21) % 1, u = dir > 0 ? t : 1 - t;
        const p = along(pts, u);
        dot(p, 0.75 * Math.hypot(...v3.sub(p, state.eye)) / state.dist, runtimeInk, linkI * Math.min(1, Math.sin(u * Math.PI) * 3), 20 + ni, RUNTIME);
      }
    });
    for (let a = 1; a < nodes.length; a++)
      for (let b = a + 1; b < nodes.length; b++) {
        const na = nodes[a], nb = nodes[b];
        const A = edgeAnchor(na, [nb.x, nb.y, nb.z], yMid), Bq = edgeAnchor(nb, [na.x, na.y, na.z], yMid);
        const len = Math.hypot(Bq.p[0] - A.p[0], Bq.p[2] - A.p[2]), lift = [0, len * 0.05, 0];
        const pts = cubic(A.p, add(add(A.p, A.n, len * 0.22), lift), add(add(Bq.p, Bq.n, len * 0.22), lift), Bq.p, 32);
        stroke(shake(pts, 0.8, rand(500 + a * 7 + b, RUNTIME)), runtimeInk, { ...run, w: 0.3 + 0.25 * linkI, mode: PAINT.crayon, alpha: linkI * 0.55, even: true, xray: true, seed: a * 3 + b });
      }
    // "Try Me": a sign beside the board and a marker arrow from it to one of the demo's buttons
    geo.try = null;
    if (tryTarget?.part) {
      const q = tryTarget.part, rnd = rand(700), hotK = state.tryHot ? 1 : 0;
      const tip = [q.x - hx, topY + partTop(q) + 0.5, q.y - hz];
      const narrow = state.cssW < 720;
      // the sign floats above the board, the arrow comes down from it onto the button
      const sign = add(add(tip, R, narrow ? -3 : -5), U, narrow ? 13 : 17);
      geo.try = sign;
      const from = add(add(sign, R, 1.5), U, narrow ? -3 : -3.6);
      const bend = add(add(tip, R, 2.5), U, 6);
      const pts = shake(cubic(from, add(from, U, -3), bend, tip, 14), 0.12, rnd);
      // white paint pen over a dark edge, so it reads on the board and on the paper alike
      const pen = hexLinear(PAINT_PEN), wide = 1 + hotK * 0.25;
      const d = v3.norm(v3.sub(tip, pts[pts.length - 3]));
      const side = v3.norm(v3.cross(d, v3.sub(state.eye, tip)));
      // the head: two short strokes back from the tip
      const head = [-1, 1].map((sgn) => [add(add(tip, d, -3.2), side, sgn * 1.9 + (rnd() - 0.5) * 0.3), add(add(tip, d, -1.3), side, sgn * 0.7), tip]);
      for (const [rgb, w] of [[inkLin, 1.75 * wide], [pen, 0.95 * wide]]) {
        stroke(pts, rgb, { w, seed: 7.1 });
        head.forEach((hp, k) => stroke(hp, rgb, { w, seed: 7.3 + k }));
      }
      // a ring round the button it points at
      const ring = loop(q.x - hx, topY + 0.06, q.y - hz, q.w / 2 + 1.1, q.h / 2 + 1.1, rnd);
      stroke(ring, pen, { w: 0.55, flat: true, seed: 7.7 });
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, paintBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, paintData, 0, paintN * PAINT_FLOATS);
  }

  // the sign, the controls over the board's buttons and the sensor's reading follow the board
  function layoutDemo() {
    if (!demo) return;
    const W = state.cssW, H = state.cssH;
    const topY = state.y[TOP];
    if (geo.try) {
      const [x, y] = project(geo.try);
      const w = trySign.offsetWidth, hh = trySign.offsetHeight;
      const left = Math.min(Math.max(4, x - w / 2), W - w - 4), top = Math.min(Math.max(4, y - hh / 2), H - hh - 4);
      trySign.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) rotate(-4deg)`;
    }
    const live = state.demoOn && state.flip > 0.97;
    root.classList.toggle('is-live', live);
    for (const b of demoButtons) {
      if (!b.part) continue;
      const p = [b.part.x - hx, topY + partTop(b.part), b.part.y - hz];
      const [x, y] = project(p);
      const [ex] = project(add(p, state.camRight, b.part.w / 2));
      const r = Math.abs(ex - x);
      b.screen = [x, y, Math.max(r * 1.5, 16)];
      if (live) {
        const s = Math.max(r * 2.2, 30);
        Object.assign(b.el.style, { width: `${s.toFixed(1)}px`, height: `${s.toFixed(1)}px`, transform: `translate(${(x - s / 2).toFixed(1)}px, ${(y - s / 2).toFixed(1)}px)` });
      }
    }
    const store = live && storageEl && data.parts.find((p) => p.ref === demo.storage.part);
    if (store) {
      // under the board's edge below the chip, a tick joining the two
      const [x, y] = project([store.x - hx, topY, hz + 1.2]);
      const w = storageEl.offsetWidth;
      const left = Math.min(Math.max(4, x - w / 2), W - w - 4);
      storageEl.style.transform = `translate(${left.toFixed(1)}px, ${(y + 6).toFixed(1)}px)`;
      storageEl.style.setProperty('--tick', `${(x - left).toFixed(1)}px`);
    }
    if (live && demoSensor?.part) {
      const q = demoSensor.part;
      const [x, y] = project([q.x - hx, topY + 1, q.y - hz + q.h / 2 + 1.2]);
      const w = sensorEl.offsetWidth, hh = sensorEl.offsetHeight;
      const left = Math.min(Math.max(4, x - w * 0.3), W - w - 4), top = Math.max(4, y - hh);
      sensorEl.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    }
  }

  function layoutTags(focus, k) {
    const W = state.cssW, H = state.cssH;
    // mode 'above': centred above the anchor; 'right' / 'left': beside it, vertically centred;
    // 'center': centred on it
    const place = (tag, target, x, y, mode, active = false) => {
      tag.vis += (target - tag.vis) * k;
      const s = tag.el.style;
      s.opacity = tag.vis.toFixed(3);
      s.visibility = tag.vis < 0.01 ? 'hidden' : 'visible';
      tag.el.classList.toggle('is-active', active);
      if (tag.vis < 0.01) return;
      const w = tag.el.offsetWidth, hh = tag.el.offsetHeight;
      let left = mode === 'above' || mode === 'center' ? x - w / 2 : mode === 'left' ? x - w : x;
      let top = mode === 'above' ? y - hh : y - hh / 2;
      left = Math.min(Math.max(6, left), W - w - 6);
      top = Math.min(Math.max(6, top), H - hh - 6);
      s.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    };
    const appVis = focus === TOP ? 1 : focus < 0 ? 0.85 : 0;
    const hot = hotItem();
    // project names sit on top of their stickers; the sticker is what you point at
    appTags.forEach((tag, i) => {
      const C = geo.stickers[i];
      const [x, y] = project(C);
      const [ex] = project(add(C, state.camRight, cfg.stickerSize / 2));
      const size = Math.abs(ex - x) * 2 * (1 + hotW[i] * 0.12);
      geo.stickerScreen[i] = { x, y, size };
      place(tag, appVis, x, y - size * 0.55, 'above', hot === items[i]);
      Object.assign(items[i], { sx: x, sy: y, r: size * 0.65, live: vis.apps > 0.3 });
    });
    slotTags.forEach((tag, j) => {
      const it = items[appTags.length + j];
      const [x, y] = project(geo.slots[j]);
      place(tag, focus === it.layer ? 1 : 0, x, y - 12, 'above', hot === it);
      Object.assign(it, { sx: x, sy: y, r: 26, live: focus === it.layer });
    });
    for (const it of artItems) {
      const p = [it.at[0] - hx, state.y[it.layer] + 0.05, it.at[1] - hz];
      const [x, y] = project(p);
      const [ex] = project(add(p, state.camRight, it.size / 2));
      const r = Math.abs(ex - x);
      place(it.tag, hot === it ? 1 : 0, x, y - r * 0.45, 'above', true);
      Object.assign(it, { sx: x, sy: y, r, live: focus === it.layer });
    }
    if (uplinkTag && geo.beam) {
      // NervesHub is a cloud near the top of the hero, straight above the module
      const by = project(geo.beam)[1];
      const w = uplinkTag.el.offsetWidth, hh = uplinkTag.el.offsetHeight;
      const cw = w + 40, ch = hh + 26;
      const cy = Math.max(ch / 2 + 16, Math.min(by - 120, 30 + ch / 2));
      const px = project(add(geo.beam, [0, heightAt(geo.beam, cy), 0]))[0];
      const cx = Math.min(Math.max(px, cw / 2 + 14), W - cw / 2 - 14);
      place(uplinkTag, focus === TOP ? 1 : focus < 0 ? 0.9 : 0.35, cx, cy, 'center', focus === TOP);
      // the puffs travel between the top of the module and the bottom of the cloud
      const [mx, my] = project(geo.beam);
      geo.cloud = { x: cx, y: cy, w: cw, h: ch, from: [mx, my - 8], to: [px, cy + ch * 0.45] };
    }
    const clusterVis = focus === RUNTIME ? 1 : 0;
    if (clusterTag && geo.links.length) {
      // on the link to the right-most node, where the mesh is most visible
      let best = null, bx = -Infinity;
      for (const pts of geo.links) {
        const end = project(pts[pts.length - 1]);
        if (pts && end[0] > bx) { bx = end[0]; best = pts; }
      }
      const [x, y] = project(best[best.length - 1]);
      place(clusterTag, clusterVis, x - 16, y - 24, 'left', true);
    }
  }

  // --- the 2D ink layer: stickers, the NervesHub cloud and a few scribbled words
  const css = (rgb) => `rgb(${rgb.map((c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055))).join(',')})`;
  function drawInk() {
    const W = state.cssW, H = state.cssH;
    ictx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ictx.clearRect(0, 0, W, H);
    // a lit LED of the demo glows
    for (const l of demoLeds) {
      l.glow += ((state.demoOn && l.on ? 1 : 0) - l.glow) * (reduceMotion ? 1 : 0.3);
      if (l.glow < 0.02) continue;
      const p = [l.part.x - hx, state.y[TOP] + 0.7, l.part.y - hz];
      const [x, y] = project(p);
      const r = Math.abs(project(add(p, state.camRight, 3.2))[0] - x);
      const g = ictx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, l.color + 'cc'); g.addColorStop(0.35, l.color + '55'); g.addColorStop(1, l.color + '00');
      ictx.globalAlpha = l.glow;
      ictx.fillStyle = g;
      ictx.fillRect(x - r, y - r, r * 2, r * 2);
      ictx.globalAlpha = 1;
    }
    if (state.deco < 0.01) return;
    if (uplink && geo.cloud && vis.uplink > 0.01) drawNervesHub(geo.cloud, vis.uplink * state.deco, W);
    if (vis.apps * state.deco > 0.01) apps.forEach((app, i) => {
      const sc = geo.stickerScreen[i];
      if (!sc || !stickers[i]) return;
      ictx.save();
      ictx.globalAlpha = Math.min(1, vis.apps * 1.2) * state.deco;
      ictx.translate(sc.x, sc.y);
      ictx.rotate(app.tilt * (1 - hotW[i] * 0.7));
      const s = sc.size / STICKER_BODY;
      ictx.drawImage(stickers[i], -s / 2, -s / 2, s, s);
      ictx.restore();
    });
  }

  // cel-shaded clouds: white orbs with a cool shade along their undersides, no outline
  const CLOUD_SHADE = '#d6e1e8';
  function cloudPath(orbs) {
    const p = new Path2D();
    for (const [x, y, r] of orbs) { p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); }
    return p;
  }
  function fillCloud(orbs, lift) {
    const p = cloudPath(orbs);
    ictx.fillStyle = CLOUD_SHADE;
    ictx.fill(p);
    ictx.save();
    ictx.clip(p);
    ictx.translate(0, -lift);
    ictx.fillStyle = '#ffffff';
    ictx.fill(p);
    ictx.restore();
  }
  // NervesHub: a cloud whose orbs drift slowly, and small puffs going up (health) and down
  // (firmware) between it and the module. All of it moves on the top layer's clock.
  const MAIN_ORBS = [
    [-0.78, 0.32, 0.5], [-0.28, 0.42, 0.55], [0.28, 0.42, 0.55], [0.78, 0.32, 0.5],
    [-0.62, -0.12, 0.62], [-0.08, -0.3, 0.78], [0.5, -0.18, 0.66], [0.0, 0.08, 0.7],
  ];
  function drawNervesHub(c, alpha, W) {
    const t = clocks[TOP];
    ictx.save();
    ictx.globalAlpha = alpha;
    const hw = c.w / 2, hh = c.h / 2, unit = Math.min(hh * 1.25, hw * 0.55);
    const orbs = MAIN_ORBS.map(([x, y, r], i) => [
      c.x + x * hw + Math.sin(t * 0.33 + i * 1.7) * unit * 0.07,
      c.y + y * hh + Math.cos(t * 0.27 + i * 2.3) * unit * 0.06,
      r * unit * (1 + 0.04 * Math.sin(t * 0.41 + i)),
    ]);
    fillCloud(orbs, unit * 0.16);

    // puffs: three going up, two coming down, at their own pace
    const [x0, y0] = c.from, [x1, y1] = c.to;
    const lane = Math.max(10, unit * 0.32);
    const fontPx = W < 720 ? 13 : 16;
    ictx.font = `700 ${fontPx}px Caveat, cursive`;
    ictx.textBaseline = 'middle';
    const puff = (u, side, seed, label, rgb) => {
      const fade = Math.min(1, Math.sin(u * Math.PI) * 2.2);
      if (fade <= 0.02) return;
      const x = x0 + (x1 - x0) * u + side * lane + Math.sin(u * 7 + seed) * 3;
      const y = y0 + (y1 - y0) * u;
      const r = unit * (0.25 + 0.05 * Math.sin(seed * 3.1)) * (0.6 + 0.4 * fade);
      ictx.globalAlpha = alpha * fade;
      fillCloud([[x - r * 0.9, y + r * 0.2, r * 0.7], [x + r * 0.85, y + r * 0.25, r * 0.65], [x, y - r * 0.15, r]], r * 0.22);
      if (label) {
        ictx.fillStyle = css(rgb);
        ictx.textAlign = side < 0 ? 'right' : 'left';
        ictx.fillText(label, x + side * (r * 1.9 + 3), y);
      }
    };
    for (let q = 0; q < 3; q++) puff((t * 0.07 + q / 3) % 1, -1, q, q % 2 === 0 ? 'health' : '', uplink.up);
    for (let q = 0; q < 2; q++) puff(1 - ((t * 0.05 + q / 2 + 0.25) % 1), 1, q + 5, q === 0 ? 'firmware' : '', uplink.down);
    ictx.restore();
  }

  // --- frame
  const accents = layerDefs.map((L) => hexLinear(L.accent));
  const sceneData = new Float32Array(68);
  // one clock per layer; only the active layer's runs, so only it animates
  const clocks = new Array(N).fill(0);
  let last = performance.now();
  let time = 0;
  let running = true;
  let visible = true;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) requestAnimationFrame(frame); }).observe(root);

  let lastSig = '', settle = 0;
  function frame(now) {
    if (!running || !visible) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduceMotion) time += dt;
    if (reduceMotion) {
      // nothing moves on its own, so redraw only after input, resizes or hover changes
      const hot = hotItem();
      const sig = [focusTarget(), state.hover, state.candidate, hot ? items.indexOf(hot) : -1, state.cssW, state.cssH, state.demoOn, api.demoInset, state.dirty].join();
      if (sig !== lastSig) { lastSig = sig; settle = 3; }
      if (settle-- <= 0) { requestAnimationFrame(frame); return; }
    }

    if (state.candidate !== state.pointerFocus) {
      const wait = state.candidate === -1 ? 260 : 90;
      if (now - state.candidateSince > wait) state.pointerFocus = state.candidate;
    }
    // in the live demo nothing is in focus and the stack stays shut
    const focus = state.demoOn ? -1 : focusTarget();
    const open = !state.demoOn && (state.hover || focus >= 0);
    if (!reduceMotion) clocks[focus >= 0 ? focus : TOP] += dt;
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 7);
    stepDemo(now, dt);
    for (let i = 0; i < N; i++) {
      state.yFree[i] += (targetY(i, focus, open) - state.yFree[i]) * k;
      state.y[i] = state.yFree[i] + (i * cfg.slab - state.yFree[i]) * state.collapse;
      state.focusW[i] += ((focus === i ? 1 : 0) - state.focusW[i]) * k;
      state.dim[i] += ((focus < 0 || focus === i ? 1 : 0.42) - state.dim[i]) * k;
    }
    state.explode += ((state.demoOn ? 0 : open ? 1 : 0.25) - state.explode) * k;
    camera();
    buildPaint(focus, k);

    sceneData.set(state.viewProj, 0);
    sceneData.set([...state.eye, 1], 16);
    sceneData.set(v3.norm([-0.45, 1.0, -0.25]).concat(0), 20);
    sceneData.set(state.y, 24);
    sceneData.set(state.focusW, 28);
    sceneData.set(state.dim, 32);
    sceneData.set([time, state.explode, cfg.slab, cfg.pulsePeriod], 36);
    let tint = accents[TOP];
    apps.forEach((app, j) => { if (hotW[j] > 0.001) tint = tint.map((c, k) => c + (app.rgb[k] - c) * hotW[j]); });
    sceneData.set([cfg.pulseSpeed, ...tint], 40);
    accents.forEach((a, i) => sceneData.set([...a, 1], 44 + i * 4));
    sceneData[60] = reduceMotion ? 0 : 1; // Scene.motion follows the four accents
    sceneData[61] = 1 - state.deco;
    sceneData.set(clocks, 64);           // then Scene.clock
    writeUniforms(sceneUBO, sceneData);
    if (mesh) {
      // in the hero the ready LED has a slow heartbeat; the demo drives the LEDs itself
      const beatLed = demoLeds.find((l) => l.name === 'ready');
      if (beatLed && !state.demoOn) {
        const t = (clocks[TOP] * 0.6) % 1;
        const beat = reduceMotion ? 1 : Math.min(1, Math.exp(-t * 18) + (t > 0.18 ? 0.6 * Math.exp(-(t - 0.18) * 18) : 0));
        Object.assign(lookOf(beatLed.name), { tint: hexLinear(beatLed.color), mix: beat, lit: beat });
      }
      writeMeshParts();
    }
    // the brush line narrows a little on small heroes, where the board is small too
    const brush = cfg.brush * dpr * Math.min(1, Math.max(0.6, state.cssW / 1100));
    const nodeOutline = vis.nodes > 0.01 ? vis.nodes : 0;

    // the scene: colour and the g-buffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene);
    gl.viewport(0, 0, T.w, T.h);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, sceneUBO);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, albedoTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, matTex);
    const useNode = (n) => gl.bindBufferRange(gl.UNIFORM_BUFFER, 1, nodeUBO, n * NODE_STRIDE, 48);
    // hero board first so the shadow nodes behind it fail the depth test early
    for (let n = 0; n < (state.deco > 0.01 ? nodeCount : 1); n++) {
      useNode(n);
      gl.useProgram(P.slab);
      gl.bindVertexArray(slabVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, slabVerts.length / 9, N);
      // the board in front shows the modelled parts once they are loaded
      const modelled = mesh && n === 0;
      if (modelled) {
        const usePart = (slot) => gl.bindBufferRange(gl.UNIFORM_BUFFER, 2, mesh.ubo, slot * PART_STRIDE, 48);
        gl.useProgram(P.mesh);
        gl.bindVertexArray(mesh.vao);
        usePart(0);
        for (const [first, count] of mesh.runs) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
        for (const q of mesh.dynParts) {
          usePart(q.slot);
          gl.drawElements(gl.TRIANGLES, q.model.count, gl.UNSIGNED_INT, q.model.first * 4);
        }
      }
      if (!modelled || mesh.restCount) {
        gl.useProgram(P.box);
        gl.bindVertexArray(modelled ? mesh.restVao : partVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, modelled ? mesh.restCount : partData.length / 16);
      }
    }
    // what is painted on top blends into the colour and leaves the g-buffer and the depth alone
    useNode(0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(P.pulse);
    gl.bindVertexArray(pulseVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, pulseData.length / 8);
    gl.useProgram(P.guide);
    gl.bindVertexArray(guideVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, holeData.length / 4);
    if (paintN) {
      gl.bindVertexArray(paintVao);
      gl.depthFunc(gl.GREATER);
      gl.useProgram(P.paintHidden);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, paintN);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(P.paint);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, paintN);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // resolve the samples, one attachment at a time
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.scene);
    [[gl.COLOR_ATTACHMENT0, T.colorFb], [gl.COLOR_ATTACHMENT1, T.gFb]].forEach(([from, to]) => {
      gl.readBuffer(from);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
      gl.blitFramebuffer(0, 0, T.w, T.h, 0, 0, T.w, T.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    });
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.DEPTH_ATTACHMENT]);

    // the ink pass, onto the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, T.w, T.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.comp);
    gl.uniform4f(compP, Math.max(1, Math.round(cfg.ink * dpr * 0.5)), brush, nodeOutline, Math.max(1, brush * cfg.nodeBrush));
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, T.color);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, T.g);
    gl.bindVertexArray(noVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    layoutLabels(focus);
    layoutTags(focus, k);
    layoutDemo();
    drawInk();
    requestAnimationFrame(frame);
  }

  // the live demo's transition. On: the plates fall together (collapse), land with a jolt, then
  // the camera swings round to look straight down (flip). Off: the same, the other way round.
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const easeIn = (x) => x * x * x, easeOut = (x) => 1 - (1 - x) ** 3;
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const SMACK = 0.3;   // seconds for the plates to meet
  function stepDemo(now, dt) {
    const t = (now - state.demoAt) / 1000, on = state.demoOn;
    state.shake = 0;
    if (reduceMotion) { state.collapse = state.flip = on ? 1 : 0; state.deco = on ? 0 : 1; }
    else if (on) {
      state.collapse = state.c0 + (1 - state.c0) * easeIn(clamp01(t / SMACK));
      state.flip = state.f0 + (1 - state.f0) * easeInOut(clamp01((t - SMACK - 0.08) / 0.95));
      if (t > SMACK && state.c0 < 0.5) state.shake = -0.9 * Math.exp(-(t - SMACK) * 11) * Math.cos((t - SMACK) * 46);
      state.deco += (0 - state.deco) * (1 - Math.exp(-dt * 14));
    } else {
      state.flip = state.f0 * (1 - easeInOut(clamp01(t / 0.8)));
      state.collapse = state.c0 * (1 - easeOut(clamp01((t - 0.45) / 0.5)));
      state.deco += ((t > 0.7 ? 1 : 0) - state.deco) * (1 - Math.exp(-dt * 6));
    }
    if (state.deco < 0.002) state.deco = 0;
    if (state.deco > 0.998) state.deco = 1;
    if (Math.abs(state.deco - (state.nodesDeco ?? 1)) > 0.001) writeNodes();
    tagBox.style.opacity = state.deco.toFixed(3);
  }
  api.setDemo = (on) => {
    on = !!on;
    if (!demo || on === state.demoOn) return;
    Object.assign(state, { demoOn: on, demoAt: performance.now(), c0: state.collapse, f0: state.flip });
    if (on) Object.assign(state, { hover: false, pointerFocus: -1, labelFocus: -1, candidate: -1, hot: null, hotTag: null, tryHot: false });
    else for (const b of demoButtons) if (!b.toggle) hold(b.name, false);
    canvas.style.cursor = '';
    root.classList.toggle('is-demo', on);
    demoLeds.forEach(showLed);
    state.dirty++;
  };
  api.setLed = (name, on) => {
    const l = demoLeds.find((q) => q.name === name);
    if (!l || l.on === !!on) return;
    l.on = !!on;
    showLed(l);
    state.dirty++;
  };

  // how far above a point you have to go for it to land at screen height sy
  function heightAt(p, sy) {
    let lo = 0, hi = 600;
    for (let i = 0; i < 26; i++) {
      const m = (lo + hi) / 2;
      if (project(add(p, [0, m, 0]))[1] > sy) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  function project(p) {
    const c = xform(state.viewProj, p);
    return [(c[0] * 0.5 + 0.5) * state.cssW, (0.5 - c[1] * 0.5) * state.cssH];
  }

  function layoutLabels(focus) {
    const W = state.cssW, H = state.cssH;
    // the plate corner that sits furthest right on screen
    const inset = data.board.r * 0.3;
    const corners = [[hx - inset, -hz + inset], [hx - inset, hz - inset], [-hx + inset, hz - inset], [-hx + inset, -hz + inset]];
    let best = corners[0], bx = -Infinity;
    for (const c of corners) { const [sx] = project([c[0], state.y[0], c[1]]); if (sx > bx) { bx = sx; best = c; } }
    const anchors = state.y.map((y) => project([best[0], y - cfg.slab * 0.5, best[1]]));
    const colX = Math.max(...anchors.map((a) => a[0])) + 28;
    const labelW = Math.min(state.labelCol - 36, 280);
    // stack labels top-to-bottom at their anchors, then push apart to avoid overlaps
    const heights = labels.map((el) => el.offsetHeight || 60);
    const ys = anchors.map((a, i) => a[1] - heights[i] * 0.3);
    const order = [...Array(N).keys()].sort((a, b) => ys[a] - ys[b]);
    const gap = 10;
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 1; j < order.length; j++) {
        const a = order[j - 1], b = order[j];
        const minY = ys[a] + heights[a] + gap;
        if (ys[b] < minY) { const push = (minY - ys[b]) / 2; ys[a] -= push; ys[b] += push; }
      }
      ys[order[0]] = Math.max(8, ys[order[0]]);
      const lastI = order[order.length - 1];
      ys[lastI] = Math.min(H - heights[lastI] - 8, ys[lastI]);
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (let i = 0; i < N; i++) {
      const el = labels[i];
      el.style.width = `${labelW}px`;
      el.style.transform = `translate(${colX.toFixed(1)}px, ${ys[i].toFixed(1)}px)`;
      el.classList.toggle('is-active', focus === i);
      el.classList.toggle('is-dim', focus >= 0 && focus !== i);
      const [ax, ay] = anchors[i];
      const ly = ys[i] + 14;
      leaders[i].setAttribute('d', `M${ax.toFixed(1)},${ay.toFixed(1)} L${(ax + 10).toFixed(1)},${ay.toFixed(1)} L${(colX - 8).toFixed(1)},${ly.toFixed(1)} L${(colX - 2).toFixed(1)},${ly.toFixed(1)}`);
      leaders[i].classList.toggle('is-active', focus === i);
      leaders[i].classList.toggle('is-dim', focus >= 0 && focus !== i);
    }
  }

  requestAnimationFrame(frame);
  root.classList.add('is-ready');
  if (opts.partsUrl !== false) {
    loadMesh(opts.partsUrl || new URL('./parts.bin', import.meta.url)).catch((e) => console.warn('[pcb-hero] part models not loaded, keeping the boxes:', e.message));
  }

  // a lost context (the GPU reset, or the browser took it back) leaves the still, as below
  let destroyed = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; if (!destroyed) fail('The WebGL context was lost.'); });

  // without WebGL2 the layers show as a list; the sign still starts the demo (api.fallback)
  function fail(msg) {
    root.classList.add('is-fallback');
    root.dataset.reason = msg;
    console.warn('[pcb-hero]', msg);
    api.fallback = true;
    api.setDemo = (on) => root.classList.toggle('is-demo', !!on);
    return api;
  }

  api.destroy = () => { destroyed = true; running = false; ro.disconnect(); T?.destroy(); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  api.setFocus = (i) => { state.labelFocus = i; };
  return api;
}
