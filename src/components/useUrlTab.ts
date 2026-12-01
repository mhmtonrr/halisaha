"use client";

import { useState } from "react";

/**
 * Sayfa yüklemeden sekme değiştirme: seçili sekme istemcide tutulur, adres `?sekme=` ile
 * replaceState'le eşitlenir (yenileyince/paylaşınca aynı sekme açılır). Varsayılan sekme adreste yazmaz.
 * Sunucu yeni bir başlangıç sekmesi gönderirse (ör. menüden aynı sayfanın başka sekmesine gidildi) ona döner.
 */
export function useUrlTab<T extends string>(initial: T, fallback: T) {
  const [active, setActive] = useState<T>(initial);
  const [seen, setSeen] = useState<T>(initial);
  if (seen !== initial) {
    setSeen(initial);
    setActive(initial);
  }

  const select = (t: T) => {
    setActive(t);
    const url = new URL(window.location.href);
    if (t === fallback) url.searchParams.delete("sekme");
    else url.searchParams.set("sekme", t);
    window.history.replaceState(null, "", url);
  };
  return [active, select] as const;
}
