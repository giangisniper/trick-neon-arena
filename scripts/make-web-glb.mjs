#!/usr/bin/env node
/**
 * Derives a lightweight web copy of the arena GLB.
 *
 * The source model ships two large PNG textures (felt albedo + normal, ~12 MB)
 * that are referenced by the Felt_Green material, but no mesh in the file has
 * UV coordinates, so they can never be sampled. They would only cost download
 * time and several hundred MB of decoded GPU memory on mobile Safari.
 *
 * This script removes those textures (and nothing else): geometry, node
 * hierarchy, names and all other material parameters are copied byte-for-byte.
 * The source file is read-only and is never modified.
 *
 * Usage: node scripts/make-web-glb.mjs [input.glb] [output.glb]
 */
import fs from "node:fs";
import path from "node:path";

const input = process.argv[2] ?? "public/models/arena_trick_neon.glb";
const output = process.argv[3] ?? "public/models/arena_trick_neon.web.glb";
if (path.resolve(input) === path.resolve(output)) {
  throw new Error("Refusing to overwrite the source GLB.");
}

const buf = fs.readFileSync(input);
if (buf.toString("ascii", 0, 4) !== "glTF") throw new Error("Not a GLB file");

const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));

// 1. Detach textures from every material.
const texKeys = ["baseColorTexture", "metallicRoughnessTexture"];
for (const m of json.materials ?? []) {
  for (const k of texKeys) delete m.pbrMetallicRoughness?.[k];
  for (const k of ["normalTexture", "occlusionTexture", "emissiveTexture"]) delete m[k];
}
const imageViews = new Set((json.images ?? []).map((i) => i.bufferView));
delete json.textures;
delete json.images;
delete json.samplers;

// 2. Rebuild the binary chunk without the image buffer views.
const parts = [];
const remap = new Map();
let offset = 0;
json.bufferViews.forEach((bv, i) => {
  if (imageViews.has(i)) return;
  const data = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
  remap.set(i, { ...bv, byteOffset: offset });
  parts.push(data);
  offset += data.length;
});
const keptOldIdx = [...remap.keys()];
const newIdx = new Map(keptOldIdx.map((o, n) => [o, n]));
json.bufferViews = keptOldIdx.map((o) => remap.get(o));
for (const a of json.accessors) if (a.bufferView != null) a.bufferView = newIdx.get(a.bufferView);
const binOut = Buffer.concat(parts);
const binPadded = Buffer.concat([binOut, Buffer.alloc((4 - (binOut.length % 4)) % 4)]);
json.buffers = [{ byteLength: binPadded.length }];

// KHR_texture_* extensions are not used, nothing else to prune.
json.asset = { ...json.asset, extras: { ...json.asset?.extras, derivedFrom: path.basename(input), note: "textures stripped (no UVs in source)" } };

const jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
const head = Buffer.alloc(12);
head.write("glTF", 0, "ascii"); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonPadded.length, 0); jh.write("JSON", 4, "ascii");
const bh = Buffer.alloc(8); bh.writeUInt32LE(binPadded.length, 0); bh.write("BIN\0", 4, "ascii");
fs.writeFileSync(output, Buffer.concat([head, jh, jsonPadded, bh, binPadded]));
console.log(`${input} (${buf.length} B) -> ${output} (${total} B)`);
