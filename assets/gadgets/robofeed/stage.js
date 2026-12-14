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
