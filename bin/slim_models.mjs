#!/usr/bin/env node
// Slims a CAD export (.glb) for a page: every mesh is simplified to within --error mm of its
// shape, measured at the size it is drawn, so a 5 mm insert and a 600 mm rail lose detail alike
// (a thin part, such as paper or tape, by no more than a quarter of its thickness; a part that
// would vanish or change size is left as it was), and its normals by no more than about 3°, so
// flat faces stay flat in the light. The exporter's notes (extras) go, materials, meshes and
// data that are the same are shared, and the file is quantized and meshopt-compressed
// (EXT_meshopt_compression), which three.js's GLTFLoader reads with its MeshoptDecoder. With
// --webp, images over 64 KB become WebP (EXT_texture_webp); smaller ones, which the gadgets may
// draw from, stay as they are. Names and the node tree are kept: the gadgets find their moving
// parts by name.
//
// Its tools are not in package.json (the site doesn't need them to build). Once:
//
//   npm install --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 \
//     @gltf-transform/functions@4 meshoptimizer sharp
//
// then, from the CAD exports (not kept in the repo), as the TAGBASE machines were made:
//
//   bin/slim_models.mjs robofeed-v1.glb assets/gadgets/tagbase/files/tagbase-v1.glb
//   bin/slim_models.mjs robofeed-v2.glb assets/gadgets/tagbase/files/tagbase-v2.glb --webp
//   bin/slim_models.mjs robofeed.glb assets/gadgets/tagbase/files/tagbase-v3.glb
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { dedup, prune, weld, compactPrimitive, compressTexture, meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(name)
  if (i < 0) return fallback
  const [value] = args.splice(i, 2).slice(1)
  return value
}
const errorMM = Number(flag('--error', '0.1'))
const webp = args.includes('--webp')
if (webp) args.splice(args.indexOf('--webp'), 1)
const [input, output] = args
if (!input || !output || !(errorMM > 0)) {
  console.error('usage: bin/slim_models.mjs IN.glb OUT.glb [--error MM] [--webp]')
  process.exit(1)
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(input)
const root = doc.getRoot()

// The largest scale each mesh is drawn at, and how many times it is drawn.
const drawn = new Map()
for (const node of root.listNodes()) {
  const mesh = node.getMesh()
  if (!mesh) continue
  const m = node.getWorldMatrix()
  const scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]))
  const d = drawn.get(mesh) || { scale: 0, count: 0 }
  drawn.set(mesh, { scale: Math.max(d.scale, scale), count: d.count + 1 })
}

const triangles = () => {
  let n = 0
  for (const [mesh, { count }] of drawn) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices()
      n += ((idx ? idx.getCount() : prim.getAttribute('POSITION').getCount()) / 3) * count
    }
  }
  return n
}
const before = triangles()

// Simplification needs shared vertices; this shares those that are the same in every attribute.
await doc.transform(weld())

const TRIANGLES = 4
const NORMAL_ERROR = 0.05       // how far a unit normal may stray: about 3°

// An accessor's values as floats (a quantized one's, decoded).
const floats = (acc) => {
  const n = acc.getCount(), k = acc.getElementSize(), out = new Float32Array(n * k), el = []
  for (let i = 0; i < n; i++) {
    acc.getElement(i, el)
    for (let c = 0; c < k; c++) out[i * k + c] = el[c]
  }
  return out
}

// Simplify a primitive to within `rel` of its extent (meshoptimizer's measure), its normals
// weighed so that straying NORMAL_ERROR costs as much as the whole of that.
function simplify(prim, rel, lockBorder) {
  const src = prim.getIndices()
  const indices = Uint32Array.from(src.getArray())
  const positions = floats(prim.getAttribute('POSITION'))
  const normal = prim.getAttribute('NORMAL')
  const flags = lockBorder ? ['LockBorder'] : []
  let out
  if (normal) {
    const w = rel / NORMAL_ERROR
    ;[out] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, floats(normal), 3, [w, w, w], null, 0, rel, flags)
  } else {
    ;[out] = MeshoptSimplifier.simplify(indices, positions, 3, 0, rel, flags)
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(out).setBuffer(src.getBuffer()))
  compactPrimitive(prim)
}
// a primitive's box, in metres as drawn
const box = (prim, scale) => {
  const pos = prim.getAttribute('POSITION')
  return [pos.getMinNormalized([]).map((v) => v * scale), pos.getMaxNormalized([]).map((v) => v * scale)]
}
let kept = 0
for (const [mesh, { scale }] of drawn) {
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMode() !== TRIANGLES || !prim.getIndices()) continue
    const [min, max] = box(prim, scale)
    const dims = [0, 1, 2].map((k) => max[k] - min[k])
    const extent = Math.max(...dims)
    if (!(extent > 0)) continue
    const error = Math.min(errorMM / 1000, Math.min(...dims) / 4)
    const was = prim.clone()      // holds on to the original data, in case
    const restore = () => {
      prim.setIndices(was.getIndices())
      for (const s of prim.listSemantics()) prim.setAttribute(s, null)
      for (const s of was.listSemantics()) prim.setAttribute(s, was.getAttribute(s))
    }
    const ok = () => {
      if (!prim.getIndices() || prim.getIndices().getCount() === 0) return false
      const [min2, max2] = box(prim, scale)
      return [0, 1, 2].every((k) => Math.abs(min2[k] - min[k]) <= 1.5 * error && Math.abs(max2[k] - max[k]) <= 1.5 * error)
    }
    // A mesh with open edges (an STL, often) can fold away along them: then again with those
    // edges held.
    simplify(prim, error / extent, false)
    if (!ok()) {
      restore()
      simplify(prim, error / extent, true)
      if (!ok()) { restore(); kept++ }
    }
    was.dispose()
  }
}
const after = triangles()

for (const p of [...root.listScenes(), ...root.listNodes(), ...root.listMeshes(), ...root.listMaterials(), ...root.listTextures()]) p.setExtras({})
for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) prim.setExtras({})

if (webp) {
  const { default: sharp } = await import('sharp')
  doc.createExtension(EXTTextureWebP).setRequired(true)
  for (const texture of root.listTextures()) {
    if (texture.getImage()?.byteLength > 64 * 1024) {
      await compressTexture(texture, { encoder: sharp, targetFormat: 'webp', quality: 90 })
    }
  }
}

await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepAttributes: true }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
)
await io.write(output, doc)
console.log(`${input}: ${(before / 1e6).toFixed(2)} M -> ${(after / 1e6).toFixed(2)} M triangles (${errorMM} mm; ${kept} parts left as they were)`)
