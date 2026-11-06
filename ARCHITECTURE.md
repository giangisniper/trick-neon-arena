# Trick Neon website — architecture

The Neon Arena is the **rooftop of the Neon Tower**, but they are deliberately **two separate
experiences** with separate cameras, scenes, assets and render loops. Never merge them into one
freely rotating 3D scene.

```
src/
  app/                  Next.js routes (server components compose client sections)
    page.tsx            Homepage: hero -> game -> ARENA -> TOWER -> community -> news -> download
    arena/page.tsx      Early dedicated arena page (same standalone viewer, full screen)
  config/               ALL editable content. No lore or URLs live in components.
    site.ts             Nav, hero copy, LINKS (download/discord/... = null until real URLs exist)
    tower.ts            Floors, provisional chapter labels, accents, rooftop entry
  components/
    site/               Website: header/nav, hero, static sections, footer
    arena/              Arena RENDERING (three.js / R3F)
    tower/              Tower VISUALISATION (separate, lightweight R3F scene + DOM floor list)
    ui/                 Shared hooks/fallbacks (viewport-state, WebGL fallback)
  arena/                Arena DOMAIN (pure TS, no React/three): constants, camera presets,
                        camera bounds, seat model + manifest loader
  domain/               Types-only placeholders for future systems (identity, factions,
                        community, monetisation, creator mode). Nothing implemented.
  lib/webgl.ts          WebGL / low-power detection
scripts/
  arena-variants.config.json   What is removed from the GLB for each web variant, and why
  build-arena-variants.mjs     Builds the web GLB + seat manifest from the ORIGINAL (read-only)
  lib/glb.mjs                  Dependency-free GLB reader/writer
public/
  models/arena_trick_neon.glb        ORIGINAL asset. Never modified.
  models/arena_rooftop.web.glb       Generated: open-air, no textures, correct face culling
  data/arena-seats.v1.json           Generated: 792 regular + 8 royal seat definitions
```

## Separation of concerns

| Concern | Where | Notes |
|---|---|---|
| Website & navigation | `components/site`, `config/site.ts` | No 3D imports. Static/server-renderable. |
| Arena rendering | `components/arena` | Own camera, controls, bloom, render loop. Knows nothing about the tower. |
| Tower visualisation | `components/tower`, `config/tower.ts` | Own canvas, on-demand rendering, horizontal-only rotation. |
| Arena seat geometry & metadata | `arena/seats.ts`, `public/data/arena-seats.v1.json` | Seat id == GLB node name; stable, can become permanent personal seat ids. |
| Future community data | `domain/community.ts`, `domain/factions.ts` | Types only. |
| Future game integration | `domain/identity.ts` | Types only. No auth/DB in this milestone. |

## Performance rules (keep them)

- One WebGL scene may render continuously: the arena, **only while on screen** (`frameloop="never"` otherwise).
  The tower renders **on demand** (no loop) and only while on screen.
- Both are code-split (`next/dynamic`, `ssr: false`) and mounted only when the section is near the
  viewport. On touch devices the arena is unmounted again when far away.
- Repeated seats are `InstancedMesh` (created in `components/arena/prepareModel.ts`). Do not
  turn them back into individual meshes.
- No dynamic shadows, no textures, DPR capped (arena 2.0 / 1.75 on touch devices).

## Arena asset pipeline

`node scripts/build-arena-variants.mjs` regenerates everything from the original GLB:

1. removes ceiling/ceiling-hung rig/pipework (roof covering) and offline-render helpers (config file lists reasons),
2. drops the felt textures (the source has no UVs, so they can never be sampled),
3. fixes face culling: the export marks every material double-sided; only meshes with open
   boundary edges (table felt, rim, neon strips, seat trim) actually need it, so closed meshes are
   one-sided and open ones get a `__2sided` material clone,
4. writes the seat manifest and asserts 792 regular + 8 royal seats.

## Seat Explorer

