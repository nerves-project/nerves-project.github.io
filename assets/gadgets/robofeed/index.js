// RoboFeed: TAGBASE's three NFC tag-writing machines (V1, V2, V3), from their CAD models (files/).
//
//   mode="sketch"   the machine drawn in graphite, as a backdrop (sketch.js)
//   mode="view"     the whole machine running, to turn around and look at (live.js)
//   (otherwise)     the machine running, in a band that bleeds off the page (live.js)
//
// Params: machine (v1, v2 or v3), mode, and for the sketch span, span_mobile; ao="0" turns off the
// running machine's ambient occlusion.
import { mountLive } from './live.js'
import { mountSketch } from './sketch.js'

export function mount(figure, ctx) {
  return ctx.params.mode === 'sketch' ? mountSketch(figure, ctx) : mountLive(figure, ctx)
}
