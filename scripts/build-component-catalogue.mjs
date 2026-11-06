#!/usr/bin/env node
/**
 * Builds the architectural component catalogue (Task 3.8). Read-only on every asset.
 *   node scripts/build-component-catalogue.mjs            -> registry (scripts/data), docs/components/catalogue.json, INDEX.md, per-microsector catalogues
 * Run `node scripts/build-arena-variants.mjs` first if the pipeline changed (it refreshes scripts/generated/access-components.manifest.json).
 */
import fs from "node:fs";
import path from "node:path";
import { loadSources, collectComponents, assignIds, enrich, SECTORS, COMPONENT_TYPES, ID_SECTORS } from "./lib/components.mjs";
import { MICRO } from "./lib/microsectors.mjs";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/components");
const registryPath = path.join(root, "scripts/data/component-registry.json");
const SCOPE = [["C45", 2], ["C45", 3], ["S00", 2], ["S00", 3]]; // microsectors whose detailed catalogue + annotated images are produced now
const src = loadSources(root);
const comps = collectComponents(src, ID_SECTORS);
const { reg, fresh } = assignIds(comps, registryPath);
enrich(comps, src);
comps.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
const byId = Object.fromEntries(comps.map((c) => [c.id, c]));
const R = (a) => a.map((v) => Math.round(v * 1000) / 1000);
const clean = (c) => ({
  id: c.id, sector: c.sector, microsector: `M${c.micro}`, type: c.type, typeName: COMPONENT_TYPES[c.type], description: c.desc, kind: c.kind,
  source: (c.kind === "prototype" || c.kind === "added")
    ? { generatedBy: c.kind === "added" ? "scripts/data/component-edits.json (additions)" : "scripts/lib/access-prototype.mjs", tag: c.tag, webNodes: c.node.split(" + "), blocks: c.blocks.map((b) => ({ node: b.node, nodeIndex: b.nodeIndex, mesh: b.meshIndex, primitive: b.primitive, block: b.block })) }
    : { node: c.node, nodeIndex: c.nodeIndex, mesh: c.meshIndex, primitive: c.primitive, ...(c.kind === "original" ? { block: c.block, triangles: [c.block * 12, c.block * 12 + 11] } : {}) },
  web: c.web && c.kind === "original" ? (c.web.present ? { node: c.web.node, nodeIndex: c.web.nodeIndex, mesh: c.web.meshIndex, primitive: c.web.primitive, block: c.web.block } : { present: false }) : undefined,
  status: c.webStatus,
  position: { localCentre: c.center, worldCentre: c.worldCentre ?? c.worldCenter, ...(c.kind === "seat" ? { seatLocal: R(c.seatPos) } : {}) },
  rotation: { yawDeg: c.yawDeg, ...(c.pitchDeg !== undefined ? { pitchDeg: c.pitchDeg } : {}), note: "box axes = sector axes (u radial, t tangential); yaw = sector angle about +y" },
  dimensions: { u: c.dims[0], t: c.dims[1], y: c.dims[2] },
  bbox: { local: { lo: R(c.local.lo), hi: R(c.local.hi) }, world: c.worldBox },
  material: c.material,
  adjacent: c.adjacent, ...(c.seatsOn?.length ? { carriesSeats: c.seatsOn } : {}),
  editable: c.editable, protected: c.protected, shared: c.shared, crossesMicrosectors: c.crosses.map((m) => `M${m}`),
});
const all = comps.map(clean);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "catalogue.json"), JSON.stringify({ schema: 1, sectors: ID_SECTORS, source: "public/models/arena_trick_neon.glb + public/models/arena_rooftop.web.glb + scripts/generated/access-components.manifest.json", components: all }, null, 1));
console.log(`components: ${comps.length} (new ids this run: ${fresh.length})`);
const tally = {}; for (const c of comps) { const k = `${c.sector}-M${c.micro}`; (tally[k] ??= {}); tally[k][c.type] = (tally[k][c.type] ?? 0) + 1; }
for (const [k, v] of Object.entries(tally)) console.log(k.padEnd(8), JSON.stringify(v), Object.values(v).reduce((a, b) => a + b, 0));
globalThis.__catalogue = { comps, byId, SCOPE };
export { comps, byId, SCOPE, src };

