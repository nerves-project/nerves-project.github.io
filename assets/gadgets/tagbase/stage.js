// What the running machines and the sketch share: loading a machine, standing it on the
// floor, fitting a camera to it, and letting it go again.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

// Turn the machine to face the camera, stand it on the floor (y = 0) centred over the origin,
// and return its size and points on its surface (world), for framing it.
export function placeOnFloor(root, turn = 0) {
  root.rotation.y = turn
  root.updateMatrixWorld(true)
  const box = new THREE.Box3()
  const parts = []
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noAO || !visibleUp(o)) return
    box.expandByObject(o)
    parts.push(o)
  })
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
  root.position.set(-c.x, -box.min.y, -c.z)
  root.updateMatrixWorld(true)
  // points on the parts' surfaces (up to 60 of each), so the machine fits the view by its
  // outline and not by its parts' boxes
  const points = []
  for (const o of parts) {
    const pos = o.geometry.attributes.position
    const step = Math.max(1, Math.floor(pos.count / 60))
    for (let i = 0; i < pos.count; i += step) points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld))
  }
  return { size, points, radius: size.length() / 2 }
}

// Fewer draw calls: a CAD model is a thousand or more small meshes, each a draw call in every
// pass. Once the rig has taken what it moves, the rest is drawn in a few: within each rigid
// part (the root, and each spinner's pivot, whose parts turn as one), a part that repeats
// (screws, inserts, solder joints) becomes one instanced mesh, and the other meshes that share
// a material are merged into one. Meshes with a material of their own (the rig's tape and
// marks), the rig's own groups (userData.keep) and hidden ones are left as they are. Call it
// after the rig and before anything else looks at the meshes.
const REPEATS = 4          // copies of a part at which it is instanced rather than merged

export function flatten(root) {
  root.updateMatrixWorld(true)
  // the meshes to take, by the rigid part they belong to
  const frames = new Map()
  const walk = (o, frame) => {
    if (o.userData.keep || o.userData.noAO || o.visible === false) return
    if (o.userData.rigid) frame = o
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.morphTargetInfluences) {
      if (!frames.has(frame)) frames.set(frame, [])
      frames.get(frame).push(o)
    }
    for (const c of o.children) walk(c, frame)
  }
  walk(root, root)

  const inv = new THREE.Matrix4(), m = new THREE.Matrix4()
  const gone = new Set()
  for (const [frame, meshes] of frames) {
    inv.copy(frame.matrixWorld).invert()
    const local = (o) => m.multiplyMatrices(inv, o.matrixWorld)

    // repeats (the same geometry and material, not mirrored): instanced
    const same = groupBy(meshes, (o) => `${o.geometry.uuid} ${o.material.uuid}`)
    const rest = []
    for (const list of same) {
      const upright = list.filter((o) => local(o).determinant() > 0)
      if (upright.length < REPEATS) { rest.push(...list); continue }
      rest.push(...list.filter((o) => !upright.includes(o)))
      const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, upright.length)
      upright.forEach((o, i) => im.setMatrixAt(i, local(o)))
      im.castShadow = im.receiveShadow = true
      im.computeBoundingSphere()
      frame.add(im)
      for (const o of upright) o.removeFromParent()
    }

    // the rest: merged, a mesh for each material (and set of attributes)
    const byMaterial = groupBy(rest, (o) => `${o.material.uuid} ${signature(o.geometry)}`)
    for (const list of byMaterial) {
      if (list.length < 2) continue
      const merged = new THREE.Mesh(merge(list, local), list[0].material)
      merged.castShadow = merged.receiveShadow = true
      frame.add(merged)
      for (const o of list) { o.removeFromParent(); gone.add(o.geometry) }
    }
  }
  // geometry no mesh draws any more
  const used = new Set()
  root.traverse((o) => { if (o.geometry) used.add(o.geometry) })
  for (const g of gone) if (!used.has(g)) g.dispose()
  // groups the merge left empty
  const empty = []
  root.traverse((o) => { if (o !== root && !o.isMesh && !o.userData.rigid && !o.userData.keep && !o.isLight && !hasMesh(o)) empty.push(o) })
  for (const o of empty) o.removeFromParent()
}

function groupBy(items, key) {
  const map = new Map()
  for (const it of items) {
    const k = key(it)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(it)
  }
  return [...map.values()]
}

function hasMesh(o) {
  let found = false
  o.traverse((c) => { if (c.isMesh) found = true })
  return found
}

