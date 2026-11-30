"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { navHidden } from "./BottomNav";

/**
 * Test sürecinde her sayfada görünen küçük geri bildirim düğmesi (inceleme 3.4).
 * Alt menünün üstünde durur; hangi sayfadan açıldığı forma taşınır.
 * Maç ekranında oylama/kadro çubuklarıyla çakışmasın diye gizli (orada menüdeki bağlantı var).
 */
export function FeedbackButton() {
  const path = usePathname();
  if (navHidden(path) || path.startsWith("/geri-bildirim") || /\/m\/[^/]+/.test(path)) return null;
  return (
    <Link
      href={`/geri-bildirim?sayfa=${encodeURIComponent(path)}`}
      aria-label="Geri bildirim gönder"
      title="Geri bildirim gönder"
      className="fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-high/90 text-primary shadow-lg backdrop-blur transition hover:bg-surface-highest"
    >
      <Icon name="rate_review" className="text-[20px]" />
    </Link>
  );
}
