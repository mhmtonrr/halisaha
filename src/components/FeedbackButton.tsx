"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { navHidden } from "./BottomNav";

/**
 * Test sürecinde her sayfada görünen küçük geri bildirim düğmesi (inceleme 3.4).
 * Alt menünün üstünde, ekranın sağ kenarına yapışık sekme (36×56 px; 24 px çok küçük kaldı, 2026-12-02): yalnızca sayfa kenar boşluğu ve kart iç
 * boşluğuna denk geldiği için kaydırırken
 * kartlardaki "Skoru gir"/"Oy ver" gibi düğmelerin üstüne binmez (test turu 6.7). Hangi sayfadan açıldığı forma taşınır.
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
      className="fixed right-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex h-14 w-9 items-center justify-center rounded-l-2xl border border-r-0 border-line bg-surface-high/90 text-primary shadow-lg backdrop-blur transition hover:bg-surface-highest"
    >
      <Icon name="rate_review" className="text-[22px]" />
    </Link>
  );
}
