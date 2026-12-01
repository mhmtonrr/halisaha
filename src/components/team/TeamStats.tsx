import type { SupabaseClient } from "@supabase/supabase-js";
import { blockTeam } from "@/lib/actions";
import { finalizeExpired } from "@/lib/finalize";
import { getGroupPlayers, getGroupSummaries, isSquadMember } from "@/lib/data";
import { formatRegion } from "@/lib/regions";
import { teamRating } from "@/lib/teams-data";
import { PERIODS, inPeriod, type Period } from "@/lib/group-stats";
import { loadGroupMatches } from "@/lib/group-stats-data";
import { form, recordOf, streak } from "@/lib/team-stats";
import { loadTeamMatches, type TeamMatch } from "@/lib/team-stats-data";
import { LiveRefresh } from "@/components/LiveRefresh";
import { TeamBadge } from "@/components/TeamBadge";
import { OvrBadge } from "@/components/PlayerCard";
import { PeriodNav, StatsTabs } from "@/components/group/StatsNav";
import { TEAM_TABS, statsHref, type TeamTab } from "@/components/group/stats-href";
import { Card, Header, SectionTitle, cx } from "@/components/ui";
import { OUTCOME_WORD, OutcomeBox } from "./outcome";
import { RivalsPanel, type RivalTeam } from "./RivalsPanel";
import { TeamMatchItem } from "./TeamMatchList";
import { ShowMoreList } from "@/components/ShowMoreList";
import { TeamRecordsPanel } from "./TeamRecordsPanel";
import { TeamTable } from "./TeamTable";

interface Team {
  id: string;
  name: string;
  city: string | null;
  district: string | null;
  color: string | null;
  logo: string | null;
  archived_at: string | null;
}

/** Takım istatistikleri (herkese açık): Özet, Oyuncular, Rakipler, Rekorlar */
export async function TeamStats({
  supabase,
  team,
  userId,
  sekme,
  donem,
}: {
  supabase: SupabaseClient;
  team: Team;
  userId: string;
  sekme?: string;
  donem?: string;
}) {
  const groupId = team.id;
  await finalizeExpired(groupId);

  const tab: TeamTab = TEAM_TABS.find((t) => t.key === sekme)?.key ?? "ozet";
  const period: Period = PERIODS.find((p) => p.key === donem)?.key ?? "tumu";
  const [players, all] = await Promise.all([getGroupPlayers(supabase, groupId), loadTeamMatches(supabase, groupId)]);
  const matches = inPeriod(all, period);
  // Takım puanı, puan tablosu ve oyuncu rekorları asıl kadrodandır; misafirler takım sayfasındaki kendi sekmesinde
  const squad = players.filter(isSquadMember);
  const me = players.find((p) => p.user_id === userId && !p.is_loan);

  let body;
  if (tab === "oyuncular") {
    const summaries = (await getGroupSummaries(supabase, groupId)).filter(isSquadMember);
    body = (
      <>
        <VotingNote matches={all} />
        <section aria-label="Puan tablosu" className="-mx-4 overflow-hidden bg-[#060d14] text-white sm:mx-0 sm:rounded-3xl sm:border sm:border-white/10">
          <TeamTable supabase={supabase} groupId={groupId} squad={summaries} myId={me?.id} />
        </section>
      </>
    );
  } else if (!matches.length) {
    body = (
      <Card className="text-center text-sm text-muted">
        {period === "yil" && all.length
          ? "Bu yıl rakibe karşı oynanmış maç yok."
          : "Henüz rakibe karşı oynanmış maç yok. İlk maçın skoru açıklanınca karne, form ve rakip geçmişi burada görünür."}
      </Card>
    );
  } else if (tab === "rakipler") {
    const ids = [...new Set(matches.flatMap((m) => m.opponentGroupId ?? []))];
    const { data, error } = ids.length
      ? await supabase.from("groups").select("id, name, color, logo, archived_at").in("id", ids)
      : { data: [], error: null };
    if (error) throw error;
    const teams = new Map<string, RivalTeam>((data ?? []).map((g) => [g.id, { ...g, archived: !!g.archived_at }]));
    const canOffer = !team.archived_at && (me?.role === "captain" || me?.role === "admin");
    body = <RivalsPanel groupId={groupId} matches={matches} teams={teams} canOffer={canOffer} />;
  } else if (tab === "rekorlar") {
    const ids = new Set(matches.map((m) => m.id));
    const closed = (await loadGroupMatches(supabase, groupId, "external")).filter((m) => ids.has(m.id));
    body = (
      <>
        <VotingNote matches={matches} />
        <TeamRecordsPanel groupId={groupId} matches={matches} closed={closed} players={squad.map((p) => ({ id: p.id, name: p.display_name }))} />
      </>
    );
  } else {
    body = <Summary groupId={groupId} matches={matches} all={all} />;
  }

  const rated = squad.some((p) => p.matches_played > 0);
  return (
    <main>
      <LiveRefresh
        watches={[
          { table: "matches", filter: `group_id=eq.${groupId}` },
          { table: "group_players", filter: `group_id=eq.${groupId}` },
        ]}
      />
      <Header title="İstatistikler" back={`/g/${groupId}`} />
      <div className="mb-4 flex items-center gap-3">
        <TeamBadge id={team.id} name={team.name} color={team.color} logo={team.logo} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-black">{team.name}</div>
          <div className="text-xs text-muted">{formatRegion(team.city ?? "", team.district)}</div>
        </div>
        <div className="text-center">
          <OvrBadge overall={teamRating(squad.map((p) => p.overall))} className={cx("h-12 w-12 text-lg", !rated && "opacity-50")} />
          <div className="mt-1 text-[10px] text-muted">takım puanı</div>
        </div>
      </div>

      <StatsTabs tabs={TEAM_TABS.map((t) => ({ ...t, href: statsHref(groupId, { sekme: t.key, donem: period }), active: tab === t.key }))} />
      {/* Puan tablosu güncel rating sırasıdır; dönemi yoktur */}
      {tab !== "oyuncular" && <PeriodNav period={period} href={(p) => statsHref(groupId, { sekme: tab, donem: p })} />}

      {body}

      {!me && (
        <form action={blockTeam} className="mt-6 text-center">
          <input type="hidden" name="groupId" value={groupId} />
          <button className="text-xs text-muted underline">Bu takımı engelle</button>
        </form>
      )}
    </main>
  );
}

