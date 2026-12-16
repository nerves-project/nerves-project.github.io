// The pieces the machines are rigged with: finding parts by name, parts that turn about an
// axis, the tag tape's textures, V1's paper band and the reader's RF field.
//
// Machine coordinates are millimetres, Z up, as in the CAD models: X along the frame, Y across
// it. The models are in metres, Y up, so machine (x, y, z) is model (x, z, -y) / 1000.
import * as THREE from 'three'

export const M = (x, y, z) => new THREE.Vector3(x, z, -y).multiplyScalar(0.001)
export const MDIR = (x, y, z) => new THREE.Vector3(x, z, -y).normalize()

export const ACCENT = 0x5ee830   // TAGBASE green
const ACCENT_CSS = '#5ee830'

// GLTFLoader turns "Tag Roll Full:1" into "Tag_Roll_Full1", and numbers repeated names.
const plain = (name) => name.replace(/_/g, ' ')
export function find(root, re) {
  let hit = null
  root.traverse((o) => { if (!hit && re.test(plain(o.name))) hit = o })
  if (!hit) throw new Error(`no part matches ${re}`)
  return hit
}
export function findAll(root, re) {
  const out = []
  root.traverse((o) => { if (re.test(plain(o.name))) out.push(o) })
  return out
}

// The centre of an object's bounding box, in machine mm.
export function centre(o) {
  const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).multiplyScalar(1000)
  return [c.x, -c.z, c.y]
}

// Parts that turn together about an axis through `at` (machine mm) along `axis`.
// set(angle) turns them, in radians, right-handed about the axis.
export function spinner(root, objects, at, axis) {
  const pivot = new THREE.Group()
  pivot.userData.rigid = true          // what is under it moves as one (see flatten)
  pivot.position.copy(M(...at))
  root.add(pivot)
  root.updateMatrixWorld(true)
  for (const o of objects) pivot.attach(o)
  const dir = MDIR(...axis)
  return { pivot, set: (angle) => pivot.quaternion.setFromAxisAngle(dir, angle) }
}

// ---------------------------------------------------------------- tag tape

// A tape texture of `tiles` tags in a row, drawn from the model's own tag tile, that can mark
// tags as written: their coil turns green. The tape's UVs count one tag per unit along u.
export function tagTape(tileImage, tiles, { tileW = 240 } = {}) {
  const tileH = Math.round(tileW * tileImage.height / tileImage.width)
  const canvas = document.createElement('canvas')
  canvas.width = tileW * tiles
  canvas.height = tileH
  const g = canvas.getContext('2d')
  const written = new Array(tiles).fill(false)
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false                       // as glTF textures
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  texture.repeat.set(1 / tiles, 1)

  const draw = (j) => {
    g.drawImage(tileImage, j * tileW, 0, tileW, tileH)
    if (written[j]) drawMark(g, j * tileW + tileW / 2, tileH / 2, tileW)
  }
  for (let j = 0; j < tiles; j++) draw(j)

  return {
    texture,
    tiles,
    // tile coordinate o: tape point u shows tile floor(u + o)
    setOffset(o) { texture.offset.x = o / tiles },
    mark(j, on) {
      j = ((j % tiles) + tiles) % tiles
      if (written[j] === on) return
      written[j] = on
      draw(j)
      texture.needsUpdate = true
    },
  }
}

// One written tag, for a roll whose tags are all written.
export function writtenTile(tileImage, { tileW = 240 } = {}) {
  const t = tagTape(tileImage, 1, { tileW })
  t.mark(0, true)
  t.texture.repeat.set(1, 1)
  return t.texture
}

// A written tag: the coil's inside turns green. Symmetric, so it reads the same on either face
// of the tape and either way round.
function drawMark(g, cx, cy, tileW) {
  const s = tileW * 0.34, r = s * 0.16
  g.save()
  g.fillStyle = ACCENT_CSS
  g.globalAlpha = 0.92
  g.beginPath()
  g.roundRect(cx - s / 2, cy - s / 2, s, s, r)
  g.fill()
  g.restore()
}

// ---------------------------------------------------------------- V1's band

