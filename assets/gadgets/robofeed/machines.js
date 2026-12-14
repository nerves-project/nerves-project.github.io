// The three RoboFeed machines: what each is, how it moves and what turns when it does.
//
// A machine runs a program over and over: moves of the tape (mm in ms) and writes (ms). All
// that turns is driven by s, how far the tape has moved (mm): the tape's texture slides along
// it and each roll and roller turns s / r. Times and figures come from TAGBASE's notes where
// they have them: V3's 110 ms move and 255 ms write, V2's ~400 ms write with the tape standing
// still, V1's ~1 s per tag. The rest (V2's move, how V1's second splits) is a fair guess.
import * as THREE from 'three'
import { ACCENT, find, findAll, centre, spinner, tagTape, writtenTile, paperLoop, rfField } from './parts.js'

const PITCH = 30          // mm from one tag to the next on the rolls and the strip
const TILES = 16          // tags in the web's texture: more than the web shows at once

// side: where the camera looks from (world, after turn) when the machine runs in the page.
// sketch: the view of the graphite drawing (dir, and up when it looks straight down), and what
// is drawn on it, in machine mm: centre lines crossing at the parts that turn, dimensions,
// callouts with their leaders, and a title block.
export const MACHINES = {
  v1: {
    file: 'robofeed-v1.glb',
    name: 'V1',
    side: { dir: [0.38, 0.26, 1] },
    rig: rigV1,
  },
  v2: {
    file: 'robofeed-v2.glb',
    name: 'V2',
    turn: Math.PI,        // the rolls toward the camera
    side: { dir: [0.4, 0.3, 1] },
    rig: rigV2,
  },
  v3: {
    file: 'robofeed-v3.glb',
    name: 'V3',
    side: { dir: [0.42, 0.42, -1] },
    sketch: {
      // from straight above: X across the page, Y up it
      dir: [0, 1, 0],
      up: [0, 0, -1],
      // close in and cropped: `span` mm across the picture, with `focus` (machine mm) at `at`
      // (fractions of the picture); on a phone the _mobile ones
      span: 440, focus: [40, 0], at: [0.5, 0.42],
      span_mobile: 300, focus_mobile: [60, 0], at_mobile: [0.45, 0.74],
      centres: [{ at: [-189, 0, 150], r: 118 }, { at: [189, 0, 150], r: 118 }, { at: [-30, 76.5, 134], r: 16 }, { at: [50, 76.5, 134], r: 16 }],
      dims: [
        { from: [-30, 94, 134], to: [50, 94, 134], out: [0, 22, 0], text: '80' },   // the rollers' axes
      ],
      callouts: [
        { at: [10, 79, 114], to: [96, 128], text: 'PN7160 reader' },
        { at: [-30, 85.5, 134], to: [-64, 128], text: 'Roller' },
        { at: [-14, -66, 66], to: [-20, -128], text: 'Raspberry Pi 3B' },
        { at: [161, -48, 112], to: [150, -128], text: 'Tag roll, empty' },
      ],
      title: { at: [40, -116, 0], lines: ['RoboFeed V3', 'Top view · mm'] },
    },
    rig: rigV3,
  },
}

// ---------------------------------------------------------------- the program

const ease = (k) => (1 - Math.cos(Math.PI * k)) / 2

