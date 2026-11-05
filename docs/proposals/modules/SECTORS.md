# Sector classification of the original GLB (Task 3.6) — corrected mapping
Method: every non-seat box block (and per-sector vertex statistics for non-box meshes) and every seat of `public/models/arena_trick_neon.glb` is assigned to the nearest 45° sector (angle = atan2(z, x)) and compared in that sector's local frame (u radial, t tangential, signed, 1 cm). Original GLB untouched.

| Role | Sectors | Notes |
|---|---|---|
| **Corner type A** | 45° (A1, existing staircase prototype), 135° (A2) | flank the unique 90° side; no wall screens / floor circuits |
| **Corner type B** | 225° (B1), 315° (B2) | flank the Royal stand; wall screens + floor circuits (decor) |
| **Side type A** | 0°, 180° | identical in all 54+ structural nodes and in every seat coordinate |
| **Side type B (unique)** | 90° | 54 structural nodes differ from 0°/180°; 104 seats vs 106 |
| **Royal stand + tunnel** | 270° | excluded, untouched |

Evidence for the corner pairs
- All four corners have identical seats (100 each, same signed local coordinates) and the same main structure (tiers, aisles, slabs, walls, canopy).
- They differ only in: `T2_Pilastri` (the two columns beside the T2 aisle), wall screens / floor circuits (present at 225° and 315° only), bolt count and pipe mesh.
- `T2_Pilastri`: 225° and 315° are identical (t ±0.65..1.11); 45° (t 0.65..1.07 / u to 13.72 on +t, 13.84 on −t) and 135° (t ±0.58..0.95) differ from each other by 7–12 cm.
- The pairing {45°,135°} / {225°,315°} follows adjacency (next to the unique 90° side / next to the Royal stand) and the decor. It is a 2 + 2 grouping of the main architecture; the pillars of 45° and 135° are NOT identical, so a module replicated 45° → 135° needs its column clearance re-checked (0.58 vs 0.65 m from the axis).

First connected pair (proposed): **corner A1 (45°) + side A (0°)**, shared boundary = the 22.5° radial plane between them.

## Status (confirmed classification)
Corner A = 45° + 135°; corner B = 225° + 315°; side A = 0° + 180°; unique side B = 90°; Royal 270° excluded and untouched. Equivalent does not mean identical: 45° and 135° differ by 7–12 cm in their `T2_Pilastri`, so the 135° adaptation must use local adjustments (not a blind copy).
First connected pair built: **corner A 45° + side A 0°** (map: `sectors_v3.png`; details: `MODULES.md`).
