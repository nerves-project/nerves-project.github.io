// A machine running in the page: a band that bleeds off the side of the column, with no
// background, so the machine stands on the page itself and casts its shadow on it.
//
// One machine runs at a time. The band most in view is the live one: when it changes, the
// machine that was live drives out to the left and is let go (its model, its GL context), and
// the new one is loaded and comes in from the right. It runs at real time; the one control is
// a small pause button, which holds for all of them.
//
// mode="view" is the whole machine to look at: it turns slowly until it is dragged, a drag
// turns it, the wheel or a pinch zooms, a double click puts it back, and V1, V2 and V3 can be
// switched between.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MACHINES, runner } from './machines.js'
import { loader, placeOnFloor, flatten, frame, extents, dispose, letGo } from './stage.js'

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches
const IN_MS = 1800, OUT_MS = 900
const LIVE_AT = 0.4      // how much of a band must be in view for it to take over
const FILL = 0.97        // of the band's height the machine fills, at the least
const WIDE = 1.3         // band widths the machine spans, at the least: the right of it is cut off
const LEFT = 0.05        // where its left end is, across the band
const HOME = [0.55, 0.42, 0.62]   // where a view looks from, to begin with
// Light on the reader's machine: a running machine draws at 30 frames a second (its moves are
// slow), at full rate only while it slides in or out or is being turned; and at most 1.5
// device pixels a pixel. (Its shading, the ambient occlusion, goes blotchy at any less.)
const FRAME_MS = 1000 / 30 - 4   // the 4: a frame that comes a little early still counts
const PIXELS = 1.5

const bands = []
let active = null
let playing = !REDUCED

export function mountLive(figure, { stage, files, params }) {
  const def = MACHINES[params.machine] || MACHINES.v3
  bands.push(new Band(figure, stage, def, files, params))
}

// The band most in view (and enough of it) becomes the live one.
function choose() {
  let best = null
  for (const b of bands) if (b.seen >= LIVE_AT && (!best || b.seen > best.seen)) best = b
  if (!best || best === active) return
  const was = active
  active = best
  was?.leave()
  best.enter()
}

function setPlaying(on) {
  playing = on
  for (const b of bands) { b.paintButton(); b.live?.wake() }
}

const ICONS = {
  play: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4.5 2.8v10.4l8.5-5.2z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 3h2.8v10H4zM9.2 3H12v10H9.2z" fill="currentColor"/></svg>',
}

class Band {
  constructor(figure, stage, def, files, params) {
    Object.assign(this, { figure, stage, def, files, params, seen: 0, onScreen: false, live: null })
    this.button = document.createElement('button')
    this.button.type = 'button'
    this.button.className = 'tb-toggle'
    this.button.addEventListener('click', () => setPlaying(!playing))
    stage.append(this.button)
    this.paintButton()

    // a view can show any of the machines
    if (params.mode === 'view') {
      this.tabs = document.createElement('div')
      this.tabs.className = 'tb-tabs'
      this.tabs.setAttribute('role', 'group')
      this.tabs.setAttribute('aria-label', 'Machine')
      for (const [id, d] of Object.entries(MACHINES)) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = d.name
        b.dataset.id = id
        b.addEventListener('click', () => this.show(id))
        this.tabs.append(b)
      }
      stage.append(this.tabs)
      this.paintTabs()
    }

    const steps = Array.from({ length: 21 }, (_, i) => i / 20)
    new IntersectionObserver(([e]) => {
      this.onScreen = e.isIntersecting
      // the share of the band in view, or of the window if the band is taller than it
      const h = Math.min(e.boundingClientRect.height, e.rootBounds?.height || innerHeight)
      this.seen = h ? e.intersectionRect.height / h : 0
      this.live?.wake()
      choose()
    }, { threshold: steps }).observe(figure)
  }

  paintButton() {
    this.button.innerHTML = playing ? ICONS.pause : ICONS.play
    this.button.setAttribute('aria-label', `${playing ? 'Pause' : 'Run'} machine ${this.def.name}`)
  }

  paintTabs() {
    for (const b of this.tabs.children) b.setAttribute('aria-pressed', MACHINES[b.dataset.id] === this.def)
  }

  // Another machine in this band: the one on show goes, the new one comes in.
  show(id) {
    if (MACHINES[id] === this.def) return
    this.def = MACHINES[id]
    this.paintTabs()
    this.paintButton()
    const was = this.live
    this.live = null
    was?.goOut(() => was.destroy(), { switching: true })
    if (active === this) this.enter()
  }

  async enter() {
    if (this.live) { this.live.stay(); return }      // it was on its way out: back it comes
    const live = new Live(this)
    this.live = live
    try {
      await live.load()
    } catch (err) {
      console.error(`tagbase ${live.def.name}:`, err)
      live.destroy()
      if (this.live === live) this.live = null
      return
    }
    if (live.gone) return                              // let go while it loaded
    if (active !== this) { live.destroy(); if (this.live === live) this.live = null; return }
    live.comeIn()
  }

  leave() {
    const live = this.live
    if (!live) return
    live.goOut(() => {
      live.destroy()
      if (this.live === live) this.live = null
    })
  }
}

