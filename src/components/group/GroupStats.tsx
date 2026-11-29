import Link from "next/link";
import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { finalizeExpired } from "@/lib/finalize";
import { formatDate, getGroupPlayers, isSquadMember } from "@/lib/data";
import { loadGroupMatches } from "@/lib/group-stats-data";
import { BALANCED_DIFF, PERIODS, SORTS, attendanceOf, inPeriod, standings, summaryOf, type GroupMatch, type Period, type Sort } from "@/lib/group-stats";
import { AttendanceList } from "./AttendanceList";
import { RecordsPanel } from "./RecordsPanel";
import { PairsPanel } from "./PairsPanel";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, Header, SectionTitle, cx } from "@/components/ui";
import { StandingsTable } from "./StandingsTable";
import { TABS, statsHref, type Tab } from "./stats-href";

/** Grup istatistikleri (sadece üyeler): dönem seçici + sekmeler */
export async function GroupStats({
  supabase,
  groupId,
  userId,
  sekme,
  donem,
  sirala,
}: {
  supabase: SupabaseClient;
  groupId: string;
  userId: string;
  sekme?: string;
  donem?: string;
  sirala?: string;
}) {
  const players = await getGroupPlayers(supabase, groupId);
  const members = players.filter(isSquadMember);
  const me = members.find((p) => p.user_id === userId);
  // Ödünç oyuncu grubun yalnızca oynadığı maçını görür; istatistikler üyelere açık
  if (!me) notFound();
  await finalizeExpired(groupId);

  const tab: Tab = TABS.find((t) => t.key === sekme)?.key ?? "ozet";
  const period: Period = PERIODS.find((p) => p.key === donem)?.key ?? "tumu";
  const sort: Sort = sirala && Object.hasOwn(SORTS, sirala) ? (sirala as Sort) : "puan";
  const all = await loadGroupMatches(supabase, groupId);
  const matches = inPeriod(all, period);
  const list = members.map((p) => ({ id: p.id, name: p.display_name }));
  const photos = new Map(members.map((p) => [p.id, p.photo_url]));
  // Katılım üyenin gruba girişinden itibaren hesaplanır
  const joinedAt = new Map<string, string>();
  if (tab === "katilim") {
    const { data, error } = await supabase.from("group_players").select("id, created_at").eq("group_id", groupId).is("left_at", null);
    if (error) throw error;
    for (const r of data ?? []) joinedAt.set(r.id, r.created_at);
  }

  return (
    <main>
      <LiveRefresh
        watches={[
          { table: "matches", filter: `group_id=eq.${groupId}` },
          { table: "group_players", filter: `group_id=eq.${groupId}` },
        ]}
      />
      <Header title="İstatistikler" back={`/g/${groupId}`} />

      <div className="mb-3 grid grid-cols-5 gap-0.5 rounded-xl border border-line bg-pitch-900/80 p-1" role="tablist">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={statsHref(groupId, { sekme: t.key, donem: period })}
            replace
            role="tab"
            aria-selected={tab === t.key}
            className={cx(
              "rounded-lg py-2 text-center text-xs font-semibold transition max-[359px]:text-[11px] sm:text-[13px]",
              tab === t.key ? "bg-accent text-pitch-950" : "text-muted hover:bg-pitch-800",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <nav aria-label="Dönem" className="mb-4 flex justify-center gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={statsHref(groupId, { sekme: tab, donem: p.key, sirala: sort })}
            replace
            scroll={false}
            aria-current={period === p.key ? "true" : undefined}
            className={cx(
              "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
              period === p.key ? "border-primary bg-primary/15 text-primary" : "border-line text-on-surface-variant hover:bg-surface-high",
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      {matches.length === 0 ? (
        <Card className="text-center text-sm text-on-surface-variant">
          {period === "yil" ? "Bu yıl tamamlanmış maç yok." : "Henüz tamamlanmış maç yok. İlk maçın oylaması kapanınca istatistikler burada görünür."}
        </Card>
      ) : tab === "siralama" ? (
        <StandingsTable
          groupId={groupId}
          period={period}
          sort={sort}
          myId={me.id}
          rows={standings(matches, list, sort)}
          photos={photos}
        />
      ) : tab === "rekorlar" ? (
        <RecordsPanel groupId={groupId} matches={matches} players={list} />
      ) : tab === "katilim" ? (
        <AttendanceList
          groupId={groupId}
          myId={me.id}
          photos={photos}
          rows={attendanceOf(matches, all, list.map((p) => ({ ...p, joinedAt: joinedAt.get(p.id)! })))}
        />
      ) : tab === "ikililer" ? (
        <PairsPanel groupId={groupId} matches={matches} players={list} photos={photos} myId={me.id} />
      ) : (
        <Summary groupId={groupId} matches={matches} />
      )}
    </main>
  );
}

function Summary({ groupId, matches }: { groupId: string; matches: GroupMatch[] }) {
  const s = summaryOf(matches);
  const num = (v: number) => v.toLocaleString("tr-TR");
  const tiles = [
    { l: "Maç", v: num(s.matches) },
    { l: "Toplam gol", v: num(s.goals) },
    { l: "Maç başı gol", v: num(s.goalsPerMatch) },
    { l: "Ortalama katılımcı", v: num(s.avgPlayers) },
    { l: "Dengeli maç", v: `%${s.balancedRate}`, wide: true },
  ];
  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-center">
        {tiles.map((t) => (
          <Card key={t.l} className={cx("p-2.5", t.wide && "col-span-2")}>
            <div className="t-stat-md">{t.v}</div>
            <div className="text-[10px] text-on-surface-variant">{t.l}</div>
          </Card>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-on-surface-variant">
        {s.matches} maçın {s.balanced} tanesi en fazla {BALANCED_DIFF} gol farkla bitti.
      </p>

      <SectionTitle>Son maçlar</SectionTitle>
      <ul className="space-y-2">
        {matches.slice(0, 8).map((m) => (
          <li key={m.id}>
            <Link href={`/g/${groupId}/m/${m.id}`} className="flex items-center justify-between rounded-xl border border-line bg-surface-container px-4 py-3 transition hover:border-primary/50">
              <div className="min-w-0 text-sm">
                <div className="truncate">{formatDate(m.playedAt)}</div>
                <div className="truncate text-xs text-on-surface-variant">
                  {m.venue ? `${m.venue} · ` : ""}
                  {m.players.length} oyuncu
                </div>
              </div>
              <div className="shrink-0 font-display text-lg font-bold tabular-nums">
                <span className="text-team-a">{m.scoreA}</span>
                <span className="mx-1 text-on-surface-variant">-</span>
                <span className="text-team-b">{m.scoreB}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
