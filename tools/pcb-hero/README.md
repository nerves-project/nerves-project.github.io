# Nerves stackup hero

Interactive WebGL2 hero (`static/hero-pcb/`) that renders the Nerves Starter Kit, a 4-layer
board by Protolux Electronics, as an explodable stack, one copper layer per layer of Nerves:

| Copper | Nerves layer |
| ------ | ------------ |
| F.Cu   | Application  |
| In1.Cu | BEAM         |
| In2.Cu | System       |
| B.Cu   | Tooling      |

Prototype page: `/hero-pcb/` (`static/hero-pcb/index.html`).

## How it's drawn

- **Board**: WebGL2, plates and parts flat-shaded in three tones. The plates are textures drawn
  from the KiCad board (`pcb.json`); the parts are the models of the board's STEP export
  (`parts.bin`, loaded after the first frames, with plain boxes standing in until then and for
  the boards in the distance). An ink pass draws fine lines where
  depth folds, normals turn or one surface meets another, and a heavy brush line round the front
  board's whole silhouette (from a small g-buffer). The boards in the distance get no ink; they fade
  toward the paper colour.
- **Marks**: loops, sketched boxes, highlighter swipes and crayon links are world-space strokes in a
  paint pass, depth-tested against the board. The middle layers get black marker and crayon, the
  bottom layer a white paint pen. Where the Erlang links pass behind a plate they show dashed.
  Linux, U-Boot and Buildroot are handwritten on their plates (in the layer textures).
- **On top**: a 2D canvas draws the project stickers and the NervesHub cloud with its health and
  firmware puffs; the callouts and layer labels are HTML.
- **Motion**: each layer has its own clock and only the active one runs (the Application layer when
  nothing is focused), so only that layer's marks wobble (`boil`, 8 times a second) and move. With
  reduced motion every clock stops.

## The live demo

