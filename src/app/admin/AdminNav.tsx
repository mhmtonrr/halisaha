"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";

/** Panel bölümleri; yeni bölüm eklenince buraya bir satır */
const TABS = [
  { href: "/admin", label: "Pano", icon: "dashboard" },
  { href: "/admin/kullanicilar", label: "Kullanıcılar", icon: "group" },
  { href: "/admin/takimlar", label: "Takım/Grup", icon: "shield" },
  { href: "/admin/maclar", label: "Maçlar", icon: "sports_soccer" },
  { href: "/admin/sikayetler", label: "Şikayetler", icon: "flag" },
  { href: "/admin/geri-bildirim", label: "Geri bildirim", icon: "feedback" },
  { href: "/admin/duyuru", label: "Duyuru", icon: "campaign" },
  { href: "/admin/kayit", label: "Kayıt", icon: "history" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {TABS.map((t) => {
        const active = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cx(
              "flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm",
              active ? "bg-primary font-semibold text-on-primary" : "bg-surface-high text-on-surface-variant hover:text-on-surface",
            )}
          >
            <Icon name={t.icon} className="text-[18px]" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
