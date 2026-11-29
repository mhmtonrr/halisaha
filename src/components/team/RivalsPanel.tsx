import Link from "next/link";
import { formatDate } from "@/lib/data";
import { headToHead, outcomeOf } from "@/lib/team-stats";
import type { TeamMatch } from "@/lib/team-stats-data";
import { Icon } from "@/components/Icon";
import { TeamBadge } from "@/components/TeamBadge";
import { Card, LinkButton } from "@/components/ui";
import { OUTCOME_LETTER } from "./outcome";
import { TeamMatchList } from "./TeamMatchList";

export interface RivalTeam {
  id: string;
  name: string;
  color: string | null;
  logo: string | null;
  archived: boolean;
}

/** Rakip bazında karne; satıra dokununca o rakiple maçlar açılır */
export function RivalsPanel({
  groupId,
  matches,
  teams,
  canOffer,
}: {
  groupId: string;
  matches: TeamMatch[];
  /** Uygulamadaki rakip takımlar (id → takım) */
  teams: Map<string, RivalTeam>;
  /** Kaptan/yetkili: uygulamadaki rakibe rövanş teklif edebilir */
  canOffer: boolean;
}) {
  return (
    <ul aria-label="Rakipler" className="space-y-2">
      {headToHead(matches).map((r) => {
        const team = r.opponentGroupId ? teams.get(r.opponentGroupId) : undefined;
        const last = r.matches[0];
        return (
          <li key={r.opponentGroupId ?? `ad:${r.opponentName}`}>
            <Card className="overflow-hidden p-0">
              <details className="group">
                {/* Dar telefonda rakip adı kesilmesin diye karne ikinci satırda */}
                <summary className="cursor-pointer list-none px-4 py-3 transition hover:bg-pitch-800 [&::-webkit-details-marker]:hidden">
                  <div className="flex items-center gap-3">
                    {team && <TeamBadge id={team.id} name={team.name} color={team.color} logo={team.logo} size="sm" />}
                    <div data-rakip className="line-clamp-2 min-w-0 flex-1 break-words font-medium">
                      {r.opponentName}
                    </div>
                    <Icon name="expand_more" className="shrink-0 text-[20px] text-muted transition group-open:rotate-180" />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs text-muted">
                      {r.played} maç · {r.goalsFor}-{r.goalsAgainst} gol
                    </span>
                    <span className="flex shrink-0 gap-1 text-xs font-bold tabular-nums">
                      <span className="rounded bg-accent/20 px-1.5 py-0.5 text-accent">{r.won}G</span>
                      <span className="rounded bg-pitch-700 px-1.5 py-0.5 text-muted">{r.drawn}B</span>
                      <span className="rounded bg-red-400/20 px-1.5 py-0.5 text-red-300">{r.lost}M</span>
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted">
                    Son: {last.scoreFor}-{last.scoreAgainst} {OUTCOME_LETTER[outcomeOf(last)]} · {formatDate(last.playedAt)}
                  </div>
                </summary>
                <TeamMatchList groupId={groupId} matches={r.matches} className="border-t border-line" />
                {team && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
                    <Link href={`/g/${team.id}`} className="py-2 text-sm font-semibold text-primary">
                      Takım sayfası
                    </Link>
                    {canOffer && !team.archived && (
                      <LinkButton href={`/mac-ayarla?grup=${groupId}&rakip=${team.id}`} className="min-h-10 gap-1 px-3 text-sm">
                        <Icon name="handshake" className="text-[18px]" />
                        Rövanş teklif et
                      </LinkButton>
                    )}
                  </div>
                )}
              </details>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