// What a merge needs to match: the attributes and their sizes. Tangents are not handled.
function signature(g) {
  if (g.attributes.tangent) return `own ${g.uuid}`
  return Object.entries(g.attributes).map(([n, a]) => `${n}${a.itemSize}`).sort().join(',')
}

// One float geometry from the meshes' own, each moved by local(mesh) into the frame; a mirrored
// one has its triangles turned round, so they still face out.
function merge(meshes, local) {
  const names = Object.keys(meshes[0].geometry.attributes)
  let nv = 0, ni = 0
  for (const o of meshes) {
    const g = o.geometry, n = g.attributes.position.count
    nv += n
    ni += g.index ? g.index.count : n
  }
  const out = {}
  for (const name of names) out[name] = new Float32Array(nv * meshes[0].geometry.attributes[name].itemSize)
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
  const v3 = new THREE.Vector3(), nm = new THREE.Matrix3()
  let v = 0, i = 0
  for (const o of meshes) {
    const g = o.geometry, n = g.attributes.position.count
    const mat = local(o)
    nm.getNormalMatrix(mat)
    for (const name of names) {
      const a = g.attributes[name], k = a.itemSize, dst = out[name]
      if (name === 'position') for (let j = 0; j < n; j++) v3.fromBufferAttribute(a, j).applyMatrix4(mat).toArray(dst, (v + j) * 3)
      else if (name === 'normal') for (let j = 0; j < n; j++) v3.fromBufferAttribute(a, j).applyMatrix3(nm).normalize().toArray(dst, (v + j) * 3)
      else for (let j = 0; j < n; j++) for (let c = 0; c < k; c++) dst[(v + j) * k + c] = a.getComponent(j, c)
    }
    const flip = mat.determinant() < 0
    const at = g.index ? (t) => g.index.getX(t) : (t) => t
    const count = g.index ? g.index.count : n
    for (let t = 0; t < count; t += 3) {
      const a = at(t), b = at(t + 1), c = at(t + 2)
      index[i++] = v + a
      index[i++] = v + (flip ? c : b)
      index[i++] = v + (flip ? b : c)
    }
    v += n
  }
  const geometry = new THREE.BufferGeometry()
  for (const name of names) geometry.setAttribute(name, new THREE.BufferAttribute(out[name], out[name].length / nv))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  geometry.computeBoundingSphere()
  return geometry
}

// The camera's axes when it looks along -dir; upHint is up unless it looks straight down.
const Y = new THREE.Vector3(0, 1, 0)
export function axes(dir, upHint = Y) {
  const right = new THREE.Vector3().crossVectors(upHint, dir).normalize()
  const up = new THREE.Vector3().crossVectors(dir, right)
  return { right, up }
}

// Where the machine's parts fall across and up the view from `dir`: its middle (world) and its
// half width and height.
export function extents(points, dir, upHint) {
  const { right, up } = axes(dir, upHint)
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity
  for (const p of points) {
    const r = p.dot(right), u = p.dot(up)
    r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u)
  }
  const centre = new THREE.Vector3().addScaledVector(right, (r0 + r1) / 2).addScaledVector(up, (u0 + u1) / 2)
  // the middle's depth: the centre of the points along dir
  let d = 0
  for (const p of points) d += p.dot(dir)
  centre.addScaledVector(dir, d / points.length)
  return { centre, halfW: (r1 - r0) / 2, halfH: (u1 - u0) / 2, right, up }
}

// A perspective camera's place to show the machine from `dir`, its height filling `fitH` of the
// view's and its width at most `fitW` of the view's (more than 1 crops the sides).
export function frame(camera, points, dir, { fitH = 0.9, fitW = 1 } = {}) {
  const { centre, right, up } = extents(points, dir)
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const tv = t * fitH, th = t * camera.aspect * fitW
  const q = new THREE.Vector3()
  let dist = 0
  for (const p of points) {
    q.subVectors(p, centre)
    const f = q.dot(dir)
    dist = Math.max(dist, f + Math.abs(q.dot(right)) / th, f + Math.abs(q.dot(up)) / tv)
  }
  return { target: centre, position: centre.clone().addScaledVector(dir, dist), dist }
}

export function visibleUp(o) {
  for (let p = o; p; p = p.parent) if (p.visible === false) return false
  return true
}

export function dispose(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    for (const m of [].concat(o.material || [])) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose()
      m.dispose()
    }
  })
}

// A renderer that is done with: its GL context goes too, so a page never holds more than it needs.
export function letGo(renderer) {
  renderer.setAnimationLoop(null)
  renderer.dispose()
  renderer.forceContextLoss()
}
