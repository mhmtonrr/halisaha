"use client";

import { useEffect, useRef } from "react";

const toBottom = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });

/**
 * Mesajlaşma ekranı en alttan (en yeni mesajdan) açılır ve kullanıcı yukarı kaydırmadıkça altta kalır.
 * Eski mesaj yüklerken ref'i false yap; mesaj gönderirken true.
 */
export function useStickToBottom() {
  const stick = useRef(true);

  useEffect(() => {
    const onScroll = () => {
      stick.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
    };
    const follow = () => {
      if (stick.current) toBottom();
    };
    let observer: ResizeObserver | null = null;
    // Next sayfa geçişinde başa kaydırır; ondan sonraki karede alta in ve ancak o zaman dinlemeye başla
    const frame = requestAnimationFrame(() => {
      stick.current = true;
      toBottom();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", follow); // klavye açılınca da altta kal
      observer = new ResizeObserver(follow); // yeni mesaj, sonradan yüklenen kart/görsel
      observer.observe(document.body);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", follow);
    };
  }, []);

  return stick;
}
