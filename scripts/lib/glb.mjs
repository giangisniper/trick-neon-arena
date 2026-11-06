/**
 * Minimal dependency-free GLB reader/writer used by the arena build scripts.
 * Supports exactly what the arena asset needs: a single BIN buffer, no
 * sparse accessors, no animations/skins/cameras.
 */
import fs from "node:fs";

const COMPONENT = {
  5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4],
};
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString("ascii", 0, 4) !== "glTF") throw new Error(`${file}: not a GLB`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
  const binLen = buf.readUInt32LE(20 + jsonLen);
  const bin = buf.subarray(28 + jsonLen, 28 + jsonLen + binLen);
  return { json, bin, byteLength: buf.length };
}

/** Decode an accessor into a fresh typed array (handles byteStride). */
export function readAccessor({ json, bin }, index) {
  const acc = json.accessors[index];
  const [Ctor, size] = COMPONENT[acc.componentType];
  const n = TYPE_SIZE[acc.type];
  const bv = json.bufferViews[acc.bufferView];
  const stride = bv.byteStride ?? n * size;
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Ctor(acc.count * n);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const get = {
    5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16",
    5125: "getUint32", 5126: "getFloat32",
  }[acc.componentType];
  for (let i = 0; i < acc.count; i++)
    for (let j = 0; j < n; j++) out[i * n + j] = dv[get](base + i * stride + j * size, true);
  return out;
}

export function writeGlb(file, json, bin) {
  const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
  const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "ascii"); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonPadded.length, 0); jh.write("JSON", 4, "ascii");
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binPadded.length, 0); bh.write("BIN\0", 4, "ascii");
  fs.writeFileSync(file, Buffer.concat([head, jh, jsonPadded, bh, binPadded]));
  return total;
}
