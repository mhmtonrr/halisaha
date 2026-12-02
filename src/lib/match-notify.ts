import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notify } from "@/lib/notify";
import { text } from "@/lib/notify-rules";
import { groupMemberIds, groupName, linkedMatches, matchAccountIds } from "@/lib/recipients";
import { matchWhen } from "@/lib/match-rules";

/**
 * Kadrodan biri çıkınca (çekilme onaylandı, elle çıkarıldı, toplanırken "Gelemem"): maçta yedek varsa maçı yönetenlere
 * (kuran + kaptan/yetkililer) haber ver. Yedeği kadroya almak yönetenin kararı (maça 3 saat kala otomatik: cron).
 */
export async function notifySpotOpened(admin: SupabaseClient, matchId: string, who: string, actorId?: string) {
  const { data: m } = await admin.from("matches").select("group_id, created_by, reserve_count, status").eq("id", matchId).maybeSingle();
  if (!m || !m.reserve_count || !["gathering", "planned"].includes(m.status as string)) return;
  const admins = await groupMemberIds(admin, m.group_id as string, { adminsOnly: true });
  const ids = [...new Set([...admins, ...(m.created_by ? [m.created_by as string] : [])])];
  await notify(ids, "match", text.spotOpened(who, m.group_id as string, matchId, m.reserve_count as number), { excludeUserId: actorId });
}

type Side = { id: string; group_id: string; created_by: string | null };

/** Bağlı maçta rakip bırakıldı: karşı maçı yönetenlere (kuran + kaptan/yetkililer) haber */
export async function notifyRivalDropped(admin: SupabaseClient, other: Side, fromGroupId: string, actorId: string) {
  const admins = await groupMemberIds(admin, other.group_id, { adminsOnly: true });
  const ids = [...new Set([...admins, ...(other.created_by ? [other.created_by] : [])])];
  await notify(ids, "match", text.rivalDropped(await groupName(admin, fromGroupId), other.group_id, other.id), { excludeUserId: actorId });
}

export interface CancelSnapshot {
  id: string;
  group_id: string;
  played_at: string;
  time_tbd: boolean;
  opponent_name: string | null;
  challenge_id: string | null;
  /** Toplanan bağlı maçta yalnızca bu maç iptal olur; rakibin maçı rakipsiz kalır */
  other: Side | null;
}

/** İptalden ÖNCE okunur (iptal bağlı maçın eşini ve teklif bağını değiştirir) */
export async function cancelSnapshot(admin: SupabaseClient, matchId: string): Promise<CancelSnapshot | null> {
  const { data: m } = await admin
    .from("matches")
    .select("id, group_id, status, played_at, time_tbd, opponent_name, challenge_id")
    .eq("id", matchId)
    .maybeSingle();
  if (!m) return null;
  let other: Side | null = null;
  if (m.challenge_id && m.status === "gathering") {
    const { data } = await admin.from("matches").select("id, group_id, created_by").eq("challenge_id", m.challenge_id).neq("id", matchId).maybeSingle();
    other = (data as Side | null) ?? null;
  }
  return { ...(m as Omit<CancelSnapshot, "other">), other };
}

/**
 * Maç iptal edildi: kadro, yedek, davetli ve başvuranlara; kesinleşmiş bağlı maçta iki takıma.
 * Toplanan bağlı maçta rakibe "rakip bıraktı" gider (onun maçı iptal olmaz).
 */
export async function notifyMatchCancelled(admin: SupabaseClient, snap: CancelSnapshot, actorId: string) {
  if (snap.other) await notifyRivalDropped(admin, snap.other, snap.group_id, actorId);
  const { data: all } =
    snap.challenge_id && !snap.other
      ? await admin.from("matches").select("id, group_id, opponent_name").eq("challenge_id", snap.challenge_id)
      : { data: [{ id: snap.id, group_id: snap.group_id, opponent_name: snap.opponent_name }] };
  for (const x of all ?? []) {
    const { data: entries } = await admin
      .from("match_entries")
      .select("user_id")
      .eq("match_id", x.id)
      .in("status", ["in", "reserve", "invited", "pending"])
      .not("user_id", "is", null);
    const users = [...new Set((entries ?? []).map((r) => r.user_id as string))];
    const content = text.matchCancelled(
      await groupName(admin, x.group_id as string),
      x.group_id as string,
      x.id as string,
      matchWhen(snap.played_at, snap.time_tbd),
      x.opponent_name as string | null,
    );
    await notify(users, "match", content, { excludeUserId: actorId });
  }
}

/** Oylama açıldı: maçın (bağlı maçta iki takımın) hesap sahiplerine "oy ver" (sonuç girişi ve admin skoru) */
export async function notifyVotingOpened(admin: SupabaseClient, matchId: string, actorId: string) {
  for (const m of await linkedMatches(admin, matchId)) {
    const ids = await matchAccountIds(admin, [m.id]);
    await notify(ids, "vote", text.voteOpened(m.group_id, m.id, m.kind === "external" ? m.opponent_name : null), { excludeUserId: actorId });
  }
}
