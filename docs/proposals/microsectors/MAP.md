# Vertical microsector map — 45° corner (Corner A) and 0° side (Side A)
Status: **analysis only — no geometry was modified.** Source: `public/models/arena_rooftop.web.glb` (current web GLB, includes the staircase prototype). Reproduce: `node scripts/microsector-map.mjs && node scripts/microsector-figures.mjs && node scripts/microsector-report.mjs && node scripts/microsector-3d.mjs`.

A **microsector** = stand type × vertical level (M1…M7). Coordinates are sector-local: **u** radial distance along the aisle axis, **t** tangential, **y** height (m). Classification rules: `scripts/lib/microsectors.mjs` (by GLB node, plus position for the prototype's staircase nodes).

Figures: `sections.png` (aisle-plane and deck-plane sections of both stands), `plan.png` (local plan), `3d/*.png` (real geometry coloured by microsector; other sectors faint grey).

## Boundaries (identical in both stands unless noted)
| Boundary | Between | Plane | What defines it |
|---|---|---|---|
| B1 | M1 | M2 | u = 10.20 | end of the T1 decks (`T1_Gradoni`, `T1_Scale`, y ≤ 0.84) / start of `T1T2_Raccordo` (y 0–2.70) |
| B2 | M2 | M3 | u = 11.30 | end of the raccordo / start of the T2 aisle (`T2_Scale`, y 2.70); T2 decks start at u 11.30 (side) or 11.70 (corner) |
| B3 | M3 | M4 | y = 4.70 (horizontal) | underside of the T3 cantilever `T3_Sbalzo` (u 13.20–14.70, y 4.70–6.22); the T2 rear wall `T2_ParetiFondo` (side u 14.15–14.43, corner u 14.55–14.83) belongs to M4 |
| B4 | M4 | M5 | u = 14.70 | front of the T3 decks (`T3_Gradoni`, `T3_Scale`, y 4.70–6.72) |
| B5 | M5 | M6 | u = 16.60 | end of the T3 decks / start of `T3_ParetiFondo` (u 16.60–16.88) and the T4 cantilever `T4_Sbalzo` (y 8.10–9.62) |
| B6 | M6 | M7 | u = 18.10 | end of `T4_Sbalzo` / front of the T4 decks (`T4_Gradoni`, `T4_Scale`, y 8.10–10.12) |

M7 also contains the upper exit chain: T4 deck (u 18.10–20.00) → door wall (u 20.00–20.28) → catwalk `Camminamento_Finale` (u 20.28–21.70, y 8.52–10.12) → outer wall segment (u 21.70–22.50) with gate → exterior landing and stair (u 22.5–24.7).
Staircase flights belong to the transition they climb: flight 1 (u 8.80–11.30) → M2; flight 2 (u 11.65–15.65) → M4; flight 3 (u 16.42–18.10 in M6, u 18.10–19.84 + door slab in M7). The T2 landing wings belong to M3. Flights cross the plan footprint of the seating microsectors on purpose (they climb over them).
Not in any microsector (context): floor, pit rail, corner columns (`Colonne`, the shared 22.5° boundary between stands), outer ribs, tunnel/Royal, screens.

## Overview per stand
| Microsector | Corner A · 45° (envelope u / y · nodes · seats) | Side A · 0° |
|---|---|---|
| **M1** T1 seating | u 8.15…10.2 · y 0…1.39 · 5 nodes · 18 seats | u 8.15…10.2 · y 0…1.39 · 5 nodes · 18 seats |
| **M2** T1–T2 transition | u 8.8…11.3 · y 0…3.84 · 7 nodes · 0 seats | u 8.8…11.3 · y 0…3.84 · 7 nodes · 0 seats |
| **M3** T2 seating | u 11.3…14.55 · y 0…6.36 · 10 nodes · 38 seats | u 11.3…14.15 · y 0…6.36 · 10 nodes · 22 seats |
| **M4** T2–T3 transition | u 11.65…15.65 · y 2.7…7.48 · 8 nodes · 0 seats | u 11.65…15.65 · y 2.7…7.48 · 8 nodes · 0 seats |
| **M5** T3 seating | u 14.08…16.6 · y 4.7…9.54 · 8 nodes · 18 seats | u 14.06…16.6 · y 4.7…9.54 · 8 nodes · 28 seats |
| **M6** T3–T4 transition | u 16.42…18.1 · y 6.3…9.7 · 8 nodes · 0 seats | u 16.42…18.1 · y 6.72…9.7 · 8 nodes · 0 seats |
| **M7** T4 seating + upper exit | u 17.47…24.71 · y 0…17 · 26 nodes · 26 seats | u 17.46…24.71 · y 0…17 · 26 nodes · 38 seats |

Envelopes exclude decals (`Neon_*`) and glass; M7's y up to 17 is the outer wall segment. Seats: corner 100 (T1 18, T2 38, T3 18, T4 26), side 106 (T1 18, T2 22, T3 28, T4 38).

## M1 · T1 seating
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| Ringhiere_T1 | 10 · 8.15…8.27 · -3.48…3.48 · 0.42…1.39 | 10 · 8.15…8.27 · -3.48…3.48 · 0.42…1.39 | same |
| T1_Gradoni | 4 · 8.3…10.2 · -4.22…4.22 · 0…0.84 | 4 · 8.3…10.2 · -4.22…4.22 · 0…0.84 | same |
| T1_Neon_Fronte_pink | 3 · 8.25…8.3 · -3.37…3.37 · 0.08…0.18 | 3 · 8.25…8.3 · -3.37…3.37 · 0.08…0.18 | same |
| T1_Neon_Scale_cyan | 1 · 8.27…8.3 · -0.36…0.36 · 0.35…0.4 | 1 · 8.27…8.3 · -0.36…0.36 · 0.35…0.4 | same |
| T1_Scale | 1 · 8.3…9.25 · -0.56…0.56 · 0…0.42 | 1 · 8.3…9.25 · -0.56…0.56 · 0…0.42 | same |

## M2 · T1–T2 transition
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessStairs_‹sector›_Frame | 15 · 8.8…11.3 · -0.46…0.46 · 0…2.7 | 15 · 8.8…11.3 · -0.46…0.46 · 0…2.7 | same |
| 🟧 AccessStairs_‹sector›_Glass | 6 · 9.67…11.27 · -0.44…0.44 · 1.19…3.79 | 6 · 9.67…11.27 · -0.44…0.44 · 1.19…3.79 | same |
| 🟧 AccessStairs_‹sector›_LED | 18 · 8.8…11.29 · -0.45…0.45 · 0.61…3.84 | 18 · 8.8…11.29 · -0.45…0.45 · 0.61…3.84 | same |
| 🟧 AccessStairs_‹sector›_Rail | 14 · 9.65…11.29 · -0.46…0.46 · 1.18…3.83 | 14 · 9.65…11.29 · -0.46…0.46 · 1.18…3.83 | same |
| 🟧 AccessStairs_‹sector›_Steps | 13 · 8.8…11.3 · -0.42…0.42 · 0.57…2.7 | 13 · 8.8…11.3 · -0.42…0.42 · 0.57…2.7 | same |
| T1T2_Raccordo | 4 · 10.2…11.3 · -4.68…4.68 · 0…2.7 | 6 · 10.2…11.3 · -4.68…4.68 · 0…2.7 | **differs** |
| T2_Neon_Fronte_pink | 2 · 11.25…11.3 · -4.59…4.59 · 2.08…2.2 | 4 · 11.25…11.3 · -4.59…4.59 · 2.08…2.2 | **differs** |

## M3 · T2 seating
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessRail_Front_‹sector› | 8 · 11.72…11.76 · -4.77…4.77 · 2.7…3.69 | 6 · 11.31…11.37 · -0.62…0.62 · 2.7…3.69 | **differs** |
| 🟧 AccessRail_Front_‹sector›_Glass | 6 · 11.74…11.75 · -4.75…4.75 · 2.7…3.66 | 2 · 11.34…11.35 · -0.59…0.59 · 2.7…3.66 | **differs** |
| 🟧 AccessStairs_‹sector›_Frame | 2 · 11.3…12.07 · -1.04…1.04 · 0…2.66 | — | **differs** |
| 🟧 AccessStairs_‹sector›_Steps | 2 · 11.3…12.07 · -1.04…1.04 · 2.66…2.7 | — | **differs** |
| T2_Gradoni | 6 · 11.7…14.55 · -6.03…6.03 · 0…3.54 | 10 · 11.3…14.15 · -5.47…5.47 · 0…3.54 | **differs** |
| T2_Neon_Pilastro_pink | 2 · 12.05…12.07 · -0.82…0.81 · 2.4…6.06 | 2 · 12.04…12.06 · -2.05…2.05 · 2.4…6.06 | **differs** |
| T2_Neon_Scale_cyan | 2 · 12.23…13.2 · -0.37…0.37 · 3.05…3.52 | 2 · 12.23…13.2 · -0.37…0.37 · 3.05…3.52 | same |
| T2_Pilastri | 2 · 12.07…13.84 · -1.07…1.07 · 0…6.36 | 2 · 12.05…13.83 · -2.5…2.5 · 0…6.36 | **differs** |
| T2_Scale | 3 · 11.3…14.15 · -0.63…0.63 · 0…3.54 | 3 · 11.3…14.15 · -0.63…0.63 · 0…3.54 | same |
| Vetro_T2 | — | 4 · 11.33…11.35 · -4.61…4.61 · 2.72…3.67 | **differs** |
| Vetro_T2_Telaio | 2 · 11.71…11.78 · -4.81…4.81 · 3.65…3.71 | 4 · 11.31…11.38 · -4.64…4.64 · 3.65…3.71 | **differs** |

## M4 · T2–T3 transition
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessStairs_‹sector›_Frame | 30 · 11.65…15.65 · -0.51…0.51 · 2.7…6.68 | 30 · 11.65…15.65 · -0.51…0.51 · 2.7…6.68 | same |
| 🟧 AccessStairs_‹sector›_Glass | 8 · 12.06…15.24 · -0.44…0.44 · 3.1…7.43 | 8 · 12.06…15.24 · -0.44…0.44 · 3.1…7.43 | same |
| 🟧 AccessStairs_‹sector›_LED | 31 · 11.65…15.49 · -0.49…0.49 · 2.89…7.48 | 31 · 11.65…15.49 · -0.49…0.49 · 2.89…7.48 | same |
| 🟧 AccessStairs_‹sector›_Rail | 18 · 12.04…15.26 · -0.46…0.46 · 3.08…7.47 | 18 · 12.04…15.26 · -0.46…0.46 · 3.08…7.47 | same |
| 🟧 AccessStairs_‹sector›_Steps | 26 · 11.65…15.65 · -0.5…0.5 · 2.85…6.72 | 26 · 11.65…15.65 · -0.5…0.5 · 2.85…6.72 | same |
| T2_ParetiFondo | 3 · 14.15…14.83 · -6.14…6.14 · 3.54…5.04 | 5 · 14.15…14.43 · -5.98…5.98 · 3.12…5.04 | **differs** |
| T3_Neon_Fronte_cyan | 4 · 13.16…13.2 · -5.36…5.36 · 5.68…5.8 | 4 · 13.16…13.2 · -5.36…5.36 · 5.68…5.8 | same |
| T3_Sbalzo | 4 · 13.2…14.7 · -6.09…6.09 · 4.7…6.22 | 4 · 13.2…14.7 · -6.09…6.09 · 4.7…6.22 | same |

## M5 · T3 seating
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessRail_Front_‹sector› | 6 · 14.72…14.76 · -1.99…1.99 · 6.3…7.29 | 6 · 14.71…14.77 · -0.64…0.64 · 6.3…7.29 | **differs** |
| 🟧 AccessRail_Front_‹sector›_Glass | 4 · 14.74…14.75 · -1.97…1.97 · 6.31…7.26 | 2 · 14.74…14.75 · -0.62…0.62 · 6.31…7.26 | **differs** |
| T3_Gradoni | 6 · 14.7…16.6 · -6.48…6.48 · 4.7…6.72 | 8 · 14.7…16.6 · -6.88…6.88 · 4.7…6.72 | **differs** |
| T3_Neon_Pilastro_cyan | 2 · 14.06…14.08 · -2.25…2.25 · 6…9.24 | 2 · 14.05…14.07 · -3.89…3.89 · 6…9.24 | **differs** |
| T3_Pilastri | 2 · 14.08…16.18 · -2.72…2.72 · 4.7…9.54 | 2 · 14.06…16.17 · -4.59…4.59 · 4.7…9.54 | **differs** |
| T3_Scale | 1 · 15.65…16.6 · -0.56…0.56 · 4.7…6.72 | 1 · 15.65…16.6 · -0.56…0.56 · 4.7…6.72 | same |
| Vetro_T3 | 2 · 14.73…14.76 · -5.99…5.99 · 6.32…7.27 | 4 · 14.73…14.76 · -5.99…5.99 · 6.32…7.27 | **differs** |
| Vetro_T3_Telaio | 4 · 14.71…14.78 · -6.03…6.03 · 7.25…7.31 | 4 · 14.71…14.78 · -6.03…6.03 · 7.25…7.31 | same |

## M6 · T3–T4 transition
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessStairs_‹sector›_Frame | 14 · 16.42…18.1 · -0.52…0.52 · 6.72…9.69 | 14 · 16.42…18.1 · -0.52…0.52 · 6.72…9.69 | same |
| 🟧 AccessStairs_‹sector›_Glass | 4 · 16.83…18.03 · -0.44…0.44 · 7.12…9.44 | 4 · 16.83…18.03 · -0.44…0.44 · 7.12…9.44 | same |
| 🟧 AccessStairs_‹sector›_LED | 15 · 16.42…18.1 · -0.5…0.5 · 6.91…9.7 | 15 · 16.42…18.1 · -0.5…0.5 · 6.91…9.7 | same |
| 🟧 AccessStairs_‹sector›_Rail | 10 · 16.81…18.05 · -0.46…0.46 · 7.1…9.48 | 10 · 16.81…18.05 · -0.46…0.46 · 7.1…9.48 | same |
| 🟧 AccessStairs_‹sector›_Steps | 10 · 16.42…18.1 · -0.42…0.42 · 6.87…8.42 | 10 · 16.42…18.1 · -0.42…0.42 · 6.87…8.42 | same |
| T3_ParetiFondo | 4 · 16.6…16.88 · -6.99…6.99 · 6.3…8.52 | 4 · 16.6…16.88 · -6.99…6.99 · 6.72…8.52 | **differs** |
| T4_Neon_Fronte_cyan | 4 · 16.56…16.6 · -6.74…6.74 · 9.08…9.2 | 4 · 16.56…16.6 · -6.74…6.74 · 9.08…9.2 | same |
| T4_Sbalzo | 4 · 16.6…18.1 · -7.5…7.5 · 8.1…9.62 | 4 · 16.6…18.1 · -7.5…7.5 · 8.1…9.62 | same |

## M7 · T4 seating + upper exit
| GLB node | Corner A 45° (blocks · u · t · y) | Side A 0° (blocks · u · t · y) | differs? |
|---|---|---|---|
| 🟧 AccessDoor_T4_‹sector› | 5 · 19.99…20.28 · -0.58…0.58 · 10…12.82 | 5 · 19.99…20.28 · -0.58…0.58 · 10…12.82 | same |
| 🟧 AccessGate_‹sector› | 4 · 21.7…22.5 · -9.32…9.32 · 0…17 | 4 · 21.7…22.5 · -9.32…9.32 · 0…17 | same |
| 🟧 AccessGate_‹sector›_LED | 6 · 21.69…22.51 · -0.83…0.83 · 10.12…12.45 | 6 · 21.69…22.51 · -0.83…0.83 · 10.12…12.45 | same |
| 🟧 AccessLanding_T4_‹sector› | 20 · 22.48…24.7 · -1.1…1.1 · 9.97…11.22 | 20 · 22.48…24.7 · -1.1…1.1 · 9.97…11.22 | same |
| 🟧 AccessLanding_T4_‹sector›_LED | 1 · 24.7…24.71 · -1.1…1.1 · 10.02…10.07 | 1 · 24.7…24.71 · -1.1…1.1 · 10.02…10.07 | same |
| 🟧 AccessRail_Front_‹sector› | 6 · 18.12…18.16 · -2.28…2.28 · 9.7…10.69 | 6 · 18.11…18.17 · -0.67…0.67 · 9.7…10.69 | **differs** |
| 🟧 AccessRail_Front_‹sector›_Glass | 4 · 18.14…18.15 · -2.26…2.26 · 9.7…10.66 | 2 · 18.14…18.15 · -0.65…0.65 · 9.7…10.66 | **differs** |
| 🟧 AccessStair_T4_‹sector›_Frame | 2 · 22.48…23.63 · 1.1…6.22 · 7.12…10.12 | 2 · 22.48…23.63 · 1.1…6.22 · 7.12…10.12 | same |
| 🟧 AccessStair_T4_‹sector›_LED | 15 · 22.52…23.54 · 1.34…6.23 · 7.5…9.95 | 15 · 22.52…23.54 · 1.34…6.23 · 7.5…9.95 | same |
| 🟧 AccessStair_T4_‹sector›_Rail | 14 · 22.48…23.63 · 1.07…6.25 · 7.42…11.04 | 14 · 22.48…23.63 · 1.08…6.24 · 7.42…11.04 | **differs** |
| 🟧 AccessStair_T4_‹sector›_Steps | 14 · 22.48…23.58 · 1.1…5.02 · 7.42…9.94 | 14 · 22.48…23.58 · 1.1…5.02 · 7.42…9.94 | same |
| 🟧 AccessStairs_‹sector›_Frame | 11 · 18.1…20 · -0.5…0.5 · 8.1…10.08 | 11 · 18.1…20 · -0.5…0.5 · 8.1…10.08 | same |
| 🟧 AccessStairs_‹sector›_Glass | 6 · 18.12…19.5 · -0.52…0.52 · 9.69…11.1 | 6 · 18.12…19.5 · -0.52…0.52 · 9.69…11.1 | same |
| 🟧 AccessStairs_‹sector›_LED | 13 · 18.1…19.68 · -0.53…0.53 · 8.61…11.13 | 13 · 18.1…19.68 · -0.53…0.53 · 8.61…11.13 | same |
| 🟧 AccessStairs_‹sector›_Rail | 14 · 18.1…19.52 · -0.54…0.54 · 9.68…11.12 | 14 · 18.1…19.52 · -0.54…0.54 · 9.68…11.12 | same |
| 🟧 AccessStairs_‹sector›_Steps | 11 · 18.1…20 · -0.5…0.5 · 8.38…10.12 | 11 · 18.1…20 · -0.5…0.5 · 8.38…10.12 | same |
| Camminamento_Finale | 1 · 20.28…21.7 · -8.99…8.99 · 8.52…10.12 | 1 · 20.28…21.7 · -8.99…8.99 · 8.52…10.12 | same |
| 🟧 SpectatorCorridor_‹sector›_LED | 2 · 20.3…21.68 · -7.6…7.6 · 10.12…10.13 | 2 · 20.3…21.68 · -7.6…7.6 · 10.12…10.13 | same |
| T4_Gradoni | 6 · 18.1…20 · -7.89…7.89 · 8.1…10.12 | 8 · 18.1…20 · -8.28…8.28 · 8.1…10.12 | **differs** |
| T4_Neon_Pilastro_cyan | 2 · 17.46…17.48 · -2.58…2.58 · 9.4…12.64 | 2 · 17.45…17.47 · -4.95…4.95 · 9.4…12.64 | **differs** |
| T4_Neon_Tettoia_cyan | 5 · 18.06…18.1 · -7.35…7.35 · 12.15…12.67 | 5 · 18.06…18.1 · -7.35…7.35 · 12.57…12.67 | **differs** |
| T4_ParetiFondo | 4 · 20…20.28 · -8.4…8.4 · 9.7…12.82 | 4 · 20…20.28 · -8.4…8.4 · 10.12…12.82 | **differs** |
| T4_Pilastri | 2 · 17.47…19.57 · -3.02…3.02 · 8.1…12.94 | 2 · 17.46…19.57 · -5.66…5.66 · 8.1…12.94 | **differs** |
| T4_Tettoia | 5 · 18.1…20.28 · -8.4…8.4 · 12.15…12.79 | 5 · 18.1…20.28 · -8.4…8.4 · 12.57…12.79 | **differs** |
| Vetro_T4 | 2 · 18.13…18.16 · -7.37…7.37 · 9.72…10.67 | 4 · 18.13…18.16 · -7.37…7.37 · 9.72…10.67 | **differs** |
| Vetro_T4_Telaio | 4 · 18.11…18.18 · -7.42…7.42 · 10.65…10.71 | 4 · 18.11…18.18 · -7.42…7.42 · 10.65…10.71 | same |

🟧 = staircase-prototype node (built by the asset pipeline; the real node names end with the sector tag, e.g. `AccessStairs_45_Steps` / `AccessStairs_0_Steps`).

## Where the two stands really differ (what a refinement must respect)
- **M1** identical.
- **M2** raccordo: corner 4 blocks / side 6 blocks (same envelope); corner T2 front neon 2 blocks / side 4.
- **M3** T2 decks: corner 6 blocks starting 1.04 m from the axis and 0.4 m behind the raccordo (u 11.70–14.55); side 10 blocks starting 0.50 m from the axis (u 11.30–14.15). Pilasters: corner 0.65–1.07 m, side 1.89–2.50 m from the axis. Front glass: corner u 11.74, aisle gap ±1.14; side u 11.34, gap ±0.60. Corner-only: T2 landing wings (prototype).
- **M4** rear wall `T2_ParetiFondo`: corner u 14.55–14.83 (side blocks) / side u 14.15–14.43; side wall panels at t 0.63–2.13 and 2.65–5.98, corner only t 1.29–6.14.
- **M5** T3 glass: corner panels 0.62–1.99 (re-made in the prototype), side panel 0.62–3.70 (original kept).
- **M6** T3 rear wall panel heights differ at the sides (corner y 6.30–8.10 outside the aisle, side 6.72–8.52).
- **M7** T4 wall: corner outer panels y 9.70–12.40 / canopy lower (12.15–12.37) outside the aisle; side flat 10.12 / 12.57–12.79 across; side T4 seats 38 vs corner 26; side glass panel 0.65–4.73 vs corner 0.65–2.28.

## Proposed order (for your decision — nothing is started)
1. **M3 T2 seating** and **M2 T1–T2 transition** of the corner (the area you reported first), then the same two for the side.
2. Then M4, M5, M6, M7 in order, one microsector at a time.
Per microsector I will: isolate its geometry, show it from several angles with the neighbours as context, list the nodes/dimensions, wait for your feedback, implement only what you agree, and publish a new preview.
