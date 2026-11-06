# Isolated microsector workspace (Task 3.9)

Internal design tool at **`/workspace`** (not linked from the site, `noindex`): a 3D preview of ONE microsector — today **Corner 45° · M3 (T2 seating area)** — with component-by-component inspection and **preview-only** editing. The original GLB, the Blender source and the rooftop GLB are never written by it.

## What you see
- Only the components of C45-M3 are built from the rooftop GLB (65 components with geometry, 68 in the catalogue; 3 originals were removed by the staircase prototype and have no geometry): walls, pilasters, decks/floors, landing wings, glass panels, rails/handrails, neon, and the 38 seats. Everything else in the arena is hidden. The camera frames the microsector automatically; views: perspective / front / side / top / section (cut at t = 0) / frame selection.
- **Context**: buttons *M2* and *M4* add the neighbouring microsectors as semi-transparent ghosts (off by default). They can be selected for information but are **read-only**; editing them needs your explicit approval.
- **Seats** can be hidden; component types can be hidden by clicking the coloured type chips (bottom left).

## Component identification (panel “Component”)
Click a component in 3D or in the list. The panel shows: ID, description, GLB node(s), mesh/primitive/block/triangle range (or the pipeline tag for generated geometry), position (sector-local and world), rotation, dimensions, material, adjacent components (click to jump), editable / protected status, independence (own vertices), whether it crosses a microsector boundary (canonical ID + the other microsectors), and its status in the rooftop GLB. The highlight is an overlay (yellow edges + translucent shell): the real material is never changed.

## Preview-only modification (panel “Edit (preview)”)
| Control | Meaning |
|---|---|
| Move u / t / y | metres in sector axes seen from the pit: **u** away from the pit, **t** right (+) / left (−), **y** up |
| Rotate yaw / pitch / roll | degrees about the component centre (yaw: +u toward +t; pitch lifts the +u side; roll lifts the +t side) |
| Resize | change by (+/−) or set to (absolute) the depth (u), width (t), height (y); anchor = which side stays fixed |
| Material | swap to another arena material (Metal_Dark, Metal_Panel, Rail_Steel, Glass_Shield, …) |
| Colour / emission / intensity / opacity / roughness / metalness | appearance overrides |
| Geometry replacement presets | hide/remove · opaque dark-metal guard (Metal_Dark, opaque, thin axis 0.05 m) · glass |

Order applied to the component as one rigid group: **resize → rotate → translate**. Changes show immediately.
Buttons: **apply temporary change** (commits the draft to the session history) · cancel draft · **undo / redo** (Ctrl+Z) · **reset component** · reset all. **Compare**: *after* / *before* (key B) / *overlay* (original in orange wireframe, key O). Session edits are kept in this browser only (localStorage).

## Saving an approved change (asset pipeline)
1. You give me the component ID and the change; I apply it in the workspace and show before/after.
2. You approve.
3. I add a layer to **`scripts/data/component-edits.json`**:
   `{ "id": "C45-M3-VT01", "label": "opaque guard", "approved": "<date>", "ops": [ {"op":"material","name":"Metal_Dark"}, {"op":"appearance","opacity":1}, {"op":"resize","dt":0.05,"mode":"absolute"} ] }`
4. `node scripts/build-arena-variants.mjs` applies the layers in order to the web copy (`scripts/lib/component-edits.mjs`), using exactly the maths of the preview (`src/workspace/editMath.ts`). The export button in “Session / save” produces this JSON for any previewed change.
Ops: `translate`, `rotate`, `resize`, `appearance`, `material`, `hide`. Layers are sequential (each relative to the geometry left by the previous ones). One layer per component may change material/appearance/visibility. Seats and any component without geometry are refused.
Nothing is saved yet: the list is empty, so the rooftop GLB is byte-identical to the pipeline output without edits.

## Commands
```bash
node scripts/build-workspace-data.mjs C45 3   # public/data/workspace-C45-M3.json (components, blocks, boxes) from the registry + GLB
node scripts/verify-workspace.mjs             # data vs registry/GLB, no approved edits, assets unchanged
node scripts/verify-component-edits.mjs       # edit engine self-test on an in-memory copy (nothing written)
node scripts/component-lookup.mjs C45-M3-RG02 --move 0,0.1,0   # dry-run of what an edit would touch
```

## Limits
- Preview lighting is simplified (neutral environment, no bloom); materials use the arena's own tuning.
- The workspace loads the whole rooftop GLB (2.3 MB) and builds only the microsector.
- Once edits are approved, regenerate the catalogue/workspace data from the pre-edit GLB (see component-edits.mjs notes) if block statuses matter.

---
# Task 3.10 — advanced component editor

