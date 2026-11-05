#!/usr/bin/env node
/** Writes docs/proposals/microsectors/MAP.md from microsectors.json (technical tables of the microsector map). */
import fs from "node:fs";
import path from "node:path";
const dir = path.resolve(import.meta.dirname, "../docs/proposals/microsectors");
const d = JSON.parse(fs.readFileSync(path.join(dir, "microsectors.json"), "utf8"));
const c = d.stands.corner45, s = d.stands.side0;
const rng = (a) => `${a[0]}…${a[1]}`;
let md = `# Vertical microsector map — 45° corner (Corner A) and 0° side (Side A)
Status: **analysis only — no geometry was modified.** Source: \`${d.source}\` (current web GLB, includes the staircase prototype). Reproduce: \`node scripts/microsector-map.mjs && node scripts/microsector-figures.mjs && node scripts/microsector-report.mjs && node scripts/microsector-3d.mjs\`.

A **microsector** = stand type × vertical level (M1…M7). Coordinates are sector-local: **u** radial distance along the aisle axis, **t** tangential, **y** height (m). Classification rules: \`scripts/lib/microsectors.mjs\` (by GLB node, plus position for the prototype's staircase nodes).

Figures: \`sections.png\` (aisle-plane and deck-plane sections of both stands), \`plan.png\` (local plan), \`3d/*.png\` (real geometry coloured by microsector; other sectors faint grey).

## Boundaries (identical in both stands unless noted)
| Boundary | Between | Plane | What defines it |
|---|---|---|---|
| B1 | M1 | M2 | u = 10.20 | end of the T1 decks (\`T1_Gradoni\`, \`T1_Scale\`, y ≤ 0.84) / start of \`T1T2_Raccordo\` (y 0–2.70) |
| B2 | M2 | M3 | u = 11.30 | end of the raccordo / start of the T2 aisle (\`T2_Scale\`, y 2.70); T2 decks start at u 11.30 (side) or 11.70 (corner) |
| B3 | M3 | M4 | y = 4.70 (horizontal) | underside of the T3 cantilever \`T3_Sbalzo\` (u 13.20–14.70, y 4.70–6.22); the T2 rear wall \`T2_ParetiFondo\` (side u 14.15–14.43, corner u 14.55–14.83) belongs to M4 |
| B4 | M4 | M5 | u = 14.70 | front of the T3 decks (\`T3_Gradoni\`, \`T3_Scale\`, y 4.70–6.72) |
| B5 | M5 | M6 | u = 16.60 | end of the T3 decks / start of \`T3_ParetiFondo\` (u 16.60–16.88) and the T4 cantilever \`T4_Sbalzo\` (y 8.10–9.62) |
| B6 | M6 | M7 | u = 18.10 | end of \`T4_Sbalzo\` / front of the T4 decks (\`T4_Gradoni\`, \`T4_Scale\`, y 8.10–10.12) |

M7 also contains the upper exit chain: T4 deck (u 18.10–20.00) → door wall (u 20.00–20.28) → catwalk \`Camminamento_Finale\` (u 20.28–21.70, y 8.52–10.12) → outer wall segment (u 21.70–22.50) with gate → exterior landing and stair (u 22.5–24.7).
Staircase flights belong to the transition they climb: flight 1 (u 8.80–11.30) → M2; flight 2 (u 11.65–15.65) → M4; flight 3 (u 16.42–18.10 in M6, u 18.10–19.84 + door slab in M7). The T2 landing wings belong to M3. Flights cross the plan footprint of the seating microsectors on purpose (they climb over them).
Not in any microsector (context): floor, pit rail, corner columns (\`Colonne\`, the shared 22.5° boundary between stands), outer ribs, tunnel/Royal, screens.

## Overview per stand
| Microsector | Corner A · 45° (envelope u / y · nodes · seats) | Side A · 0° |
|---|---|---|
`;
for (const mk of Object.keys(c.micro)) {
  const a = c.micro[mk], b = s.micro[mk];
  const f = (m) => `u ${rng(m.env.u)} · y ${rng(m.env.y)} · ${Object.keys(m.nodes).length} nodes · ${Object.values(m.seats).reduce((x, y) => x + y, 0)} seats`;
  md += `| **${mk}** ${a.name} | ${f(a)} | ${f(b)} |\n`;
}
md += `\nEnvelopes exclude decals (\`Neon_*\`) and glass; M7's y up to 17 is the outer wall segment. Seats: corner 100 (T1 18, T2 38, T3 18, T4 26), side 106 (T1 18, T2 22, T3 28, T4 38).\n`;
for (const mk of Object.keys(c.micro)) {
  md += `\n## ${mk} · ${c.micro[mk].name}\n| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |\n|---|---|---|---|\n`;
  const key = (n) => n.replace(/_(45|0)(?=_|$)/, "_‹sector›");
  const A = Object.fromEntries(Object.entries(c.micro[mk].nodes).map(([n, v]) => [key(n), v])), B = Object.fromEntries(Object.entries(s.micro[mk].nodes).map(([n, v]) => [key(n), v]));
  const names = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort();
  for (const n of names) {
    const a = A[n], b = B[n];
    const f = (x) => (x ? `${x.blocks} · ${rng(x.u)} · ${rng(x.t)} · ${rng(x.y)}` : "—");
    const nm = (a?.prototype || b?.prototype ? "🟧 " : "") + n;
    const tag = (n) => n.replace(/_(45|0)(?=_|$)/, "");
    void tag;
    const same = a && b && JSON.stringify([a.blocks, a.u, a.t, a.y]) === JSON.stringify([b.blocks, b.u, b.t, b.y]);
    md += `| ${nm} | ${f(a)} | ${f(b)} | ${same ? "same" : "**differs**"} |\n`;
  }
}
md += `
🟧 = staircase-prototype node (built by the asset pipeline; the real node names end with the sector tag, e.g. \`AccessStairs_45_Steps\` / \`AccessStairs_0_Steps\`).

## Where the two stands really differ (what a refinement must respect)
- **M1** identical.
- **M2** raccordo: corner 4 blocks / side 6 blocks (same envelope); corner T2 front neon 2 blocks / side 4.
- **M3** T2 decks: corner 6 blocks starting 1.04 m from the axis and 0.4 m behind the raccordo (u 11.70–14.55); side 10 blocks starting 0.50 m from the axis (u 11.30–14.15). Pilasters: corner 0.65–1.07 m, side 1.89–2.50 m from the axis. Front glass: corner u 11.74, aisle gap ±1.14; side u 11.34, gap ±0.60. Corner-only: T2 landing wings (prototype).
- **M4** rear wall \`T2_ParetiFondo\`: corner u 14.55–14.83 (side blocks) / side u 14.15–14.43; side wall panels at t 0.63–2.13 and 2.65–5.98, corner only t 1.29–6.14.
- **M5** T3 glass: corner panels 0.62–1.99 (re-made in the prototype), side panel 0.62–3.70 (original kept).
- **M6** T3 rear wall panel heights differ at the sides (corner y 6.30–8.10 outside the aisle, side 6.72–8.52).
- **M7** T4 wall: corner outer panels y 9.70–12.40 / canopy lower (12.15–12.37) outside the aisle; side flat 10.12 / 12.57–12.79 across; side T4 seats 38 vs corner 26; side glass panel 0.65–4.73 vs corner 0.65–2.28.

## Proposed order (for your decision — nothing is started)
1. **M3 T2 seating** and **M2 T1–T2 transition** of the corner (the area you reported first), then the same two for the side.
2. Then M4, M5, M6, M7 in order, one microsector at a time.
Per microsector I will: isolate its geometry, show it from several angles with the neighbours as context, list the nodes/dimensions, wait for your feedback, implement only what you agree, and publish a new preview.
`;
fs.writeFileSync(path.join(dir, "MAP.md"), md);
console.log("MAP.md", md.length);
