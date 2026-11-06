"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceController } from "@/workspace/sceneController";
import { cloneState, describeState, emptyState, isIdentity, opsFromState, stateFromOps, type Anchor, type EditState } from "@/workspace/editMath";
import { TYPE_COLORS, type CompareMode, type ViewName, type WsComponent, type WsData } from "@/workspace/types";

const MATERIALS = ["", "Metal_Dark", "Metal_Panel", "Metal_Mid", "Rail_Steel", "Glass_Shield", "Stair_Tread_Violet", "Stairs_Grip", "Neon_Cyan", "Neon_Cyan_Stair", "Neon_Pink"];
const ANCHORS: Anchor[] = ["centre", "bottom", "top", "left", "right", "front", "back"];
const f2 = (n: number) => (Math.round(n * 1000) / 1000).toString();
type Hist = { id: string; before: EditState; after: EditState };

/** Number input with ± steppers. `value === null` renders an empty field ("unchanged"). */
function Num({ label, value, onChange, step, unit, nullable }: { label: string; value: number | null; onChange: (v: number | null) => void; step: number; unit?: string; nullable?: boolean }) {
  return (
    <label className="flex items-center gap-1 text-[11px] text-white/70">
      <span className="w-14 shrink-0">{label}</span>
      <button type="button" className="rounded bg-white/10 px-1.5 hover:bg-white/20" onClick={() => onChange(Math.round(((value ?? 0) - step) * 1000) / 1000)}>−</button>
      <input
        className="w-16 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-right text-white"
        type="number" step={step / 10} value={value === null ? "" : value}
        onChange={(e) => onChange(e.target.value === "" ? (nullable ? null : 0) : Number(e.target.value))}
      />
      <button type="button" className="rounded bg-white/10 px-1.5 hover:bg-white/20" onClick={() => onChange(Math.round(((value ?? 0) + step) * 1000) / 1000)}>+</button>
      {unit && <span className="text-white/40">{unit}</span>}
    </label>
  );
}
const Btn = ({ children, onClick, disabled, kind = "n", title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; kind?: "n" | "p" | "d"; title?: string }) => (
  <button type="button" title={title} disabled={disabled} onClick={onClick}
    className={`rounded border px-2 py-1 text-[11px] uppercase tracking-wider transition disabled:opacity-30 ${kind === "p" ? "border-cyan-300/60 bg-cyan-400/20 text-cyan-100 hover:bg-cyan-400/30" : kind === "d" ? "border-rose-300/40 text-rose-200 hover:bg-rose-400/15" : "border-white/20 text-white/80 hover:bg-white/10"}`}>{children}</button>
);
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="border-t border-white/10 px-3 py-2"><div className="mb-1.5 text-[10px] uppercase tracking-[0.18em] text-white/45">{title}</div>{children}</div>
);

