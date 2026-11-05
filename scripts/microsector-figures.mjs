#!/usr/bin/env node
/** Figures for the microsector map (2-D): aisle-plane section, deck-plane section and local plan of the 45° corner and the 0° side. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { MICRO } from "./lib/microsectors.mjs";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "docs/proposals/microsectors");
const data = JSON.parse(fs.readFileSync(path.join(dir, "microsectors.json"), "utf8"));
const col = Object.fromEntries(MICRO.map((m) => [m.key, m.color]));
const hull = (P) => { P = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = []; for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } const up = []; for (const p of [...P].reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } return lo.slice(0, -1).concat(up.slice(0, -1)); };
const BOUNDS = [[10.2, "B1  M1|M2", "end of T1 decks · start of raccordo"], [11.3, "B2  M2|M3", "end of raccordo · start of T2 aisle"], [14.7, "B4  M4|M5", "front of T3 decks"], [16.6, "B5  M5|M6", "end of T3 decks · T4 cantilever starts"], [18.1, "B6  M6|M7", "front of T4 decks"]];
const LEVELS = [[0, "T1 floor 0"], [2.7, "T2 aisle 2.70"], [6.72, "T3 6.30/6.72"], [10.12, "T4 9.70/10.12"]];

/** section view: plane t0 (blocks whose t-range contains t0 ± tol) */
function section(stand, t0, tol, ox, oy, S, label) {
  let g = "";
  const items = [];
  for (const [mk, m] of Object.entries(stand.micro)) for (const b of m.blocks) {
    const ts = b.pts.map((q) => q[1]); if (Math.min(...ts) > t0 + tol || Math.max(...ts) < t0 - tol) continue;
    if (Math.max(...b.pts.map((q) => q[2])) > 13.6) continue; // the 17 m outer wall / gate piers are drawn only in plan
    items.push({ mk, n: b.n, h: hull(b.pts.map((q) => [q[0], q[2]])) });
  }
  const X = (u) => ox + (u - 7.5) * S, Y = (y) => oy - y * S;
  for (const it of items.sort((a, b) => (/Neon|Vetro/.test(a.n) ? 1 : 0) - (/Neon|Vetro/.test(b.n) ? 1 : 0))) {
    const glass = /Vetro/.test(it.n), neon = /Neon/.test(it.n), proto = /^(Access|Spectator)/.test(it.n);
    g += `<polygon points="${it.h.map(([u, y]) => `${X(u).toFixed(1)},${Y(y).toFixed(1)}`).join(" ")}" fill="${col[it.mk]}" fill-opacity="${glass ? 0.25 : neon ? 0.95 : proto ? 0.75 : 0.45}" stroke="${col[it.mk]}" stroke-width="${proto ? 1.2 : 0.8}"/>`;
  }
  for (const [mk, m] of Object.entries(stand.micro)) for (const q of m.seatPts ?? []) if (Math.abs(q[1] - t0) < 0.6 + tol) g += `<rect x="${X(q[0]) - 3}" y="${Y(q[2] + 0.9)}" width="6" height="${0.9 * S}" fill="#fff" fill-opacity="0.55"/>`;
  for (const [u, name] of BOUNDS) g += `<line x1="${X(u)}" y1="${Y(-0.3)}" x2="${X(u)}" y2="${Y(13.2)}" stroke="#fff" stroke-dasharray="5 4" stroke-opacity="0.7"/><text x="${X(u) + 3}" y="${Y(13.0)}" fill="#fff" font-size="10" font-family="Helvetica">${name.split("  ")[0]}</text>`;
  g += `<line x1="${X(13.2)}" y1="${Y(4.7)}" x2="${X(14.7)}" y2="${Y(4.7)}" stroke="#fff" stroke-dasharray="5 4" stroke-opacity="0.7"/><text x="${X(13.2) - 6}" y="${Y(4.7) + 12}" fill="#fff" font-size="10" font-family="Helvetica" text-anchor="end">B3 (y 4.70)</text>`;
  for (const [y, name] of LEVELS) g += `<line x1="${X(7.5)}" y1="${Y(y)}" x2="${X(25)}" y2="${Y(y)}" stroke="#8892a6" stroke-opacity="0.35"/><text x="${X(7.6)}" y="${Y(y) - 3}" fill="#8892a6" font-size="10" font-family="Helvetica">${name}</text>`;
  g += `<text x="${ox}" y="${oy - 13.8 * S}" fill="#fff" font-size="14" font-weight="700" font-family="Helvetica">${label}</text>`;
  return g;
}
function legend(x, y) { return MICRO.map((m, i) => `<rect x="${x}" y="${y + i * 20}" width="14" height="14" fill="${m.color}"/><text x="${x + 22}" y="${y + 12 + i * 20}" fill="#ddd" font-size="12" font-family="Helvetica">${m.key} · ${m.name}</text>`).join(""); }
const W = 1500, H = 1180, S = 28;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0b0d14"/>`;
svg += `<text x="24" y="34" fill="#fff" font-size="19" font-weight="700" font-family="Helvetica">Vertical microsectors — side sections (u radial →, y up). Dashed = boundaries; white ticks = seats; solid-outlined = staircase prototype.</text>`;
const c = data.stands.corner45, s = data.stands.side0;
svg += section(c, 0, 0.45, 40, 470, S, "CORNER A · 45° — aisle plane (t = 0)");
svg += section(s, 0, 0.45, 40, 920, S, "SIDE A · 0° — aisle plane (t = 0)");
svg += section(c, 2.2, 0.25, 790, 470, S, "CORNER A · 45° — deck plane (t = 2.2 m)");
svg += section(s, 2.2, 0.25, 790, 920, S, "SIDE A · 0° — deck plane (t = 2.2 m)");
svg += legend(30, 960);
svg += `<text x="30" y="1120" fill="#aab" font-size="12" font-family="Helvetica">Boundaries (sector-local u = distance along the aisle axis): B1 u 10.20 · B2 u 11.30 · B3 y 4.70 (slab underside, M3 below / M4 above) · B4 u 14.70 · B5 u 16.60 · B6 u 18.10. Flights are assigned to the transition they climb.</text>`;
svg += `<text x="30" y="1142" fill="#aab" font-size="12" font-family="Helvetica">B3 is horizontal: the T3 cantilever slab (T3_Sbalzo, y 4.70–6.22) and the T2 rear wall (T2_ParetiFondo) sit above/behind the T2 deck rows and belong to M4. B6: the T4 cantilever (T4_Sbalzo) belongs to M6.</text></svg>`;
fs.writeFileSync(path.join(dir, "sections.svg"), svg);