// Where a program is at time t (ms): s (mm), the step and how far into it (k), how many writes
// are done, and the last of them (its step and s).
export function runner(steps) {
  const len = (st) => st.ms ?? st.write
  const total = steps.reduce((t, st) => t + len(st), 0)
  const travel = steps.reduce((d, st) => d + (st.move || 0), 0)
  const writes = steps.filter((st) => st.write).length
  // the last write of a round, and where the tape is when it happens
  let lastOfRound = null
  for (let i = 0, d = 0; i < steps.length; i++) {
    d += steps[i].move || 0
    if (steps[i].write) lastOfRound = { step: steps[i], s: d }
  }

  return {
    total,
    at(t) {
      const rep = Math.floor(t / total)
      let r = t - rep * total, s = rep * travel, done = rep * writes
      let last = rep > 0 && lastOfRound ? { step: lastOfRound.step, s: (rep - 1) * travel + lastOfRound.s } : null
      for (const st of steps) {
        const ms = len(st)
        if (r < ms) {
          const k = r / ms
          if (st.move) s += st.move * ease(k)
          return { s, step: st, k, done, last }
        }
        r -= ms
        if (st.move) s += st.move
        if (st.write) { done++; last = { step: st, s } }
      }
      return { s, step: steps[0], k: 0, done, last }
    },
  }
}

// ---------------------------------------------------------------- shared

// The web between the rolls: its own copy of the tape, which marks tags as they are written.
// readerU: where the reader's centre is along the web, in the web's texture units.
function web(mesh, readerU) {
  const tile = mesh.material.map.image
  const tape = tagTape(tile, TILES)
  mesh.material = mesh.material.clone()
  mesh.material.map = tape.texture
  // the tag at the reader when s = 0 is tile 0; the ones after it are written already
  const o0 = 0.5 - readerU
  for (let j = 0; j < TILES / 2; j++) tape.mark(j, true)
  return {
    tile,
    move(s) { tape.setOffset(o0 - s / PITCH) },
    // the tag under the reader at s is written; the one leaving view upstream is cleared
    written(s) {
      const j = Math.round(-s / PITCH)
      tape.mark(j, true)
      tape.mark(j - TILES / 2, false)
    },
  }
}

// A roll's outer layer of tags, shown written (the take-up roll) or as they are.
function rollTags(roll, tile, written) {
  const outer = findAll(roll, /outer layer/)[0]
  if (!outer) return
  outer.material = outer.material.clone()
  outer.material.map = written ? writtenTile(tile) : outer.material.map
}

// ---------------------------------------------------------------- V3

// Two NEMA 17s turn the spools on their discs; the web runs from the full roll (left) round two
// rollers, past the PN7160 module standing between them, to the empty roll.
function rigV3(root) {
  const fullRoll = find(root, /^Tag Roll Full/), emptyRoll = find(root, /^Tag Roll Empty/)
  const fullHub = find(root, /^Spool Hub:?1$/), emptyHub = find(root, /^Spool Hub:?2$/)
  const webMesh = find(root, /^NFC tag web$/)

  // The disc's fasteners and the bearing's top plate turn with the spool.
  const turning = findAll(root, /^(Disc to hub|Lazy Susan to disc|Lazy Susan washer M4 \(bottom\)|Insert M4x4|Insert M3x5)/)
    .filter((o) => o.parent && !/^(Disc to hub|Lazy Susan|Insert)/.test(o.parent.name.replace(/_/g, ' ')))
  const nearAxis = (x) => turning.filter((o) => { const c = centre(o); return Math.hypot(c[0] - x, c[1]) < 60 && c[2] > 45 })
  const topPlate = (bearing) => [...bearing.children].sort((a, b) => size(b) - size(a))[0]

  const spool = (roll, hub, bearingRe) => {
    const c = centre(roll)
    const box = new THREE.Box3().setFromObject(roll)
    const r = (box.max.x - box.min.x) * 500         // outer radius of the tags, mm
    const parts = [roll, hub, ...nearAxis(c[0])]
    const bearing = findAll(root, bearingRe)[0]
    if (bearing) parts.push(topPlate(bearing))
    return { r, s: spinner(root, parts, [c[0], c[1], 0], [0, 0, 1]) }
  }
  const full = spool(fullRoll, fullHub, /^Lazy Susan Bearing .*:?1$/)
  const empty = spool(emptyRoll, emptyHub, /^Lazy Susan Bearing .*:?2$/)
  const rollers = [find(root, /^Roller:?1$/), find(root, /^Roller:?2$/)].map((o) => {
    const c = centre(o)
    return spinner(root, [o], c, [0, 0, 1])
  })

  // The reader sits at X 10 mm; the web is at u 6.823 at X 0 and 7.489 at X 20.
  const tape = web(webMesh, 7.156)
  rollTags(fullRoll, tape.tile, false)
  rollTags(emptyRoll, tape.tile, true)

  const field = rfField({ from: [10, 79.4, 88], to: [10, 97.4, 88], glow: [10, 98.9, 88], radius: 14 })
  root.add(field.group)

  // The check mark on the Pi's lid lights up with each tag written.
  const inlay = find(root, /checkmark inlay/)
  inlay.material = inlay.material.clone()
  inlay.material.emissive = new THREE.Color(ACCENT)
  inlay.material.emissiveIntensity = 0
  let flash = 0

  return {
    program: [{ move: PITCH, ms: 110 }, { write: 255 }],
    apply(s) {
      tape.move(s)
      full.s.set(-s / full.r)          // both spools turn clockwise seen from above
      empty.s.set(-s / empty.r)
      for (const r of rollers) r.set(-s / 9)
    },
    written(s) { tape.written(s); flash = 1 },
    frame(t, dt, writing) {
      field.update(t, writing ? 1 : 0, dt)
      flash = Math.max(0, flash - dt * 3)
      inlay.material.emissiveIntensity = flash * 2.2
    },
  }
}

