import Link from "next/link";
import { formatDate } from "@/lib/data";
import { outcomeOf } from "@/lib/team-stats";
import type { TeamMatch } from "@/lib/team-stats-data";
import { cx } from "@/components/ui";
import { OutcomeBox } from "./outcome";

/** Rakip maçları listesi (Rakipler'de açılan satır) */
export function TeamMatchList({ groupId, matches, className }: { groupId: string; matches: TeamMatch[]; className?: string }) {
  return (
    <ul className={cx("divide-y divide-line", className)}>
      {matches.map((m) => (
        <TeamMatchItem key={m.id} groupId={groupId} m={m} />
      ))}
    </ul>
  );
}

/** Tek rakip maçı satırı (Özet'teki "Son maçlar" bunu ShowMoreList ile dizer) */
export function TeamMatchItem({ groupId, m }: { groupId: string; m: TeamMatch }) {
  return (
    <li>
      <Link href={`/g/${groupId}/m/${m.id}`} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-pitch-800">
        <OutcomeBox outcome={outcomeOf(m)} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">vs {m.opponentName?.trim() || "Rakip"}</div>
          <div className="truncate text-xs text-muted">
            {m.voting && <span className="font-semibold text-amber-300">Oylamada · </span>}
            {formatDate(m.playedAt)}
            {m.venue ? ` · ${m.venue}` : ""}
          </div>
        </div>
        <span className="shrink-0 font-black tabular-nums">
          {m.scoreFor} - {m.scoreAgainst}
        </span>
      </Link>
    </li>
  );
}
