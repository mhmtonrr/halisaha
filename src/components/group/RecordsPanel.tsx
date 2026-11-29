import Link from "next/link";
import type { ReactNode } from "react";
import { formatDate } from "@/lib/data";
import { recordsOf, type GroupMatch, type PlayerRecord } from "@/lib/group-stats";
import { Icon } from "@/components/Icon";
import { Card } from "@/components/ui";

/** Paylaşılan rekorda en fazla bu kadar satır yazılır */
const SHOWN = 5;

/** Dönemin rekorları: oyuncu rekorları üyelerden, en farklı skor tüm maçlardan */
export function RecordsPanel({ groupId, matches, players }: { groupId: string; matches: GroupMatch[]; players: { id: string; name: string }[] }) {
  const r = recordsOf(matches, players);
  const playerRows = (rec: PlayerRecord) =>
    rec.holders.map((h) => ({
      key: `${h.playerId}:${h.matchId}`,
      href: h.matchId ? `/g/${groupId}/m/${h.matchId}` : `/g/${groupId}/p/${h.playerId}`,
      title: h.name,
      sub: formatDate(h.playedAt),
    }));

  const cards = [
    r.goals && { title: "Bir maçta en çok gol", icon: "sports_soccer", value: `${r.goals.value}`, rows: playerRows(r.goals) },
    r.assists && { title: "Bir maçta en çok asist", icon: "target", value: `${r.assists.value}`, rows: playerRows(r.assists) },
    r.rating && { title: "En yüksek maç puanı", icon: "star", value: r.rating.value.toFixed(1), rows: playerRows(r.rating) },
    r.winStreak && {
      title: "En uzun galibiyet serisi",
      icon: "local_fire_department",
      value: `${r.winStreak.value} maç`,
      rows: playerRows(r.winStreak).map((x) => ({ ...x, sub: `Son galibiyet: ${x.sub}` })),
    },
    r.margin && {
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
        ) as ReactNode,
        sub: formatDate(m.playedAt),
      })),
    },
  ].filter((c) => !!c);

  if (!cards.length) return <Card className="text-center text-sm text-on-surface-variant">Bu dönemde henüz rekor yok.</Card>;
  return (
    <div className="space-y-3">
      {cards.map((c) => (
        <Card key={c.title} className="p-0">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Icon name={c.icon} fill className="text-[22px] text-gold-1" />
            <h2 className="min-w-0 flex-1 text-sm font-semibold">{c.title}</h2>
            <span className="t-stat-md shrink-0 text-primary">{c.value}</span>
          </div>
          <ul className="divide-y divide-line">
            {c.rows.slice(0, SHOWN).map((x) => (
              <li key={x.key}>
                <Link href={x.href} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-surface-high">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{x.title}</span>
                  <span className="shrink-0 text-xs text-on-surface-variant">{x.sub}</span>
                  <Icon name="chevron_right" className="shrink-0 text-[18px] text-on-surface-variant" />
                </Link>
              </li>
            ))}
          </ul>
          {c.rows.length > SHOWN && <p className="border-t border-line px-4 py-2 text-xs text-on-surface-variant">+{c.rows.length - SHOWN} kez daha</p>}
        </Card>
      ))}
    </div>
  );
}