export default function WorkspaceApp() {
  const host = useRef<HTMLDivElement>(null);
  const ctl = useRef<WorkspaceController | null>(null);
  const appliedRef = useRef<Record<string, EditState>>({});
  const [data, setData] = useState<WsData | null>(null);
  const [status, setStatus] = useState("Loading microsector…");
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [applied, setApplied] = useState<Record<string, EditState>>({});
  const [draft, setDraft] = useState<EditState>(emptyState());
  const [hist, setHist] = useState<Hist[]>([]);
  const [redo, setRedo] = useState<Hist[]>([]);
  const [ctxOn, setCtxOn] = useState<Record<number, boolean>>({});
  const [compare, setCompareState] = useState<CompareMode>("after");
  const [seats, setSeats] = useState(true);
  const [section, setSection] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [hiddenTypes, setHiddenTypes] = useState<string[]>([]);
  const [tab, setTab] = useState<"info" | "edit" | "log">("info");
  const [exported, setExported] = useState("");

  const byId = useMemo(() => new Map((data?.components ?? []).map((c) => [c.id, c])), [data]);
  const storeKey = data ? `neon-workspace-${data.sector}-M${data.micro}` : "";
  const sel: WsComponent | null = selected ? byId.get(selected) ?? null : null;
  const editable = !!sel && sel.m === data?.micro && !sel.protected && sel.present && sel.type !== "SE";
  const lockReason = !sel ? "" : sel.protected ? "Protected (seat): its position, rotation and id are fixed." : sel.m !== data?.micro ? `Neighbouring microsector M${sel.m}: read-only context. Editing it needs your explicit approval.` : !sel.present ? "No geometry in the rooftop GLB (removed by the staircase prototype): nothing to edit." : "";

  // ---- load data + scene
  useEffect(() => {
    let dead = false; let c: WorkspaceController | null = null;
    (async () => {
      try {
        const d: WsData = await (await fetch("/data/workspace-C45-M3.json")).json();
        if (dead || !host.current) return;
        setData(d);
        c = new WorkspaceController(host.current, d, {
          onSelect: (id) => { setSelected(id); setDraft(cloneState(id ? appliedRef.current[id] ?? emptyState() : emptyState())); if (id) setTab((t) => (t === "log" ? t : t)); },
          onReady: () => {
            setReady(true); setStatus("");
            try { const raw = localStorage.getItem(`neon-workspace-${d.sector}-M${d.micro}`); if (raw) { const m = JSON.parse(raw) as Record<string, EditState>; setApplied(m); appliedRef.current = m; for (const [id, st] of Object.entries(m)) c?.setState(id, st); } } catch { /* storage may be unavailable */ }
          },
          onError: (m) => setStatus(m),
        });
        ctl.current = c; await c.load();
      } catch (e) { setStatus(`Could not load the workspace: ${(e as Error).message}`); }
    })();
    return () => { dead = true; c?.dispose(); ctl.current = null; };
  }, []);

  useEffect(() => { appliedRef.current = applied; }, [applied]);
  const persist = useCallback((m: Record<string, EditState>) => { try { localStorage.setItem(storeKey, JSON.stringify(m)); } catch { /* ignore */ } }, [storeKey]);

  // ---- selection -> draft (done in the onSelect event handler)
  const setDraftLive = (next: EditState) => { setDraft(next); if (selected && editable) ctl.current?.setState(selected, next); };
  const patch = (fn: (s: EditState) => void) => { const n = cloneState(draft); fn(n); setDraftLive(n); };
  const dirty = !!selected && JSON.stringify(draft) !== JSON.stringify(applied[selected] ?? emptyState());

  // ---- history actions
  const commit = (id: string, after: EditState) => {
    const before = applied[id] ?? emptyState();
    const next = { ...applied }; if (isIdentity(after)) delete next[id]; else next[id] = cloneState(after);
    setApplied(next); persist(next); setHist((h) => [...h, { id, before: cloneState(before), after: cloneState(after) }]); setRedo([]);
    ctl.current?.setState(id, after);
  };
  const apply = () => { if (selected && dirty) commit(selected, draft); };
  const cancelDraft = () => { if (selected) { const b = cloneState(applied[selected] ?? emptyState()); setDraft(b); ctl.current?.setState(selected, b); } };
  const setApplied2 = (id: string, st: EditState) => { const next = { ...applied }; if (isIdentity(st)) delete next[id]; else next[id] = cloneState(st); setApplied(next); persist(next); ctl.current?.setState(id, st); if (id === selected) setDraft(cloneState(st)); };
  const undo = () => { const h = hist[hist.length - 1]; if (!h) return; setHist(hist.slice(0, -1)); setRedo([...redo, h]); setApplied2(h.id, h.before); };
  const redoAct = () => { const h = redo[redo.length - 1]; if (!h) return; setRedo(redo.slice(0, -1)); setHist([...hist, h]); setApplied2(h.id, h.after); };
  const resetComp = () => { if (selected && (applied[selected] || dirty)) commit(selected, emptyState()); else if (selected) setDraftLive(emptyState()); };
  const resetAll = () => { if (!Object.keys(applied).length) return; const next: Record<string, EditState> = {}; for (const id of Object.keys(applied)) ctl.current?.setState(id, emptyState()); setApplied(next); persist(next); setHist([]); setRedo([]); if (selected) setDraft(emptyState()); };

  // ---- toolbar actions
  const setCompare = (m: CompareMode) => { setCompareState(m); ctl.current?.setCompare(m); };
  const toggleCtx = (m: number) => { const v = !ctxOn[m]; setCtxOn({ ...ctxOn, [m]: v }); ctl.current?.setContext(m, v); };
  const view = (v: ViewName) => { ctl.current?.setView(v); };
  const toggleType = (t: string) => { const n = hiddenTypes.includes(t) ? hiddenTypes.filter((x) => x !== t) : [...hiddenTypes, t]; setHiddenTypes(n); ctl.current?.setTypeVisibility(new Set(n)); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; if (e.key === "b") setCompare("before"); if (e.key === "a") setCompare("after"); if (e.key === "o") setCompare("overlay"); if (e.key === "f") ctl.current?.frameSelection(); if (e.key === "Escape") ctl.current?.select(null); if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); });

  // ---- export of the session as pipeline layers
  const layers = useMemo(() => Object.entries(applied).filter(([, s]) => !isIdentity(s)).map(([id, s]) => ({ id, label: "", ops: opsFromState(s), ...(byId.get(id)?.shared ? { warning: `crosses ${byId.get(id)!.crosses.join(", ")}: needs approval` } : {}) })), [applied, byId]);
  const layerRows = useMemo(() => layers.map((l) => ({ id: l.id, text: describeState(stateFromOps(l.ops)), warning: "warning" in l ? String(l.warning) : "" })), [layers]);
  const selectId = (id: string) => ctl.current?.select(id);
  const doExport = () => setExported(JSON.stringify({ schema: 1, note: "Paste into scripts/data/component-edits.json -> edits[] only after approval", edits: layers }, null, 1));

  // ---- debug / automation API (screenshots, tests)
  useEffect(() => {
    if (!ready) return;
    (window as unknown as { __ws: unknown }).__ws = {
      select: (id: string | null) => ctl.current?.select(id), setState: (id: string, s: EditState) => ctl.current?.setState(id, s), setCompare, setContext: (m: number, v: boolean) => { setCtxOn((o) => ({ ...o, [m]: v })); ctl.current?.setContext(m, v); },
      setView: (v: ViewName) => ctl.current?.setView(v), frames: () => ctl.current?.frameCount() ?? 0, ids: () => ctl.current?.componentIds(), frame: () => ctl.current?.frameSelection(), section: (v: boolean) => { setSection(v); ctl.current?.setSection(v); },
      seats: (v: boolean) => { setSeats(v); ctl.current?.setShowSeats(v); }, types: (t: string[]) => { setHiddenTypes(t); ctl.current?.setTypeVisibility(new Set(t)); }, tab: setTab,
    };
  });

  const comps = useMemo(() => {
    const q = query.toLowerCase();
    return (data?.components ?? []).filter((c) => c.m === data?.micro && c.present && (!typeFilter || c.type === typeFilter) && (!q || (c.id + " " + c.desc + " " + c.node.join(" ")).toLowerCase().includes(q)));
  }, [data, query, typeFilter]);
  const types = useMemo(() => [...new Set((data?.components ?? []).filter((c) => c.m === data?.micro).map((c) => c.type))].sort(), [data]);
  const count = (data?.components ?? []).filter((c) => c.m === data?.micro && c.present).length;

  const dims = sel ? sel.dims : [0, 0, 0];
  return (
    <div className="fixed inset-0 flex bg-[#0a0d16] text-white">
      <div className="relative min-w-0 flex-1">
        <div ref={host} className="absolute inset-0" />
        {/* top bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start gap-2 p-3">
          <div className="pointer-events-auto rounded-lg border border-white/15 bg-black/60 px-3 py-2 backdrop-blur">
            <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-200/70">Isolated microsector workspace · preview only</div>
            <div className="text-sm font-semibold">{data ? `${data.sectorLabel} · M${data.micro} ${data.microName}` : "…"}</div>
            <div className="text-[11px] text-white/50">{count} components · {Object.keys(applied).length} previewed edit(s) · rooftop GLB is never written</div>
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-black/60 p-1.5 backdrop-blur">
            {(["perspective", "front", "side", "top"] as ViewName[]).map((v) => <Btn key={v} onClick={() => view(v)}>{v}</Btn>)}
            <Btn onClick={() => ctl.current?.frameSelection()} disabled={!selected} title="key F">frame sel.</Btn>
            <Btn kind={section ? "p" : "n"} onClick={() => { setSection(!section); ctl.current?.setSection(!section); }} title="cut at t = 0">section</Btn>
          </div>
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/15 bg-black/60 p-1.5 backdrop-blur">
            <span className="px-1 text-[10px] uppercase tracking-widest text-white/40">context</span>
            {(data?.context ?? []).map((m) => <Btn key={m} kind={ctxOn[m] ? "p" : "n"} onClick={() => toggleCtx(m)}>M{m}</Btn>)}
            <Btn kind={seats ? "p" : "n"} onClick={() => { setSeats(!seats); ctl.current?.setShowSeats(!seats); }}>seats</Btn>
          </div>
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/15 bg-black/60 p-1.5 backdrop-blur">
            <span className="px-1 text-[10px] uppercase tracking-widest text-white/40">compare</span>
            {(["after", "before", "overlay"] as CompareMode[]).map((m) => <Btn key={m} kind={compare === m ? "p" : "n"} onClick={() => setCompare(m)} title={m === "after" ? "key A" : m === "before" ? "key B" : "key O"}>{m}</Btn>)}
          </div>
        </div>
        {status && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">{status}</div>}
        <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-white/45">drag = orbit · wheel = zoom · right-drag = pan · click = select · keys: A/B/O compare · F frame · Esc deselect · Ctrl+Z undo</div>
        {/* type legend / visibility */}
        <div className="absolute bottom-7 left-3 flex flex-wrap gap-1">
          {types.map((t) => (
            <button key={t} type="button" onClick={() => toggleType(t)} title={`${t}: click to ${hiddenTypes.includes(t) ? "show" : "hide"}`}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold text-black ${hiddenTypes.includes(t) ? "opacity-30" : ""}`} style={{ background: TYPE_COLORS[t] }}>{t}</button>
          ))}
        </div>
      </div>

      {/* side panel */}
      <aside className="flex h-full w-[430px] max-w-[48vw] shrink-0 flex-col border-l border-white/15 bg-[#0d1120]">
        <div className="flex gap-1 border-b border-white/10 p-2">
          {([["info", "Component"], ["edit", "Edit (preview)"], ["log", "Session / save"]] as const).map(([k, l]) => <Btn key={k} kind={tab === k ? "p" : "n"} onClick={() => setTab(k)}>{l}</Btn>)}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab !== "log" && (
            <>
              {/* selected card is always on top */}
              <div className="px-3 py-2">
                {sel ? (
                  <>
                    <div className="flex items-center gap-2"><span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-black" style={{ background: TYPE_COLORS[sel.type] }}>{sel.type}</span><span className="font-mono text-sm font-semibold text-cyan-100">{sel.id}</span>{applied[sel.id] && <span className="rounded bg-amber-300/20 px-1 text-[10px] text-amber-200">edited (preview)</span>}</div>
                    <div className="mt-0.5 text-[12px] text-white/80">{sel.desc}</div>
                  </>
                ) : <div className="text-[12px] text-white/50">Click a component in the 3D view or pick one from the list below.</div>}
              </div>
              {sel && tab === "info" && (
                <Section title="Identification">
                  <dl className="grid grid-cols-[110px_1fr] gap-x-2 gap-y-1 text-[11px]">
                    <dt className="text-white/45">Type</dt><dd>{sel.typeName}</dd>
                    <dt className="text-white/45">Microsector</dt><dd>M{sel.m} · {sel.kind}{sel.m !== data?.micro ? " · context (read-only)" : ""}</dd>
                    <dt className="text-white/45">GLB node(s)</dt><dd className="break-all font-mono">{sel.node.join(" + ")}</dd>
                    <dt className="text-white/45">Source</dt><dd className="break-all font-mono text-[10px]">{Object.entries(sel.source).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join("–") : String(v)}`).join(" · ")}{sel.blocks.length ? ` · ${sel.blocks.length} block(s)` : ""}</dd>
                    <dt className="text-white/45">Centre (u,t,y)</dt><dd className="font-mono">{sel.center.map(f2).join(", ")} m</dd>
                    <dt className="text-white/45">World centre</dt><dd className="font-mono">{sel.worldCenter.map(f2).join(", ")}</dd>
                    <dt className="text-white/45">Rotation</dt><dd className="font-mono">yaw {sel.yawDeg}° (sector axis){sel.pitchDeg !== undefined ? ` · pitch ${sel.pitchDeg}°` : ""}</dd>
                    <dt className="text-white/45">Dimensions u×t×y</dt><dd className="font-mono">{sel.dims.map(f2).join(" × ")} m</dd>
                    <dt className="text-white/45">Material</dt><dd>{sel.material ?? "—"}</dd>
                    <dt className="text-white/45">Editable</dt><dd className={editable ? "text-emerald-300" : "text-rose-300"}>{editable ? "yes — preview edits allowed" : lockReason}</dd>
                    <dt className="text-white/45">Independence</dt><dd>{sel.editable.how}</dd>
                    <dt className="text-white/45">Boundary</dt><dd className={sel.shared ? "text-amber-300" : ""}>{sel.shared ? `crosses ${sel.crosses.join(", ")} — canonical id is here; editing also changes those microsectors (needs approval)` : "inside this microsector"}</dd>
                    <dt className="text-white/45">Status</dt><dd>{sel.status}</dd>
                    <dt className="text-white/45">Adjacent</dt>
                    <dd className="flex flex-wrap gap-1">{sel.adjacent.length ? sel.adjacent.map((a) => <button key={a} type="button" className="rounded bg-white/10 px-1 font-mono text-[10px] hover:bg-white/20" onClick={() => { if (byId.has(a) && byId.get(a)!.present) { if (byId.get(a)!.m !== data?.micro && !ctxOn[byId.get(a)!.m]) toggleCtx(byId.get(a)!.m); ctl.current?.select(a); } }}>{a}</button>) : "—"}{sel.carriesSeats ? <span className="text-white/50">· carries {sel.carriesSeats.length} seat(s)</span> : null}</dd>
                  </dl>
                </Section>
              )}
              {sel && tab === "edit" && (
                <>
                  {!editable && <div className="mx-3 mb-2 rounded border border-rose-300/30 bg-rose-400/10 p-2 text-[11px] text-rose-100">{lockReason}</div>}
                  <fieldset disabled={!editable} className="disabled:opacity-40">
                    <Section title="Move (m, sector axes: u = away from the pit, t = right, y = up)">
                      <div className="space-y-1">
                        <Num label="u (back)" value={draft.translate[0]} step={0.01} onChange={(v) => patch((s) => { s.translate[0] = v ?? 0; })} unit="m" />
                        <Num label="t (right)" value={draft.translate[1]} step={0.01} onChange={(v) => patch((s) => { s.translate[1] = v ?? 0; })} unit="m" />
                        <Num label="y (up)" value={draft.translate[2]} step={0.01} onChange={(v) => patch((s) => { s.translate[2] = v ?? 0; })} unit="m" />
                      </div>
                    </Section>
                    <Section title="Rotate about the component centre (°)">
                      <div className="space-y-1">
                        <Num label="yaw" value={draft.rotate[0]} step={1} onChange={(v) => patch((s) => { s.rotate[0] = v ?? 0; })} unit="°" />
                        <Num label="pitch" value={draft.rotate[1]} step={1} onChange={(v) => patch((s) => { s.rotate[1] = v ?? 0; })} unit="°" />
                        <Num label="roll" value={draft.rotate[2]} step={1} onChange={(v) => patch((s) => { s.rotate[2] = v ?? 0; })} unit="°" />
                      </div>
                    </Section>
                    <Section title={`Resize (current ${dims.map(f2).join(" × ")} m)`}>
                      <div className="mb-1 flex items-center gap-2 text-[11px]">
                        <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={draft.resize.mode} onChange={(e) => patch((s) => { s.resize.mode = e.target.value as "delta" | "absolute"; })}><option value="delta">change by (+/−)</option><option value="absolute">set to (absolute)</option></select>
                        <span className="text-white/45">anchor</span>
                        <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={draft.resize.anchor} onChange={(e) => patch((s) => { s.resize.anchor = e.target.value as Anchor; })}>{ANCHORS.map((a) => <option key={a}>{a}</option>)}</select>
                      </div>
                      <div className="space-y-1">
                        <Num label="depth u" nullable value={draft.resize.du} step={0.01} onChange={(v) => patch((s) => { s.resize.du = v; })} unit="m" />
                        <Num label="width t" nullable value={draft.resize.dt} step={0.01} onChange={(v) => patch((s) => { s.resize.dt = v; })} unit="m" />
                        <Num label="height y" nullable value={draft.resize.dy} step={0.01} onChange={(v) => patch((s) => { s.resize.dy = v; })} unit="m" />
                      </div>
                      <div className="mt-1 text-[10px] text-white/40">Empty field = unchanged. Resizing keeps the chosen anchor fixed.</div>
                    </Section>
                    <Section title="Material, colour and emission">
                      <div className="space-y-1.5 text-[11px]">
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">material</span>
                          <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={draft.material ?? ""} onChange={(e) => patch((s) => { s.material = e.target.value || null; })}>{MATERIALS.map((m) => <option key={m} value={m}>{m || "(keep)"}</option>)}</select></label>
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">colour</span>
                          <input type="color" value={draft.appearance.color ?? "#808080"} onChange={(e) => patch((s) => { s.appearance.color = e.target.value; })} />
                          {draft.appearance.color && <Btn onClick={() => patch((s) => { delete s.appearance.color; })}>clear</Btn>}</label>
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">emission</span>
                          <input type="color" value={draft.appearance.emissive ?? "#000000"} onChange={(e) => patch((s) => { s.appearance.emissive = e.target.value; })} />
                          {draft.appearance.emissive && <Btn onClick={() => patch((s) => { delete s.appearance.emissive; })}>clear</Btn>}</label>
                        {([["emissiveIntensity", "intensity", 0, 6, 0.05], ["opacity", "opacity", 0, 1, 0.01], ["roughness", "roughness", 0, 1, 0.01], ["metalness", "metalness", 0, 1, 0.01]] as const).map(([k, l, mn, mx, st]) => (
                          <label key={k} className="flex items-center gap-2"><span className="w-20 text-white/60">{l}</span>
                            <input type="range" min={mn} max={mx} step={st} className="flex-1" value={draft.appearance[k] ?? (k === "opacity" ? 1 : k === "emissiveIntensity" ? 1 : 0.5)} onChange={(e) => patch((s) => { s.appearance[k] = Number(e.target.value); })} />
                            <span className="w-9 text-right font-mono text-white/70">{draft.appearance[k] ?? "—"}</span>
                            {draft.appearance[k] !== undefined && <button type="button" className="text-white/40 hover:text-white" onClick={() => patch((s) => { delete s.appearance[k]; })}>×</button>}</label>
                        ))}
                      </div>
                    </Section>
                    <Section title="Geometry replacement (presets)">
                      <div className="flex flex-wrap gap-1">
                        <Btn onClick={() => patch((s) => { s.hidden = !s.hidden; })} kind={draft.hidden ? "p" : "n"}>hide / remove</Btn>
                        <Btn title="Opaque dark-metal guard: Metal_Dark material, fully opaque, thin axis set to 0.05 m" onClick={() => patch((s) => { s.material = "Metal_Dark"; s.appearance = { opacity: 1 }; const d = sel!.dims; const thin = d.indexOf(Math.min(...d)); const r = s.resize; r.mode = "absolute"; r.du = r.dt = r.dy = null; if (Math.min(...d) < 0.06) (thin === 0 ? (r.du = 0.05) : thin === 1 ? (r.dt = 0.05) : (r.dy = 0.05)); r.anchor = "centre"; })}>opaque metal guard</Btn>
                        <Btn onClick={() => patch((s) => { s.material = "Glass_Shield"; })}>glass</Btn>
                      </div>
                    </Section>
                    <div className="sticky bottom-0 flex flex-wrap items-center gap-1 border-t border-white/10 bg-[#0d1120] px-3 py-2">
                      <Btn kind="p" disabled={!dirty || !editable} onClick={apply}>apply temporary change</Btn>
                      <Btn disabled={!dirty} onClick={cancelDraft}>cancel draft</Btn>
                      <Btn disabled={!hist.length} onClick={undo}>undo</Btn>
                      <Btn disabled={!redo.length} onClick={redoAct}>redo</Btn>
                      <Btn kind="d" disabled={!editable || (!applied[sel.id] && isIdentity(draft))} onClick={resetComp}>reset component</Btn>
                      <div className="w-full text-[10px] text-white/45">{dirty ? `draft: ${describeState(draft)}` : applied[sel.id] ? `applied: ${describeState(applied[sel.id])}` : "no change"}</div>
                    </div>
                  </fieldset>
                </>
              )}
              {/* component list */}
              <Section title={`Components of M${data?.micro ?? ""} (${comps.length}/${count})`}>
                <div className="mb-1.5 flex gap-1">
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="search id / text / node" className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px]" />
                  <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded border border-white/15 bg-black/40 px-1 text-[11px]"><option value="">all</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
                </div>
                <div className="max-h-[38vh] overflow-y-auto pr-1">
                  {comps.map((c) => (
                    <button key={c.id} type="button" onClick={() => ctl.current?.select(c.id)} className={`flex w-full items-center gap-2 rounded px-1.5 py-0.5 text-left text-[11px] hover:bg-white/10 ${selected === c.id ? "bg-cyan-400/15" : ""}`}>
                      <span className="w-6 shrink-0 rounded text-center text-[9px] font-bold text-black" style={{ background: TYPE_COLORS[c.type] }}>{c.type}</span>
                      <span className="w-[100px] shrink-0 font-mono text-cyan-100">{c.id.replace(/^C45-M3-/, "")}</span>
                      <span className="truncate text-white/70">{c.desc}</span>
                      {applied[c.id] && <span className="text-amber-300">●</span>}
                      {c.protected && <span className="text-white/30" title="protected">🔒</span>}
                      {c.shared && <span className="text-amber-300/70" title={`crosses ${c.crosses.join(", ")}`}>⇄</span>}
                    </button>
                  ))}
                </div>
              </Section>
            </>
          )}
          {tab === "log" && (
            <div className="p-3 text-[11px]">
              <div className="mb-2 text-white/60">Edits are previews kept in this browser. Nothing touches the GLB. To make a change permanent it must be saved as an approved pipeline layer (<code>scripts/data/component-edits.json</code>) — I do that after your approval; you can also paste the JSON below to me.</div>
              <div className="mb-2 flex flex-wrap gap-1"><Btn onClick={undo} disabled={!hist.length}>undo</Btn><Btn onClick={redoAct} disabled={!redo.length}>redo</Btn><Btn kind="d" onClick={resetAll} disabled={!Object.keys(applied).length}>reset all</Btn><Btn kind="p" onClick={doExport} disabled={!layers.length}>export as pipeline modification</Btn></div>
              {data && data.approvedEdits.length > 0 && <div className="mb-2 rounded border border-emerald-300/30 bg-emerald-400/10 p-2">Already approved and baked into the GLB: {data.approvedEdits.map((e) => e.id).join(", ")}</div>}
              <div className="mb-1 text-[10px] uppercase tracking-widest text-white/45">Previewed edits ({layers.length})</div>
              {layerRows.length === 0 ? <div className="text-white/40">none yet</div> : layerRows.map((l) => (
                <div key={l.id} className="mb-1 rounded border border-white/10 p-1.5"><button type="button" className="font-mono text-cyan-100 hover:underline" onClick={() => selectId(l.id)}>{l.id}</button><span className="ml-2 text-white/60">{l.text}</span>{l.warning && <div className="text-amber-300">{l.warning}</div>}</div>
              ))}
              <div className="mt-2 mb-1 text-[10px] uppercase tracking-widest text-white/45">History ({hist.length})</div>
              {hist.slice().reverse().map((h, i) => <div key={i} className="text-white/60"><span className="font-mono text-white/80">{h.id}</span> → {describeState(h.after)}</div>)}
              {exported && (<><div className="mt-3 flex gap-1"><Btn onClick={() => navigator.clipboard?.writeText(exported)}>copy</Btn><Btn onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([exported], { type: "application/json" })); a.download = "component-edits.proposal.json"; a.click(); }}>download</Btn></div>
                <textarea readOnly value={exported} className="mt-1 h-64 w-full rounded border border-white/15 bg-black/50 p-2 font-mono text-[10px]" /></>)}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
