# Staircase modules — first connected pair (corner A 45° + side A 0°)
Pipeline: `variants.rooftop.accessPrototype.modules` (scripts/arena-variants.config.json) lists one entry per sector `{ id, angleDeg, tag, wings, frontGlass }`; `scripts/lib/access-prototype.mjs` builds each module in the sector's local frame (u radial, t tangential). Original GLB and Blender untouched.

| | corner A · 45° (existing prototype, refined) | side A · 0° (new) |
|---|---|---|
| Central aisle blocks removed / flights | identical (the aisle structure is the same in both sectors): T1→T2 12 steps, T2→T3 21, T3→T4 18; T4 slab → door → catwalk → gate → exterior stair | same |
| T2 landing floor | wings joining the two decks (the decks start 1.04 m from the axis) | none needed (T2 decks start 0.50 m from the axis) |
| Front glass beside the aisle | six panels re-made as framed glass joined to the stair rails | original panels kept (T2 0.60, T3 0.62, T4 0.65 m from the axis); a framed filler bay closes the 0.16–0.21 m strip to the stair rail |
| Pilasters | T2 pilasters at 0.65 m from the axis (not touched) | 1.89 m from the axis (no interaction) |
| Nodes | `Access*_45`, `SpectatorCorridor_45_LED` | `Access*_0`, `SpectatorCorridor_0_LED` |

Shared boundary (22.5°): each sector keeps its own T4 gallery and exit; the galleries are separated by the corner column (`Colonne`, t 7.98–9.42 in the 0° frame), which is not cut. New geometry stays inside each sector's ±22.5° wedge: nearest to the boundary is the catwalk LED strip (0.75 m); the re-made 45° front glass ends 8 cm from it, exactly like the original panels. Gate piers are the outer-wall segment itself and end where the original segment ends. No overlap between the two modules' new geometry.

Verification: `node scripts/verify-access-prototype.mjs` (runs each module separately): seats/tunnel bit-identical, aisle block removals listed, glass 84 → 78 (only the corner's six panels), 0 intersections > 30 mm, route continuity with aligned levels, 0 floating groups, 0 exposed edges, 0 coplanar glass, neon strips backed, containment in the wedge, no overlap between modules.
Renders: `pair-45-0/`. Headless desktop only; no real-device test.