/** Oylaması süren maç karnede var, oyuncu sayılarında yok */
function VotingNote({ matches }: { matches: TeamMatch[] }) {
  const count = matches.filter((m) => m.voting).length;
  if (!count) return null;
  return (
    <p className="mb-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-center text-xs text-amber-200">
      {count} maç oylamada: oyuncu sayıları oylama bitince eklenir.
    </p>
  );
}

/** Dönemin karnesi ve son maçlar; form ve seri güncel durumu gösterir (tüm maçlardan) */
function Summary({ groupId, matches, all }: { groupId: string; matches: TeamMatch[]; all: TeamMatch[] }) {
  const r = recordOf(matches);
  const diff = r.goalsFor - r.goalsAgainst;
  const last5 = form(all);
  const run = streak(all);
  const tiles = [
    { l: "Maç", v: r.played },
    { l: "Galibiyet", v: r.won, c: "text-accent" },
    { l: "Beraberlik", v: r.drawn },
    { l: "Mağlubiyet", v: r.lost, c: "text-red-300" },
    { l: "Atılan gol", v: r.goalsFor },
    { l: "Yenen gol", v: r.goalsAgainst },
    { l: "Averaj", v: diff > 0 ? `+${diff}` : diff, c: diff > 0 ? "text-accent" : diff < 0 ? "text-red-300" : "" },
    { l: "Galibiyet %", v: `%${r.winRate}` },
  ];
  return (
    <>
      <section aria-label="Karne" className="grid grid-cols-4 gap-2 text-center">
        {tiles.map((t) => (
          <Card key={t.l} className="px-1 py-2.5">
            <div className={cx("text-xl font-black tabular-nums", t.c)}>{t.v}</div>
            <div className="text-[10px] text-muted">{t.l}</div>
          </Card>
        ))}
      </section>

      <Card className="mt-3 flex items-center gap-3">
        <div aria-label="Form" className="flex gap-1.5">
          {last5.map((o, i) => (
            <OutcomeBox key={i} outcome={o} className="h-7 w-7 rounded-md" />
          ))}
        </div>
        <div className="min-w-0 flex-1 text-right text-xs text-muted">
          <div>Son {last5.length} maç</div>
          {run && run.length >= 2 && (
            <div className={run.outcome === "W" ? "text-accent" : run.outcome === "L" ? "text-red-300" : ""}>
              {run.length} maçlık {OUTCOME_WORD[run.outcome]} serisi
            </div>
          )}
        </div>
      </Card>

      <SectionTitle>Son maçlar</SectionTitle>
      {/* Kart görünümü listenin kendisinde: "Daha fazla göster" kartın altında kalsın */}
      <ShowMoreList
        className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface-container shadow-sm"
        items={matches.slice(0, 20).map((m) => (
          <TeamMatchItem key={m.id} groupId={groupId} m={m} />
        ))}
      />
    </>
  );
}