// ---------------------------------------------------------------- V2

// A real roll on a horizontal axis: the web runs from the full roll (+X) down under two guide
// rollers, over the NXP PN7160 board on the Pi, and up to the empty roll, which the stepper turns.
function rigV2(root) {
  const fullRoll = find(root, /^Full:?1$/), emptyRoll = find(root, /^Empty:?1$/)
  const webMesh = findAll(find(root, /^Label Web/), /^NFC tag tape/).find((o) => o.isMesh)
  const byX = (re, x) => findAll(root, re).find((o) => Math.abs(centre(o)[0] - x) < 30)

  const roll = (o, extra) => {
    const c = centre(o)
    const box = new THREE.Box3().setFromObject(o)
    const r = (box.max.y - box.min.y) * 500
    return { r, s: spinner(root, [o, ...extra.filter(Boolean)], [c[0], 0, c[2]], [0, 1, 0]) }
  }
  const fx = centre(fullRoll)[0], ex = centre(emptyRoll)[0]
  const full = roll(fullRoll, [byX(/^3:?2$/, fx), byX(/^Spool Cone Flange/, fx)])
  const empty = roll(emptyRoll, [byX(/^3:?3$/, ex), byX(/^Spool Cone Flange/, ex),
    findAll(find(root, /^Stepper Motor/), /^Axle/)[0]])
  const guides = findAll(root, /^Guide Roller/).filter((o) => /Roller:?\d$/.test(o.name.replace(/_/g, ' ')))
    .map((g) => {
      const sleeve = findAll(g, /^Sleeve/).find((o) => o.isMesh)
      return spinner(root, [sleeve], centre(sleeve), [0, 1, 0])
    })

  // The reader is under the middle of the web; the web is at u 3.543 at X 71.4, 30 mm per tag.
  const tape = web(webMesh, 3.543 + 71.4 / PITCH)
  rollTags(fullRoll, tape.tile, false)
  rollTags(emptyRoll, tape.tile, true)

  const field = rfField({ from: [0, 12, 67.2], to: [0, 12, 84.3], glow: [0, 12, 85.7], radius: 16 })
  root.add(field.group)

  return {
    program: [{ move: PITCH, ms: 300 }, { write: 400 }],
    apply(s) {
      tape.move(s)
      full.s.set(-s / full.r)
      empty.s.set(-s / empty.r)
      for (const g of guides) g.set(s / 11)
    },
    written(s) { tape.written(s) },
    frame(t, dt, writing) { field.update(t, writing ? 1 : 0, dt) },
  }
}

