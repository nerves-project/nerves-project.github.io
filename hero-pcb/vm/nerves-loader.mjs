// Host-side boot loader for nerves_system_unkernel disk images.
//
// It does what U-Boot or little_loader do on hardware:
//
//   1. Read the Nerves KV store (a U-Boot environment that fwup writes at
//      block 16 of the disk) and pick the active firmware slot.
//   2. Count boots of an unvalidated upgrade (upgrade_available=1) and fall
//      back to the other slot after `bootlimit` failed boots.
//      Nerves.Runtime.validate_firmware() clears upgrade_available.
//   3. Load the kernel from the slot's kernel area (`<slot>.kernel_lba`):
//      a 32-byte NERVESKW header followed by the gzipped unkernel.wasm
//      (scripts/mkunkernelimg.py).
//   4. Return the kernel command line from `<slot>.kernel_args`.
//
// It works on any unkernel BlockDevice, so Node and browsers share it.

export const UBOOT_ENV_OFFSET = 16 * 512;
export const UBOOT_ENV_SIZE = 256 * 512;
export const DEFAULT_BOOTLIMIT = 3;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Read and parse the Nerves KV store. Throws if the CRC does not match. */
export async function readNervesEnv(disk) {
  const buf = new Uint8Array(UBOOT_ENV_SIZE);
  await disk.read(UBOOT_ENV_OFFSET, [buf]);
  const stored = new DataView(buf.buffer).getUint32(0, true);
  const data = buf.subarray(4);
  if (crc32(data) !== stored) {
    throw new Error("Nerves KV store: CRC mismatch. Is this a nerves_system_unkernel disk image?");
  }
  const env = {};
  const text = new TextDecoder().decode(data);
  for (const entry of text.split("\0")) {
    if (entry === "") break;
    const eq = entry.indexOf("=");
    if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1);
  }
  return env;
}

/** Write the Nerves KV store back (same format as fw_setenv). */
export async function writeNervesEnv(disk, env) {
  const buf = new Uint8Array(UBOOT_ENV_SIZE);
  const body = Object.entries(env)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}\0`)
    .join("");
  const bytes = new TextEncoder().encode(body);
  if (bytes.length + 1 > UBOOT_ENV_SIZE - 4) throw new Error("Nerves KV store: too large");
  buf.set(bytes, 4);
  new DataView(buf.buffer).setUint32(0, crc32(buf.subarray(4)), true);
  await disk.write(UBOOT_ENV_OFFSET, [buf]);
  await disk.flush?.();
}

/** Read the kernel from a slot. Returns undefined if the slot holds none. */
export async function readSlotKernel(disk, env, slot) {
  const lba = Number(env[`${slot}.kernel_lba`]);
  if (!Number.isFinite(lba) || lba <= 0) return undefined;
  const offset = lba * 512;
  const header = new Uint8Array(32);
  await disk.read(offset, [header]);
  if (new TextDecoder().decode(header.subarray(0, 8)) !== "NERVESKW") return undefined;
  const dv = new DataView(header.buffer);
  const version = dv.getUint32(8, true);
  const headerLength = dv.getUint32(12, true);
  const length = Number(dv.getBigUint64(16, true));
  const flags = dv.getUint32(24, true);
  if (version !== 1) throw new Error(`kernel slot ${slot}: unknown header version ${version}`);
  const payload = new Uint8Array(length);
  await disk.read(offset + headerLength, [payload]);
  if (!(flags & 1)) return payload;
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Choose the slot, update the boot counter, and load the kernel.
 *
 * Returns { slot, cmdline, kernel, env, fellBack }. `kernel` is undefined
 * when the image has no kernel in the slot; the host then uses the kernel
 * that ships with the unkernel SDK.
 */
export async function nervesBoot(disk, { extra = "", bootlimit = DEFAULT_BOOTLIMIT, countBoot = true, log = () => {} } = {}) {
  const env = await readNervesEnv(disk);
  let slot = env.nerves_fw_active === "b" ? "b" : "a";
  let fellBack = false;

  // countBoot: false for a snapshot restore, which resumes a boot that was
  // already counted, on a disk that must stay as the snapshot left it.
  if (countBoot && env.upgrade_available === "1") {
    const count = Number(env.bootcount ?? 0) + 1;
    const other = slot === "a" ? "b" : "a";
    if (count > bootlimit && env[`${other}.nerves_fw_platform`]) {
      log(`slot ${slot} failed ${count - 1} boots without validation; reverting to slot ${other}`);
      slot = other;
      env.nerves_fw_active = other;
      env.upgrade_available = "0";
      env.bootcount = "0";
      fellBack = true;
    } else {
      env.bootcount = String(count);
    }
    if (!disk.readOnly) await writeNervesEnv(disk, env);
  }

  const args = env[`${slot}.kernel_args`];
  if (!args) throw new Error(`Nerves KV store has no ${slot}.kernel_args`);
  const kernel = await readSlotKernel(disk, env, slot);
  return {
    slot,
    env,
    kernel,
    fellBack,
    cmdline: ["console=hvc0", args, extra].filter(Boolean).join(" "),
  };
}
