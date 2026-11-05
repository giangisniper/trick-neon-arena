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
