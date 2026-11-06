# Spectator access — design proposal for the 45° bay (NOT built)

Status: **proposal only**. No GLB, source or runtime code was changed. All numbers are measured from
`public/models/arena_rooftop.web.glb` (aisle-local coordinates: `u` = radial distance along the 45° aisle,
`t` = sideways, `y` = height). Drawings: `A-side-section.png`, `B-plan-45deg-bay.png`, `C-overall-plan.png`.

## Constraints honoured
- Players' tunnel, its closed rear door and portal: **untouched, not connected** to anything spectator-related.
- 800 seats, all IDs, Seat Explorer, aisle ramps (`T2/T3/T4_Scale`): unchanged.
- Original Blender/GLB unchanged; changes would be made in the web pipeline (`build-arena-variants.mjs`).

## What the geometry allows, tier by tier

| Tier | Seat-free aisle strip | What is behind the aisle's rear end | Verdict |
|---|---|---|---|
| **T4** (deck y 10.12) | 1.9 m | A back wall (`u 20.0–20.28`) with a removable 1.1 m **aisle panel**, then the existing **catwalk** (`u 20.28–21.70`, top **y 10.12 = same level as the aisle**, 1.42 m wide), then the outer wall (`u 21.70–22.50`). | **Feasible, almost free.** Door + catwalk + exit gate. |
| **T3** (deck y 6.72) | 1.9 m | Back wall (aisle panel removable), but T4's front bracket sits at **y 8.10** directly behind: only **1.38 m headroom**. The slot behind is 1.2 m deep; a stair up to T4 would need ~1.2 m run per metre of rise but only 4.8 m of tangential room → slope ≈ 50°. | **Not feasible without moving seats or a steep (≈50°) service stair.** |
| **T2** (deck y 3.54) | 3.0 m | T3's front bracket underside at **y 4.70**: **1.16 m headroom** above the aisle top; solid T2 mass below. | **Not feasible** without cutting the T3 aisle/seat structure. |

So the three tiers do *not* get the same solution:

- **T4 gets a complete access/exit route** (below).
- **T3 and T2 keep their existing aisles.** Giving them a rear route would require relocating seats or a
  steep stair, which you ruled out. They are listed in "Decisions" so you can confirm.

## Proposed T4 route (minimum change)

```
T4 aisle (existing ramp, top y 10.12)
  → NEW DOOR in T4 back wall      1.10 w × 2.30 h   (remove the aisle panel box; add lintel + 0.1 m sill)
  → existing CATWALK = perimeter spectator walkway   1.42 clear, y 10.12, ≈16.8 m bay gallery
  → NEW EXIT GATE in outer wall   1.60 w × 2.30 h   (wall 0.80 thick, split into 2 piers + lintel)
  → NEW EXTERIOR GANTRY           2.20 × 2.20 landing, rail 1.1 m, first flight of a stair down the tower facade
```

Clearances (checked against the GLB): door 2.30 clear (lintel y 12.42); catwalk headroom 2.38 (wall ribs start y 12.50);
gate 2.30; floor continuity: aisle top y 10.12 → sill y 10.12 → catwalk y 10.12 → gate sill y 10.12 → landing y 10.12.
Nothing is within 0.5 m of any seat; the nearest column is at `t = ±8.7` (gallery ends at `t = ±7.7`).

**Perimeter walkway.** The catwalk already exists as a continuous ring, but each of the 8 corner columns stands inside
it, so it works as 8 independent bay galleries (≈16.8 m each). The proposal gives **each aisle bay its own exit gate**
(only the 45° one is prototyped). Making the ring continuous would mean cutting a 1.1 m passage through each 1.44 m
column; I do **not** recommend that (it would leave 0.17 m jambs).

**Independence from the players' tunnel.** The tunnel is at 270° (north), ground level, inside the stands. The spectator route
is at 45°, y 10.12, ends on the outer wall. There is no path between them (drawing C).

## The six glass panels (T2: 13/12, T3: 22/21, T4: 22/21)
Openings there would lead nowhere (T2/T3) or are unnecessary (T4's route is at the back). Recommendation: **replace each
of the six panels by an opaque dark-metal guard of identical footprint** (same rail, thin cyan edge LED). This removes
the transparency artefact at exactly those places and leaves the remaining 78 glass panels as they are. If you prefer, the six
can simply stay.

## Elements that must be modified (45° bay only)
| # | Existing element | Change |
|---|---|---|
| 1 | `T4_ParetiFondo` (central aisle box, `t ±0.55`) | remove box → door; add lintel box (`y 12.42–12.82`) and sill plate (`u 20.0–20.3`, `y 10.02–10.12`) |
| 2 | `Parete_Esterna` (45° side segment) | replace one box by 2 piers + lintel → gate 1.6 × 2.3 |
| 3 | `Vetro_T2/T3/T4` + `*_Telaio` (6 panels + 6 rails) | replace by 6 opaque guard boxes (same footprint) |
| 4 | *new* | exterior landing 2.2 × 2.2 + rail + first stair flight + cyan portal frame |

Nothing else changes: `T3_ParetiFondo`, `T3/T4_Sbalzo`, `T2_ParetiFondo`, all `*_Scale` ramps, pilasters, columns, `Camminamento_Finale`
(catwalk ring), tunnel, seats.

## Cost
~6 new/replaced meshes in the 45° bay (≈ +6 draw calls), no new lights, no transparent materials, no new textures.
Replicating around the other seven aisles reuses the same module (can be instanced).

## Decisions needed before building
1. **T2/T3 keep their existing aisles** (no new route) — acceptable?
2. **Six flanking glass panels → opaque guards** (or leave the glass)?
3. **Exit gate leads to an exterior gantry/stair down the tower facade** (nothing exists outside the wall today) — acceptable as the "dedicated spectator exit"?
4. **Bay galleries instead of one continuous ring** — acceptable?
