"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";
import { useUrlTab } from "@/components/useUrlTab";
import type { ProfileTab } from "./ProfileView";

/**
 * Profil sekmeleri: paneli gelen sekmeler sayfa yüklemeden değişir (Genel/İstatistik/Maçlar aynı veriyi kullanır).
 * Paneli gelmeyen sekme (Ayarlar: ek sorgu ister, yalnızca açılınca okunur) normal bağlantıyla açılır.
 */
export function ProfileTabs({
  base,
  initial,
  tabs,
  panels,
}: {
  base: string;
  initial: ProfileTab;
  tabs: { key: ProfileTab; label: string }[];
  panels: Partial<Record<ProfileTab, ReactNode>>;
}) {
  const [active, select] = useUrlTab<ProfileTab>(initial, "genel");
  const cls = (on: boolean) =>
    cx(
      "t-body-md min-w-0 flex-1 truncate rounded-full border border-transparent px-2 py-2 text-center transition-colors",
      on ? "t-headline-sm !text-[14px] bg-primary text-on-primary" : "border-line text-on-surface-variant hover:border-primary/50 hover:text-on-surface",
    );
  return (
    <>
      <div className="py-2">
        <div className="flex items-center gap-1" role="tablist">
          {tabs.map((t) =>
            t.key in panels ? (
              <button key={t.key} type="button" role="tab" aria-selected={active === t.key} onClick={() => select(t.key)} className={cls(active === t.key)}>
                {t.label}
              </button>
            ) : (
              <Link key={t.key} href={t.key === "genel" ? base : `${base}?sekme=${t.key}`} replace role="tab" aria-selected={false} className={cls(false)}>
                {t.label}
              </Link>
            ),
          )}
        </div>
      </div>
      {panels[active]}
    </>
  );
}
