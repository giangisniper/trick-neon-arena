"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DRAFT_PREFIX, WorkspaceController } from "@/workspace/sceneController";
import { cloneState, describeState, emptyState, isIdentity, opsFromState, stateFromOps, type Anchor, type EditState } from "@/workspace/editMath";
import { PRESETS, type Draft, type Warning } from "@/workspace/draft";
import { TYPE_COLORS, type CompareMode, type ViewName, type WsComponent, type WsData } from "@/workspace/types";

const MATERIALS = ["", "Metal_Dark", "Metal_Panel", "Metal_Mid", "Rail_Steel", "Glass_Shield", "Stair_Tread_Violet", "Stairs_Grip", "Neon_Cyan", "Neon_Cyan_Stair", "Neon_Pink"];
const ANCHORS: Anchor[] = ["centre", "bottom", "top", "left", "right", "front", "back"];
/** module-level handle for handlers inside list renderers (keeps the React ref rules happy) */
let activeController: WorkspaceController | null = null;
const selectGlobal = (id: string) => { activeController?.select(id); };
const f2 = (n: number) => (Math.round(n * 1000) / 1000).toString();
const r05 = (n: number) => Math.round(n / 0.05) * 0.05;
type Snap = { applied: Record<string, EditState>; drafts: Draft[] };
type Tab = "info" | "edit" | "add" | "log";

