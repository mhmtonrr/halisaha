"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markNotificationsRead } from "@/lib/actions";

/** Sayfa açıkken okunmamışlar kısa süre sonra okundu işaretlenir (önce vurgulu görünür) */
export function MarkRead({ unread }: { unread: number }) {
  const router = useRouter();

  // Geri dönüşte tarayıcı önbelleğindeki eski liste, kaldırılan bildirimleri göstermesin
  useEffect(() => {
    router.refresh();
  }, [router]);

  useEffect(() => {
    if (!unread) return;
    const t = setTimeout(() => void markNotificationsRead(), 1500);
    return () => clearTimeout(t);
  }, [unread]);
  return null;
}
