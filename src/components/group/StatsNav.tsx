import Link from "next/link";
import { PERIODS, type Period } from "@/lib/group-stats";
import { cx } from "@/components/ui";

/** İstatistik ekranlarının sekme çubuğu */
export function StatsTabs({ tabs }: { tabs: { key: string; label: string; href: string; active: boolean }[] }) {
  return (
    <div className={cx("mb-3 grid gap-0.5 rounded-xl border border-line bg-pitch-900/80 p-1", tabs.length === 4 ? "grid-cols-4" : "grid-cols-5")} role="tablist">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          replace
          // Her sekme ayrı sorgu ister (katılım, rakipler, rekorlar…): öbürleri arka planda önden yüklenir, tıklayınca anında açılır
          prefetch
          role="tab"
          aria-selected={t.active}
          className={cx(
            "rounded-lg py-2 text-center text-xs font-semibold transition max-[359px]:text-[11px] sm:text-[13px]",
            t.active ? "bg-accent text-pitch-950" : "text-muted hover:bg-pitch-800",
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

/** Dönem seçici (Tümü / Bu yıl / Son 10 maç) */
export function PeriodNav({ period, href }: { period: Period; href: (p: Period) => string }) {
  return (
    <nav aria-label="Dönem" className="mb-4 flex justify-center gap-2">
      {PERIODS.map((p) => (
        <Link
          key={p.key}
          href={href(p.key)}
          replace
          scroll={false}
          // Dönemler de önden yüklenir (sekmelerle aynı): tıklayınca anında açılır
          prefetch
          aria-current={period === p.key ? "true" : undefined}
          className={cx(
            "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
            period === p.key ? "border-primary bg-primary/15 text-primary" : "border-line text-on-surface-variant hover:bg-surface-high",
          )}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
