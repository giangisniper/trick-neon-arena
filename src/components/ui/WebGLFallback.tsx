type Props = { title: string; children?: React.ReactNode; className?: string };

/** Shown instead of a 3D viewport when WebGL is unavailable or failed to start. */
export default function WebGLFallback({ title, children, className = "" }: Props) {
  return (
    <div
      role="status"
      className={`flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_50%_40%,rgba(155,92,255,0.25),transparent_60%),linear-gradient(#070716,#04040a)] p-6 text-center ${className}`}
    >
      <p className="text-sm font-semibold uppercase tracking-[0.25em] text-white/80">{title}</p>
      <p className="max-w-sm text-sm text-white/60">
        Your browser or device could not start 3D graphics (WebGL). The rest of the site works normally.
      </p>
      {children}
    </div>
  );
}
