import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/data";
import type { StatMatch } from "@/lib/team-stats";

export interface TeamMatch extends StatMatch {
  venue: string | null;
  /** Oylaması süren maç: skor kesin, oyuncu sayıları henüz tabloya girmedi */
  voting: boolean;
}

/** Takımın skoru açıklanmış (oylamada veya kapanmış) rakip maçları, yeniden eskiye. Karne her ekranda bundan hesaplanır. */
export async function loadTeamMatches(supabase: SupabaseClient, groupId: string): Promise<TeamMatch[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from("matches")
      .select("id, played_at, venue, status, score_a, score_b, opponent_name, opponent_group_id")
      .eq("group_id", groupId)
      .eq("kind", "external")
      .in("status", ["voting", "closed"])
      .order("id")
      .range(from, to),
  );
  return rows
    .map((m) => ({
      id: m.id as string,
      playedAt: m.played_at as string,
      venue: m.venue as string | null,
      voting: m.status === "voting",
      external: true,
      finished: true,
      scoreFor: (m.score_a as number | null) ?? 0,
      scoreAgainst: (m.score_b as number | null) ?? 0,
      opponentGroupId: m.opponent_group_id as string | null,
      opponentName: m.opponent_name as string | null,
    }))
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt) || b.id.localeCompare(a.id));
}
