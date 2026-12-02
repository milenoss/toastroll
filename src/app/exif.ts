// When a photo was taken, read in the guest's browser before upload (Replay spec, "Capture time").
// Media never passes through the Worker, so this is the only place the original's EXIF is seen.

export type Taken = { src: 'exif'; local: string; offset?: string } | { src: 'file'; at: number } | { src: 'none' };

// DateTimeOriginal (0x9003) and OffsetTimeOriginal (0x9011) from a JPEG's APP1 Exif block. null if absent or malformed.
export function exifTime(buf: ArrayBuffer): { local: string; offset?: string } | null {
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let i = 2;
    while (i + 4 <= v.byteLength) {
      const marker = v.getUint16(i), len = v.getUint16(i + 2);
      if (marker === 0xffda || (marker & 0xff00) !== 0xff00) return null; // image data starts: no Exif before it
      if (marker === 0xffe1 && v.getUint32(i + 4) === 0x45786966) return readTiff(v, i + 10); // "Exif"
      i += 2 + len;
    }
  } catch { /* a read past the end: truncated or not really a JPEG */ }
  return null;
}

// HEIC/HEIF (iPhone originals): the meta box names an 'Exif' item (iinf) and says where its bytes are (iloc). Those bytes are a
// 4-byte offset to a TIFF header, then the same TIFF block a JPEG carries. Returns that item's place in the file, or null.
export function heicExifAt(buf: ArrayBuffer): { at: number; len: number } | null {
  try {
    const v = new DataView(buf), n = (o: number, size: number) => size === 0 ? 0 : size === 2 ? v.getUint16(o) : size === 4 ? v.getUint32(o) : v.getUint32(o) * 2 ** 32 + v.getUint32(o + 4);
    const boxes = (from: number, to: number) => { // [type, body start, box end]
      const out: [string, number, number][] = [];
      for (let i = from; i + 8 <= to;) {
        let size = v.getUint32(i), head = 8;
        if (size === 1) { size = n(i + 8, 8); head = 16; } else if (size === 0) size = to - i;
        if (size < head) break;
        out.push([String.fromCharCode(v.getUint8(i + 4), v.getUint8(i + 5), v.getUint8(i + 6), v.getUint8(i + 7)), i + head, Math.min(i + size, to)]);
        i += size;
      }
      return out;
    };
    const meta = boxes(0, v.byteLength).find(b => b[0] === 'meta');
    if (!meta) return null;
    const kids = boxes(meta[1] + 4, meta[2]), iinf = kids.find(b => b[0] === 'iinf'), iloc = kids.find(b => b[0] === 'iloc');
    if (!iinf || !iloc) return null;
    let id = -1;
    for (const [t, s] of boxes(iinf[1] + 4 + (v.getUint8(iinf[1]) === 0 ? 2 : 4), iinf[2])) {
      const ver = v.getUint8(s);
      if (t !== 'infe' || ver < 2) continue;
      const at = s + 4 + (ver === 2 ? 2 : 4) + 2;
      if (v.getUint32(at) === 0x45786966) { id = ver === 2 ? v.getUint16(s + 4) : v.getUint32(s + 4); break; } // 'Exif'
    }
    if (id < 0) return null;
    const ver = v.getUint8(iloc[1]), a = v.getUint8(iloc[1] + 4), b = v.getUint8(iloc[1] + 5);
    const offSize = a >> 4, lenSize = a & 15, baseSize = b >> 4, idxSize = ver > 0 ? b & 15 : 0;
    let p = iloc[1] + 6;
    const count = ver < 2 ? v.getUint16(p) : v.getUint32(p); p += ver < 2 ? 2 : 4;
    for (let k = 0; k < count; k++) {
      const item = ver < 2 ? v.getUint16(p) : v.getUint32(p); p += ver < 2 ? 2 : 4;
      if (ver > 0) p += 2; // construction method
      p += 2; // data reference index
      const base = n(p, baseSize); p += baseSize;
      const extents = v.getUint16(p); p += 2;
      let first: { at: number; len: number } | null = null;
      for (let e = 0; e < extents; e++) {
        p += idxSize; const off = n(p, offSize); p += offSize; const len = n(p, lenSize); p += lenSize;
        first ??= { at: base + off, len };
      }
      if (item === id) return first;
    }
  } catch { /* a read past the end: not HEIC, or its meta box is further in */ }
  return null;
}

// the Exif item's bytes, as heicExifAt found them
export function heicExifTime(item: ArrayBuffer) {
  try { const v = new DataView(item); return readTiff(v, 4 + v.getUint32(0)); } catch { return null; }
}

function readTiff(v: DataView, t: number) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o: number) => v.getUint16(t + o, le), u32 = (o: number) => v.getUint32(t + o, le);
  const entries = (ifd: number) => Array.from({ length: u16(ifd) }, (_, k) => ifd + 2 + k * 12);
  const ascii = (e: number) => {
    const n = u32(e + 4), at = n > 4 ? u32(e + 8) : e + 8;
    let s = ''; for (let k = 0; k < n; k++) { const c = v.getUint8(t + at + k); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  const exifPtr = entries(u32(4)).find(e => u16(e) === 0x8769);
  if (exifPtr === undefined) return null;
  let date = '', offset = '';
  for (const e of entries(u32(exifPtr + 8))) {
    if (u16(e) === 0x9003) date = ascii(e);
    if (u16(e) === 0x9011) offset = ascii(e);
  }
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(date.trim());
  if (!m || m[1] === '0000') return null;
  const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  return /^[+-]\d\d:\d\d$/.test(offset.trim()) ? { local, offset: offset.trim() } : { local };
}

const isJpeg = (type: string, name: string) => type === 'image/jpeg' || /\.jpe?g$/i.test(name);
const isHeic = (type: string, name: string) => /^image\/hei[cf]/.test(type) || /\.hei[cf]$/i.test(name);

// EXIF first; then the file's own time, trusted only when it is clearly older than the pick
// (a file time of "now" is a library copy or a fresh capture, so it says nothing about the shot).
export async function takenOf(file: Blob, name: string, pickedAt: number, modified?: number): Promise<Taken> {
  if (isJpeg(file.type, name)) {
    const e = exifTime(await file.slice(0, 131072).arrayBuffer());
    if (e) return { src: 'exif', ...e };
  }
  if (isHeic(file.type, name)) { // iPhone originals: the picker keeps HEIC, and its file time is the pick, not the shot
    const at = heicExifAt(await file.slice(0, 131072).arrayBuffer());
    const e = at && at.len < 1e6 ? heicExifTime(await file.slice(at.at, at.at + at.len).arrayBuffer()) : null;
    if (e) return { src: 'exif', ...e };
  }
  if (modified && modified > 0 && pickedAt - modified > 5 * 60e3) return { src: 'file', at: Math.floor(modified / 1000) };
  return { src: 'none' };
}
