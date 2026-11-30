import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/data";
import { ratedScore } from "@/lib/rating";
import type { GroupMatch, GroupMatchPlayer } from "@/lib/group-stats";

/** Oylaması kapanmış maçlar kadrolarıyla: grupta kendi aramızda, takımda (oyuncu rekorları) rakibe karşı. */
export async function loadGroupMatches(
  supabase: SupabaseClient,
  groupId: string,
  kind: "internal" | "external" = "internal",
): Promise<GroupMatch[]> {
  type M = {
    id: string;
    played_at: string;
    venue: string | null;
    score_a: number | null;
    score_b: number | null;
    match_players: { player_id: string; team: GroupMatchPlayer["team"]; goals: number; assists: number; saves: number }[];
    match_results: { player_id: string; match_score: number; votes_received: number; is_mvp: boolean }[];
  };
  // Hız (2026-11-30): maçlardan başlanır, kadro ve sonuçlar gömülü gelir; alt tablodan `matches!inner` filtresi RLS
  // altında tüm tabloyu taradığı için ~1 sn sürüyordu (getGroupHistory ile aynı düzeltme)
  const matches = await fetchAll<M>((from, to) =>
    supabase
      .from("matches")
      .select(
        "id, played_at, venue, score_a, score_b, match_players(player_id, team, goals, assists, saves), match_results(player_id, match_score, votes_received, is_mvp)",
      )
      .eq("group_id", groupId)
      .eq("status", "closed")
      .eq("kind", kind)
      .order("id")
      .range(from, to),
  );

  return matches.map((m) => {
    const result = new Map((m.match_results ?? []).map((r) => [r.player_id, r]));
    return {
      id: m.id,
      playedAt: m.played_at,
      venue: m.venue,
      scoreA: m.score_a ?? 0,
      scoreB: m.score_b ?? 0,
      // Gömülü satırların sırası garanti değil: eskisi gibi oyuncu kimliğine göre
      players: [...(m.match_players ?? [])].sort((a, b) => (a.player_id < b.player_id ? -1 : 1)).map((r) => ({
        playerId: r.player_id,
        team: r.team,
        goals: r.goals,
        assists: r.assists,
        saves: r.saves,
        mvp: result.get(r.player_id)?.is_mvp ?? false,
        score: ratedScore(result.get(r.player_id)),
      })),
    };
  });
}
