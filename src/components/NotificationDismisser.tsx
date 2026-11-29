"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Bildirimlerin hedefi olabilen sayfalar. /sohbet, /kesfet gibi genel listeler hariç: oradaki bildirim ancak tıklanınca kalkar. */
const TARGET = /^\/(g\/|sohbet\/|oyuncu\/|sosyal$)/;

/**
 * Bir sayfa açıkken o sayfaya ait bildirimleri kutudan kaldırır: sayfaya girince, sekme yeniden görünür olunca
 * ve sayfa açıkken yeni bildirim gelince.
 */
export function NotificationDismisser() {
  const path = usePathname();

  useEffect(() => {
    if (!TARGET.test(path)) return;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    const dismiss = () => {
      if (document.visibilityState === "visible") void supabase.rpc("dismiss_notifications", { p_path: path }).then();
    };
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;
      dismiss();
      document.addEventListener("visibilitychange", dismiss);
      supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`notif-dismiss:${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${data.session.user.id}` }, dismiss)
        .subscribe();
    })();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", dismiss);
      if (channel) supabase.removeChannel(channel);
    };
  }, [path]);

  return null;
}
