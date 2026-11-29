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
  const [matches, rows, results] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("matches")
        .select("id, played_at, venue, score_a, score_b")
        .eq("group_id", groupId)
        .eq("status", "closed")
        .eq("kind", kind)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("match_players")
        .select("match_id, player_id, team, goals, assists, saves, matches!inner(group_id, status, kind)")
        .eq("matches.group_id", groupId)
        .eq("matches.status", "closed")
        .eq("matches.kind", kind)
        .order("match_id")
        .order("player_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("match_results")
        .select("match_id, player_id, match_score, votes_received, is_mvp, matches!inner(group_id)")
        .eq("matches.group_id", groupId)
        .order("match_id")
        .order("player_id")
        .range(from, to),
    ),
  ]);

  const result = new Map(results.map((r) => [`${r.match_id}:${r.player_id}`, r]));
  const squads = new Map<string, GroupMatchPlayer[]>();
  for (const r of rows) {
    const list = squads.get(r.match_id) ?? [];
    list.push({
      playerId: r.player_id,
      team: r.team,
      goals: r.goals,
      assists: r.assists,
      saves: r.saves,
      mvp: result.get(`${r.match_id}:${r.player_id}`)?.is_mvp ?? false,
      score: ratedScore(result.get(`${r.match_id}:${r.player_id}`)),
    });
    squads.set(r.match_id, list);
  }
  return matches.map((m) => ({
    id: m.id,
    playedAt: m.played_at,
    venue: m.venue,
    scoreA: m.score_a ?? 0,
    scoreB: m.score_b ?? 0,
    players: squads.get(m.id) ?? [],
  }));
}