- **Data (pure TS, `src/arena/`)**: `seats.ts` (types), `seatFilters.ts` (filter + search logic). Three separate
  concepts: **category** (regular/royal, fixed by geometry), **status** (available/claimed/activated) and **owner**
  (nickname, faction, avatarRef, claimedAt, activatedAt; optional). Today every seat is `available` with no owner
  (`unclaimedSeatStates`); a future backend only has to implement `SeatStateSource`.
- **Seat id -> instance mapping**: ids are GLB node names. While instancing (`prepareModel.ts`) the id of each
  instance is read from its node hierarchy and stored in `InstancedMesh.userData.seatIds[i]`; `SeatInstanceIndex.bySeat`
  is the inverse (id -> `{mesh, index}` per part; each seat has 2 parts: fabric+trim, or leather+metal for Royal).
  Picking raycasts once on a still click/tap and maps `hit.instanceId` through that array. No per-seat objects exist.
- **Highlight / filters** use per-instance colours (selected bright, non-matching dim) plus one shared marker object:
  no additional draw calls per seat.
- **Verification**: `node scripts/verify-arena-seats.mjs` checks manifest <-> original GLB <-> rooftop GLB (800 seats).

## Glass

Glass = four alpha-blended meshes (`Vetro_T2/T3/T4` rings + `Vetro_Royal`), thin 25 mm boxes, `depthWrite` off.
Each T2–T4 panel hung exactly flush (0 mm) under its steel top rail (`Vetro_Tn_Telaio`): coplanar faces, whose
depth winner depends on the GPU. `build-arena-variants.mjs` (`glassEmbed` in the config) now moves each panel's top
20 mm into the rail volume; `scripts/audit-glass.mjs` verifies all 84 panels overlap their rail with no coplanar
contact. Debug A/B on a device: `?debug&glassvariant=unembed|hidden|depthwrite|front|frontalpha` (also `&samples=2|4`).

## Microsectors, component IDs and the workspace (Tasks 3.6 – 3.9)

- **Sectors** (45° each, angle = atan2(z, x)): corners 45°/135° (type A) and 225°/315° (type B), sides 0°/180° (type A) and 90° (type B, unique), Royal stand + tunnel 270° (never modified). Analysis: `docs/proposals/modules/`.
- **Microsectors** M1…M7 per stand (T1 seating, T1–T2, T2 seating, T2–T3, T3 seating, T3–T4, T4 seating + upper exit): `scripts/lib/microsectors.mjs`, map in `docs/proposals/microsectors/`.
- **Component IDs** `SECTOR-MICROSECTOR-TYPE-NUMBER` (e.g. `C45-M3-VT01`): persistent registry `scripts/data/component-registry.json`, catalogue `docs/components/` (index, per-microsector catalogues with annotated images), logic in `scripts/lib/components.mjs`. A component is one GLB box block, one tagged group of generated geometry, or a seat.
- **Staircase prototype**: generated by `scripts/lib/access-prototype.mjs` (one module per sector in `variants.rooftop.accessPrototype.modules`); every generated element carries a `TYPE|key` tag, written to `scripts/generated/access-components.manifest.json`.
- **Workspace** `/workspace` (`src/components/workspace`, `src/workspace`): isolated, preview-only microsector editor; shared edit maths `src/workspace/editMath.ts` is also used by the pipeline (`scripts/lib/component-edits.mjs`, layers in `scripts/data/component-edits.json`). Details: `docs/workspace/README.md`.
- Task 3.10: the editor re-orients inward-wound faces of the source blocks (no DoubleSide), offers X-Ray / wireframe / isolate / hide, creates draft components (`src/workspace/draft.ts`, shared with the pipeline) and checks intersections/alignment; approved additions become `Added_<ID>` nodes via `scripts/data/component-edits.json` (`additions[]`) + `scripts/register-additions.mjs`.
- `src/components/arena/materialTuning.ts` holds the runtime material tuning shared by the arena and the workspace.

### Adding more seating later (not implemented)

Extra rings must not require editing the original GLB: describe them as `SeatRingDefinition`
(`arena/seats.ts`), generate seat transforms in code, instance them next to the existing seats and
give them ids with their own prefix so they never collide with manifest ids.