// ---------------------------------------------------------------- V1

// An endless band of paper over two spools, with five tags. The stepper turns the left spool
// through a GT2 belt; the PN532 HAT on the Pi reads up through the band's bottom run. For each
// tag the band overshoots a little, comes back to it and writes; after the fifth it goes round.
function rigV1(root) {
  const band = find(root, /^Test Band$/)
  const paper = findAll(band, /^Band/).find((o) => o.isMesh)
  const strip = findAll(band, /^Strip/).find((o) => o.isMesh)
  const tapes = findAll(band, /^Tape/).filter((o) => o.isMesh)
  const mm = (o) => {
    const b = new THREE.Box3().setFromObject(o)
    return { x0: b.min.x * 1000, x1: b.max.x * 1000, y0: -b.max.z * 1000, y1: -b.min.z * 1000, z0: b.min.y * 1000, z1: b.max.y * 1000 }
  }
  const p = mm(paper), st = mm(strip)
  const r = (p.z1 - p.z0) / 2, axisZ = (p.z0 + p.z1) / 2, spoolX = p.x1 - r
  const along = (x) => x + spoolX            // the top run, from its left end
  const loop = paperLoop({
    spoolX, axisZ, r, y0: p.y0, y1: p.y1,
    strip: strip.material.map.image,
    stripAt: along(st.x0),
    tags: { count: 5, pitch: (st.x1 - st.x0) / 5 },
    tape: tapes.map((t) => { const b = mm(t); return [along(b.x0), along(b.x1)] }),
  })
  band.visible = false
  root.add(loop.group)

  const turn = r - 0.35                        // the spools' radius under the band
  const spools = [find(root, /^Spool:?1$/), find(root, /^Spool:?2$/)].map((o) => {
    const c = centre(o)
    const extra = c[0] < 0 ? [find(root, /^GT2 Pulley 20T:?2$/)] : []
    return spinner(root, [o, ...extra], [c[0], 0, axisZ], [0, 1, 0])
  })
  const motorPulley = find(root, /^GT2 Pulley 20T:?1$/)
  const pulley = spinner(root, [motorPulley], centre(motorPulley), [0, 1, 0])

  // The reader: the PN532's coil, under the band's bottom run.
  const coil = centre(find(root, /^Coil$/))
  const readerX = coil[0], readerY = (p.y0 + p.y1) / 2
  const field = rfField({ from: [readerX, readerY, coil[2] + 1], to: [readerX, readerY, p.z0 - 0.6], glow: [readerX, readerY, p.z0 - 0.3], radius: 14 })
  root.add(field.group)

  // Along the loop: the reader is on the bottom run, which goes -X.
  const pitch = (st.x1 - st.x0) / 5
  const readerAt = 2 * spoolX + Math.PI * r + (spoolX - readerX)
  const tagAt = (k) => along(st.x0) + (k + 0.5) * pitch
  const start = readerAt - tagAt(4) - pitch    // tag 4 (the last on the strip) comes first
  const program = []
  for (let k = 4; k >= 0; k--) {
    program.push({ move: pitch + 6, ms: 300, tag: k }, { move: -6, ms: 150, tag: k }, { write: 550, tag: k })
  }
  program.push({ move: loop.length - 5 * pitch, ms: 1600 })

  return {
    program,
    apply(s, at) {
      loop.move(start + s)
      for (const sp of spools) sp.set(s / turn)
      pulley.set(s / turn)                     // 20 teeth to 20: the motor turns as the spool
      // a tag is written again each round: it shows as new while it comes up to the reader
      // (on the band's underside, out of sight from above)
      if (at.step.move && at.step.tag != null) loop.mark(at.step.tag, false)
    },
    written(s, step) { loop.mark(step.tag, true) },
    frame(t, dt, writing) { field.update(t, writing ? 1 : 0, dt) },
  }
}

function size(o) {
  return new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).length()
}
