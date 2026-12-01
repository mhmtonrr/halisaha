"use client";

import { useState, type ReactNode } from "react";
import { cx } from "./ui";

type Tab = "kadro" | "misafir";

/**
 * Kadro / Misafirler sekmesi: asıl kadro (hesabı olan üyeler) ile maça misafir gelenler ayrı durur.
 * İki liste de sunucuda çizilip gelir; sekme değişince sayfa yüklenmez, yalnızca etkin panel çizilir
 * (gizli panel DOM'da yok). Adres `?sekme=misafir` ile eşitlenir, yenileyince aynı sekme açılır.
 * Misafir yoksa sekme çubuğu görünmez, yalnızca kadro paneli çizilir.
 */
export function RosterTabs({
  initial,
  members,
  guests,
  memberLabel,
  memberHead,
  guestHead,
  memberPanel,
  guestPanel,
}: {
  initial: Tab;
  members: number;
  guests: number;
  memberLabel: string;
  /** Sekme çubuğunun üstünde, etkin sekmeye göre değişen başlık (isteğe bağlı) */
  memberHead?: ReactNode;
  guestHead?: ReactNode;
  memberPanel: ReactNode;
  guestPanel: ReactNode;
}) {
  const [active, setActive] = useState<Tab>(guests > 0 ? initial : "kadro");

  const select = (t: Tab) => {
    setActive(t);
    const url = new URL(window.location.href);
    if (t === "misafir") url.searchParams.set("sekme", "misafir");
    else url.searchParams.delete("sekme");
    window.history.replaceState(null, "", url);
  };

  const tabs = [
    { key: "kadro" as const, label: `${memberLabel} · ${members}` },
    { key: "misafir" as const, label: `Misafirler · ${guests}` },
  ];
  return (
    <>
      {active === "misafir" ? guestHead : memberHead}
      {guests > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-line bg-pitch-900/80 p-1" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active === t.key}
              onClick={() => select(t.key)}
              className={cx(
                "rounded-lg px-3 py-2 text-center text-sm font-semibold transition",
                active === t.key ? "bg-accent text-pitch-950" : "text-muted hover:bg-pitch-800",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {active === "misafir" ? guestPanel : memberPanel}
    </>
  );
}
