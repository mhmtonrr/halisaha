"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// Sayfa geçişinde üstte ince ilerleme çubuğu: sunucu sayfayı hazırlarken tıklamanın karşılık bulduğu görülsün.
// Kök loading.tsx yerine bu (o, aynı sayfa ?sekme= gezintisini bozuyordu; bkz. docs/profil-kart-kesfet-menu.md).
//  * Başlangıç: iç bağlantıya tıklama (yakalama aşamasında; Next Link kendisi preventDefault yaptığı için o kontrol
//    edilmez) veya geri/ileri (popstate). Adres aynıysa (yalnızca #) başlamaz.
//  * Bitiş: yol ya da arama parametreleri değişince. Önbellekten anında gelen sayfada çubuk hiç görünmez (SHOW_DELAY).
//  * Gezinti olmazsa (bağlantının kendi onClick'i engellediyse) MAX_MS sonra kendiliğinden kapanır.
// Programatik router.push ve form gönderimi kapsanmaz; formlarda SubmitButton anında "…" gösterir.
const SHOW_DELAY = 100;
const MAX_MS = 10_000;
const DONE_MS = 300;

type Phase = "idle" | "wait" | "run" | "done";

export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const current = pathname + (search ? `?${search}` : "");
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  const currentRef = useRef(current);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  useEffect(() => {
    const start = () => {
      clearTimers();
      go("wait");
      timers.current.push(
        setTimeout(() => phaseRef.current === "wait" && go("run"), SHOW_DELAY),
        setTimeout(() => go("idle"), MAX_MS),
      );
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.hasAttribute("download")) return;
      if (a.target && a.target !== "_self") return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname + url.search === location.pathname + location.search) return;
      start();
    };
    const onPop = () => {
      if (location.pathname + location.search !== currentRef.current) start();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      clearTimers();
    };
  }, []);

  // Adres değişti → gezinti tamamlandı
  useEffect(() => {
    if (currentRef.current === current) return;
    currentRef.current = current;
    const p = phaseRef.current;
    if (p === "idle") return;
    clearTimers();
    if (p === "wait") return go("idle");
    go("done");
    timers.current.push(setTimeout(() => go("idle"), DONE_MS));
  }, [current]);

  if (phase === "idle" || phase === "wait") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5">
      <div className={`h-full origin-left bg-accent shadow-[0_0_8px_var(--color-accent)] ${phase === "run" ? "hs-nav-run" : "hs-nav-done"}`} />
    </div>
  );
}
