# 45° access prototype — implementation notes

Built only in the web asset pipeline (`scripts/lib/access-prototype.mjs`, enabled by `variants.rooftop.accessPrototype`
in `scripts/arena-variants.config.json`). The original Blender file and `public/models/arena_trick_neon.glb` are untouched.
Only the 45° bay is modified; the other seven bays are not.

## Elements (aisle-local frame: u radial, t tangential, y up; route level y 10.12)
| Element | Node(s) | Dimensions |
|---|---|---|
| T4 rear-wall door | `AccessDoor_T4_45` (lintel, sill, LED frame); central panel of `T4_ParetiFondo` removed | 1.10 m wide, lintel at y 12.42 |
| Existing catwalk | unchanged, 1.42 m | floor y 10.12 |
| Outer gate | `AccessGate_45` (+`_LED`); 45° segment of `Parete_Esterna` split into piers/sill/lintel | 1.60 x 2.30 m |
| Landing | `AccessLanding_T4_45` (+`_LED`) | 2.2 x 2.2 m, rail 1.1 m |
| Exterior stair, first flight | `AccessStair_T4_45_{Steps,Frame,Rail,LED}` | 14 steps, riser 0.18, tread 0.28, width 1.1, to y 7.60, lower landing 1.1 x 1.2 |
| Six safety guards | `AccessGuard_T{2,3,4}_45` (+`_LED`) | replace Vetro_T2 13/12, Vetro_T3 22/21, Vetro_T4 22/21; dark metal, opaque |
| Catwalk LED | `SpectatorCorridor_45_LED` | |