// ---------------------------------------------------------------------------------------------- per-microsector catalogues
const esc = (s) => String(s).replace(/\|/g, "\\|");
const fmt = (a) => a.map((v) => v.toFixed(2)).join(", ");
const microName = (m) => MICRO[m - 1].name;
const typeColor = { RG: "#ffb347", PA: "#d9a066", CR: "#ffd166", MV: "#6c8ebf", MO: "#8f6cbf", PV: "#3ddc97", SC: "#4aa3ff", PL: "#31e0e0", CL: "#ff7f7f", TR: "#b8b8c8", VT: "#7fe0ff", CP: "#8ca0c0", NE: "#ff4fd8", PO: "#ff9a3d", SE: "#cfd8ff" };
export { typeColor };
const calloutsOf = (sector, m) => {
  const list = comps.filter((c) => c.sector === sector && c.micro === m);
  const items = []; let n = 0;
  for (const c of list.filter((c) => c.type !== "SE")) items.push({ n: ++n, ids: [c.id], type: c.type });
  const rows = new Map();
  for (const c of list.filter((c) => c.type === "SE")) { const k = c.seatPos[0].toFixed(1); (rows.get(k) ?? rows.set(k, []).get(k)).push(c); }
  for (const [, row] of [...rows].sort((a, b) => a[0] - b[0])) { row.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })); items.push({ n: ++n, ids: row.map((c) => c.id), type: "SE" }); }
  return items;
};
const mdFiles = [];
for (const [sector, m] of SCOPE) {
  const dir = path.join(outDir, `${sector}-M${m}`); fs.mkdirSync(dir, { recursive: true });
  const items = calloutsOf(sector, m); const numOf = new Map(); for (const it of items) for (const id of it.ids) numOf.set(id, it.n);
  fs.writeFileSync(path.join(dir, "callouts.json"), JSON.stringify(items));
  const list = comps.filter((c) => c.sector === sector && c.micro === m);
  const cnt = {}; for (const c of list) cnt[c.type] = (cnt[c.type] ?? 0) + 1;
  let md = `# ${sector} · M${m} — ${SECTORS[sector].label} · ${microName(m)}\n\n`;
  md += `${list.length} components (${Object.entries(cnt).map(([t, n]) => `${t} ${n}`).join(" · ")}). Images: \`front.png\`, \`side.png\`, \`top.png\`, \`perspective.png\` (numbered callouts = the **#** column; seats are grouped per row). Machine-readable data: \`../catalogue.json\`.\n\n`;
  md += `Axes (as seen from the pit looking outward at the stand): **u** = away from the pit, **t** = right (+) / left (−), **y** = up. Sizes and positions are sector-local metres; \`world\` boxes are in the GLB's coordinates.\n\n`;
  md += `![front](front.png)\n![side](side.png)\n![top](top.png)\n![perspective](perspective.png)\n\n`;
  md += `## Components\n| # | ID | Type | Description | GLB source (node · prim · block) | Centre u,t,y | Size u×t×y | Material | Adjacent | Editable alone | Shared / protected | Status in rooftop GLB |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  const rowsOut = list.filter((c) => c.type !== "SE").concat(list.filter((c) => c.type === "SE"));
  for (const c of rowsOut) {
    const srcTxt = (c.kind === "prototype" || c.kind === "added") ? `${c.node.split(" + ").map((n) => "`" + n + "`").join(" + ")} · tag \`${c.tag}\` · ${c.blocks.length} blk` : c.kind === "seat" ? `\`${c.node}\` (seat node)` : `\`${c.node}\` · p${c.primitive} · blk ${c.block}`;
    const adj = (c.adjacent ?? []).length ? (c.adjacent.length > 6 ? c.adjacent.slice(0, 6).join(", ") + ` +${c.adjacent.length - 6}` : c.adjacent.join(", ")) : "—";
    const seatNote = c.seatsOn?.length ? ` · carries ${c.seatsOn.length} seat(s)` : "";
    md += `| ${numOf.get(c.id)} | **${c.id}** | ${c.type} | ${esc(c.desc)} | ${esc(srcTxt)} | ${fmt(c.center)} | ${c.dims.map((v) => v.toFixed(2)).join(" × ")} | ${c.material ?? "—"} | ${adj}${seatNote} | ${c.editable.independent ? "yes" : "**no**"} | ${c.protected ? "protected (seat)" : c.shared ? "shared with " + c.crosses.map((x) => "M" + x).join(", ") : "—"} | ${c.webStatus} |\n`;
  }
  md += `\n## Notes\n- **Editable alone**: ${list.filter((c) => c.editable.independent).length}/${list.length} components can be changed without touching any other geometry (each box owns its 8 or 24 vertices inside the shared mesh).\n`;
  md += `- **Shared**: a component crossing a microsector boundary keeps ONE canonical ID (here, in the microsector that contains its centre) and lists the other microsectors it touches.\n`;
  md += `- Components marked *removed in the rooftop variant* still exist in the original GLB and keep their ID; they are shown dimmed in the images only if they exist in the current web GLB.\n`;
  fs.writeFileSync(path.join(dir, "CATALOGUE.md"), md); mdFiles.push(`${sector}-M${m}`);
}
// ---------------------------------------------------------------------------------------------- index
let idx = `# Component index\nEvery registered component, sorted by ID (${comps.length} in ${ID_SECTORS.join(" + ")}). Detailed catalogues with annotated images exist for: ${mdFiles.map((f) => `[${f}](${f}/CATALOGUE.md)`).join(", ")}. Search offline with \`node scripts/component-lookup.mjs <ID | text>\` or open \`index.html\`.\n\n| ID | Type | Description | GLB node | Status |\n|---|---|---|---|---|\n`;
for (const c of comps) idx += `| ${c.id} | ${c.type} | ${c.desc} | ${(c.kind === "prototype" || c.kind === "added") ? c.node.split(" + ")[0] + (c.node.includes("+") ? " +…" : "") : c.node} | ${c.webStatus.split(" (")[0]} |\n`;
fs.writeFileSync(path.join(outDir, "INDEX.md"), idx);
const compact = comps.map((c) => ({ id: c.id, sector: c.sector, m: c.micro, t: c.type, d: c.desc, n: (c.kind === "prototype" || c.kind === "added") ? c.node.split(" + ")[0] : c.node, s: c.webStatus.split(" (")[0], c: c.center, z: c.dims, mat: c.material, doc: SCOPE.some(([s, m]) => s === c.sector && m === c.micro) }));
fs.writeFileSync(path.join(outDir, "index.html"), `<!doctype html><meta charset=utf8><title>Neon Arena components</title><style>body{font:14px system-ui;background:#0b0d14;color:#dde;margin:20px}input,select{background:#151927;color:#fff;border:1px solid #334;padding:6px;margin:0 6px 10px 0}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #223;padding:4px 8px;text-align:left}tr:hover{background:#151927}.id{font-weight:700;color:#7fe0ff}a{color:#9cf}</style><h2>Neon Arena — component index (${comps.length})</h2><input id=q placeholder="search id / text / node / material" size=40><select id=sec><option value="">all sectors</option>${ID_SECTORS.map((s) => `<option>${s}</option>`).join("")}</select><select id=mic><option value="">all microsectors</option>${[1, 2, 3, 4, 5, 6, 7].map((m) => `<option value=${m}>M${m}</option>`).join("")}</select><select id=typ><option value="">all types</option>${Object.keys(COMPONENT_TYPES).map((t) => `<option>${t}</option>`).join("")}</select><span id=cnt></span><table id=tb><thead><tr><th>ID<th>Type<th>Description<th>GLB node<th>Centre u,t,y<th>Size<th>Material<th>Status</thead><tbody></tbody></table><script>const D=${JSON.stringify(compact)};const T={${Object.entries(COMPONENT_TYPES).map(([k, v]) => `${k}:${JSON.stringify(v)}`).join(",")}};const $=(i)=>document.getElementById(i);function r(){const q=$("q").value.toLowerCase(),s=$("sec").value,m=$("mic").value,t=$("typ").value;const L=D.filter(c=>(!s||c.sector===s)&&(!m||String(c.m)===m)&&(!t||c.t===t)&&(!q||(c.id+" "+c.d+" "+c.n+" "+(c.mat||"")+" "+c.s).toLowerCase().includes(q)));$("cnt").textContent=L.length+" shown";$("tb").tBodies[0].innerHTML=L.slice(0,800).map(c=>"<tr><td class=id>"+(c.doc?'<a href="'+c.sector+"-M"+c.m+'/CATALOGUE.md">'+c.id+"</a>":c.id)+"<td title='"+T[c.t]+"'>"+c.t+"<td>"+c.d+"<td>"+c.n+"<td>"+c.c.join(', ')+"<td>"+c.z.join(' × ')+"<td>"+(c.mat||'')+"<td>"+c.s).join("")}["q","sec","mic","typ"].forEach(i=>$(i).addEventListener("input",r));r()</script>`);
console.log("catalogues:", mdFiles.join(", "), "| index.md / index.html written");
