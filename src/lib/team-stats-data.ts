import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/data";
import type { StatMatch } from "@/lib/team-stats";
import type { ClosedMatch } from "@/components/group/ClosedMatchRow";

export interface TeamMatch extends StatMatch {
  venue: string | null;
  /** Oylaması süren maç: skor kesin, oyuncu sayıları henüz tabloya girmedi */
  voting: boolean;
}

/**
 * Takımın skoru açıklanmış (oylamada veya kapanmış) rakip maçları, yeniden eskiye. Karne her ekranda bundan hesaplanır.
 * team_public_results (0073): maç tablosu takım dışına kapalı, skorlar vitrin olarak herkese bu fonksiyondan gelir.
 */
export async function loadTeamMatches(supabase: SupabaseClient, groupId: string): Promise<TeamMatch[]> {
  type Row = { id: string; played_at: string; venue: string | null; status: string; score_a: number | null; score_b: number | null; opponent_name: string | null; opponent_group_id: string | null };
  const rows = await fetchAll<Row>((from, to) => supabase.rpc("team_public_results", { p_group: groupId }).order("id").range(from, to));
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

/** Takım dışındakine son maç satırları (vitrin, 0073): sadece kapanmış maçlar, sıra korunur */
export function closedRows(matches: TeamMatch[]): ClosedMatch[] {
  return matches
    .filter((m) => !m.voting)
    .map((m) => ({ id: m.id, played_at: m.playedAt, venue: m.venue, score_a: m.scoreFor, score_b: m.scoreAgainst, kind: "external", opponent_name: m.opponentName }));
}
