import { formatDate } from "@/lib/data";
import { recordsOf, type GroupMatch } from "@/lib/group-stats";
import { RecordCards, matchRecordCards, playerRows, type RecordCard } from "./RecordCards";

/** Dönemin rekorları: oyuncu rekorları üyelerden, en farklı skor tüm maçlardan */
export function RecordsPanel({ groupId, matches, players }: { groupId: string; matches: GroupMatch[]; players: { id: string; name: string }[] }) {
  const r = recordsOf(matches, players);
  const cards: RecordCard[] = matchRecordCards(groupId, r);
  if (r.winStreak) {
    cards.push({
      title: "En uzun galibiyet serisi",
      icon: "local_fire_department",
      value: `${r.winStreak.value} maç`,
      rows: playerRows(groupId, r.winStreak).map((x) => ({ ...x, sub: `Son galibiyet: ${x.sub}` })),
    });
  }
  if (r.margin) {
    cards.push({
      title: "En farklı skor",
      icon: "bolt",
      value: `${r.margin.value} fark`,
      rows: r.margin.matches.map((m) => ({
        key: m.id,
        href: `/g/${groupId}/m/${m.id}`,
        title: (
          <>
            <span className="text-team-a">{m.scoreA}</span> - <span className="text-team-b">{m.scoreB}</span>
          </>
        ),
        sub: formatDate(m.playedAt),
      })),
    });
  }
  return <RecordCards cards={cards} />;
}
