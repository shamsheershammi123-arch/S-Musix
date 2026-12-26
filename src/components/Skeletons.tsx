export function CardGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl p-3 glass-card animate-pulse"
        >
          <div className="aspect-square w-full rounded-xl bg-white/[0.06] mb-3" />
          <div className="h-3.5 w-3/4 rounded-md bg-white/[0.08] mb-2" />
          <div className="h-3 w-1/2 rounded-md bg-white/[0.05]" />
        </div>
      ))}
    </div>
  );
}

export function TrackListSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] animate-pulse"
        >
          <div className="w-11 h-11 rounded-lg bg-white/[0.07] shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="h-3.5 w-2/5 rounded bg-white/[0.08]" />
            <div className="h-3 w-1/4 rounded bg-white/[0.05]" />
          </div>
          <div className="h-3 w-10 rounded bg-white/[0.05]" />
        </div>
      ))}
    </div>
  );
}