A "Try Me" sign points at one of the board's buttons. Clicking it (or the button) starts
[jsnerves](https://github.com/lawik/jsnerves)' unkernel machine:
[unkernel](https://github.com/pithings/unkernel) is Linux compiled to WebAssembly, with an
aarch64 emulator under the Nerves user space, and the Nerves system for it is Steffen Deusch's
[nerves_system_unkernel](https://github.com/SteffenDE/nerves_system_unkernel). It runs a Nerves
firmware, restored from a snapshot so it is at the IEx prompt as soon as it has downloaded
(about 43 MB, fetched only on that click).

unkernel needs WebAssembly JSPI: Chrome or Edge 137, Firefox 153, Safari 27, or later. In a
browser without it the panel says so and nothing is downloaded.

- `nerves-demo.js` opens a panel over the hero's left side (on small screens, in place of the
  copy above the board): a progress bar while the firmware downloads, then the terminal.
- `pcb-hero.js` (`setDemo`) smacks the plates together into one board, turns the camera top
  down and takes everything explanatory away. The board's own parts are the machine's hardware
  (`DEMO_BOARD`):

  | Part | In the demo |
  | ---- | ----------- |
  | SW1, SW4 (push buttons) | `BUTTON_1`, `BUTTON_2`: GPIO inputs, 1 while held |
  | SW3 (slide switch) | the power switch, as on the real board: off cuts the machine's power, on starts it again |
  | D18 (white) | power: lit while the machine runs |
  | D2 (green), D3 (red) | `LED_READY`, `LED_SLOT_A`, driven by the firmware |
  | U12 (TMP103) | an I2C temperature sensor at `0x70`; a slider on the board sets what it reads (the machine's I2C adapter is a virtio one, whose devices are the page's) |
  | U9 (the SD NAND the firmware is on) | a card under it says which firmware runs and offers "Update to v1.4.1", "Update to broken firmware", "Downgrade to v1.4.0" and "Revert to previous" |

  The firmware's frame-rate sensor (I2C `0x10`, `WebDemoNerves.Board.fps()`) is there too; it
  has no part. `LED_SLOT_B` has no LED on this board and `BUTTON_3` no button.
- The machine runs in a frame of its own (`vm/frame.html`, which is the site's, not jsnerves'):
  a frame is a clean start for a machine, so power off removes the frame and power on makes a
  new one. A machine that wrote to its disk boots for real when it gets power back (about 8 s,
  log in the terminal); one that did not is restored from the snapshot again.
- Firmware updates are real: the page fetches a fwup delta (about 30 KB, `vm/updates/`), writes
  it to a file in the machine, and the firmware applies it with fwup to the slot that is not
  running and reboots into it (about 10 s). Revert switches back to the other slot.
  The 1.4.1 firmware gives the green LED a heartbeat, so the difference shows on the board.
- So is the automatic revert. New firmware runs on trial: the boot loader (`vm/nerves-loader.mjs`,
  run by the page before each boot) boots a slot that is not validated once, and the next boot
  goes back to the other slot. The firmware validates itself as soon as all its applications
  have started, about a second after the prompt; until then the card offers nothing and counts
  down what the firmware says it has left. Firmware that is not validated 20 s after its Erlang
  VM started reboots (`WebDemoNerves.Validator` in the firmware), and that boot is the revert.
- "Update to broken firmware" shows it. `v1.4.2-broken` is broken on purpose: its application
  waits for a sensor the board does not have and never finishes starting. It boots, prints what
  it waits for, runs out of time and reboots, the boot loader goes back, and the card says so,
  a little over 30 s after the click. A power cut during the trial reverts as well. The page
  takes a version with "broken" in it for one of these: it gets that button, and "Revert to
  previous" is not offered while it is what the other slot holds, since a revert is not a trial.
- Without WebGL2 the terminal still opens, with the LEDs and buttons in a strip under it.
- The log is attached to the console when the prompt is ready (`RingLogger.attach()`), so that
  a button press shows at once.

`static/hero-pcb/vm/` is what jsnerves' `build_site.sh` writes (`nerves-vm.js`,
`board.js`, the terminal, the unkernel SDK, the system's boot loader, the disk image, its
snapshot and the firmware updates), plus the site's `frame.html`. It is built from the sources
pinned in `tools/pcb-hero/demo-sources.env`: jsnerves and the firmware versions (the first is
the one in the disk image, the page offers updates to the others; the broken one is a tag on a
branch of its own). The Nerves system, the
kernel and the unkernel SDK are whatever the firmware's `mix.exs` asks for. To change what the
demo runs, change a pin:

- On `main`, or with a manual run, the `hero demo` workflow (`.github/workflows/hero-demo.yml`)
  rebuilds `vm/` and opens a pull request with it. A pull request that changes a pin gets a
  build only, as a check; the result is an artifact of the run.
- Locally, `tools/pcb-hero/build_demo.sh` does the same build (see its header for what it needs).
  With `DEMO_OUT=<directory>` the result goes there instead of into the site.

To try changes that are not pushed yet, build from local checkouts instead of the pins:

```sh
JSNERVES_DIR=../jsnerves \
DEMO_FIRMWARE_FILES="1.4.0.fw 1.4.1.fw 1.4.2-broken.fw" \
DEMO_SYSTEM_DIR=../web-demo-nerves/deps/nerves_system_unkernel \
  tools/pcb-hero/build_demo.sh
```

A disk image has a new id with every build, so a rebuild replaces `vm/firmware/`. The snapshot
is made in Node.js, without a browser; Node 25 or later has the WebAssembly JSPI that needs,
and the build passes Node 24 the flag for it.

`vm/VERSION` records what the copy was built from. The firmware is
[web-demo-nerves](https://github.com/lawik/web-demo-nerves), on
[lawik/nerves_system_unkernel](https://github.com/lawik/nerves_system_unkernel), a fork of the
system with an I2C adapter. unkernel is by Pooya Parsa (MIT;
its kernel is Linux, GPL-2.0).

## Regenerating the board data

From the board's KiCad file and its STEP export (File > Export > STEP in KiCad's board editor):

```sh
python3 tools/pcb-hero/extract_kicad.py nsk.kicad_pcb static/hero-pcb/pcb.json
pip install cadquery-ocp numpy
python3 tools/pcb-hero/extract_step.py nsk.step static/hero-pcb/parts.bin --cache /tmp/nsk
```

`extract_kicad.py` needs only the Python standard library. `extract_step.py` tessellates every
part of the STEP assembly with its colours (reading a 60 MB STEP file takes about ten minutes;
`--cache` keeps the result), leaves out the board itself and writes one mesh. Parts and models
are matched by position, so the two files have to be of the same board revision. Positions in
`pcb-hero.js` (`DEFAULT_EXTRAS`, `DEMO_BOARD`, `CFG.ports`) and `textures.js` (`LAYER_SOURCES`)
are board millimetres or references of this board.

## Attribution

The Nerves Starter Kit ("Sprout" v0.2) is Copyright 2025 Protolux Electronics, designed by
Gus Workman, licensed under CERN-OHL-S v2 and shown here with permission. `pcb.json` and
`parts.bin` are converted from its design files: the board's copper, pads, silkscreen (with
the Protolux Electronics and Nerves marks on it) and part models, nothing redrawn.

### Logos

Project logos are trademarks of their owners, shown to refer to those projects.
Check with each project before publishing.

- **Phoenix**: mark path from the Phoenix installer templates
  ([phoenixframework/phoenix](https://github.com/phoenixframework/phoenix), MIT), drawn monochrome in Phoenix orange.
- **Membrane**: from `assets/logo.svg` in
  [membraneframework/membrane_core](https://github.com/membraneframework/membrane_core) (Apache-2.0), monochrome.
- **Nx**: the "Nx" wordmark redrawn as thin strokes after the
  [elixir-nx/nx](https://github.com/elixir-nx/nx) logo; the mascot is not used.
- **BEAM Bots**: `static/hero-pcb/logos/beam-bots.svg`, unmodified, from
  [beam-bots/bb](https://github.com/beam-bots/bb) © 2025 James Harton (LicenseRef-Beam-Bots-Logo), used with permission.
- **Elixir Circuits**: `static/hero-pcb/logos/elixir-circuits.png`, the logo from
  [elixir-circuits.github.io](https://elixir-circuits.github.io/).

The project logos are shown as stickers floating over their parts.

The System and Tooling layers mark Linux, U-Boot and Buildroot with plain named squares, not logos.

The hero page credits the board below the illustration.

### Font

The handwritten callouts use [Caveat](https://github.com/googlefonts/caveat) (latin subset, weights 500–700),
self-hosted at `static/hero-pcb/fonts/caveat-latin.woff2` under the SIL Open Font License 1.1
(`static/hero-pcb/fonts/OFL-Caveat.txt`).