class Live {
  constructor(band) {
    this.band = band
    this.def = band.def
    this.url = band.files[band.def.file]
    const canvas = document.createElement('canvas')
    canvas.className = 'tb-live'
    canvas.setAttribute('aria-hidden', 'true')
    band.stage.prepend(canvas)
    this.canvas = canvas

    // low-power: a decoration should not wake a laptop's second GPU
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(devicePixelRatio, PIXELS))
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.3
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    this.renderer = renderer

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    scene.environment = this.env
    scene.environmentIntensity = 0.6
    this.sun = new THREE.DirectionalLight(0xfff4e8, 2.4)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0002
    this.sun.shadow.normalBias = 0.0015
    this.rim = new THREE.DirectionalLight(0xfff8ee, 0.9)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6257, 0.5))
    // the machine, its floor and its lights slide in and out together, so the shadow map
    // stays as it is while it moves
    this.slide = new THREE.Group()
    this.slide.add(this.sun, this.sun.target, this.rim, this.rim.target)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.22 }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.0005
    ground.receiveShadow = true
    this.slide.add(ground)
    scene.add(this.slide)
    this.scene = scene

    this.camera = new THREE.PerspectiveCamera(24, 1, 0.005, 30)
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 2, type: THREE.HalfFloatType }))
    this.composer.addPass(new RenderPass(scene, this.camera))
    this.ao = new GTAOPass(scene, this.camera, 1, 1)
    this.ao.updateGtaoMaterial({ radius: 0.035, distanceExponent: 1.5, thickness: 0.04, scale: 1.2, samples: 12 })
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
    const hide = this.ao.overrideVisibility.bind(this.ao)
    this.ao.overrideVisibility = () => { hide(); scene.traverse((o) => { if (o.userData.noAO) o.visible = false }) }
    this.ao.enabled = band.params.ao !== '0'
    this.composer.addPass(this.ao)
    this.composer.addPass(new OutputPass())

    // a view: the reader turns it
    if (band.params.mode === 'view') {
      canvas.classList.add('tb-live--view')
      canvas.removeAttribute('aria-hidden')
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `Machine ${this.def.name}, a 3D model that can be turned around`)
      const controls = new OrbitControls(this.camera, canvas)
      controls.enableDamping = true
      controls.dampingFactor = 0.08
      controls.enablePan = false
      controls.maxPolarAngle = Math.PI * 0.48     // not under the floor
      controls.autoRotateSpeed = 0.5
      canvas.style.touchAction = 'pan-y'          // a finger turns it sideways and scrolls the page up and down
      controls.addEventListener('start', () => { this.touched = this.held = true; this.wake() })
      controls.addEventListener('end', () => { this.held = false; this.smoothUntil = performance.now() + 1000 })   // damping
      controls.addEventListener('change', () => { this.dirty = 2; this.wake() })
      canvas.addEventListener('dblclick', () => { this.touched = false; this.aim(); this.wake() })
      this.controls = controls
    }

    this.tm = 0             // machine time, ms
    this.done = 0
    this.motion = null      // { from, to, t0, ms, ease, then }: the slide in or out
    this.offset = 0         // the slide, in camera widths
    this.last = 0
    this.awake = false
    this.dirty = 0
    this.resize = this.resize.bind(this)
    this.ro = new ResizeObserver(this.resize)
    this.ro.observe(canvas)
  }

  async load() {
    const { def } = this
    const gltf = await loader.loadAsync(this.url)
    if (this.gone) { dispose(gltf.scene); return }
    const root = gltf.scene
    root.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      const m = o.material
      if (m.metalness > 0.5) m.roughness = Math.min(m.roughness, 0.4)
      else if (m.metalness < 0.1) m.roughness = Math.max(m.roughness, 0.55)
    })
    this.rig = def.rig(root)
    root.traverse((o) => { if (o.userData.noAO) o.castShadow = false })
    const placed = placeOnFloor(root, def.turn)
    flatten(root)          // after placeOnFloor, which samples the meshes as they came
    this.root = root
    this.points = placed.points
    this.slide.add(root)
    this.run = runner(this.rig.program)
    this.rig.apply(0, this.run.at(0))

    const r = placed.radius, L = r * 3, c = new THREE.Vector3(0, placed.size.y / 2, 0)
    this.sun.target.position.copy(c)
    this.sun.position.copy(c).add(new THREE.Vector3(0.45, 1.0, 0.5).normalize().multiplyScalar(L))
    this.rim.target.position.copy(c)
    this.rim.position.copy(c).add(new THREE.Vector3(-0.6, 0.5, -0.8).normalize().multiplyScalar(L))
    const sc = this.sun.shadow.camera, ext = r * 1.3
    sc.left = sc.bottom = -ext
    sc.right = sc.top = ext
    sc.near = L * 0.2
    sc.far = L * 2.5
    sc.updateProjectionMatrix()
    this.ao.updateGtaoMaterial({ radius: r * 0.1, thickness: r * 0.11 })
    this.camera.near = r * 0.02
    this.camera.far = r * 20
    this.dir = new THREE.Vector3(...(this.controls ? HOME : def.side.dir)).normalize()
    this.resize()
  }

  // Close in: the machine fills the band, its near end just inside the column's edge and the
  // rest running off to the right (WIDE band widths in all), cropped a little at the top and
  // bottom if it must be. An illustration beside the story, not the whole machine.
  aim() {
    if (!this.points) return
    const cam = this.camera
    if (this.controls) { this.aimView(); return }
    const view = frame(cam, this.points, this.dir, { fitH: FILL, fitW: 100 })
    const target = view.target.clone()
    const { right } = extents(this.points, this.dir)
    let dist = view.dist
    const place = () => {
      cam.position.copy(target).addScaledVector(this.dir, dist)
      cam.lookAt(target)
      cam.updateMatrixWorld()
      cam.updateProjectionMatrix()
    }
    place()
    for (let i = 0; i < 3; i++) {
      // nearer, until it is WIDE band widths across (it never gets smaller than its height fit)
      const [x0, x1] = across(this.points, cam)
      const wide = (x1 - x0) / 2
      if (wide < WIDE) { dist *= wide / WIDE; place() }
      // and sideways, until its left end is at LEFT of the band
      const halfW = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect
      target.addScaledVector(right, (across(this.points, cam)[0] - (2 * LEFT - 1)) * halfW)
      place()
    }
    // A slide of 1 moves the machine one band width, along the floor, to the right. It comes
    // in from just past the right edge and goes out until its right end has gone past the left.
    const [x0, x1] = across(this.points, cam)
    const halfW = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect
    this.inFrom = (1 - x0) / 2 + 0.03
    this.outTo = -((x1 + 1) / 2 + 0.03)
    this.slideBy = new THREE.Vector3(right.x, 0, right.z).normalize().multiplyScalar(2 * halfW)
  }

  // A view: all of the machine, in the middle of the band. Once the reader has turned it, a
  // new size of the band keeps their angle.
  aimView() {
    const cam = this.camera, controls = this.controls
    const view = frame(cam, this.points, this.dir, { fitH: 0.8, fitW: 0.84 })
    if (!this.touched) {
      controls.target.copy(view.target)
      cam.position.copy(view.position)
    }
    cam.updateProjectionMatrix()
    controls.minDistance = view.dist * 0.25
    controls.maxDistance = view.dist * 1.6
    controls.update()
    // it comes in from a little to the right, and goes a little to the left
    const { right } = extents(this.points, this.dir)
    const halfW = view.dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect
    this.inFrom = 0.12
    this.outTo = -0.12
    this.slideBy = new THREE.Vector3(right.x, 0, right.z).normalize().multiplyScalar(2 * halfW)
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(w, h)
    this.camera.aspect = w / h
    this.aim()
    this.renderer.shadowMap.needsUpdate = true
    this.dirty = 3
    this.wake()
  }

  // From off the right edge to its place.
  comeIn() {
    this.band.figure.classList.add('tb-on')
    this.renderer.shadowMap.needsUpdate = true
    if (REDUCED) { this.offset = 0; this.canvas.style.opacity = 1 }
    else this.motion = { from: this.inFrom, to: 0, t0: performance.now(), ms: IN_MS, ease: (k) => 1 - (1 - k) ** 3 }
    this.wake()
  }

  // Off to the left, then `then`. On a switch to another machine the band's controls stay.
  goOut(then, { switching = false } = {}) {
    if (!switching) this.band.figure.classList.remove('tb-on')
    if (!this.root || REDUCED) { then(); return }
    this.motion = { from: this.offset, to: this.outTo, t0: performance.now(), ms: OUT_MS, ease: (k) => k * k * k, then }
    this.leaving = true
    this.wake()
  }

  // Called back while on its way out.
  stay() {
    if (!this.leaving) return
    this.leaving = false
    this.band.figure.classList.add('tb-on')
    this.motion = { from: this.offset, to: 0, t0: performance.now(), ms: IN_MS * 0.6, ease: (k) => 1 - (1 - k) ** 3 }
    this.wake()
  }

  wake() {
    if (this.awake || this.gone || !this.root) return
    if (!this.band.onScreen && !this.motion) return
    this.awake = true
    this.last = 0
    this.renderer.setAnimationLoop((t) => this.frame(t))
  }

  sleep() {
    this.awake = false
    this.renderer.setAnimationLoop(null)
  }

  frame(now) {
    // between frames at 30 a second, nothing: the next one catches up on the time
    const smooth = this.motion || this.held || now < (this.smoothUntil || 0)
    if (!smooth && this.drawn && now - this.drawn < FRAME_MS && this.band.onScreen) return
    const dt = Math.min(100, now - (this.last || now))
    this.last = now
    let moving = false

    if (this.motion) {
      const m = this.motion, k = Math.min(1, (now - m.t0) / m.ms)
      this.offset = m.from + (m.to - m.from) * m.ease(k)
      // fade in over the first part of the way in, out over the last of the way out
      const shown = 1 - Math.min(1, this.offset / (this.offset > 0 ? this.inFrom : this.outTo))
      this.canvas.style.opacity = Math.min(1, shown * 1.6).toFixed(3)
      this.slide.position.copy(this.slideBy).multiplyScalar(this.offset)
      // the shadow map moves with it as it is; only where it falls must follow (three.js works
      // that out only when it draws the map again)
      this.scene.updateMatrixWorld()
      this.sun.shadow.updateMatrices(this.sun)
      moving = true
      if (k >= 1) {
        this.motion = null
        if (m.then) { m.then(); return }
      }
    }

    if (this.controls) {
      this.controls.autoRotate = playing && !this.touched
      if (this.controls.update(dt / 1000)) moving = true
    }

    if (playing) {
      this.tm += dt
      const at = this.run.at(this.tm)
      this.rig.apply(at.s, at)
      if (at.done > this.done) {
        if (at.last) this.rig.written(at.last.s, at.last.step)
        this.done = at.done
      }
      this.rig.frame(this.tm / 1000, dt / 1000, !!at.step.write)
      // the rolls and spools have turned: their shadows (on the floor and on themselves) with them
      this.renderer.shadowMap.needsUpdate = true
      moving = true
    }

    if (moving) this.dirty = 2
    if (!this.band.onScreen && !this.motion) { this.sleep(); return }
    if (this.dirty-- > 0) { this.composer.render(); this.drawn = now }
    else this.sleep()
  }

  destroy() {
    if (this.gone) return
    this.gone = true
    this.ro.disconnect()
    this.controls?.dispose()
    if (this.root) dispose(this.root)
    this.env.dispose()
    this.composer.dispose?.()
    this.ao.dispose?.()
    letGo(this.renderer)
    this.canvas.remove()
  }
}

// Where the points fall across the camera's view: the least and greatest x, -1 to 1.
function across(points, cam) {
  const v = new THREE.Vector3()
  let x0 = Infinity, x1 = -Infinity
  for (const p of points) {
    const x = v.copy(p).project(cam).x
    if (x < x0) x0 = x
    if (x > x1) x1 = x
  }
  return [x0, x1]
}
