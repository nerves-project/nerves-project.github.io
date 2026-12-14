// A machine drawn in graphite as a schematic: its plan from straight above, close in and
// cropped, in even pencil lines (outlines heavier than creases), with centre lines, dimensions,
// callouts and a title block. It is drawn once into a picture; the model and the GL context are
// let go as soon as it is done (and drawn again only if the page gets much wider or narrower).
//
// The view and what is drawn on it are the machine's `sketch` (machines.js). Params: machine
// (default v3); span, span_mobile (mm across the picture) override it.
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { MACHINES } from './machines.js'
import { M } from './parts.js'
import { loader, placeOnFloor, axes, dispose, letGo } from './stage.js'

const INK = [74, 69, 63]                 // --pencil
const MONO = "'JetBrains Mono'"          // the site's mono
const PHONE = 720

export async function mountSketch(figure, { stage, files, params }) {
  const def = MACHINES[params.machine] || MACHINES.v3
  const out = document.createElement('canvas')
  out.className = 'rf-sketch'
  out.setAttribute('aria-hidden', 'true')
  stage.append(out)

  let drawnAt = 0, busy = false, timer = 0
  const draw = async () => {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h || busy) return
    busy = true
    try {
      const sk = def.sketch, phone = w < PHONE
      const view = {
        span: +((phone && params.span_mobile) || params.span || (phone && sk.span_mobile) || sk.span),
        focus: (phone && sk.focus_mobile) || sk.focus,
        at: (phone && sk.at_mobile) || sk.at,
      }
      await drawSketch(out, def, files[def.file], w, h, view, phone)
      drawnAt = w
      figure.classList.add('rf-on')
    } finally {
      busy = false
    }
  }
  await draw()
  new ResizeObserver(() => {
    const w = stage.clientWidth
    if (!drawnAt || Math.abs(w - drawnAt) / drawnAt < 0.15) return
    clearTimeout(timer)
    timer = setTimeout(draw, 400)
  }).observe(stage)
}

async function drawSketch(out, def, url, w, h, view, phone) {
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const cap = Math.min(1, 4096 / (Math.max(w, h) * dpr))
  const W = Math.round(w * dpr * cap), H = Math.round(h * dpr * cap)
  const px = W / w                        // device px per css px

  const gltf = await loader.loadAsync(url)
  const root = gltf.scene
  const sk = def.sketch
  const placed = placeOnFloor(root, def.turn)
  const scene = new THREE.Scene()
  scene.add(root)

  // A parallel projection, `span` mm across the picture, with the focus point at `at`.
  const dir = new THREE.Vector3(...sk.dir).normalize()
  const upHint = sk.up ? new THREE.Vector3(...sk.up) : undefined
  const { right, up } = axes(dir, upHint)
  const scale = W / (view.span / 1000)    // px per metre
  const focus = root.localToWorld(M(view.focus[0], view.focus[1], 0))
  const offX = (view.at[0] * W - W / 2) / scale, offY = (H / 2 - view.at[1] * H) / scale
  const r = placed.radius
  const cam = new THREE.OrthographicCamera(-W / 2 / scale, W / 2 / scale, H / 2 / scale, -H / 2 / scale, r, r * 7)
  if (upHint) cam.up.copy(up)
  cam.position.copy(focus).addScaledVector(dir, r * 4).addScaledVector(right, -offX).addScaledVector(up, -offY)
  cam.lookAt(cam.position.clone().sub(dir))
  cam.updateMatrixWorld()
  cam.updateProjectionMatrix()

  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true })
  try {
    renderer.setPixelRatio(1)
    renderer.setSize(W, H, false)
    renderer.setClearColor(0x000000, 0)

    // 1: the normals (and depth) of everything the camera sees
    const target = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H) })
    scene.overrideMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, cam)
    renderer.setRenderTarget(null)

    // 2: lines where the surface ends, steps or folds
    const quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        tNormal: { value: target.texture },
        tDepth: { value: target.depthTexture },
        texel: { value: new THREE.Vector2(1 / W, 1 / H) },
        near: { value: cam.near },
        far: { value: cam.far },
        px: { value: px },
        seed: { value: 3.7 },
        ink: { value: new THREE.Vector3(...INK.map((c) => c / 255)) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: LINES,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    }))
    renderer.clear()
    quad.render(renderer)

    out.width = W
    out.height = H
    const g = out.getContext('2d')
    g.clearRect(0, 0, W, H)
    g.drawImage(canvas, 0, 0)

    // 3: the drafting: centre lines, dimensions, callouts, title block
    await document.fonts?.load(`${Math.round(12 * px)}px ${MONO}`).catch(() => {})
    const at = (p) => {
      const v = root.localToWorld(M(...p)).project(cam)
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]
    }
    draft(g, phone ? { ...sk, callouts: [], title: null } : sk, at, px)

    quad.material.dispose()
    quad.dispose()
    target.depthTexture.dispose()
    target.dispose()
    scene.overrideMaterial.dispose()
  } finally {
    dispose(root)
    letGo(renderer)
  }
}

