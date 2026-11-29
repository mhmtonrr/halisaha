import { formatDate } from "@/lib/data";
import { recordsOf, type GroupMatch } from "@/lib/group-stats";
import { teamRecords, type MatchRecordList, type StreakRecord } from "@/lib/team-stats";
import type { TeamMatch } from "@/lib/team-stats-data";
import { RecordCards, matchRecordCards, type RecordCard } from "@/components/group/RecordCards";

const name = (m: TeamMatch) => m.opponentName?.trim() || "Rakip";
const day = (m: TeamMatch) => new Date(m.playedAt).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" });

/** Takım rekorları skoru açıklanmış maçlardan, oyuncu rekorları kapanmış maçlardan (asıl kadro) */
export function TeamRecordsPanel({
  groupId,
  matches,
  closed,
  players,
}: {
  groupId: string;
  matches: TeamMatch[];
  closed: GroupMatch[];
  players: { id: string; name: string }[];
}) {
  const r = teamRecords(matches);
  const list = (title: string, icon: string, unit: string, x: MatchRecordList<TeamMatch> | null) =>
    x && {
      title,
      icon,
      value: `${x.value} ${unit}`,
      rows: x.matches.map((m) => ({
        key: m.id,
        href: `/g/${groupId}/m/${m.id}`,
        title: `${m.scoreFor}-${m.scoreAgainst} · ${name(m)}`,
        sub: formatDate(m.playedAt),
      })),
    };
  const run = (title: string, icon: string, x: StreakRecord<TeamMatch> | null) =>
    x && {
      title,
      icon,
      value: `${x.value} maç`,
      rows: x.runs.map(({ first, last }) => ({
        key: last.id,
        href: `/g/${groupId}/m/${last.id}`,
        title: `${day(first)} – ${day(last)}`,
        sub: `Son maç: ${last.scoreFor}-${last.scoreAgainst}`,
      })),
    };
  const cards: RecordCard[] = [
    list("En farklı galibiyet", "emoji_events", "fark", r.biggestWin),
    list("En ağır mağlubiyet", "trending_down", "fark", r.biggestLoss),
    run("En uzun galibiyet serisi", "local_fire_department", r.winStreak),
    run("En uzun yenilmezlik serisi", "shield", r.unbeaten),
    list("En gollü maç", "bolt", "gol", r.mostGoals),
  ].filter((c) => !!c);
  return <RecordCards cards={[...cards, ...matchRecordCards(groupId, recordsOf(closed, players))]} />;
}
