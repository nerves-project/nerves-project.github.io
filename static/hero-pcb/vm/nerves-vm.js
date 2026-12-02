/*
 * nerves-vm.js: run the Nerves machine in a page and report what it does
 * as DOM events. The machine is unkernel: Linux compiled to WebAssembly,
 * with an aarch64 emulator under the Nerves user space.
 *
 *   const vm = new NervesVM({ cols: 80, rows: 30 });
 *   vm.addEventListener("console", (e) => term.write(e.detail.data));
 *   vm.addEventListener("download", (e) => show(e.detail.percent));
 *   vm.start();
 *
 * The firmware is built for nerves_system_unkernel and served as
 * tools/make_image.mjs writes it: firmware.json names the disk image
 * (firmware/<id>.json and .data) and its snapshot. Beside this file are the
 * system's host modules (nerves-loader.mjs, extents.mjs) and the unkernel
 * SDK it was built with (unkernel/web.mjs and its chunks). The kernel is in
 * the disk image.
 *
 * Events (all CustomEvents, the payload is in event.detail):
 *
 *   console   {data, replayed}  raw console output as a string of byte
 *                               values, for a terminal
 *   line      {text, time}      one console line without escape sequences;
 *                               the last lines are kept in vm.log
 *   stage     {stage, label, previous, time, sinceBoot, slot, restored}
 *                               loading (the SDK), downloading (the disk
 *                               image, and the snapshot if it is used),
 *                               restoring, then linux, erlang, ready; reset
 *                               when the guest reboots, off when it powers
 *                               off. With a snapshot: ready with restored:
 *                               true as soon as it runs
 *   download  {loaded, total, percent, bytesPerSecond, secondsLeft,
 *              elapsed, done}   the disk image and the snapshot
 *   snapshot  {phase, message}  start, restored, or skipped / error (and
 *                               then it boots)
 *   disk      {status}          "on": what the machine writes is kept in
 *                               IndexedDB
 *   reset     {}                the guest rebooted; the machine boots again
 *   trial     {slot}            the boot loader starts a slot whose firmware
 *                               is new and not validated yet
 *   revert    {from, to}        the boot loader went back to slot `to`:
 *                               the firmware in `from` had its boot and was
 *                               not validated (see options.bootlimit)
 *   poweroff  {status}          the guest powered off; the machine stopped
 *   power     {on}
 *   gpio      {line, name, label, direction, value, input, on}
 *   error     {message}
 *
 * Hardware. The system's virtual board (unkernel-hw) makes a GPIO chip in
 * the machine and reports its lines to the page over vsock (port 7101).
 * The chip calls them GPIO0 to GPIO27; options.lines names the ones the
 * firmware uses (the same table as in its config/target.exs):
 *
 *   vm.gpio                     the lines by number
 *   vm.setInput(name, level)    drive an input (a button: 1 while pressed)
 *   vm.press(name, ms)
 *
 * The machine has a virtio I2C adapter (/dev/i2c-0), and the devices on
 * its bus are in this page:
 *
 *   vm.attachI2C(address, dev)  dev.write(bytes) gets each write and
 *                               dev.read(length) answers each read; nothing
 *                               attached: no acknowledge
 *   vm.detachI2C(address)
 *
 * Files: vm.putFile(path, bytes) writes a file in the machine, through the
 * system's guest agent (board.sendUpdate uses it). vm.kernel is the
 * unkernel SDK's kernel while the machine runs (exec, fetch, stats...).
 *
 * A restored machine has let go of its buttons (unkernel cannot take a
 * snapshot while a program waits for a GPIO interrupt), so after a restore
 * the firmware is told to take them up again: options.wake is run in the
 * machine, by default "killall -USR2 beam.smp" (see WebDemoNerves.Board).
 *
 * One machine runs per page at a time. A reboot starts the next one in the
 * same page, on the same disk.
 *
 * The boot loader is the system's nerves-loader.mjs, run here before each
 * boot. After an update the new slot is on trial (upgrade_available=1 in
 * the Nerves KV): it is booted options.bootlimit times, once by default,
 * and if the firmware has not validated itself by the boot after that, the
 * loader goes back to the other slot. Both are said on the console, and
 * as "trial" and "revert" events.
 */
"use strict";