function Num({ label, value, onChange, step, unit, nullable, min }: { label: string; value: number | null; onChange: (v: number | null) => void; step: number; unit?: string; nullable?: boolean; min?: number }) {
  const clamp = (v: number) => (min !== undefined ? Math.max(min, v) : v);
  return (
    <label className="flex items-center gap-1 text-[11px] text-white/70">
      <span className="w-14 shrink-0">{label}</span>
      <button type="button" className="rounded bg-white/10 px-1.5 hover:bg-white/20" onClick={() => onChange(clamp(Math.round(((value ?? 0) - step) * 1000) / 1000))}>−</button>
      <input className="w-16 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-right text-white" type="number" step={step / 10} value={value === null ? "" : value}
        onChange={(e) => onChange(e.target.value === "" ? (nullable ? null : 0) : clamp(Number(e.target.value)))} />
      <button type="button" className="rounded bg-white/10 px-1.5 hover:bg-white/20" onClick={() => onChange(clamp(Math.round(((value ?? 0) + step) * 1000) / 1000))}>+</button>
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
  const snap = useRef<Snap>({ applied: {}, drafts: [] });
  const keyCounter = useRef(1);
  const lastPush = useRef<{ key: string; t: number }>({ key: "", t: 0 });
  const [data, setData] = useState<WsData | null>(null);
  const [status, setStatus] = useState("Loading microsector…");
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [applied, setApplied] = useState<Record<string, EditState>>({});
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [pending, setPending] = useState<EditState>(emptyState());
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);
  const [ctxOn, setCtxOn] = useState<Record<number, boolean>>({});
  const [compare, setCompareState] = useState<CompareMode>("after");
  const [seats, setSeats] = useState(true);
  const [section, setSection] = useState(false);
  const [xray, setXray] = useState(false);
  const [wire, setWire] = useState<"off" | "selected" | "all">("off");
  const [isolate, setIsolate] = useState(false);
  const [faceFix, setFaceFix] = useState(true);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [hiddenTypes, setHiddenTypes] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>("info");
  const [exported, setExported] = useState("");
  const [warns, setWarns] = useState<Warning[]>([]);
  const [tick, setTick] = useState(0);

  const byId = useMemo(() => new Map((data?.components ?? []).map((c) => [c.id, c])), [data]);
  const storeKey = data ? `neon-workspace-v2-${data.sector}-M${data.micro}` : "";
  const isDraftSel = !!selected && selected.startsWith(DRAFT_PREFIX);
  const selDraft = isDraftSel ? drafts.find((d) => `${DRAFT_PREFIX}${d.key}` === selected) ?? null : null;
  const sel: WsComponent | null = selected && !isDraftSel ? byId.get(selected) ?? null : null;
  const editable = !!sel && sel.m === data?.micro && !sel.protected && sel.present && sel.type !== "SE";
  const lockReason = !sel ? "" : sel.protected ? "Protected (seat): its position, rotation and id are fixed." : sel.m !== data?.micro ? `Neighbouring microsector M${sel.m}: read-only context. Editing it needs your explicit approval.` : !sel.present ? "No geometry in the rooftop GLB (removed by the staircase prototype): nothing to edit." : "";
  const bump = useCallback(() => setTick((t) => t + 1), []);

  // ---- load
  useEffect(() => {
    let dead = false; let c: WorkspaceController | null = null;
    (async () => {
      try {
        const d: WsData = await (await fetch("/data/workspace-C45-M3.json")).json();
        if (dead || !host.current) return;
        setData(d);
        c = new WorkspaceController(host.current, d, {
          onSelect: (id) => { setSelected(id); setPending(cloneState(id ? snap.current.applied[id] ?? emptyState() : emptyState())); },
          onReady: () => {
            setReady(true); setStatus("");
            try {
              const raw = localStorage.getItem(`neon-workspace-v2-${d.sector}-M${d.micro}`);
              if (raw) { const m = JSON.parse(raw) as Snap; snap.current = m; setApplied(m.applied); setDrafts(m.drafts); keyCounter.current = Math.max(1, ...m.drafts.map((x) => Number(x.key.replace(/\D/g, "")) + 1)); for (const [id, st] of Object.entries(m.applied)) c?.setState(id, st); c?.setDrafts(m.drafts); }
            } catch { /* storage may be unavailable */ }
          },
          onError: (m) => setStatus(m),
        });
        ctl.current = c; activeController = c; await c.load();
      } catch (e) { setStatus(`Could not load the workspace: ${(e as Error).message}`); }
    })();
    return () => { dead = true; c?.dispose(); ctl.current = null; activeController = null; };
  }, []);

  // ---- state changes: ONE entry point so undo / redo / persistence stay consistent
  const mutate = useCallback((next: Snap, coalesce?: string) => {
    const now = Date.now(); const cur = snap.current;
    const merge = coalesce && lastPush.current.key === coalesce && now - lastPush.current.t < 1500;
    if (!merge) setPast((p) => [...p.slice(-80), cur]);
    lastPush.current = { key: coalesce ?? "", t: now };
    setFuture([]);
    snap.current = next; setApplied(next.applied); setDrafts(next.drafts);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* ignore */ }
    const c = ctl.current; if (c) { for (const id of new Set([...Object.keys(cur.applied), ...Object.keys(next.applied)])) c.setState(id, next.applied[id] ?? emptyState()); c.setDrafts(next.drafts); }
    bump();
  }, [storeKey, bump]);
  const restore = useCallback((s: Snap) => {
    const cur = snap.current; snap.current = s; setApplied(s.applied); setDrafts(s.drafts);
    try { localStorage.setItem(storeKey, JSON.stringify(s)); } catch { /* ignore */ }
    const c = ctl.current; if (c) { for (const id of new Set([...Object.keys(cur.applied), ...Object.keys(s.applied)])) c.setState(id, s.applied[id] ?? emptyState()); c.setDrafts(s.drafts); }
    const sid = c ? null : null; void sid; lastPush.current = { key: "", t: 0 }; bump();
  }, [storeKey, bump]);
  const undo = useCallback(() => { const p = past[past.length - 1]; if (!p) return; const cur = snap.current; setPast(past.slice(0, -1)); setFuture((f) => [...f, cur]); restore(p); }, [past, restore]);
  const redo = useCallback(() => { const f = future[future.length - 1]; if (!f) return; const cur = snap.current; setFuture(future.slice(0, -1)); setPast((p) => [...p, cur]); restore(f); }, [future, restore]);

  // ---- existing components: pending (draft) -> apply
  const setPendingLive = (next: EditState) => { setPending(next); if (selected && editable) { ctl.current?.setState(selected, next); bump(); } };
  const patch = (fn: (s: EditState) => void) => { const n = cloneState(pending); fn(n); setPendingLive(n); };
  const dirty = !!selected && !isDraftSel && JSON.stringify(pending) !== JSON.stringify(applied[selected] ?? emptyState());
  const applyPending = () => { if (!selected || !dirty) return; const a = { ...snap.current.applied }; if (isIdentity(pending)) delete a[selected]; else a[selected] = cloneState(pending); mutate({ applied: a, drafts: snap.current.drafts }); };
  const cancelPending = () => { if (!selected) return; const b = cloneState(applied[selected] ?? emptyState()); setPending(b); ctl.current?.setState(selected, b); bump(); };
  const resetComp = () => { if (!selected) return; if (applied[selected]) { const a = { ...snap.current.applied }; delete a[selected]; mutate({ applied: a, drafts: snap.current.drafts }); setPending(emptyState()); } else setPendingLive(emptyState()); };
  const resetAll = () => { mutate({ applied: {}, drafts: [] }); setPending(emptyState()); };

  // ---- drafts (new components)
  const newKey = () => `D${keyCounter.current++}`;
  const addDraft = useCallback((presetId: string, overrides?: Partial<Draft>) => {
    const p = PRESETS.find((x) => x.id === presetId); if (!p || !data) return null;
    const t = ctl.current?.targetLocal() ?? [12.5, 0, 3.5];
    const key = newKey();
    const d: Draft = { key, kind: p.kind, type: p.type, label: p.label, pos: [r05(t[0]), r05(t[1]), r05(t[2]) + (p.size[2] / 2 > 0.3 ? 0 : 0)], rot: [0, 0, 0], size: [...p.size], params: { ...(p.params ?? {}) }, material: p.material, appearance: {}, ...overrides };
    mutate({ applied: snap.current.applied, drafts: [...snap.current.drafts, d] });
    ctl.current?.select(`${DRAFT_PREFIX}${key}`); setTab("add");
    return key;
  }, [data, mutate]);
  const updateDraft = useCallback((key: string, fn: (d: Draft) => void, coalesce = true) => {
    const drafts2 = snap.current.drafts.map((d) => { if (d.key !== key) return d; const n: Draft = JSON.parse(JSON.stringify(d)); fn(n); return n; });
    mutate({ applied: snap.current.applied, drafts: drafts2 }, coalesce ? `draft:${key}` : undefined);
  }, [mutate]);
  const duplicateDraft = useCallback((key: string) => {
    const d = snap.current.drafts.find((x) => x.key === key); if (!d) return null;
    const nk = newKey(); const n: Draft = JSON.parse(JSON.stringify(d)); n.key = nk; n.id = undefined; n.label = `${d.label} (copy)`; n.pos = [d.pos[0], d.pos[1] + Math.max(d.size[1], 0.3), d.pos[2]];
    mutate({ applied: snap.current.applied, drafts: [...snap.current.drafts, n] }); ctl.current?.select(`${DRAFT_PREFIX}${nk}`); return nk;
  }, [mutate]);
  const deleteDraft = useCallback((key: string) => { mutate({ applied: snap.current.applied, drafts: snap.current.drafts.filter((d) => d.key !== key) }); }, [mutate]);
  const placeOnSelected = (onKey: string, target: string) => { const b = ctl.current?.getBox(target); if (!b) return; updateDraft(onKey, (d) => { d.pos = [r05((b.lo[0] + b.hi[0]) / 2), r05((b.lo[1] + b.hi[1]) / 2), Math.round((b.hi[2] + d.size[2] / 2) * 1000) / 1000]; }, false); };

  // ---- viewing tools
  const setCompare = useCallback((m: CompareMode) => { setCompareState(m); ctl.current?.setCompare(m); }, []);
  const toggleCtx = (m: number) => { const v = !ctxOn[m]; setCtxOn({ ...ctxOn, [m]: v }); ctl.current?.setContext(m, v); bump(); };
  const view = (v: ViewName) => ctl.current?.setView(v);
  const toggleType = (t: string) => { const n = hiddenTypes.includes(t) ? hiddenTypes.filter((x) => x !== t) : [...hiddenTypes, t]; setHiddenTypes(n); ctl.current?.setTypeVisibility(new Set(n)); };
  const setTools = (t: { xray?: boolean; wire?: "off" | "selected" | "all"; isolate?: boolean; faceFix?: boolean }) => { if (t.xray !== undefined) setXray(t.xray); if (t.wire !== undefined) setWire(t.wire); if (t.isolate !== undefined) setIsolate(t.isolate); if (t.faceFix !== undefined) setFaceFix(t.faceFix); ctl.current?.setTools(t); bump(); };
  const toggleHidden = (id: string) => { ctl.current?.setHidden(id, !ctl.current.isHidden(id)); setHiddenIds(ctl.current?.hiddenIds() ?? []); };
  const showAll = () => { ctl.current?.showAll(); setHiddenIds([]); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "b") setCompare("before"); if (e.key === "a") setCompare("after"); if (e.key === "o") setCompare("overlay");
      if (e.key === "f") ctl.current?.frameSelection(); if (e.key === "Escape") ctl.current?.select(null);
      if (e.key === "x") setTools({ xray: !xray }); if (e.key === "w") setTools({ wire: wire === "off" ? "selected" : wire === "selected" ? "all" : "off" });
      if (e.key === "i") setTools({ isolate: !isolate }); if (e.key === "h" && selected) toggleHidden(selected);
      if (e.key === "Delete" && selDraft) deleteDraft(selDraft.key);
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key === "d" && selDraft) { e.preventDefault(); duplicateDraft(selDraft.key); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  // ---- warnings (intersection / alignment) for the selected component, debounced
  useEffect(() => {
    if (!ready || !selected) { const t0 = setTimeout(() => setWarns([]), 0); return () => clearTimeout(t0); }
    const t = setTimeout(() => setWarns(ctl.current?.warnings(selected) ?? []), 120);
    return () => clearTimeout(t);
  }, [ready, selected, tick, drafts, applied]);

  // ---- export
  const layers = useMemo(() => Object.entries(applied).filter(([, s]) => !isIdentity(s)).map(([id, s]) => ({ id, label: "", ops: opsFromState(s), ...(byId.get(id)?.shared ? { warning: `crosses ${byId.get(id)!.crosses.join(", ")}: needs approval` } : {}) })), [applied, byId]);
  const layerRows = useMemo(() => layers.map((l) => ({ id: l.id, text: describeState(stateFromOps(l.ops)), warning: "warning" in l ? String(l.warning) : "" })), [layers]);
  const doExport = () => setExported(JSON.stringify({ schema: 1, note: "Proposal. After approval: merge into scripts/data/component-edits.json (edits[] / additions[]), then run scripts/register-additions.mjs to issue permanent ids", edits: layers, additions: drafts.map((d) => ({ key: d.key, label: d.label, kind: d.kind, type: d.type, sector: data?.sector, micro: data?.micro, pos: d.pos, rot: d.rot, size: d.size, params: d.params, material: d.material, appearance: d.appearance })) }, null, 1));
  const nChanges = Object.keys(applied).length + drafts.length;

  // ---- automation / test API
  useEffect(() => {
    if (!ready) return;
    (window as unknown as { __ws: unknown }).__ws = {
      select: (id: string | null) => ctl.current?.select(id), setState: (id: string, s: EditState) => ctl.current?.setState(id, s), setCompare, setContext: (m: number, v: boolean) => { setCtxOn((o) => ({ ...o, [m]: v })); ctl.current?.setContext(m, v); },
      setView: (v: ViewName) => ctl.current?.setView(v), frames: () => ctl.current?.frameCount() ?? 0, ids: () => ctl.current?.componentIds(), frame: () => ctl.current?.frameSelection(), section: (v: boolean) => { setSection(v); ctl.current?.setSection(v); },
      seats: (v: boolean) => { setSeats(v); ctl.current?.setShowSeats(v); }, types: (t: string[]) => { setHiddenTypes(t); ctl.current?.setTypeVisibility(new Set(t)); }, tab: setTab,
      tools: setTools, orbit: (az: number, el?: number) => ctl.current?.orbitTo(az, el), visible: () => ctl.current?.visibleIds(), fixed: () => ctl.current?.fixedTriangles,
      addDraft, updateDraft: (k: string, patchObj: Partial<Draft>) => updateDraft(k, (d) => Object.assign(d, patchObj), false), duplicateDraft, deleteDraft, undo, redo, warnings: (id: string) => ctl.current?.warnings(id), box: (id: string) => ctl.current?.currentBox(id),
      snapshot: () => ({ applied: Object.keys(snap.current.applied), drafts: snap.current.drafts.map((d) => d.key), past: past.length, future: future.length }), resetAll,
    };
  });

  const comps = useMemo(() => {
    const q = query.toLowerCase();
    return (data?.components ?? []).filter((c) => c.m === data?.micro && c.present && (!typeFilter || c.type === typeFilter) && (!q || (c.id + " " + c.desc + " " + c.node.join(" ")).toLowerCase().includes(q)));
  }, [data, query, typeFilter]);
  const types = useMemo(() => [...new Set([...(data?.components ?? []).filter((c) => c.m === data?.micro).map((c) => c.type), ...drafts.map((d) => d.type)])].sort(), [data, drafts]);
  const count = (data?.components ?? []).filter((c) => c.m === data?.micro && c.present).length;
  const dims = sel ? sel.dims : [0, 0, 0];
  const warnBadge = warns.filter((w) => w.level !== "info").length;
  const warnList = (): React.ReactNode => warns.length ? (
    <Section title={`Intersection & alignment (${warns.length})`}>
      <ul className="space-y-1 text-[11px]">{warns.map((w, i) => <li key={i} className={w.level === "error" ? "text-rose-300" : w.level === "warn" ? "text-amber-300" : "text-sky-300"}>{w.level === "error" ? "✖" : w.level === "warn" ? "▲" : "ℹ"} {w.text}{w.other && w.other.startsWith("C45") ? <button type="button" className="ml-1 underline" onClick={() => selectGlobal(w.other!)}>select</button> : null}</li>)}</ul>
    </Section>
  ) : selected && !warns.length ? <div className="px-3 pb-1 text-[10px] text-emerald-300/70">no intersection or alignment warnings</div> : null;

  return (
    <div className="fixed inset-0 flex bg-[#0a0d16] text-white">
      <div className="relative min-w-0 flex-1">
        <div ref={host} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start gap-2 p-3">
          <div className="pointer-events-auto rounded-lg border border-white/15 bg-black/60 px-3 py-2 backdrop-blur">
            <div className="text-[10px] uppercase tracking-[0.2em] text-cyan-200/70">Component editor · preview only</div>
            <div className="text-sm font-semibold">{data ? `${data.sectorLabel} · M${data.micro} ${data.microName}` : "…"}</div>
            <div className="text-[11px] text-white/50">{count} components · {Object.keys(applied).length} edit(s) · {drafts.length} new · rooftop GLB is never written</div>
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
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-black/60 p-1.5 backdrop-blur">
            <span className="px-1 text-[10px] uppercase tracking-widest text-white/40">view tools</span>
            <Btn kind={xray ? "p" : "n"} onClick={() => setTools({ xray: !xray })} title="key X: see through the surrounding structures">x-ray</Btn>
            <Btn kind={wire !== "off" ? "p" : "n"} onClick={() => setTools({ wire: wire === "off" ? "selected" : wire === "selected" ? "all" : "off" })} title="key W: off → selected → all">wire{wire === "off" ? "" : `: ${wire}`}</Btn>
            <Btn kind={isolate ? "p" : "n"} onClick={() => setTools({ isolate: !isolate })} disabled={!selected && !isolate} title="key I: show only the selected component">isolate</Btn>
            <Btn onClick={() => selected && toggleHidden(selected)} disabled={!selected} title="key H">hide sel.</Btn>
            <Btn onClick={showAll} disabled={!hiddenIds.length}>show all{hiddenIds.length ? ` (${hiddenIds.length})` : ""}</Btn>
            <Btn kind={faceFix ? "p" : "n"} onClick={() => setTools({ faceFix: !faceFix })} title="re-orient inward-wound faces (no DoubleSide). Turn off to see the source GLB as the arena draws it">face fix</Btn>
          </div>
        </div>
        {status && <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">{status}</div>}
        <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-white/45">drag = orbit · wheel = zoom · right-drag = pan · click = select · A/B/O compare · X x-ray · W wire · I isolate · H hide · F frame · Del delete draft · Ctrl+Z / Shift+Z undo / redo</div>
        <div className="absolute bottom-7 left-3 flex flex-wrap gap-1">
          {types.map((t) => (
            <button key={t} type="button" onClick={() => toggleType(t)} title={`${t}: click to ${hiddenTypes.includes(t) ? "show" : "hide"}`}
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold text-black ${hiddenTypes.includes(t) ? "opacity-30" : ""}`} style={{ background: TYPE_COLORS[t] }}>{t}</button>
          ))}
        </div>
      </div>

      <aside className="flex h-full w-[440px] max-w-[48vw] shrink-0 flex-col border-l border-white/15 bg-[#0d1120]">
        <div className="flex flex-wrap gap-1 border-b border-white/10 p-2">
          {([["info", "Component"], ["edit", "Edit"], ["add", `Add${drafts.length ? ` (${drafts.length})` : ""}`], ["log", "Session / save"]] as [Tab, string][]).map(([k, l]) => <Btn key={k} kind={tab === k ? "p" : "n"} onClick={() => setTab(k)}>{l}</Btn>)}
          <span className="flex-1" />
          <Btn onClick={undo} disabled={!past.length} title="Ctrl+Z">undo</Btn><Btn onClick={redo} disabled={!future.length} title="Ctrl+Shift+Z">redo</Btn>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab !== "log" && (
            <>
              <div className="px-3 py-2">
                {selDraft ? (
                  <><div className="flex items-center gap-2"><span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-black" style={{ background: TYPE_COLORS[selDraft.type] }}>{selDraft.type}</span><span className="font-mono text-sm font-semibold text-emerald-200">{DRAFT_PREFIX}{selDraft.key}</span><span className="rounded bg-emerald-300/20 px-1 text-[10px] text-emerald-200">draft · no permanent id yet</span></div>
                    <div className="mt-0.5 text-[12px] text-white/80">{selDraft.label}</div></>
                ) : sel ? (
                  <><div className="flex items-center gap-2"><span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-black" style={{ background: TYPE_COLORS[sel.type] }}>{sel.type}</span><span className="font-mono text-sm font-semibold text-cyan-100">{sel.id}</span>{applied[sel.id] && <span className="rounded bg-amber-300/20 px-1 text-[10px] text-amber-200">edited (preview)</span>}</div>
                    <div className="mt-0.5 text-[12px] text-white/80">{sel.desc}</div></>
                ) : <div className="text-[12px] text-white/50">Click a component in the 3D view or pick one from the list below.</div>}
                {warnBadge > 0 && <div className="mt-1 text-[11px] text-amber-300">▲ {warnBadge} warning(s) — see below</div>}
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
                    <dd className="flex flex-wrap gap-1">{sel.adjacent.length ? sel.adjacent.map((a) => <button key={a} type="button" className="rounded bg-white/10 px-1 font-mono text-[10px] hover:bg-white/20" onClick={() => { const t = byId.get(a); if (t && t.present) { if (t.m !== data?.micro && !ctxOn[t.m]) toggleCtx(t.m); ctl.current?.select(a); } }}>{a}</button>) : "—"}{sel.carriesSeats ? <span className="text-white/50">· carries {sel.carriesSeats.length} seat(s)</span> : null}</dd>
                  </dl>
                </Section>
              )}
              {selDraft && tab === "info" && <div className="px-3 text-[11px] text-white/60">This is a NEW component (preview only). Use the “Add” tab to change it. When approved it receives the permanent id <span className="font-mono">{data?.sector}-M{data?.micro}-{selDraft.type}NN</span>.</div>}
              {(sel || selDraft) && tab === "info" && warnList()}

              {sel && tab === "edit" && (
                <>
                  {!editable && <div className="mx-3 mb-2 rounded border border-rose-300/30 bg-rose-400/10 p-2 text-[11px] text-rose-100">{lockReason}</div>}
                  <fieldset disabled={!editable} className="disabled:opacity-40">
                    <Section title="Move (m: u = away from the pit, t = right, y = up)">
                      <div className="space-y-1">
                        <Num label="u (back)" value={pending.translate[0]} step={0.01} onChange={(v) => patch((s) => { s.translate[0] = v ?? 0; })} unit="m" />
                        <Num label="t (right)" value={pending.translate[1]} step={0.01} onChange={(v) => patch((s) => { s.translate[1] = v ?? 0; })} unit="m" />
                        <Num label="y (up)" value={pending.translate[2]} step={0.01} onChange={(v) => patch((s) => { s.translate[2] = v ?? 0; })} unit="m" />
                      </div>
                    </Section>
                    <Section title="Rotate about the component centre (°)">
                      <div className="space-y-1">
                        <Num label="yaw" value={pending.rotate[0]} step={1} onChange={(v) => patch((s) => { s.rotate[0] = v ?? 0; })} unit="°" />
                        <Num label="pitch" value={pending.rotate[1]} step={1} onChange={(v) => patch((s) => { s.rotate[1] = v ?? 0; })} unit="°" />
                        <Num label="roll" value={pending.rotate[2]} step={1} onChange={(v) => patch((s) => { s.rotate[2] = v ?? 0; })} unit="°" />
                      </div>
                    </Section>
                    <Section title={`Resize (current ${dims.map(f2).join(" × ")} m)`}>
                      <div className="mb-1 flex items-center gap-2 text-[11px]">
                        <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={pending.resize.mode} onChange={(e) => patch((s) => { s.resize.mode = e.target.value as "delta" | "absolute"; })}><option value="delta">change by (+/−)</option><option value="absolute">set to (absolute)</option></select>
                        <span className="text-white/45">anchor</span>
                        <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={pending.resize.anchor} onChange={(e) => patch((s) => { s.resize.anchor = e.target.value as Anchor; })}>{ANCHORS.map((a) => <option key={a}>{a}</option>)}</select>
                      </div>
                      <div className="space-y-1">
                        <Num label="depth u" nullable value={pending.resize.du} step={0.01} onChange={(v) => patch((s) => { s.resize.du = v; })} unit="m" />
                        <Num label="width t" nullable value={pending.resize.dt} step={0.01} onChange={(v) => patch((s) => { s.resize.dt = v; })} unit="m" />
                        <Num label="height y" nullable value={pending.resize.dy} step={0.01} onChange={(v) => patch((s) => { s.resize.dy = v; })} unit="m" />
                      </div>
                      <div className="mt-1 text-[10px] text-white/40">Empty field = unchanged. Resizing keeps the chosen anchor fixed.</div>
                    </Section>
                    <Section title="Material, colour and emission">
                      <div className="space-y-1.5 text-[11px]">
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">material</span>
                          <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={pending.material ?? ""} onChange={(e) => patch((s) => { s.material = e.target.value || null; })}>{MATERIALS.map((m) => <option key={m} value={m}>{m || "(keep)"}</option>)}</select></label>
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">colour</span>
                          <input type="color" value={pending.appearance.color ?? "#808080"} onChange={(e) => patch((s) => { s.appearance.color = e.target.value; })} />
                          {pending.appearance.color && <Btn onClick={() => patch((s) => { delete s.appearance.color; })}>clear</Btn>}</label>
                        <label className="flex items-center gap-2"><span className="w-20 text-white/60">emission</span>
                          <input type="color" value={pending.appearance.emissive ?? "#000000"} onChange={(e) => patch((s) => { s.appearance.emissive = e.target.value; })} />
                          {pending.appearance.emissive && <Btn onClick={() => patch((s) => { delete s.appearance.emissive; })}>clear</Btn>}</label>
                        {([["emissiveIntensity", "intensity", 0, 6, 0.05], ["opacity", "opacity", 0, 1, 0.01], ["roughness", "roughness", 0, 1, 0.01], ["metalness", "metalness", 0, 1, 0.01]] as const).map(([k, l, mn, mx, st]) => (
                          <label key={k} className="flex items-center gap-2"><span className="w-20 text-white/60">{l}</span>
                            <input type="range" min={mn} max={mx} step={st} className="flex-1" value={pending.appearance[k] ?? (k === "opacity" ? 1 : k === "emissiveIntensity" ? 1 : 0.5)} onChange={(e) => patch((s) => { s.appearance[k] = Number(e.target.value); })} />
                            <span className="w-9 text-right font-mono text-white/70">{pending.appearance[k] ?? "—"}</span>
                            {pending.appearance[k] !== undefined && <button type="button" className="text-white/40 hover:text-white" onClick={() => patch((s) => { delete s.appearance[k]; })}>×</button>}</label>
                        ))}
                      </div>
                    </Section>
                    <Section title="Geometry replacement (presets)">
                      <div className="flex flex-wrap gap-1">
                        <Btn onClick={() => patch((s) => { s.hidden = !s.hidden; })} kind={pending.hidden ? "p" : "n"}>hide / remove</Btn>
                        <Btn title="Opaque dark-metal guard: Metal_Dark, opaque, thin axis 0.05 m" onClick={() => patch((s) => { s.material = "Metal_Dark"; s.appearance = { opacity: 1 }; const d = sel!.dims; const thin = d.indexOf(Math.min(...d)); const r = s.resize; r.mode = "absolute"; r.du = r.dt = r.dy = null; if (Math.min(...d) < 0.06) (thin === 0 ? (r.du = 0.05) : thin === 1 ? (r.dt = 0.05) : (r.dy = 0.05)); r.anchor = "centre"; })}>opaque metal guard</Btn>
                        <Btn onClick={() => patch((s) => { s.material = "Glass_Shield"; })}>glass</Btn>
                      </div>
                    </Section>
                    <div className="sticky bottom-0 flex flex-wrap items-center gap-1 border-t border-white/10 bg-[#0d1120] px-3 py-2">
                      <Btn kind="p" disabled={!dirty || !editable} onClick={applyPending}>apply temporary change</Btn>
                      <Btn disabled={!dirty} onClick={cancelPending}>cancel draft</Btn>
                      <Btn kind="d" disabled={!editable || (!applied[sel.id] && isIdentity(pending))} onClick={resetComp}>reset component</Btn>
                      <div className="w-full text-[10px] text-white/45">{dirty ? `pending: ${describeState(pending)}` : applied[sel.id] ? `applied: ${describeState(applied[sel.id])}` : "no change"}</div>
                    </div>
                  </fieldset>
                  {warnList()}
                </>
              )}
              {!sel && tab === "edit" && <div className="px-3 text-[11px] text-white/50">Select an existing component to modify it. Use the “Add” tab for new elements.</div>}

              {tab === "add" && (
                <>
                  <Section title="Add component (preview draft at the camera target)">
                    <div className="grid grid-cols-2 gap-1">
                      {PRESETS.map((p) => (
                        <button key={p.id} type="button" title={p.hint} onClick={() => addDraft(p.id)} className="flex items-center gap-1.5 rounded border border-white/15 px-1.5 py-1 text-left text-[11px] hover:bg-white/10">
                          <span className="w-6 shrink-0 rounded text-center text-[9px] font-bold text-black" style={{ background: TYPE_COLORS[p.type] }}>{p.type}</span><span className="truncate">{p.label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-1 text-[10px] text-white/40">The new element appears at the point the camera orbits around, snapped to 5 cm. Drafts get their permanent id (e.g. {data?.sector}-M{data?.micro}-RG01) only when you approve them.</div>
                  </Section>
                  {selDraft && (
                    <>
                      <Section title={`Draft ${DRAFT_PREFIX}${selDraft.key}`}>
                        <label className="mb-1 flex items-center gap-2 text-[11px]"><span className="w-14 text-white/60">name</span><input className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-1 py-0.5" value={selDraft.label} onChange={(e) => updateDraft(selDraft.key, (d) => { d.label = e.target.value; })} /></label>
                        <div className="flex flex-wrap gap-1">
                          <Btn kind="p" onClick={() => duplicateDraft(selDraft.key)} title="Ctrl+D">duplicate</Btn>
                          <Btn kind="d" onClick={() => deleteDraft(selDraft.key)} title="Delete">delete</Btn>
                          <Btn onClick={() => updateDraft(selDraft.key, (d) => { d.hidden = !d.hidden; }, false)} kind={selDraft.hidden ? "p" : "n"}>{selDraft.hidden ? "show" : "hide"}</Btn>
                          <Btn disabled={!sel} onClick={() => sel && placeOnSelected(selDraft.key, sel.id)} title="select an existing component first, then place the draft on its top face">place on top of selection</Btn>
                        </div>
                      </Section>
                      <Section title="Position of the centre (m: u back, t right, y up)">
                        <div className="space-y-1">
                          {(["u (back)", "t (right)", "y (up)"] as const).map((l, i) => <Num key={l} label={l} value={selDraft.pos[i]} step={0.05} onChange={(v) => updateDraft(selDraft.key, (d) => { d.pos[i] = v ?? 0; })} unit="m" />)}
                        </div>
                      </Section>
                      <Section title="Rotation (°)">
                        <div className="space-y-1">
                          {(["yaw", "pitch", "roll"] as const).map((l, i) => <Num key={l} label={l} value={selDraft.rot[i]} step={5} onChange={(v) => updateDraft(selDraft.key, (d) => { d.rot[i] = v ?? 0; })} unit="°" />)}
                        </div>
                      </Section>
                      <Section title="Size (m, before rotation)">
                        <div className="space-y-1">
                          {(selDraft.kind === "stairs" ? ["run u", "width t", "rise y"] : selDraft.kind === "railing" ? ["thick u", "length t", "height y"] : ["depth u", "width t", "height y"]).map((l, i) => <Num key={l} label={l} min={0.005} value={selDraft.size[i]} step={0.05} onChange={(v) => updateDraft(selDraft.key, (d) => { d.size[i] = v ?? 0.1; })} unit="m" />)}
                          {selDraft.kind === "stairs" && <><Num label="steps" min={1} value={selDraft.params.steps ?? 6} step={1} onChange={(v) => updateDraft(selDraft.key, (d) => { d.params.steps = Math.max(1, Math.round(v ?? 1)); })} /><label className="flex items-center gap-2 text-[11px] text-white/70"><input type="checkbox" checked={selDraft.params.solid !== false} onChange={(e) => updateDraft(selDraft.key, (d) => { d.params.solid = e.target.checked; }, false)} /> solid steps down to the base</label></>}
                          {selDraft.kind === "railing" && <Num label="post gap" min={0.2} value={selDraft.params.postSpacing ?? 0.8} step={0.1} onChange={(v) => updateDraft(selDraft.key, (d) => { d.params.postSpacing = v ?? 0.8; })} unit="m" />}
                        </div>
                      </Section>
                      <Section title="Material, colour, emission">
                        <div className="space-y-1.5 text-[11px]">
                          <label className="flex items-center gap-2"><span className="w-20 text-white/60">material</span>
                            <select className="rounded border border-white/15 bg-black/40 px-1 py-0.5" value={selDraft.material} onChange={(e) => updateDraft(selDraft.key, (d) => { d.material = e.target.value || d.material; }, false)}>{MATERIALS.filter(Boolean).map((m) => <option key={m}>{m}</option>)}</select></label>
                          <label className="flex items-center gap-2"><span className="w-20 text-white/60">colour</span><input type="color" value={selDraft.appearance.color ?? "#808080"} onChange={(e) => updateDraft(selDraft.key, (d) => { d.appearance.color = e.target.value; })} />{selDraft.appearance.color && <Btn onClick={() => updateDraft(selDraft.key, (d) => { delete d.appearance.color; }, false)}>clear</Btn>}</label>
                          <label className="flex items-center gap-2"><span className="w-20 text-white/60">emission</span><input type="color" value={selDraft.appearance.emissive ?? "#000000"} onChange={(e) => updateDraft(selDraft.key, (d) => { d.appearance.emissive = e.target.value; })} />{selDraft.appearance.emissive && <Btn onClick={() => updateDraft(selDraft.key, (d) => { delete d.appearance.emissive; }, false)}>clear</Btn>}</label>
                          {([["emissiveIntensity", "intensity", 0, 6, 0.05], ["opacity", "opacity", 0, 1, 0.01]] as const).map(([k, l, mn, mx, st]) => (
                            <label key={k} className="flex items-center gap-2"><span className="w-20 text-white/60">{l}</span><input type="range" min={mn} max={mx} step={st} className="flex-1" value={selDraft.appearance[k] ?? 1} onChange={(e) => updateDraft(selDraft.key, (d) => { d.appearance[k] = Number(e.target.value); })} /><span className="w-9 text-right font-mono text-white/70">{selDraft.appearance[k] ?? "—"}</span></label>
                          ))}
                        </div>
                      </Section>
                      {warnList()}
                    </>
                  )}
                  <Section title={`Drafts (${drafts.length})`}>
                    {drafts.length === 0 ? <div className="text-[11px] text-white/40">none yet</div> : drafts.map((d) => (
                      <div key={d.key} className={`flex items-center gap-2 rounded px-1.5 py-0.5 text-[11px] hover:bg-white/10 ${selected === `${DRAFT_PREFIX}${d.key}` ? "bg-emerald-400/15" : ""}`}>
                        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => ctl.current?.select(`${DRAFT_PREFIX}${d.key}`)}>
                          <span className="w-6 shrink-0 rounded text-center text-[9px] font-bold text-black" style={{ background: TYPE_COLORS[d.type] }}>{d.type}</span><span className="font-mono text-emerald-200">{DRAFT_PREFIX}{d.key}</span><span className="truncate text-white/70">{d.label}</span></button>
                        <button type="button" title="duplicate" className="text-white/50 hover:text-white" onClick={() => duplicateDraft(d.key)}>⧉</button>
                        <button type="button" title="delete" className="text-rose-300/70 hover:text-rose-200" onClick={() => deleteDraft(d.key)}>✕</button>
                      </div>
                    ))}
                  </Section>
                </>
              )}

              <Section title={`Components of M${data?.micro ?? ""} (${comps.length}/${count})`}>
                <div className="mb-1.5 flex gap-1">
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="search id / text / node" className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[11px]" />
                  <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded border border-white/15 bg-black/40 px-1 text-[11px]"><option value="">all</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
                </div>
                <div className="max-h-[36vh] overflow-y-auto pr-1">
                  {comps.map((c) => (
                    <div key={c.id} className={`flex w-full items-center gap-1 rounded px-1 text-[11px] hover:bg-white/10 ${selected === c.id ? "bg-cyan-400/15" : ""}`}>
                      <button type="button" title={hiddenIds.includes(c.id) ? "show" : "hide"} onClick={() => toggleHidden(c.id)} className={`w-4 shrink-0 text-center ${hiddenIds.includes(c.id) ? "text-white/25" : "text-white/60"}`}>{hiddenIds.includes(c.id) ? "◌" : "●"}</button>
                      <button type="button" onClick={() => ctl.current?.select(c.id)} className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left">
                        <span className="w-6 shrink-0 rounded text-center text-[9px] font-bold text-black" style={{ background: TYPE_COLORS[c.type] }}>{c.type}</span>
                        <span className="w-[92px] shrink-0 font-mono text-cyan-100">{c.id.replace(/^C45-M3-/, "")}</span>
                        <span className="truncate text-white/70">{c.desc}</span>
                        {applied[c.id] && <span className="text-amber-300">●</span>}
                        {c.protected && <span className="text-white/30" title="protected">🔒</span>}
                        {c.shared && <span className="text-amber-300/70" title={`crosses ${c.crosses.join(", ")}`}>⇄</span>}
                      </button>
                    </div>
                  ))}
                </div>
              </Section>
            </>
          )}
          {tab === "log" && (
            <div className="p-3 text-[11px]">
              <div className="mb-2 text-white/60">Everything here is a preview kept in this browser; nothing touches the GLB. A change becomes permanent only after your approval, as an entry in <code>scripts/data/component-edits.json</code> (edits[] for existing components, additions[] for new ones; new ones then get their permanent id from <code>scripts/register-additions.mjs</code>).</div>
              <div className="mb-2 flex flex-wrap gap-1"><Btn onClick={undo} disabled={!past.length}>undo</Btn><Btn onClick={redo} disabled={!future.length}>redo</Btn><Btn kind="d" onClick={resetAll} disabled={!nChanges}>reset all (edits + drafts)</Btn><Btn kind="p" onClick={doExport} disabled={!nChanges}>export as pipeline modification</Btn></div>
              {data && data.approvedEdits.length > 0 && <div className="mb-2 rounded border border-emerald-300/30 bg-emerald-400/10 p-2">Already approved and baked into the GLB: {data.approvedEdits.map((e) => e.id).join(", ")}</div>}
              <div className="mb-1 text-[10px] uppercase tracking-widest text-white/45">Edits to existing components ({layerRows.length})</div>
              {layerRows.length === 0 ? <div className="text-white/40">none</div> : layerRows.map((l) => (
                <div key={l.id} className="mb-1 rounded border border-white/10 p-1.5"><button type="button" className="font-mono text-cyan-100 hover:underline" onClick={() => selectGlobal(l.id)}>{l.id}</button><span className="ml-2 text-white/60">{l.text}</span>{l.warning && <div className="text-amber-300">{l.warning}</div>}</div>
              ))}
              <div className="mt-2 mb-1 text-[10px] uppercase tracking-widest text-white/45">New components — drafts ({drafts.length})</div>
              {drafts.length === 0 ? <div className="text-white/40">none</div> : drafts.map((d) => (
                <div key={d.key} className="mb-1 rounded border border-white/10 p-1.5"><button type="button" className="font-mono text-emerald-200 hover:underline" onClick={() => ctl.current?.select(`${DRAFT_PREFIX}${d.key}`)}>{DRAFT_PREFIX}{d.key}</button><span className="ml-2 text-white/60">{d.label} · {d.type} · pos {d.pos.map(f2).join(", ")} · rot {d.rot.join(", ")}° · size {d.size.map(f2).join(" × ")}</span></div>
              ))}
              <div className="mt-2 text-white/45">History: {past.length} step(s) to undo · {future.length} to redo</div>
              {exported && (<><div className="mt-3 flex gap-1"><Btn onClick={() => navigator.clipboard?.writeText(exported)}>copy</Btn><Btn onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([exported], { type: "application/json" })); a.download = "component-edits.proposal.json"; a.click(); }}>download</Btn></div>
                <textarea readOnly value={exported} className="mt-1 h-64 w-full rounded border border-white/15 bg-black/50 p-2 font-mono text-[10px]" /></>)}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
