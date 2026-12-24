// Reads and writes .zip packages, the container of .docx and .xlsx files.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const toBytes = (text) => encoder.encode(text);
export const toText = (bytes) => decoder.decode(bytes);
const LIMIT = 400e6; // unpacked size: stops a small file that unpacks to fill the memory

const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

async function inflate(bytes, size) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { reader.cancel(); throw new Error("This file is damaged."); }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new Error("This file is damaged.");
  return out;
}

/** @returns {Promise<Map<string, Uint8Array>>} the parts by name */
export async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) {
    if (bytes.length > 8 && view.getUint32(0) === 0xD0CF11E0) throw new Error("This file has a password or is in the old .doc or .xls format. Save it as .docx or .xlsx without a password first.");
    throw new Error("This file is damaged or is not the type its name says.");
  }
  const count = view.getUint16(end + 10, true);
  const parts = new Map();
  let total = 0;
  try {
    let p = view.getUint32(end + 16, true);
    for (let k = 0; k < count; k++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw new RangeError();
      const method = view.getUint16(p + 10, true);
      const packed = view.getUint32(p + 20, true);
      const size = view.getUint32(p + 24, true);
      const nameLength = view.getUint16(p + 28, true);
      const local = view.getUint32(p + 42, true);
      const name = toText(bytes.subarray(p + 46, p + 46 + nameLength));
      p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
      if (name.endsWith("/")) continue;
      if ((total += size) > LIMIT) throw new Error("This file is too large to open.");
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = bytes.subarray(start, start + packed);
      if (method === 0) parts.set(name, raw.slice());
      else if (method === 8) parts.set(name, await inflate(raw, size));
      else throw new Error("This file is packed in a way this app can't read.");
    }
  } catch (error) { throw error instanceof RangeError || error instanceof TypeError ? new Error("This file is damaged.") : error; }
  return parts;
}

/** @param {Map<string, Uint8Array|string>} parts */
export async function zip(parts) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of parts) {
    const body = typeof data === "string" ? toBytes(data) : data;
    const packed = await pump(body, new CompressionStream("deflate-raw"));
    const small = packed.length < body.length;
    const stored = small ? packed : body;
    const label = toBytes(name);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    const shared = (v, at) => { // the fields that both headers have, in the same order
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x0800, true); v.setUint16(at + 4, small ? 8 : 0, true); v.setUint16(at + 8, 0x21, true);
      v.setUint32(at + 10, crc32(body), true); v.setUint32(at + 14, stored.length, true); v.setUint32(at + 18, body.length, true); v.setUint16(at + 22, label.length, true);
    };
    shared(head, 4);
    chunks.push(new Uint8Array(head.buffer), label, stored);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    shared(entry, 6);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), label);
    offset += 30 + label.length + stored.length;
  }
  const length = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, parts.size, true); end.setUint16(10, parts.size, true); end.setUint32(12, length, true); end.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...chunks, ...central, new Uint8Array(end.buffer)]).arrayBuffer());
}