// ---------------------------------------------------------------- the lines

const LINES = /* glsl */ `
#include <packing>
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float near, far, px, seed;
uniform vec3 ink;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

vec4 nrm(vec2 uv) { vec4 t = texture2D(tNormal, uv); return vec4(t.rgb * 2.0 - 1.0, t.a); }
float depthMm(vec2 uv) { return orthographicDepthToViewZ(texture2D(tDepth, uv).x, near, far) * 1000.0; }

// x: outlines (against nothing, or a step down to another part), y: creases between faces.
// A step is the depth's second difference, so sloping faces don't count.
vec2 lines(vec2 uv) {
  vec2 o = texel * px;
  vec4 n0 = nrm(uv);
  vec2 off[4];
  off[0] = vec2(-o.x, 0.0); off[1] = vec2(o.x, 0.0); off[2] = vec2(0.0, -o.y); off[3] = vec2(0.0, o.y);
  float edge = 0.0, z0 = depthMm(uv), lap = 0.0, crease = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 n = nrm(uv + off[i]);
    edge = max(edge, abs(n.a - n0.a));
    if (n0.a > 0.5 && n.a > 0.5) {
      lap += depthMm(uv + off[i]) - z0;
      crease = max(crease, 1.0 - dot(n0.xyz, n.xyz));
    }
  }
  if (n0.a > 0.5) edge = max(edge, smoothstep(0.8, 2.6, abs(lap)));
  return vec2(edge, n0.a > 0.5 ? smoothstep(0.06, 0.24, crease) : 0.0);
}

void main() {
  vec2 p = gl_FragCoord.xy / px;      // css px
  // a steady hand: the line strays only a little
  vec2 w = (vec2(noise(p / 90.0 + seed), noise(p / 90.0 + seed + 7.3)) - 0.5) * 0.9 * texel * px;
  vec2 l = lines(vUv + w);
  float grain = mix(0.78, 1.0, hash(floor(gl_FragCoord.xy)));
  float a = clamp(max(l.x, l.y * 0.5) * grain, 0.0, 1.0);
  gl_FragColor = vec4(ink * a, a);
}
`

// ---------------------------------------------------------------- the drafting