// local plan: t horizontal, u downward (axis up the page)
function plan(stand, ox, oy, S2, label) {
  const X = (t) => ox + t * S2, Y = (u) => oy + (u - 7.5) * S2; let g = "";
  const items = [];
  for (const [mk, m] of Object.entries(stand.micro)) for (const b of m.blocks) items.push({ mk, n: b.n, h: hull(b.pts.map((q) => [q[1], q[0]])), y: Math.max(...b.pts.map((q) => q[2])) });
  for (const it of items.sort((a, b) => a.y - b.y)) { const glass = /Vetro/.test(it.n), neon = /Neon/.test(it.n); g += `<polygon points="${it.h.map(([t, u]) => `${X(t).toFixed(1)},${Y(u).toFixed(1)}`).join(" ")}" fill="${col[it.mk]}" fill-opacity="${glass ? 0.2 : neon ? 0.9 : 0.4}" stroke="${col[it.mk]}" stroke-width="0.7"/>`; }
  for (const [mk, m] of Object.entries(stand.micro)) for (const q of m.seatPts ?? []) g += `<circle cx="${X(q[1])}" cy="${Y(q[0])}" r="2.4" fill="#fff" fill-opacity="0.8"/>`;
  for (const [u, name] of BOUNDS) g += `<line x1="${X(-10)}" y1="${Y(u)}" x2="${X(10)}" y2="${Y(u)}" stroke="#fff" stroke-dasharray="5 4" stroke-opacity="0.6"/><text x="${X(10) + 4}" y="${Y(u) + 4}" fill="#fff" font-size="10" font-family="Helvetica">${name.split("  ")[0]} (u ${u})</text>`;
  g += `<text x="${X(-10)}" y="${oy - 16}" fill="#fff" font-size="14" font-weight="700" font-family="Helvetica">${label}</text>`;
  return g;
}
const PW = 1500, PH = 720;
let p = `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}"><rect width="${PW}" height="${PH}" fill="#0b0d14"/><text x="24" y="34" fill="#fff" font-size="20" font-weight="700" font-family="Helvetica">Vertical microsectors — local plan view (aisle axis points DOWN the page, u from 7.5 to 25 m)</text>`;
p += plan(c, 400, 90, 31, "CORNER A · 45°") + plan(s, 1090, 90, 31, "SIDE A · 0°") + legend(24, 560);
p += `<text x="24" y="700" fill="#aab" font-size="12" font-family="Helvetica">In plan the bands overlap (the T3/T4 cantilevers sit above the rear of the tier below); the section figure shows the vertical separation.</text></svg>`;
fs.writeFileSync(path.join(dir, "plan.svg"), p);
const { chromium } = createRequire(import.meta.url)(execSync("npm root -g").toString().trim() + "/playwright");
const b = await chromium.launch();
for (const [f, w, h] of [["sections", W, H], ["plan", PW, PH]]) { const pg = await b.newPage({ viewport: { width: w, height: h } }); await pg.setContent(`<body style="margin:0">${fs.readFileSync(path.join(dir, f + ".svg"), "utf8")}</body>`); await pg.screenshot({ path: path.join(dir, f + ".png") }); }
await b.close(); console.log("figures ok");
