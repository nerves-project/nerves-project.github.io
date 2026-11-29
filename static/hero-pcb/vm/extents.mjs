// Open a compact "extent" disk image (image.mjs packImage) in a browser.
//
// NAME.json lists where the non-zero data of the disk lies; NAME.data holds
// that data in disk order. The data file is fetched with unkernel's HttpBase
// (one streamed request for all of it, then Range requests if that fails),
// and the guest's writes go to a copy-on-write overlay in IndexedDB.

/** A DiskBase that maps disk offsets onto the extents of a data file. */
export class ExtentBase {
  constructor(index, data) {
    if (index.format !== "nerves-unkernel-extents" || index.version !== 1) {
      throw new Error("not a nerves-unkernel extent index");
    }
    this.size = index.size;
    this.identity = `nerves-unkernel-extents:${index.sha256}`;
    this.data = data;
    // [diskStart, diskEnd, dataStart], sorted by diskStart.
    this.map = [];
    let dataPos = 0;
    for (const [off, len] of index.extents) {
      this.map.push([off, off + len, dataPos]);
      dataPos += len;
    }
  }

  // Index of the first extent that ends after `off`.
  #first(off) {
    let lo = 0, hi = this.map.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.map[mid][1] <= off) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  async read(off, len) {
    const out = new Uint8Array(len);
    const end = off + len;
    const pending = [];
    for (let i = this.#first(off); i < this.map.length && this.map[i][0] < end; i++) {
      const [start, stop, dataStart] = this.map[i];
      const from = Math.max(start, off);
      const to = Math.min(stop, end);
      pending.push(
        Promise.resolve(this.data.read(dataStart + (from - start), to - from)).then((bytes) => out.set(bytes, from - off)),
      );
    }
    await Promise.all(pending);
    return out;
  }
}

/**
 * Open NAME.json and NAME.data (URLs relative to the page) as a writable
 * disk. `name` keys the IndexedDB overlay; an overlay saved for other image
 * data is dropped.
 */
export async function openExtentDisk(sdk, url, { name = url, persist = true, log } = {}) {
  const { disk } = await openDeviceDisk(sdk, { extents: url, name, persist, log });
  return disk;
}

/**
 * The device's disk, for both image kinds: `extents` (NAME, for NAME.json and
 * NAME.data) or `image` (a raw disk image read with Range requests). Writes
 * go to a copy-on-write overlay in IndexedDB under `name`.
 *
 * `seed`: replace the overlay with these blocks first ([block, data] pairs,
 * from a saved snapshot), so the disk is exactly as it was then.
 *
 * Returns { disk, store, identity }: the CowDisk, its IdbStore (null without
 * IndexedDB) and the base image's identity (compatibility of saved
 * snapshots).
 */
export async function openDeviceDisk(sdk, { extents, image, name, persist = true, seed, log }) {
  const { HttpBase, CowDisk, IdbStore } = sdk;
  let base;
  if (extents) {
    const index = await (await fetch(`${extents}.json`, { cache: "no-cache" })).json();
    const dataSize = index.extents.reduce((sum, [, len]) => sum + len, 0);
    const data = await HttpBase.open(new URL(`${extents}.data`, location.href).href, { prefetch: dataSize, strict: true, log });
    base = new ExtentBase(index, data);
  } else {
    base = await HttpBase.open(new URL(image, location.href).href, { log });
  }
  const store = persist && typeof indexedDB !== "undefined" ? new IdbStore(name, { log }) : null;
  if (store && seed) await store.seed(seed, base.identity);
  const disk = await new CowDisk(base, { store, log }).open({ onMismatch: "clear" });
  return { disk, store, identity: base.identity };
}
