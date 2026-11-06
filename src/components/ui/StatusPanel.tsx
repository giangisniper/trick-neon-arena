type Props = {
  tone: "loading" | "error";
  title: string;
  detail?: string;
  actions?: { label: string; onClick: () => void }[];
};

/** Full-area status message used for every 3D loading / failure state. */
export default function StatusPanel({ tone, title, detail, actions }: Props) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#02030b] p-6 text-center"
    >
      {tone === "loading" && <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/20 border-t-cyan-300" aria-hidden />}
      <p className={`text-sm font-semibold uppercase tracking-[0.2em] ${tone === "error" ? "text-red-300" : "text-white/75"}`}>{title}</p>
      {detail && <p className="max-w-sm break-words text-xs text-white/55">{detail}</p>}
      {actions && (
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          {actions.map((a) => (
            <button key={a.label} type="button" onClick={a.onClick} className="rounded-full border border-white/30 px-4 py-2 text-sm hover:border-cyan-300/70">
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
