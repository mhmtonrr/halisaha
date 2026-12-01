"use client";

import type { ReactNode } from "react";
import { cx } from "./ui";
import { useUrlTab } from "./useUrlTab";

/**
 * Sayfa yüklemeden değişen sekmeler (verisi zaten birlikte gelen sayfalar için: Sosyal, İstekler).
 * Paneller sunucuda çizilip gelir, yalnızca etkin olan DOM'a konur; adres `?sekme=` ile eşitlenir.
 * Etkin sekme listeden düşerse (ör. son istek karara bağlandı) ilk sekme açılır.
 */
export function UrlTabs<T extends string>({
  initial,
  fallback,
  tabs,
  panels,
  className,
  label,
}: {
  initial: T;
  /** Adreste yazmayan varsayılan sekme */
  fallback: T;
  /** badge: sayı rozeti (yoksa gösterilmez) */
  tabs: { key: T; label: string; badge?: number }[];
  panels: Record<T, ReactNode>;
  className?: string;
  label?: string;
}) {
  const [picked, select] = useUrlTab<T>(initial, fallback);
  const active = tabs.some((t) => t.key === picked) ? picked : tabs[0]?.key;
  return (
    <>
      <nav className={cx("mb-3 flex gap-1 rounded-xl border border-line bg-pitch-900/80 p-1", className)} role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active === t.key}
            onClick={() => select(t.key)}
            className={cx(
              "flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-1 text-[13px] font-semibold transition",
              active === t.key ? "bg-accent text-pitch-950" : "text-muted hover:text-white",
            )}
          >
            {t.label}
            {t.badge != null && (
              <span className={cx("rounded-full px-1.5 text-[11px] font-bold", active === t.key ? "bg-pitch-950/20" : "bg-amber-400 text-pitch-950")}>
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
      {active && panels[active]}
    </>
  );
}
