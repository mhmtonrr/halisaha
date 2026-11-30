import { cx } from "@/components/ui";

const bar = "animate-pulse rounded bg-pitch-800";

/**
 * Sayfa yüklenirken anında görünen iskelet (loading.tsx'lerde). Sadece segment girişinde görünür:
 * aynı sayfada ?sekme= değişimi ya da sayfa yenilemesi iskelete düşmez (bkz. src/app/g/loading.tsx).
 */
export function PageSkeleton({ variant }: { variant: "group" | "match" }) {
  return (
    <main aria-busy="true" aria-label="Yükleniyor">
      {/* Başlık: geri oku + sağ ikon */}
      <div className="flex items-center justify-between py-3">
        <div className="h-10 w-10 rounded-full bg-pitch-800" />
        <div className="h-10 w-10 rounded-full bg-pitch-800" />
      </div>

      {variant === "group" ? (
        <div className="mt-2 flex items-center gap-4">
          <div className="h-16 w-16 shrink-0 animate-pulse rounded-2xl bg-pitch-800" />
          <div className="flex-1 space-y-2">
            <div className={cx(bar, "h-6 w-2/3")} />
            <div className={cx(bar, "h-4 w-1/3")} />
          </div>
        </div>
      ) : (
        <div className="mt-2 rounded-xl border border-line bg-surface-container p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="h-12 w-12 animate-pulse rounded-full bg-pitch-800" />
            <div className={cx(bar, "h-8 w-20")} />
            <div className="h-12 w-12 animate-pulse rounded-full bg-pitch-800" />
          </div>
          <div className={cx(bar, "mx-auto mt-3 h-4 w-1/2")} />
        </div>
      )}

      <div className="mt-6 space-y-3">
        <div className={cx(bar, "h-4 w-28")} />
        {variant === "match" && <div className="h-56 animate-pulse rounded-xl bg-pitch-800/70" />}
        {Array.from({ length: variant === "group" ? 4 : 2 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-surface-container p-4">
            <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-pitch-800" />
            <div className="flex-1 space-y-2">
              <div className={cx(bar, "h-4 w-1/2")} />
              <div className={cx(bar, "h-3 w-1/3")} />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