## 1. Why components vanished when the camera rotated (investigated)
| Suspect | Finding |
|---|---|
| **Face orientation / back-face culling** | **The cause.** The source GLB exports every material double-sided; `build-arena-variants.mjs` makes closed meshes single-sided (open-edge test only). But in 1,940 of the 2,732 box blocks of the rooftop GLB at least one triangle winds **inward** (normals agree with the winding, so lighting does not reveal it). three.js culls those faces from outside. Isolated, 17 of the 27 geometry components of C45-M3 are partly or entirely invisible from many angles (audit: `node scripts/audit-component-visibility.mjs C45 3` → 1262 of 3240 views have holes, worst coverage 0 %). In the full arena the neighbours hide most of it. |
| Frustum culling | Not the cause (bounding spheres are recomputed after every edit); the editor now disables frustum culling for its small meshes anyway. |
| Camera clipping | Contributing at close range: the near plane is now adaptive (distance / 600, 5 mm … 10 cm), zoom limit 0.12 m. |
| Occlusion / transparency | Not the cause. Glass and context ghosts use `depthWrite = false`; X-Ray is a separate, explicit mode. |
| Missing / mis-built geometry | Prototype (generated) geometry is wound correctly (verified); the 3 original components without geometry are the ones removed by the staircase prototype. |

**Fix (no DoubleSide anywhere):** every 36-vertex block is re-oriented outward per triangle (`orientBlockOutward`, `src/workspace/draft.ts`) when it is built in the editor (104 triangles in C45-M3). After the fix the same audit finds **0** affected views. The button **face fix** switches it off to show the source as the arena draws it (before/after: `docs/workspace/3.10/sheet-off.png` vs `sheet-on.png`).
*Production arena:* the same winding defect exists in the approved `arena_rooftop.web.glb`. I have **not** changed it (approved geometry); the fix can be added to the pipeline as a one-line step once you approve (it only re-orders triangle vertices, nothing moves).

## 2. Viewing tools
X-Ray (key X: everything but the selection becomes see-through) · Wireframe (key W: off → selected → all) · Isolate (key I) · Hide / show a component (eye in the list, key H, “show all”) · hide by type (chips) · face fix on/off · context M2/M4 · section.

## 3. Add component (tab “Add”)
Presets: platform/floor (PV) · landing (PL) · wall (MV) · horizontal wall/slab (MO) · parapet (PA) · column (CL) · beam (TR) · canopy (CP) · stairs (SC, steps + solid option) · railing (RG: posts + rails, post gap) · handrail (CR) · glass panel (VT) · neon strip (NE).
A draft appears at the point the camera orbits around (5 cm snap). Edit position (centre, u/t/y), rotation (yaw/pitch/roll), size, material, colour, emission, opacity; **duplicate** (Ctrl+D), **delete** (Del), hide, “place on top of selection”. Drafts are named `NEW-D1…` (no permanent id yet).
Undo/redo cover edits **and** drafts (Ctrl+Z / Ctrl+Shift+Z); reset all; before/after/overlay compare (drafts are hidden in “before”).

## 4. Intersection and alignment warnings
For the selected component: intersects another component (> 2 cm deep, the pipeline's anchoring depth is allowed) · may intersect a seat (bounding box) · coplanar / < 6 mm from a face (z-fighting risk) · small gap · floating (touches nothing) · leaves the microsector envelope (would cross a boundary: needs approval). Same code (`checkAgainst`) in the editor and available to scripts.

## 5. Approval → permanent ids → pipeline
1. Export in “Session / save” → JSON proposal with `edits[]` (existing components) and `additions[]` (drafts).
2. After approval it is merged into `scripts/data/component-edits.json`.
3. `node scripts/register-additions.mjs` issues permanent ids (`C45-M3-RG01`, …) from the registry counters (never reused) and writes them into the additions.
4. `node scripts/build-arena-variants.mjs` builds each addition as node `Added_<ID>` (closed, outward-wound hexahedra, `src/workspace/draft.ts` – same code as the preview), then applies the edit layers; `build-component-catalogue.mjs` lists them as kind “added”; they can be edited later like any component.
Unapproved changes live only in this browser. The list is empty now: the rooftop GLB is byte-identical.

## 6. Checks
`node scripts/verify-additions.mjs` (in memory): all 13 presets generate closed outward-wound solids, existing geometry unchanged, catalogue finds them as “added”, edit layer on an added component works. Browser test (first test, `docs/workspace/3.10/`): 360° orbit, X-Ray/Wireframe/hide, platform, two railings (add + duplicate), move + rotate, undo all → 0 edits, 0 drafts, same 65 visible components.
