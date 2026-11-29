import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/data";

/**
 * Grubun/takımın hesabı olan asıl üyeleri (misafir ve ödünç oyuncu hariç); `adminsOnly` ile sadece kaptan/yetkililer,
 * `canCreate` ile maç açabilenler (kurucu/yetkili/organizatör). `broadcast`: toplu duyuru (yeni çağrı, sohbet…) — grubu sessize alanlar hariç.
 */
export async function groupMemberIds(
  admin: SupabaseClient,
  groupId: string,
  opts: { adminsOnly?: boolean; canCreate?: boolean; broadcast?: boolean } = {},
): Promise<string[]> {
  const rows = await fetchAll<{ user_id: string }>((from, to) => {
    let q = admin.from("group_players").select("user_id").eq("group_id", groupId).eq("is_loan", false).is("left_at", null).not("user_id", "is", null);
    if (opts.adminsOnly) q = q.in("role", ["captain", "admin"]);
    if (opts.canCreate) q = q.in("role", ["captain", "admin", "organizer"]);
    if (opts.broadcast) q = q.eq("muted", false);
    return q.order("id").range(from, to);
  });
  return [...new Set(rows.map((r) => r.user_id))];
}

/** Maçların kadrosundaki hesap sahipleri (ödünç oyuncular dahil, misafirler hariç) */
export async function matchAccountIds(admin: SupabaseClient, matchIds: string[]): Promise<string[]> {
  if (!matchIds.length) return [];
  const rows = await fetchAll((from, to) =>
    admin.from("match_players").select("group_players(user_id)").in("match_id", matchIds).order("match_id").order("player_id").range(from, to),
  );
  const ids = new Set<string>();
  for (const r of rows) {
    const gp = Array.isArray(r.group_players) ? r.group_players[0] : r.group_players;
    const uid = (gp as { user_id: string | null } | null | undefined)?.user_id;
    if (uid) ids.add(uid);
  }
  return [...ids];
}

/** Bağlı (takımlar arası) maçta iki maç satırı; değilse sadece kendisi */
export async function linkedMatches(
  admin: SupabaseClient,
  matchId: string,
): Promise<{ id: string; group_id: string; opponent_name: string | null; kind: string }[]> {
  const { data: m } = await admin.from("matches").select("id, group_id, opponent_name, kind, challenge_id").eq("id", matchId).maybeSingle();
  if (!m) return [];
  if (!m.challenge_id) return [m];
  const { data } = await admin.from("matches").select("id, group_id, opponent_name, kind").eq("challenge_id", m.challenge_id);
  return data ?? [m];
}

export async function groupName(admin: SupabaseClient, groupId: string): Promise<string> {
  const { data } = await admin.from("groups").select("name").eq("id", groupId).maybeSingle();
  return data?.name ?? "Takım";
}