// V1's tape: A4 stripes taped into a loop around two spools, with five tags on a strip. The
// model's band has no texture coordinates, so it is rebuilt here as a ribbon whose texture
// runs once around the loop; turning the band is then moving that texture.
//   spools: X of the spool axes (±), axisZ: their height, r: band radius, y0..y1: band width
//   strip: the tag strip's image and its start along the loop (mm), tape: masking tape (mm)
export function paperLoop({ spoolX, axisZ, r, y0, y1, thickness = 0.35, strip, stripAt, tags, tape }) {
  const straight = 2 * spoolX, arc = Math.PI * r
  const length = 2 * straight + 2 * arc
  // The loop, starting at the left end of the top run and going +X along it (the way the band
  // moves when s grows): point and outward normal at distance d, in the XZ plane.
  const at = (d) => {
    d = ((d % length) + length) % length
    if (d < straight) return { x: -spoolX + d, z: axisZ + r, nx: 0, nz: 1 }
    d -= straight
    if (d < arc) { const a = Math.PI / 2 - d / r; return { x: spoolX + r * Math.cos(a), z: axisZ + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) } }
    d -= arc
    if (d < straight) return { x: spoolX - d, z: axisZ - r, nx: 0, nz: -1 }
    d -= straight
    const a = -Math.PI / 2 - d / r
    return { x: -spoolX + r * Math.cos(a), z: axisZ + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) }
  }
  const stations = []
  for (let i = 0; i <= 1; i++) stations.push(i * straight)
  for (let i = 1; i < 64; i++) stations.push(straight + (arc * i) / 64)
  for (let i = 0; i <= 1; i++) stations.push(straight + arc + i * straight)
  for (let i = 1; i < 64; i++) stations.push(2 * straight + arc + (arc * i) / 64)
  stations.push(length)

  // One face of the ribbon: `inset` mm inside the band's outer face, facing out or in.
  const face = (inset, outward) => {
    const pos = [], nrm = [], uv = [], idx = []
    stations.forEach((d, i) => {
      const p = at(d === length ? length - 1e-6 : d)
      const x = p.x - p.nx * inset, z = p.z - p.nz * inset
      const n = outward ? 1 : -1
      for (const [y, v] of [[y1, 0], [y0, 1]]) {   // v = 0 at the far edge, as the model's strip
        const w = M(x, y, z)
        pos.push(w.x, w.y, w.z)
        const wn = MDIR(p.nx * n, 0, p.nz * n)
        nrm.push(wn.x, wn.y, wn.z)
        uv.push(d / length, v)
      }
      if (i > 0) {
        const a = 2 * (i - 1), b = a + 1, c = a + 2, e = a + 3
        if (outward) idx.push(a, b, c, b, e, c); else idx.push(a, c, b, b, c, e)
      }
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    return geo
  }

  // The outside: paper, the tag strip and the masking tape, drawn once around the loop.
  const pxPerMm = Math.min(4.5, 4000 / length)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(length * pxPerMm)
  canvas.height = Math.round((y1 - y0) * pxPerMm)
  const g = canvas.getContext('2d')
  const paper = 'rgb(242, 242, 237)'
  const written = new Array(tags.count).fill(false)
  const draw = () => {
    g.fillStyle = paper
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(strip, stripAt * pxPerMm, 0, tags.count * tags.pitch * pxPerMm, canvas.height)
    for (let k = 0; k < tags.count; k++) {
      if (written[k]) drawMark(g, (stripAt + (k + 0.5) * tags.pitch) * pxPerMm, canvas.height / 2, tags.pitch * pxPerMm)
    }
    g.fillStyle = 'rgba(230, 204, 128, 0.88)'
    for (const [a, b] of tape) g.fillRect(a * pxPerMm, 0, (b - a) * pxPerMm, canvas.height)
  }
  draw()
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.anisotropy = 8

  const outer = new THREE.Mesh(face(0, true), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75 }))
  const inner = new THREE.Mesh(face(thickness, false), new THREE.MeshStandardMaterial({ color: 0xe3e3d8, roughness: 0.8 }))
  const group = new THREE.Group()
  group.userData.keep = true           // its own meshes, left as they are
  group.add(outer, inner)
  outer.castShadow = inner.castShadow = outer.receiveShadow = inner.receiveShadow = true

  return {
    group,
    length,
    // the band moved s mm along the loop
    move(s) { texture.offset.x = -s / length },
    mark(k, on) {
      if (written[k] === on) return
      written[k] = on
      draw()
      texture.needsUpdate = true
    },
  }
}

// ---------------------------------------------------------------- RF field

// The reader's field while it writes: rings that travel from the antenna to the tag, drawn
// over whatever is in the way (the field goes through the plastic), and a green glow on the
// tag's face at `glow`. `from`, `to` and `glow` are machine mm, `radius` the field's radius.
export function rfField({ from, to, glow: glowAt, radius }) {
  const a = M(...from), b = M(...to)
  const axis = b.clone().sub(a)
  const len = axis.length()
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize())
  const group = new THREE.Group()
  group.userData.noAO = group.userData.keep = true
  const r = radius * 0.001

  const field = new THREE.Group()
  field.position.copy(a)
  field.quaternion.copy(turn)
  group.add(field)
  const rings = []
  for (let i = 0; i < 4; i++) {
    const geo = new THREE.RingGeometry(r * 0.84, r, 64)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false,
      depthTest: false, side: THREE.DoubleSide, toneMapped: false })
    const ring = new THREE.Mesh(geo, mat)
    ring.userData.noAO = true
    ring.renderOrder = 10
    rings.push(ring)
    field.add(ring)
  }

  // the glow: a soft disc on the tag
  const gc = document.createElement('canvas')
  gc.width = gc.height = 128
  const gg = gc.getContext('2d')
  const grad = gg.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(94, 232, 48, 0.8)')
  grad.addColorStop(0.5, 'rgba(94, 232, 48, 0.35)')
  grad.addColorStop(1, 'rgba(94, 232, 48, 0)')
  gg.fillStyle = grad
  gg.fillRect(0, 0, 128, 128)
  const glowTex = new THREE.CanvasTexture(gc)
  glowTex.colorSpace = THREE.SRGBColorSpace
  const glowGeo = new THREE.CircleGeometry(r * 1.3, 48)
  glowGeo.rotateX(-Math.PI / 2)
  const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }))
  glow.position.copy(M(...glowAt))
  glow.quaternion.copy(turn)
  glow.userData.noAO = true
  glow.renderOrder = 11
  group.add(glow)

  let level = 0
  return {
    group,
    // t: seconds (drives the rings), on: 0..1, how strongly the reader is writing
    update(t, on, dt) {
      level += (on - level) * Math.min(1, dt * 18)
      group.visible = level > 0.01
      if (!group.visible) return
      for (let i = 0; i < rings.length; i++) {
        const p = (t * 2.2 + i / rings.length) % 1
        const ring = rings[i]
        ring.position.y = p * len
        ring.scale.setScalar(0.55 + 0.5 * p)
        ring.material.opacity = level * Math.sin(Math.PI * p) * 0.55
      }
      glow.material.opacity = level
    },
  }
}
