# Sector classification of the original GLB (Task 3.6, step 1)
Method: every non-seat box block and every seat of `public/models/arena_trick_neon.glb` is assigned to the nearest 45° sector (angle = atan2(z, x)), converted to that sector's local frame (u radial, t tangential) and compared at 5 cm tolerance (`scripts/…` analysis, reproducible). Original GLB untouched.

| Sector | Family | Evidence |
|---|---|---|
| 45°, 135°, 225°, 315° | **Corner** (4 equivalent) | seats identical in all four (100 each: T1 18, T2 38, T3 18, T4 26); structure identical except T2_Pilastri / decor (screens, floor circuits) |
| 0°, 180° | **Standard side** (2 identical) | structure and seats identical (106 seats: T1 18, T2 22, T3 28, T4 38) |
| 90° | **Side, variant** | 104 seats (T1 16, T2 34, T3 28, T4 26); every tier structure differs from 0°/180° (e.g. T4 floor y 9.7 and 6 T4 blocks like the corners) |
| 270° | **Royal stand + players' tunnel** | ROYAL seats, Royal_* and Tunnel_* nodes: excluded, untouched |

Consequences
- The existing staircase prototype (aisle at 45°) is in a **corner** sector, not a side.
- Its immediate neighbours are 0° (a true standard side, identical to 180°) and 90° (the variant side).
- "3 equivalent standard sides" does not hold literally: 0° and 180° are equivalent, 90° is a third geometry.
