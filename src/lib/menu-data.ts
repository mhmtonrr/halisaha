import "server-only";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { getMemberships, type Role } from "@/lib/teams-data";
import { getSkillQueue } from "@/lib/skill-queue";
import { isAppAdmin } from "@/lib/admin";

export interface MenuGroup {
  id: string;
  name: string;
  kind: "community" | "team";
  color: string | null;
  logo: string | null;
  role: Role;
}

export interface MenuData {
  name: string;
  photoUrl: string | null;
  overall: number;
  city: string | null;
  groups: MenuGroup[];
  /** Değerlendirmeni bekleyen oyuncu sayısı (20+ için 20) */
  skillCount: number;
  /** Yanıtını bekleyen arkadaşlık isteği sayısı */
  friendRequests: number;
  /** Uygulama admini: menüde Admin paneli bağlantısı */
  isAdmin: boolean;
}

/** ☰ çekmecesinin verisi; giriş yapmamış veya karşılamayı bitirmemiş kullanıcıda null (menü görünmez) */
export async function loadMenuData(): Promise<MenuData | null> {
  try {
    const [supabase, user] = await Promise.all([createClient(), getAuthUser()]);
    if (!user) return null;
    const { data: profile } = await supabase.from("profiles").select("display_name, photo_url, city, onboarded_at").eq("id", user.id).maybeSingle();
    if (!profile?.onboarded_at) return null;
    const [memberships, queue, { count: friendRequests }, isAdmin] = await Promise.all([
      getMemberships(supabase, user.id),
      getSkillQueue(supabase, 20),
      supabase.from("friendships").select("id", { count: "exact", head: true }).eq("status", "pending").neq("requested_by", user.id),
      isAppAdmin(),
    ]);
    const best = memberships.reduce((m, x) => Math.max(m, x.overall), 0);
    return {
      name: profile.display_name,
      photoUrl: profile.photo_url ?? null,
      overall: best || 65,
      city: profile.city,
      groups: memberships
        // Geçici ve dağıtılmış takımlar menüde yok (ana sayfada "Geçici takımlarım" altında)
        .filter((m) => !m.group.temporary && !m.group.archived)
        .map((m) => ({ id: m.group.id, name: m.group.name, kind: m.group.kind, color: m.group.color, logo: m.group.logo, role: m.role }))
        .sort((a, b) => Number(b.kind === "team") - Number(a.kind === "team") || a.name.localeCompare(b.name, "tr")),
      skillCount: queue.length,
      friendRequests: friendRequests ?? 0,
      isAdmin,
    };
  } catch {
    // Menü açılamazsa sayfa yine de çalışmalı
    return null;
  }
}
