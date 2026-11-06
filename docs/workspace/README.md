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