(function(global) {

const LABELS = { idle: "Not started", loading: "Loading the emulator",
                 downloading: "Downloading",
                 restoring: "Restoring a snapshot",
                 linux: "Linux", erlang: "Erlang", ready: "IEx",
                 reset: "Rebooting", off: "Powered off" };
const STAGES = [
    { stage: "erlang", match: /^Erlang\/OTP \d+/ },
    { stage: "ready", match: /^iex\(\d+\)> ?$/, prompt: true },
];

/* the firmware's names for the chip's lines (web-demo-nerves,
   config/target.exs) */
const LINES = { LED_READY: "GPIO17", LED_SLOT_A: "GPIO22", LED_SLOT_B: "GPIO23",
                BUTTON_1: "GPIO5", BUTTON_2: "GPIO6", BUTTON_3: "GPIO13" };

const HW_PORT = 7101;   /* unkernel-hw: GPIO lines and LEDs, JSON lines */

/* CSI, OSC and the other escape sequences a console prints */
const ESCAPES = /\x1b(?:\[[0-?]*[ -\/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()#][0-9A-Za-z]|[0-9=<>@-Z\\^_`a-z~])/g;
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f]/g;
function plain(str)
{
    return str.replace(ESCAPES, "").replace(CONTROLS, "");
}

const SPEED_WINDOW_MS = 3000;
const PROGRESS_EVERY_MS = 100;
const TRANSCRIPT_MAX = 1 << 20;

function byteString(bytes)
{
    let s = "", i;
    for (i = 0; i < bytes.length; i += 8192)
        s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return s;
}

function stringBytes(str)
{
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++)
        bytes[i] = str.charCodeAt(i) & 0xff;
    return bytes;
}

class NervesVM extends EventTarget {
    constructor(options) {
        super();
        this.options = Object.assign({
            manifest: "firmware.json",  /* what tools/make_image.mjs wrote */
            sdk: "unkernel/web.mjs",    /* the unkernel SDK's web entry */
            loader: "nerves-loader.mjs",
            extents: "extents.mjs",
            cols: 80,
            rows: 30,
            resetDisk: false,           /* drop the persisted disk first */
            diskName: "jsnerves-unkernel",
            bootlimit: 1,               /* boots new firmware gets to validate itself */
            logLines: 2000,
            snapshot: true,             /* restore one if there is one */
            lines: LINES,
            /* run in a restored machine: the firmware arms its buttons */
            wake: ["killall", "-USR2", "beam.smp"],
        }, options || {});
        this.stage = "idle";
        this.slot = null;
        this.log = [];
        this.download = null;
        this.disk = { status: "off" };
        this.gpio = [];
        this.powered = false;
        this.kernel = null;
        this.manifest = null;
        this._line = "";
        this._transcript = "";
        this._t0 = 0;
        this._bootT0 = 0;
        this._inputs = {};        /* name -> level the page drives */
        this._i2c = new Map();
        this._hw = null;          /* writer of unkernel-hw's connection */
        this._labels = {};        /* "GPIO17" -> "LED_READY" */
        for (const name in this.options.lines)
            this._labels[this.options.lines[name]] = name;
        this._dl = null;
        this._modules = new Map(); /* kernel hash -> compiled module */
        this._stageIndex = -1;
    }

    /* Whether this browser can run the machine: unkernel needs WebAssembly
       JSPI. The SDK's own check (in start()) is more thorough. */
    static supported() {
        return typeof WebAssembly == "object" &&
            typeof WebAssembly.Suspending == "function" &&
            typeof WebAssembly.promising == "function";
    }

    /* Load the SDK, download the firmware and run it. Resolves once the
       machine is running. */
    async start() {
        if (NervesVM._instance)
            throw new Error("NervesVM: only one machine per page");
        NervesVM._instance = this;
        this._t0 = this._bootT0 = performance.now();
        this._setStage("loading");
        try {
            const url = (f) => new URL(f, document.baseURI).href;
            this._sdk = await import(url(this.options.sdk));
            this._loader = await import(url(this.options.loader));
            this._extents = await import(url(this.options.extents));
            const support = await this._sdk.checkSupport();
            if (!support.ok)
                throw new Error("this browser cannot run it: " + support.problems.join("; "));
            if (this.options.resetDisk)
                await this._sdk.resetHttpDisk(this.options.diskName);
            await this._open();
            await this._boot(true);
        } catch (e) {
            this._emit("error", { message: e.message || String(e) });
            throw e;
        }
    }

    get transcript() {
        return this._transcript;
    }

    /* Type into the console (a string of byte values, as a terminal sends) */
    write(str) {
        if (this.kernel)
            this.kernel.write(stringBytes(str));
    }

    /* Write a file in the machine (bytes: a Uint8Array) */
    async putFile(path, bytes) {
        if (!this.kernel)
            throw new Error("NervesVM: the machine is not running");
        const r = await this.kernel.exec("sh", ["-c", 'cat > "$1"', "sh", path], { input: bytes });
        if (r.exitCode !== 0)
            throw new Error("NervesVM: could not write " + path + ": " + (r.stderr || "").trim());
    }

    static async resetDisk(name) {
        const sdk = await import(new URL("unkernel/web.mjs", document.baseURI).href);
        await sdk.resetHttpDisk(name || "jsnerves-unkernel");
    }

    getLine(name) {
        return this.gpio.find(function(l) { return l && l.name === name; });
    }

    /* Drive an input line from outside: 1 (a pressed button) or 0. Before
       the board is connected the level waits and is applied then. */
    setInput(name, level) {
        this._inputs[name] = level ? 1 : 0;
        this._applyInput(name);
    }

    _applyInput(name) {
        const label = this.options.lines[name] || name;
        const m = /^GPIO(\d+)$/.exec(label);
        if (!m || !this._hw)
            return;
        const line = Number(m[1]);
        const l = this.gpio[line];
        if (l)
            l.input = this._inputs[name];
        this._hw.write(JSON.stringify({ type: "gpio", op: this._inputs[name] ? "press" : "release", line: line }) + "\n")
            .catch(function() {});
    }

    press(name, ms) {
        const vm = this;
        this.setInput(name, 1);
        return new Promise(function(resolve) {
            setTimeout(function() {
                vm.setInput(name, 0);
                resolve();
            }, ms === undefined ? 150 : ms);
        });
    }

    attachI2C(address, device) {
        this._i2c.set(address, device);
    }

    detachI2C(address) {
        this._i2c.delete(address);
    }

    /* --- the firmware: disk image and snapshot --- */

    /* Read firmware.json and open the disk. Its data (and the snapshot, if
       it will be used) is downloaded before the machine starts. */
    async _open() {
        const vm = this, sdk = this._sdk;
        const url = (f) => new URL(f, document.baseURI).href;
        const manifest = this.manifest =
            await (await fetch(url(this.options.manifest), { cache: "no-cache" })).json();
        const index = await (await fetch(url(manifest.image + ".json"))).json();

        /* the image's data arrives later: reads wait for it */
        let data = null;
        const arrived = new Promise(function(resolve, reject) { vm._dataArrived = resolve; vm._dataFailed = reject; });
        const base = new this._extents.ExtentBase(index, {
            read: function(off, len) {
                return data ? data.subarray(off, off + len)
                            : arrived.then(function(d) { data = d; return d.subarray(off, off + len); });
            },
        });
        let store = null;
        if (typeof indexedDB != "undefined")
            store = new sdk.IdbStore(this.options.diskName, { log: function() {} });
        this._diskDev = await new sdk.CowDisk(base, { store: store, log: function() {} }).open({ onMismatch: "clear" });
        this.disk = { status: store ? "on" : "off" };

        /* a snapshot fits the disk as it was made: only one nothing was
           written to */
        const pristine = this._diskDev.overlayBlocks === 0;
        const wantSnapshot = this.options.snapshot !== false && manifest.snapshot && pristine;
        this._setStage("downloading");
        this._dl = { start: performance.now(), samples: [], lastEmit: 0, loaded: 0,
                     total: manifest.dataBytes + (wantSnapshot ? manifest.snapshotBytes : 0) };
        const parts = [this._fetchBytes(url(manifest.image + ".data"), manifest.dataBytes)];
        if (wantSnapshot)
            parts.push(this._fetchBytes(url(manifest.snapshot), manifest.snapshotBytes).catch(function(e) {
                vm._emit("snapshot", { phase: "error", message: e.message || String(e) });
                return null;
            }));
        else if (this.options.snapshot !== false && manifest.snapshot)
            this._emit("snapshot", { phase: "skipped", message: "the disk has changes from an earlier run" });
        let got;
        try {
            got = await Promise.all(parts);
        } catch (e) {
            this._dataFailed(e);
            throw e;
        }
        this._dataArrived(got[0]);
        data = got[0];
        this._emitDownload(true);
        this._snapshotGz = got[1] || null;
        if (store)
            this._emit("disk", this.disk);
    }

    async _fetchBytes(url, expected) {
        const res = await fetch(url);
        if (!res.ok)
            throw new Error("HTTP " + res.status + " for " + url);
        const out = new Uint8Array(expected);
        const reader = res.body.getReader();
        let at = 0;
        for (;;) {
            const r = await reader.read();
            if (r.done)
                break;
            if (at + r.value.length > expected)
                throw new Error(url + " is larger than firmware.json says");
            out.set(r.value, at);
            at += r.value.length;
            this._dl.loaded += r.value.length;
            this._emitDownload(false);
        }
        if (at !== expected)
            throw new Error(url + " is " + at + " bytes, firmware.json says " + expected);
        return out;
    }

    _emitDownload(done) {
        const d = this._dl, now = performance.now();
        let rate = null, s0;
        d.samples.push([now, d.loaded]);
        while (d.samples.length > 2 && now - d.samples[0][0] > SPEED_WINDOW_MS)
            d.samples.shift();
        if (!done && now - d.lastEmit < PROGRESS_EVERY_MS)
            return;
        d.lastEmit = now;
        s0 = d.samples[0];
        if (now - s0[0] > 200)
            rate = (d.loaded - s0[1]) / ((now - s0[0]) / 1000);
        this.download = {
            loaded: d.loaded, total: d.total,
            percent: d.total ? Math.min(100, d.loaded / d.total * 100) : 0,
            bytesPerSecond: rate,
            secondsLeft: rate ? Math.max(0, (d.total - d.loaded) / rate) : null,
            elapsed: (now - d.start) / 1000, done: !!done,
        };
        this._emit("download", this.download);
    }

    /* --- running it --- */

    /* Start a machine on the disk: restored from the snapshot (the first
       one, on a pristine disk), or booted. */
    async _boot(first) {
        const vm = this, sdk = this._sdk, disk = this._diskDev;
        let restore = null, kernel = null;
        this._bootT0 = performance.now();

        if (first && this._snapshotGz) {
            this._setStage("restoring");
            this._emit("snapshot", { phase: "start" });
            try {
                const stream = new Blob([this._snapshotGz]).stream().pipeThrough(new DecompressionStream("gzip"));
                restore = sdk.decodeSnapshot(new Uint8Array(await new Response(stream).arrayBuffer()));
                /* the same disk content, but this page's disk object */
                restore.disks = [disk.snapshotState()];
            } catch (e) {
                restore = null;
                this._emit("snapshot", { phase: "error", message: e.message || String(e) });
            }
            this._snapshotGz = null;
        }

        const boot = await this._loader.nervesBoot(disk, { countBoot: !restore, bootlimit: this.options.bootlimit });
        this.slot = boot.slot;
        this._loaderSaid(boot, !!restore);
        const options = {
            kernel: boot.kernel ? await this._module(boot.kernel) : undefined,
            initrd: null,
            cmdline: boot.cmdline,
            disks: [disk],
            i2c: this._i2cBus(),
            memoryMiB: this.manifest.memoryMiB || 256,
            memoryFallbackMiB: [],
        };
        if (restore) {
            try {
                kernel = await sdk.createKernel(Object.assign({}, options, { restore: restore }));
            } catch (e) {
                restore = null;
                this._emit("snapshot", { phase: "error", message: e.message || String(e) });
            }
        }
        if (!kernel)
            kernel = await sdk.createKernel(options);
        this.kernel = kernel;
        /* the kernel has its memory and runs: from here on it is a boot */
        if (!restore)
            this._setStage("linux");
        this._line = "";
        this._stageIndex = restore ? STAGES.length - 1 : -1;
        kernel.resize(this.options.cols, this.options.rows);
        this._listen(kernel);
        if (!this.powered) {
            this.powered = true;
            this._emit("power", { on: true });
        }
        if (restore) {
            /* the console as it was at the snapshot's prompt */
            if (this.manifest.console)
                this._consoleOutput(byteString(new TextEncoder().encode(this.manifest.console)), true);
            this._emit("snapshot", { phase: "restored" });
            this._setStage("ready", { restored: true });
            this._wake(kernel);
        }
        kernel.onOutput(function(bytes) { vm._consoleOutput(byteString(bytes), false); });
        kernel.exited.then(function(result) { vm._exited(kernel, result); });
    }

    /* What the boot loader did about new firmware, on the console and as an
       event: nothing for a slot that is validated */
    _loaderSaid(boot, restored) {
        const slot = boot.slot, other = slot === "a" ? "b" : "a";
        const say = (text) => this._consoleOutput("\r\n\x1b[1mBoot loader: " + text + "\x1b[0m\r\n", false);
        if (boot.fellBack) {
            say("the firmware in slot " + other.toUpperCase() + " was not validated. Going back to slot " + slot.toUpperCase() + ".");
            this._emit("revert", { from: other, to: slot });
        } else if (!restored && boot.env.upgrade_available === "1") {
            say("slot " + slot.toUpperCase() + " has new firmware. Booting it on trial: it has to validate itself.");
            this._emit("trial", { slot: slot });
        }
    }

    /* Compile a kernel once: a reboot into the same slot uses it again */
    async _module(bytes) {
        let key = String(bytes.length);
        if (global.crypto && crypto.subtle)
            key = byteString(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
        if (!this._modules.has(key))
            this._modules.set(key, await this._sdk.loadKernelModule(bytes));
        return this._modules.get(key);
    }

    async _exited(kernel, result) {
        if (this.kernel !== kernel)
            return;
        this.kernel = null;
        this._hw = null;
        try { await this._diskDev.flush(); } catch (e) { /* kept in memory */ }
        if (result.kind === "halt" && result.code === 2) {
            this._emit("reset", {});
            this._setStage("reset");
            try {
                await this._boot(false);
            } catch (e) {
                this._emit("error", { message: e.message || String(e) });
            }
            return;
        }
        this.powered = false;
        for (const l of this.gpio) {
            if (l && l.direction !== "none")
                this._gpioChanged(Object.assign({}, l, { direction: "none", value: 0 }));
        }
        if (result.kind === "halt") {
            this._emit("poweroff", { status: result.code });
            this._setStage("off");
        } else {
            this._emit("error", { message: "the machine stopped: " + result.kind + " (" + (result.reason || result.code) + ")" });
        }
        this._emit("power", { on: false });
    }

    /* --- the board and the firmware's link, over vsock --- */

    _listen(kernel) {
        const vm = this;
        kernel.vsock.listen(HW_PORT, function(conn) { vm._hwConnection(kernel, conn); });
    }

    async _hwConnection(kernel, conn) {
        const writer = conn.writable.getWriter();
        const reader = conn.readable.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "", nl, msg;
        this._hw = writer;
        for (const name in this._inputs)
            if (this._inputs[name])
                this._applyInput(name);
        try {
            for (;;) {
                const r = await reader.read();
                if (r.done)
                    break;
                buffer += r.value;
                while ((nl = buffer.indexOf("\n")) >= 0) {
                    try { msg = JSON.parse(buffer.slice(0, nl)); } catch (e) { msg = null; }
                    buffer = buffer.slice(nl + 1);
                    if (msg && this.kernel === kernel)
                        this._hwMessage(msg);
                }
            }
        } catch (e) { /* the machine went away */ }
        if (this._hw === writer)
            this._hw = null;
    }

    _hwMessage(msg) {
        if (msg.type === "state") {
            const seen = {};
            for (const l of msg.lines) {
                seen[l.line] = true;
                this._hwLine(l);
            }
            for (const l of this.gpio) {
                if (l && !seen[l.line] && l.direction !== "none")
                    this._gpioChanged(Object.assign({}, l, { direction: "none", value: 0 }));
            }
        } else if (msg.type === "line") {
            this._hwLine(msg.line);
        }
    }

    _hwLine(l) {
        const name = this._labels[l.label] || l.label;
        const was = this.gpio[l.line];
        const direction = !l.used ? "none" : l.direction === "output" ? "out" : "in";
        const value = l.used ? (l.value ? 1 : 0) : 0;
        if (was && was.direction === direction && was.value === value)
            return;
        this._gpioChanged({ line: l.line, name: name, label: l.label, direction: direction,
                            value: value, input: this._inputs[name] || 0 });
    }

    _gpioChanged(info) {
        const l = Object.assign({}, info, { on: info.direction === "out" && info.value === 1 });
        this.gpio[l.line] = l;
        this._emit("gpio", l);
    }

    /* The I2C bus the kernel is given: each message goes to the device
       attached at its address, or is not acknowledged. */
    _i2cBus() {
        const devices = this._i2c;
        return {
            write: function(address, data) {
                const dev = devices.get(address);
                if (!dev)
                    return false;
                if (dev.write)
                    dev.write(data);
                return true;
            },
            read: function(address, length) {
                const dev = devices.get(address);
                const bytes = new Uint8Array(length);
                if (!dev)
                    return null;
                if (dev.read)
                    bytes.set(Array.from(dev.read(length) || []).slice(0, length));
                return bytes;
            },
        };
    }

    /* Tell the firmware of a restored machine to take up its buttons. The
       guest agent connects again after a restore, which exec() waits for. */
    async _wake(kernel) {
        const wake = this.options.wake;
        if (!wake || !wake.length)
            return;
        for (let attempt = 0; attempt < 5 && this.kernel === kernel; attempt++) {
            try {
                const r = await kernel.exec(wake[0], wake.slice(1));
                if (r.exitCode === 0)
                    return;
            } catch (e) { /* the agent is not there yet */ }
            await new Promise(function(resolve) { setTimeout(resolve, 300); });
        }
        if (this.kernel === kernel)
            console.warn("NervesVM: could not wake the firmware's buttons");
    }

    /* --- console, stages, events --- */

    _now() {
        return performance.now() - this._t0;
    }

    _emit(name, detail) {
        this.dispatchEvent(new CustomEvent(name, { detail: detail }));
    }

    _setStage(stage, extra) {
        const previous = this.stage;
        this.stage = stage;
        this._emit("stage", Object.assign({
            stage: stage,
            label: LABELS[stage] || stage,
            previous: previous,
            time: this._now(),
            sinceBoot: performance.now() - this._bootT0,
            slot: this.slot,
        }, extra || {}));
    }

    _consoleOutput(str, replayed) {
        let nl, line;
        this._transcript += str;
        if (this._transcript.length > TRANSCRIPT_MAX)
            this._transcript = this._transcript.substring(this._transcript.length - TRANSCRIPT_MAX / 2);
        this._emit("console", { data: str, replayed: !!replayed });
        this._line += str;
        while ((nl = this._line.indexOf("\n")) >= 0) {
            line = plain(this._line.substring(0, nl));
            this._line = this._line.substring(nl + 1);
            this.log.push({ time: this._now(), text: line });
            if (this.log.length > this.options.logLines)
                this.log.shift();
            this._emit("line", { text: line, time: this._now() });
            if (!replayed)
                this._matchStage(line, false);
        }
        /* a prompt does not end with a newline */
        if (!replayed && this._line.length > 0 && this._line.length < 256)
            this._matchStage(plain(this._line), true);
    }

    _matchStage(text, partial) {
        for (let i = this._stageIndex + 1; i < STAGES.length; i++) {
            const s = STAGES[i];
            if (partial && !s.prompt)
                continue;
            if (s.match.test(text)) {
                this._stageIndex = i;
                this._setStage(s.stage);
                return;
            }
        }
    }
}

/* A device with registers, for attachI2C: the first byte of a write is the
   register pointer, the rest goes into the registers; a read returns the
   registers from the pointer on. As in ../nerves-vm.js. */
class I2CRegisters {
    constructor(size) {
        this.registers = new Uint8Array(size || 256);
        this.pointer = 0;
    }

    refresh() {
    }

    /* set registers from reg on: bytes, or a big-endian number of size
       bytes */
    set(reg, value, size) {
        let bytes = value, i;
        if (typeof value == "number") {
            bytes = [];
            for (i = (size || 1) - 1; i >= 0; i--)
                bytes.push((value / Math.pow(256, i)) & 0xff);
        }
        for (i = 0; i < bytes.length; i++)
            this.registers[(reg + i) % this.registers.length] = bytes[i];
    }

    write(bytes) {
        if (bytes.length === 0)
            return;
        this.pointer = bytes[0] % this.registers.length;
        for (let i = 1; i < bytes.length; i++) {
            this.registers[this.pointer] = bytes[i];
            this.pointer = (this.pointer + 1) % this.registers.length;
        }
    }

    read(length) {
        const out = new Uint8Array(length);
        this.refresh();
        for (let i = 0; i < length; i++) {
            out[i] = this.registers[this.pointer];
            this.pointer = (this.pointer + 1) % this.registers.length;
        }
        return out;
    }
}

NervesVM.I2CRegisters = I2CRegisters;
NervesVM.machine = "unkernel";
global.NervesVM = NervesVM;

})(window);