New material: `Stair_Tread_Violet`. Glass 84 -> 78 panels; all other nodes (800 seats, players' tunnel) bit-identical.
Verification: `node scripts/verify-access-prototype.mjs`. Renders: `renders/`.

## Where the existing T2 / T3 routes lead (geometry-based)
- **T2 aisle**: connects down through T1 / T1T2_Raccordo to the pit; its upper end is a dead end at `T2_ParetiFondo` (headroom 1.16 m, solid mass behind). No spectator exit.
- **T3 aisle**: front end faces the T3 front ledge (y 6.22) above the T2 aisle top (y 3.54): a 2.68 m drop, no ramp or stair. Dead end; no spectator exit.
- **T4 aisle**: front lip y 9.62 vs T3 deck 6.72: 2.9 m drop. Dead end — until this prototype's door, catwalk and gate, which make T4 the only tier with an exit in this bay.
- T2/T3 therefore have no confirmed route to a spectator exit; left unchanged as instructed. The players' tunnel is untouched and closed.

## Limitations
Headless desktop rendering only (SwiftShader); no real-device (iPhone) testing. Prototype for the 45° bay only.

---
# Task 3.4 — central multi-level staircase (45° bay)
Supersedes the opaque guards: the six glass panels (T2 13/12, T3 22/21, T4 22/21) stay removed but are now slim open rails
(`AccessRail_Front_45`, the glass frame rails stay). Three flights run in the central aisle (u radial, y up; width 0.84 m):

| Flight | u range | y | steps | riser / tread | angle |
|---|---|---|---|---|---|
| T1→T2 (solid plinth) | 7.95–10.80 | 0 → 2.70 | 15 | 0.180 / 0.190 | 43.5° |
| T2 landing (u 10.8–11.3, y 2.7) | | | | | |
| T2→T3 (hung on side stringers) | 11.30–15.65 | 2.70 → 6.72 | 22 | 0.183 / 0.198 | 42.7° |
| T3 landing = existing aisle block (u 15.65–16.42, y 6.72) | | | | | |
| T3→T4 (hung) | 16.42–19.84 | 6.72 → 10.12 | 18 | 0.189 / 0.190 | 44.8° |
| T4 floor slab u 19.84–20.0 → existing door (u 20.0), catwalk, gate, landing, exterior stair (unchanged) | | | | | |

Nodes: `AccessStairs_45_{Steps,Frame,Rail,LED}` (violet treads, dark stringers, slim rails, cyan nosings).
Existing aisle blocks removed (all non-seat): T1_Scale 2, T1T2_Raccordo 1 (core), T3_Scale 1, T4_Scale 2, T3_Sbalzo 1, T4_Sbalzo 1,
T3_ParetiFondo 1, plus the light decals that sat on them (T1/T2/T3/T4 `Neon_Fronte`/`Neon_Scale`: 11 thin blocks). All other blocks unchanged.
The T2 aisle blocks (`T2_Scale`) stay as a pedestal under flight 2; flight 2 clears `T2_ParetiFondo` by 3 cm.
Honest limits: slopes of 43–45° (steeper than the 33° exterior stair) because tiers are 2.7–3.4 m apart over 2–4 m runs;
stair width 0.84 m (side blocks at |t| 0.45 left untouched); T1 flight starts just inside the T1 front rail, after the pit rail.
Landings are open at the sides, so spectators step off to the seat blocks. Verification: `node scripts/verify-access-prototype.mjs`.
Renders: `stairs/`.

---
# Task 3.5 — staircase refinement (45° bay)
Visual design kept. Connections reworked so each flight starts and ends on an existing walkable block (all levels verified):

| Flight | Start | End | Steps / angle |
|---|---|---|---|
| T1→T2 | T1 aisle block (`T1_Scale` b8, y 0.42, kept) + 0.5 m landing, u 8.80 | T2 aisle block (`T2_Scale` b12, y 2.70, kept) at u 11.30 | 12 / 42.4° |
| T2→T3 | same T2 block, u 11.65 (0.35 m landing) | T3 landing block (`T3_Scale` b11, y 6.72, kept) at u 15.65 | 21 / 45.1° |
| T3→T4 | T3 landing block, u 16.42 | new T4 floor slab u 19.84–20.0 → existing door (unchanged) | 18 / 44.8° |

- The T3 trench (old `T3_Scale` b10 removed) is filled by solid steps (u ≥ 14.70, from y 4.70), so the T3 landing block sits on support, not in empty space.
- T1: the flight no longer starts at the pit rail; the pit rail and the T1 front rail are untouched. Steps 1–4 have no rail so spectators step on from the T1 decks.
- Rails: dark frame posts + bottom rail, steel handrail, `Glass_Shield` infill embedded 15 mm into posts/rails (no coplanar faces), cyan strip under the handrail. Rail runs end where a deck is flush (T3 landing, T4 top steps). Deck-level glass guards along the T4 trench edges.
- Slab openings (`T3_Sbalzo` u 13.2–14.7, `T4_Sbalzo` u 16.6–18.1) are now framed by dark coaming with a cyan strip. No missing canopy piece was found in the original `T4_Tettoia`; these two openings are what was interpreted as the "missing canopy".
- Stair LEDs use their own material `Neon_Cyan_Stair` (emissive strength 1.1 vs 1.8); `Neon_Cyan`, bloom and exposure unchanged.
- Six central glass panels stay removed (slim rails at the front edges now run to the slot); 78 glass panels unchanged; new stair glass = 30 panels (separate node `AccessStairs_45_Glass`).
- `verify-access-prototype.mjs` adds: floating-part check (0), exposed-edge probes along the whole route (0), glass-in-frame check (0 coplanar).
Limits: 42–45° slopes; 0.84 m wide; no real-device test. Renders: `refined/`.

---
# Round 3 — feedback on the live preview (45° bay)
- **One railing per side**: dark posts + steel handrail + glass from the stringer up to the handrail (the extra bottom rail is gone). Cyan strip now runs along the TOP of the handrail, so both sides look identical. Inside the T4 trench the walls + deck-level glass guards protect, so the stair-level rail stops there.
- **Open ends**: first/last steps of each flight are open, T2 and T3 landings are open on both sides (no glass closing them).
- **No visible holes**: every step is a solid block resting on the structure below it (T1 aisle block, T2 aisle blocks, T2 wall, slab underside, T3 landing, T4 trench floor). T2 landing has floor "wings" (solid to the ground) joining both tribune decks. T4 trench steps widen to the deck blocks.
- **Front openings (T2 13/12, T3 22/21, T4 22/21)**: remade as framed glass (dark posts, glass embedded into the existing top rail, 14 mm, same `Glass_Shield` material as the arena glass) with a shared corner post at the stair rail; replaces the iron bars.
- **Verification** (`verify-access-prototype.mjs`): adds a check that every neon strip around the stair has a surface behind it (15 checked, 0 hanging); route check now also covers the door→catwalk junction (no gap). Pilaster neon strips sit in an original recess and are excluded.
Not reproduced from the description alone: "missing floor under the seats" (geometry check: all 151 seats in the bay region are supported by a deck) and "exterior stair end floating" (the exterior flight touches the facade; no extra supports were added). Renders: `round3/`.
