import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { ClosedMatchRow, type ClosedMatch } from "@/components/group/ClosedMatchRow";
import { ShowMoreList } from "@/components/ShowMoreList";
import { Header } from "@/components/ui";
import { loadTeamMatches } from "@/lib/team-stats-data";

// Grup/takımın tamamlanmış tüm maçları (en yeni önce); görünürlük RLS'te (grup sayfasıyla aynı)
export default async function AllMatchesPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { supabase } = await requireUser();

  const [{ data: group }, { data: rows }, { data: isMember }] = await Promise.all([
    supabase.from("groups").select("id, name, kind").eq("id", groupId).maybeSingle(),
    supabase
      .from("matches")
      .select("id, played_at, venue, score_a, score_b, kind, opponent_name")
      .eq("group_id", groupId)
      .eq("status", "closed")
      .order("played_at", { ascending: false })
      .limit(500),
    supabase.rpc("is_group_member", { p_group_id: groupId }),
  ]);
  if (!group) notFound();
  // Takım dışındakine maç tablosu kapalı (0073): skorlar vitrin fonksiyonundan
  const matches: ClosedMatch[] =
    group.kind === "team" && !isMember
      ? (await loadTeamMatches(supabase, groupId))
          .filter((m) => !m.voting)
          .map((m) => ({ id: m.id, played_at: m.playedAt, venue: m.venue, score_a: m.scoreFor, score_b: m.scoreAgainst, kind: "external", opponent_name: m.opponentName }))
      : ((rows ?? []) as ClosedMatch[]);

  return (
    <main>
      <Header title={`Tüm maçlar · ${group.name}`} back={`/g/${groupId}`} />
      {matches.length === 0 ? (
        <p className="mt-8 text-center text-sm text-on-surface-variant">Henüz tamamlanmış maç yok.</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-on-surface-variant">{matches.length} tamamlanmış maç</p>
          <ShowMoreList
            className="space-y-2"
            initial={20}
            step={20}
            items={matches.map((m) => <ClosedMatchRow key={m.id} groupId={groupId} m={m} link={!!isMember} />)}
          />
        </>
      )}
    </main>
  );
}