function draft(g, sk, at, px) {
  const ink = (a) => `rgba(${INK.join(', ')}, ${a})`
  const add = (p, q, k = 1) => p.map((v, i) => v + (q[i] || 0) * k)
  const toward = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + ((q[0] - p[0]) / l) * d, p[1] + ((q[1] - p[1]) / l) * d] }
  const font = (size, weight = 400) => `${weight} ${Math.round(size * px)}px ${MONO}, ui-monospace, monospace`
  g.lineCap = 'round'
  g.lineJoin = 'round'

  const line = (a, b, { alpha = 0.8, width = 0.8, dash = [] } = {}) => {
    g.setLineDash(dash.map((d) => d * px))
    g.strokeStyle = ink(alpha)
    g.lineWidth = width * px
    g.beginPath()
    g.moveTo(a[0], a[1])
    g.lineTo(b[0], b[1])
    g.stroke()
    g.setLineDash([])
  }
  const arrow = (tip, from) => {
    const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0])
    const len = 8 * px, half = 2.6 * px
    const bx = tip[0] - Math.cos(ang) * len, by = tip[1] - Math.sin(ang) * len
    g.fillStyle = ink(0.8)
    g.beginPath()
    g.moveTo(tip[0], tip[1])
    g.lineTo(bx - Math.sin(ang) * half, by + Math.cos(ang) * half)
    g.lineTo(bx + Math.sin(ang) * half, by - Math.cos(ang) * half)
    g.closePath()
    g.fill()
  }
  const text = (str, x, y, { size = 11, align = 'center', baseline = 'middle', alpha = 0.85, weight = 400 } = {}) => {
    g.font = font(size, weight)
    if ('letterSpacing' in g) g.letterSpacing = `${0.04 * size * px}px`
    g.fillStyle = ink(alpha)
    g.textAlign = align
    g.textBaseline = baseline
    g.fillText(str, x, y)
  }
  const measure = (str, size, weight = 400) => {
    g.font = font(size, weight)
    if ('letterSpacing' in g) g.letterSpacing = `${0.04 * size * px}px`
    return g.measureText(str).width
  }

  // centre lines: a dash-dot cross at each part that turns
  for (const c of sk.centres || []) {
    const [x, y, z] = c.at
    const dash = c.r > 40 ? [16, 4, 2, 4] : [6, 3, 1.5, 3]
    line(at([x - c.r, y, z]), at([x + c.r, y, z]), { alpha: 0.55, width: 0.6, dash })
    line(at([x, y - c.r, z]), at([x, y + c.r, z]), { alpha: 0.55, width: 0.6, dash })
  }

  // dimensions: extension lines out from the part (with a gap), the dimension line with its
  // arrows, and the size beside it, away from the part
  for (const d of sk.dims || []) {
    const a0 = at(d.from), b0 = at(d.to)
    const a1 = at(add(d.from, d.out)), b1 = at(add(d.to, d.out))
    line(toward(a0, a1, 5 * px), toward(a1, a0, -4 * px), { alpha: 0.55, width: 0.6 })
    line(toward(b0, b1, 5 * px), toward(b1, b0, -4 * px), { alpha: 0.55, width: 0.6 })
    line(a1, b1, { alpha: 0.7, width: 0.7 })
    arrow(a1, b1)
    arrow(b1, a1)
    const mx = (a1[0] + b1[0]) / 2, my = (a1[1] + b1[1]) / 2
    const away = Math.sign(a1[1] - a0[1]) || -1
    text(d.text, mx, my + away * 5 * px, { size: 12, baseline: away > 0 ? 'top' : 'bottom' })
  }

  // callouts: a dot on the part, a leader out to a short shoulder, the name
  for (const c of sk.callouts || []) {
    const p = at(c.at), q = at([c.to[0], c.to[1], c.at[2]])
    const side = q[0] >= p[0] ? 1 : -1
    const s = [q[0] + side * 14 * px, q[1]]
    g.fillStyle = ink(0.8)
    g.beginPath()
    g.arc(p[0], p[1], 2.2 * px, 0, Math.PI * 2)
    g.fill()
    line(p, q, { alpha: 0.7, width: 0.7 })
    line(q, s, { alpha: 0.7, width: 0.7 })
    text(c.text.toUpperCase(), s[0] + side * 6 * px, s[1], { size: 10.5, align: side > 0 ? 'left' : 'right' })
  }

  // the title block: a box with the drawing's name over what it shows
  if (sk.title) {
    const [x, y] = at(sk.title.at)
    const rows = sk.title.lines.map((l, i) => ({ str: l.toUpperCase(), size: i ? 10.5 : 12, weight: i ? 400 : 600 }))
    const pad = 10 * px, lh = 20 * px
    const bw = Math.max(...rows.map((r) => measure(r.str, r.size, r.weight))) + pad * 2, bh = lh * rows.length
    g.strokeStyle = ink(0.7)
    g.lineWidth = 0.8 * px
    g.strokeRect(x, y, bw, bh)
    rows.forEach((r, i) => {
      if (i) line([x, y + lh * i], [x + bw, y + lh * i], { alpha: 0.45, width: 0.6 })
      text(r.str, x + pad, y + lh * (i + 0.5), { size: r.size, align: 'left', weight: r.weight })
    })
  }
}
