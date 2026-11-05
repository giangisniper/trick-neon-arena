# Component identification system (Task 3.8)

Every architectural component of the Neon Arena gets a permanent ID so that any change can be requested as *“move C45-M3-RG02 10 cm to the right”*.

## ID format
`SECTOR-MICROSECTOR-TYPE-NUMBER` — e.g. `C45-M3-VT01`.
- **Sector**: `C45` corner A 45° · `S00` side A 0° · `S90`, `C135`, `S180`, `C225`, `C315` (assigned when they are worked on) · the Royal stand (270°) never receives IDs and is never modified.
- **Microsector**: `M1` T1 seating · `M2` T1–T2 transition · `M3` T2 seating · `M4` T2–T3 transition · `M5` T3 seating · `M6` T3–T4 transition · `M7` T4 seating + upper exit (see `docs/proposals/microsectors/`).
- **Type**: RG railing (posts/frame) · PA parapet · CR handrail · MV vertical wall · MO horizontal wall/slab · PV floor/deck · SC staircase/steps · PL landing · CL column · TR beam/stringer · VT glass panel · CP canopy · NE neon/lighting · PO door/opening · SE seat.
- **Number**: sequential per (sector, microsector, type). First numbering is spatial (near the pit first, left to right); afterwards IDs are **stable**: they live in `scripts/data/component-registry.json` (a fingerprint → ID table). An ID is never reused or renumbered; a component that disappears is marked `retired` and its number stays reserved.

## What is a component
- Original geometry: **one box block** (12 triangles / 8 own vertices) of a structural GLB node. The big nodes (`T2_Gradoni`, `Vetro_T2`…) hold the blocks of all eight sectors in one mesh; the blocks are independent (own vertices) so one block can be moved/resized/re-materialled without touching any other. `catalogue.json` gives node / mesh / primitive / block / triangle range.
- Generated geometry (the staircase prototype): one **logical group** of blocks tagged by the pipeline (`TYPE|key`, e.g. one step = body + tread plate; one handrail; one glass panel). The tags live in `scripts/lib/access-prototype.mjs`; the tag → block table is regenerated into `scripts/generated/access-components.manifest.json` on every build.
- Seats: the seat node (ids and positions are protected).
- A component that straddles a microsector boundary has ONE canonical ID (the microsector of its centre) and lists the other microsectors in `crossesMicrosectors`.

## Directions
As seen by a spectator standing in the pit looking outward at the stand: **right = +t, left = −t, back/outward = +u, up = +y**. Coordinates in the catalogues are sector-local metres; world boxes are also given.

## Files
| File | Content |
|---|---|
| `INDEX.md`, `index.html` | all registered components, searchable by ID / text / node / type / microsector |
| `catalogue.json` | full machine-readable data (position, rotation, dimensions, bbox, material, adjacency, editability, status) |
| `C45-M2/`, `C45-M3/`, `S00-M2/`, `S00-M3/` | `CATALOGUE.md` + `front.png`, `side.png`, `top.png`, `perspective.png`, `legend.png` (numbered callouts) |
| `scripts/data/component-registry.json` | the permanent ID registry |

## Commands
```bash
node scripts/build-arena-variants.mjs          # (pipeline) refreshes the generated-geometry tag manifest
node scripts/build-component-catalogue.mjs     # registry + catalogue + index (reads the original GLB, the web GLB and the manifest; changes no asset)
node scripts/component-views.mjs [C45-M3 …]    # annotated images
node scripts/component-lookup.mjs C45-M3-RG02 --move 0,0.10,0   # dry-run of an edit: which blocks/vertices it would touch
node scripts/verify-components.mjs             # consistency checks (ids unique/stable, every block mapped, nothing else changed)
```

## How to ask for a change
“Move C45-M3-RG02 10 cm to the right” · “reduce C45-M3-MV01 height by 20 cm” · “widen C45-M3-PL01 by 30 cm” · “replace C45-M3-VT01 with an opaque metal guard” · “reduce C45-M3-NE01 emission”. Each request is resolved through the ID to the exact block(s) in the pipeline; the lookup tool shows beforehand what would be touched. Shared components (listed with `crossesMicrosectors`) and anything in a neighbouring microsector need your explicit approval. Seats and the Royal stand are protected.
