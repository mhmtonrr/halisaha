import Link from "next/link";
import { matchWhen, opponentLabel } from "@/lib/match-rules";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { finalizeExpired } from "@/lib/finalize";
import { isCalibrating } from "@/lib/rating";
import { byRanking, formatDate, getGroupSummaries, isGuestLike, isSquadMember, POSITION_LABEL } from "@/lib/data";
import { formatRegion } from "@/lib/regions";
import { ROLE_LABEL, canCreateMatch, teamRating, type GroupKind, type Role } from "@/lib/teams-data";
import { TeamBadge } from "@/components/TeamBadge";
import { RosterTabs } from "@/components/RosterTabs";
import { Badge, Button, Card, ErrorNote, Header, LinkButton, SectionTitle, cx } from "@/components/ui";
import { JoinRequest } from "@/components/JoinRequest";
import { Icon } from "@/components/Icon";
import { OvrBadge } from "@/components/PlayerCard";
import { Avatar } from "@/components/Avatar";
import { InviteLink } from "./InviteLink";
import { blockTeam, openDm, regenerateInvite } from "@/lib/actions";
import { countIncoming } from "@/lib/challenges-data";
import { recordOf } from "@/lib/team-stats";
import { closedRows, loadTeamMatches } from "@/lib/team-stats-data";
import { LiveRefresh } from "@/components/LiveRefresh";
import { ScrollList } from "@/components/ScrollList";
import { ClosedMatchRow } from "@/components/group/ClosedMatchRow";
import { GroupPreview, loadGroupPreview } from "./GroupPreview";
import { ReportButton } from "@/components/ReportDialog";
import { MuteToggle, Proposals, TeamStateBanner, type Proposal } from "./GroupExtras";

const STATUS: Record<string, { label: string; tone: "default" | "accent" | "warn" }> = {
  gathering: { label: "Toplanıyor", tone: "warn" },
  planned: { label: "Planlandı", tone: "default" },
  played: { label: "Skor onayı", tone: "warn" },
  voting: { label: "Oylama açık", tone: "warn" },
  closed: { label: "Tamamlandı", tone: "accent" },
};

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ sekme?: string; oner?: string; oneri?: string; istek?: string; error?: string }>;
}) {
  const { groupId } = await params;
  const { sekme, oner, oneri, istek, error } = await searchParams;
  const { supabase, user } = await requireUser();

  // Süresi dolan oylama kapanışı grubu okumakla aynı anda (kartlar ondan sonra okunur)
  const [{ data: group }, , { data: isMember }] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name, kind, city, district, color, logo, description, is_temporary, archived_at")
      .eq("id", groupId)
      .maybeSingle(),
    finalizeExpired(groupId),
    supabase.rpc("is_group_member", { p_group_id: groupId }),
  ]);
  // Üye olmayan, Keşfet'e açık topluluğu açarsa: üyeler ve son maçlar (detaysız) önizlemesi
  if (!isMember && (!group || group.kind === "community")) {
    const preview = await loadGroupPreview(supabase, groupId);
    if (preview) return <GroupPreview supabase={supabase} userId={user.id} group={preview} istek={istek} error={error} />;
  }
  if (!group) notFound();
  // Keşfet'e kapalı topluluk: adı görülebilir (ör. ilan, rakip) ama içerik sadece üyelere
  if (!isMember && group.kind === "community") {
    return (
      <main>
        <Header title="" back="/" />
        <Card className="space-y-2 text-center">
          <div className="flex justify-center">
            <TeamBadge id={group.id} name={group.name} color={group.color} logo={group.logo} size="lg" />
          </div>
          <p className="font-display text-lg font-bold">{group.name}</p>
          <p className="flex items-center justify-center gap-1 font-semibold">
            <Icon name="lock" className="text-[18px] text-muted" />
            Bu grup özel
          </p>
          <p className="text-sm text-muted">Üyeleri ve maçları sadece grup üyeleri görür. Katılmak için yöneticiden davet linki iste.</p>
        </Card>
      </main>
    );
  }
  const isTeam = group.kind === "team";
  const labels = ROLE_LABEL[group.kind as GroupKind];

  const [players, { data: matches }, { data: inviteCode }, { data: unread }] = await Promise.all([
    getGroupSummaries(supabase, groupId),
    supabase
      .from("matches")
      .select("id, played_at, venue, status, score_a, score_b, kind, opponent_name, time_tbd, capacity, roster_count, fee_per_person, match_players(count)")
      .eq("group_id", groupId)
      .order("played_at", { ascending: false })
      .limit(50),
    supabase.rpc("group_invite_code", { p_group_id: groupId }),
    supabase.rpc("unread_counts"),
  ]);
  const unreadHere = ((unread ?? []) as { group_id: string; unread: number }[]).find((u) => u.group_id === groupId)?.unread ?? 0;

  const me = players.find((p) => p.user_id === user.id && !p.is_loan);
  const myRole = (me?.role ?? null) as Role | null;
  const canManage = myRole === "captain" || myRole === "admin";
  const canCreate = canCreateMatch(myRole) && !group.archived_at;
  // İptal edilen ve sonuçsuz kapanan maçlar listelenmez (maç ekranında durur)
  const active = (matches ?? []).filter((m) => m.status in STATUS && m.status !== "closed");
  const waitingIds = active.filter((m) => m.kind === "external" && !m.opponent_name).map((m) => m.id as string);
  // Hız: buradan sonraki sorgular yalnızca yukarıdakilere bağlı, hepsi aynı turda
  const [pendingOffers, [{ data: acceptsJoin }, { data: myJoin }], [{ data: proposalRows }, { data: myRow }], pendingCount, pendingRivalRows, teamMatches] = await Promise.all([
    isTeam
      ? isMember ? countIncoming(supabase, [groupId]).then((c) => c.get(groupId) ?? 0) : Promise.resolve(0)
      : Promise.resolve(0),
    // Üye olmayan takım sayfasında katılma isteği (0044): istek açık mı, bekleyen isteğim var mı
    !me && isTeam
      ? Promise.all([
          supabase.rpc("accepts_join_requests", { p_group: groupId }),
          supabase.from("group_join_requests").select("id").eq("group_id", groupId).eq("user_id", user.id).eq("status", "pending").maybeSingle(),
        ])
      : Promise.resolve([{ data: false }, { data: null }] as const),
    // Öneriler (RLS: kendi önerim veya maç açabiliyorsam hepsi) ve sessize alma durumu
    me
      ? Promise.all([
          supabase.from("match_proposals").select("id, proposed_by, play_on, starts_at, venue, note").eq("group_id", groupId).eq("proposed_by", user.id).eq("status", "pending").order("created_at"),
          supabase.from("group_players").select("muted").eq("group_id", groupId).eq("user_id", user.id).is("left_at", null).maybeSingle(),
        ])
      : Promise.resolve([{ data: [] }, { data: null }] as const),
    // Bekleyen istekler (katılma, ilan onayı, öneri, başvuru; 0044): yetkiliye ve maç açabilene sayı, karar /istekler sayfasında
    canCreate
      ? supabase.rpc("pending_requests", { p_group: groupId }).then((r) => Object.values((r.data ?? {}) as Record<string, unknown[]>).reduce((n, a) => n + (a?.length ?? 0), 0))
      : Promise.resolve(0),
    waitingIds.length
      ? supabase.rpc("match_pending_rivals", { p_ids: waitingIds }).then((r) => (r.data ?? []) as { match_id: string; name: string }[])
      : Promise.resolve([] as { match_id: string; name: string }[]),
    // Takımın rakiplere karşı karnesi: istatistik sayfasıyla aynı (skoru açıklanan maçlar, oylamadakiler dahil)
    isTeam ? loadTeamMatches(supabase, groupId) : Promise.resolve([]),
  ]);
  const joinOpen = !!acceptsJoin || !!myJoin;
  const proposals = (proposalRows ?? []) as Proposal[];
  // Asıl kadro hesabı olan üyelerdir; misafirler ayrı sekmede (istatistikleri orada görünür)
  const members = players.filter(isSquadMember);
  const guests = players.filter(isGuestLike);
  const ranked = [...members].sort(byRanking);
  const guestRanked = [...guests].sort(byRanking);
  const pendingRivals = new Map(pendingRivalRows.map((r) => [r.match_id, r.name]));
  // Takım dışındakine maç tablosu kapalı (0073): son maç skorları vitrin fonksiyonundan
  const closed =
    isTeam && !isMember
      ? closedRows(teamMatches)
      : (matches ?? []).filter((m) => m.status === "closed");
  const recent = closed.slice(0, 20);
  // 20'den fazla tamamlanmış maç varsa "Tüm maçlar" sayfasına bağlantı (sorgu son 50 maçı okur)
  const hasMoreClosed = closed.length > recent.length;
  const rating = teamRating(members.map((p) => p.overall));
  const record = recordOf(teamMatches);
  const staff = players.filter((p) => p.role !== "member").sort((a, b) => (a.role === "captain" ? -1 : b.role === "captain" ? 1 : 0));

  const leader = (key: "goals" | "assists" | "mvps") =>
    members
      .map((p) => ({ p, v: p.totals[key] }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v)[0];
  const leaders = [
    { label: "Gol kralı", icon: "sports_soccer", sort: "gol", x: leader("goals") },
    { label: "Asist kralı", icon: "target", sort: "asist", x: leader("assists") },
    { label: "En çok MVP", icon: "star", sort: "mvp", x: leader("mvps") },
  ].filter((l) => l.x);
  const accounts = players.filter((p) => p.user_id);
  const guestCount = players.length - accounts.length;

  // Sıralama listesi: kadro ve misafir panelleri aynı satırı kullanır
  const rankList = (list: typeof ranked) => (
    <Card className="p-0">
      <ScrollList as="ol" className="divide-y divide-line">
        {list.map((p, i) => {
          const s = p.totals;
          return (
            <li key={p.id}>
              <Link href={`/g/${groupId}/p/${p.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-high">
                <span className={cx("w-5 text-right font-display text-sm font-bold tabular-nums", i < 3 ? "text-gold-1" : "text-on-surface-variant")}>{i + 1}</span>
                <OvrBadge overall={p.overall} className={p.matches_played === 0 ? "opacity-50" : ""} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {p.display_name}
                    {!isSquadMember(p) && <span className="ml-2 text-xs text-on-surface-variant">{p.is_loan ? "ödünç" : "misafir"}</span>}
                  </div>
                  <div className="flex items-center text-xs text-on-surface-variant">
                    {p.position ? POSITION_LABEL[p.position] + " · " : ""}
                    {s.played} maç · {s.goals} gol · {s.assists} asist
                    {s.mvps > 0 && (
                      <>
                        {" · "}
                        {s.mvps}
                        <Icon name="star" fill className="text-[13px] text-gold-1" />
                      </>
                    )}
                  </div>
                </div>
                {isCalibrating(p.matches_played) && <Badge>kalibrasyonda</Badge>}
              </Link>
            </li>
          );
        })}
      </ScrollList>
    </Card>
  );

  return (
    <main>
      <LiveRefresh
        watches={[
          { table: "matches", filter: `group_id=eq.${groupId}` },
          { table: "group_players", filter: `group_id=eq.${groupId}` },
          ...(isTeam
            ? [
                { table: "match_challenges", filter: `to_group_id=eq.${groupId}` },
                { table: "match_challenges", filter: `from_group_id=eq.${groupId}` },
              ]
            : []),
        ]}
      />
      <Header
        title=""
        back="/"
        right={<>
          {me && <MuteToggle groupId={groupId} muted={!!myRow?.muted} />}
          {canManage ? (
            // Başlık boş olduğu için yazılı düğme ortada yalnız kalıyordu: sağdaki ikonlarla aynı yuvarlak ikon
            <LinkButton href={`/g/${groupId}/players`} variant="ghost" aria-label="Yönet" title="Yönet" className="h-10 min-h-10 w-10 px-0">
              <Icon name="settings" className="text-[22px]" />
            </LinkButton>
          ) : me ? (
            <LinkButton
              href={`/g/${groupId}/players?bolum=oyuncular`}
              variant="ghost"
              aria-label={isTeam ? "Oyuncular" : "Üyeler"}
              title={isTeam ? "Oyuncular" : "Üyeler"}
              className="h-10 min-h-10 w-10 px-0"
            >
              <Icon name="group" className="text-[22px]" />
            </LinkButton>
          ) : null}
        </>}
      />

      {isTeam && (
        <TeamStateBanner groupId={groupId} archived={!!group.archived_at} temporary={!!group.is_temporary} isCaptain={myRole === "captain"} />
      )}

      {/* Üst bilgi kartı (profildeki başlık dili) */}
      <section className="-mt-2 mb-4 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-primary/10 via-surface-container to-surface-container p-4 shadow-md">
        <div className="flex items-center gap-4">
          <TeamBadge id={group.id} name={group.name} color={group.color} logo={group.logo} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="t-label-caps flex items-center gap-1 uppercase text-primary">
              <Icon name={isTeam ? "shield" : "groups"} fill className="text-[14px]" />
              {isTeam ? "Takım" : "Topluluk"}
            </div>
            <h1 className="line-clamp-2 break-words font-display text-2xl font-bold leading-7">{group.name}</h1>
            <div className="flex items-start gap-1 text-xs text-on-surface-variant">
              {group.city && <Icon name="location_on" className="text-[14px]" />}
              <span>
                {group.city && `${formatRegion(group.city, group.district)} · `}
                {members.length} {isTeam ? "oyuncu" : "üye"}
                {myRole && ` · Sen: ${labels[myRole]}`}
              </span>
            </div>
          </div>
          {isTeam && (
            <div className="flex flex-col items-center rounded-xl bg-surface-high px-2.5 py-1.5">
              <span className="font-display text-[9px] font-bold tracking-wider text-on-surface-variant">PUAN</span>
              <span className="font-display text-2xl font-bold leading-7 tabular-nums">{rating}</span>
            </div>
          )}
        </div>
        {group.description && <p className="mt-3 text-sm text-on-surface-variant">{group.description}</p>}
        {!isTeam && (
          <Link href={`/g/${groupId}/players?bolum=oyuncular`} className="mt-3 flex items-center gap-3">
            <div className="flex -space-x-2">
              {accounts.slice(0, 8).map((p) => (
                <Avatar key={p.id} name={p.display_name} photoUrl={p.photo_url} title={p.display_name} className="h-9 w-9 border-2 border-surface-container bg-surface-highest text-[11px]" />
              ))}
            </div>
            <span className="flex items-center text-sm text-on-surface-variant">
              {accounts.length} üye
              {guestCount > 0 && ` · ${guestCount} misafir`}
              <Icon name="chevron_right" className="text-[18px]" />
            </span>
          </Link>
        )}
      </section>

      {/* G/B/M herkese açık (vitrin); istatistik sayfası sadece üyelere */}
      {isTeam && (() => {
        const grid = (
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              { v: record.played, l: "Maç" },
              { v: record.won, l: "Galibiyet", c: "text-primary" },
              { v: record.drawn, l: "Beraberlik" },
              { v: record.lost, l: "Mağlubiyet", c: "text-error" },
            ].map((x) => (
              <div key={x.l} className="rounded-xl bg-surface-container p-2 shadow-sm">
                <div className={cx("t-stat-md", x.c)}>{x.v}</div>
                <div className="text-[10px] text-on-surface-variant">{x.l}</div>
              </div>
            ))}
          </div>
        );
        return me ? (
          <Link href={`/g/${groupId}/istatistik`} className="mb-4 block">
            {grid}
            <div className="mt-1 flex items-center justify-end text-[11px] font-semibold text-primary">
              Tüm istatistikler
              <Icon name="chevron_right" className="text-[16px]" />
            </div>
          </Link>
        ) : (
          <div className="mb-4">{grid}</div>
        );
      })()}

      {isTeam && !me && (
        <>
          <ErrorNote message={error} />
          {istek === "gonderildi" && (
            <p className="mb-2 rounded-xl bg-accent/10 p-3 text-center text-sm text-accent">İsteğin gönderildi. Kaptan karar verince haber gelir.</p>
          )}
          {joinOpen && (
            <div className="mb-2">
              <JoinRequest groupId={groupId} back={`/g/${groupId}`} pending={!!myJoin} isTeam />
            </div>
          )}
        </>
      )}
      {isTeam && !me && !group.archived_at && (
        <LinkButton href={`/g/${groupId}/teklif`} className="mb-2 w-full">
          <Icon name="handshake" className="text-[20px]" />
          Maç teklif et
        </LinkButton>
      )}
      {isTeam && !me && (() => {
        const captain = players.find((p) => p.role === "captain" && isSquadMember(p));
        return captain?.user_id ? (
          <form action={openDm} className="mb-2">
            <input type="hidden" name="userId" value={captain.user_id} />
            <Button variant="secondary" className="w-full">
              <Icon name="chat" className="text-[20px]" />
              Kaptana mesaj yaz
            </Button>
          </form>
        ) : null;
      })()}

      {pendingCount > 0 && (
        <Link
          href={`/g/${groupId}/istekler`}
          className="mb-3 flex min-h-12 items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2.5 transition hover:border-amber-400/70"
        >
          <Icon name="inbox" className="shrink-0 text-[22px] text-amber-300" />
          <span className="min-w-0 flex-1 text-sm font-semibold">Bekleyen istekler</span>
          <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-pitch-950">{pendingCount}</span>
          <Icon name="chevron_right" className="shrink-0 text-[18px] text-on-surface-variant" />
        </Link>
      )}

      {canCreate && (
        <LinkButton href={`/mac-ayarla?grup=${groupId}`} className="mb-2 w-full">
          <Icon name="sports_soccer" className="text-[20px]" />
          Maç ayarla
        </LinkButton>
      )}

      {/* Kısayollar: sohbet, teklifler, kadro (üye işlemleri başlıktaki düğmeden) */}
      <div className="mb-2 grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
        {me && (
          <Tile href={`/g/${groupId}/sohbet`} icon="forum" label={isTeam ? "Takım sohbeti" : "Grup sohbeti"} badge={unreadHere > 0 ? `${unreadHere > 99 ? "99+" : unreadHere} yeni` : undefined} />
        )}
        {isTeam && me && <Tile href={`/g/${groupId}/teklifler`} icon="handshake" label="Maç teklifleri" badge={pendingOffers > 0 ? `${pendingOffers} yeni` : undefined} warn />}
        {me && <Tile href={`/g/${groupId}/kadro`} icon="style" label={isTeam ? "Kadro" : "Üye kartları"} />}
        {!isTeam && me && <Tile href={`/g/${groupId}/istatistik`} icon="query_stats" label="İstatistikler" />}
      </div>

      <Proposals
        groupId={groupId}
        canCreate={canCreate}
        isMember={!!me && !group.archived_at}
        proposals={proposals}
        userId={user.id}
        openForm={!!oner}
        sent={oneri === "gonderildi"}
      />

      {!me && isTeam && !joinOpen && (
        <p className="mt-3 text-center text-xs text-on-surface-variant">
          Bu takımın oyuncusu değilsin. Katılmak için kaptandan davet linki iste.
        </p>
      )}
      {me && !canCreate && (
        <p className="mt-2 text-center text-xs text-on-surface-variant">
          Maçları ve maç çağrılarını {labels.captain.toLocaleLowerCase("tr")}, yetkililer ve organizatörler açar.
        </p>
      )}

      {staff.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {staff.map((p) => {
            const badge = (
              <Badge key={p.id} tone={p.role === "captain" ? "warn" : "default"}>
                {p.role === "captain" && <Icon name={isTeam ? "military_tech" : "star"} fill className="text-[14px]" />}
                {labels[p.role as Role]}: {p.display_name}
              </Badge>
            );
            // Takım dışındakine vitrin: profili Keşfet'e açık yetkilinin rozeti genel profiline gider, değilse bağlantısız
            if (me) return <Link key={p.id} href={`/g/${groupId}/p/${p.id}`}>{badge}</Link>;
            return p.discoverable ? <Link key={p.id} href={`/oyuncu/${p.user_id}`}>{badge}</Link> : badge;
          })}
        </div>
      )}

      {active.length > 0 && (
        <>
          <SectionTitle>Aktif maçlar</SectionTitle>
          <ul className="space-y-2">
            {active.map((m) => (
              <li key={m.id}>
                <Link href={`/g/${groupId}/m/${m.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-surface-container p-3 transition hover:border-primary/50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-surface-highest text-on-surface-variant">
                    <Icon name="sports_soccer" className="text-[22px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">
                      {m.kind === "external" ? (opponentLabel(m.opponent_name, pendingRivals.get(m.id)) ?? "Rakip belli değil") : m.time_tbd ? matchWhen(m.played_at, true) : formatDate(m.played_at)}
                    </div>
                    <div className="truncate text-xs text-on-surface-variant">
                      {m.kind === "external" && `${m.time_tbd ? matchWhen(m.played_at, true) : formatDate(m.played_at)} · `}
                      {m.venue ?? "Saha belirtilmedi"} ·{" "}
                      {m.capacity ? `${m.roster_count}/${m.capacity} kadro` : `${m.match_players[0]?.count ?? 0} oyuncu`}
                      {m.fee_per_person ? ` · ${m.fee_per_person} TL` : ""}
                    </div>
                  </div>
                  <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {!me ? (
        // Takım dışındakine vitrin: sadece oyuncu adları, alfabetik (sıralama/puan kimin iyi olduğunu ele verir);
        // profili Keşfet'e açık olanın satırı genel profiline gider
        <>
          <SectionTitle>Oyuncular · {members.length}</SectionTitle>
          <Card className="p-0">
            <ScrollList className="divide-y divide-line">
              {[...members]
                .sort((a, b) => a.display_name.localeCompare(b.display_name, "tr"))
                .map((p) => {
                  const inner = (
                    <>
                      <Avatar name={p.display_name} photoUrl={p.photo_url} className="h-9 w-9 bg-surface-highest text-xs" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{p.display_name}</div>
                        {p.position && <div className="text-xs text-on-surface-variant">{POSITION_LABEL[p.position]}</div>}
                      </div>
                    </>
                  );
                  return (
                    <li key={p.id}>
                      {p.discoverable ? (
                        <Link href={`/oyuncu/${p.user_id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-high">
                          {inner}
                          <Icon name="chevron_right" className="text-[18px] text-on-surface-variant" />
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 px-4 py-3">{inner}</div>
                      )}
                    </li>
                  );
                })}
            </ScrollList>
          </Card>
        </>
      ) : (
      <RosterTabs
        initial={sekme === "misafir" ? "misafir" : "kadro"}
        members={members.length}
        guests={guests.length}
        memberLabel={isTeam ? "Kadro" : "Üyeler"}
        memberHead={
          <SectionTitle
            action={
              !isTeam && ranked.length > 5 ? (
                <Link href={`/g/${groupId}/kadro`} className="flex items-center text-sm font-semibold text-primary">
                  Tümü
                  <Icon name="chevron_right" className="text-[18px]" />
                </Link>
              ) : undefined
            }
          >
            {isTeam ? "Kadro sıralaması" : "Topluluk sıralaması"}
          </SectionTitle>
        }
        guestHead={<SectionTitle>Misafir oyuncular</SectionTitle>}
        memberPanel={rankList(ranked)}
        guestPanel={rankList(guestRanked)}
      />
      )}

      {me && leaders.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {leaders.map((l) => {
            const box = "rounded-xl bg-surface-container p-3 text-center shadow-sm";
            const inner = (
              <>
                <Icon name={l.icon} fill className="text-[22px] text-gold-1" />
                <div className="mt-1 truncate text-sm font-semibold">{l.x!.p.display_name}</div>
                <div className="text-xs text-on-surface-variant">
                  {l.label} · {l.x!.v}
                </div>
              </>
            );
            // Grupta üyeler kutudan ilgili sıralamaya gider
            return !isTeam && me ? (
              <Link key={l.label} href={`/g/${groupId}/istatistik?sekme=siralama&sirala=${l.sort}`} className={cx(box, "transition hover:bg-surface-high")}>
                {inner}
              </Link>
            ) : (
              <div key={l.label} className={box}>
                {inner}
              </div>
            );
          })}
        </div>
      )}

      {recent.length > 0 && (
        <>
          <SectionTitle
            action={
              hasMoreClosed && (
                <Link href={`/g/${groupId}/maclar`} className="shrink-0 text-sm font-semibold text-primary hover:underline">
                  Tüm maçlar
                </Link>
              )
            }
          >
            Son maçlar
          </SectionTitle>
          <ScrollList className="space-y-2">{recent.map((m) => <ClosedMatchRow key={m.id} groupId={groupId} m={m} link={!!me} />)}</ScrollList>
        </>
      )}

      {inviteCode && (
        <>
          <SectionTitle>{isTeam ? "Takıma oyuncu davet et" : "Arkadaşlarını davet et"}</SectionTitle>
          <Card className="space-y-2">
            <InviteLink code={inviteCode} groupName={group.name} isTeam={isTeam} />
            {canManage && (
              <form action={regenerateInvite} className="text-right">
                <input type="hidden" name="groupId" value={groupId} />
                <button className="text-xs text-on-surface-variant hover:text-on-surface" title="Eski kod ve link çalışmaz olur">
                  Yeni kod oluştur
                </button>
              </form>
            )}
          </Card>
        </>
      )}

      {/* Takım dışındaki engelleyebilir ve şikayet edebilir (eskiden istatistik sayfasındaydı; o sayfa artık üyelere) */}
      {isTeam && !me && (
        <div className="mt-6 flex items-center justify-center gap-5">
          <form action={blockTeam}>
            <input type="hidden" name="groupId" value={groupId} />
            <button className="text-xs text-muted underline">Bu takımı engelle</button>
          </form>
          <ReportButton type="group" target={groupId}>
            Şikayet et
          </ReportButton>
        </div>
      )}
    </main>
  );
}

/** Grup sayfası kısayol kutucuğu: ikon, ad, varsa "n yeni" rozeti */
function Tile({ href, icon, label, badge, warn }: { href: string; icon: string; label: string; badge?: string; warn?: boolean }) {
  return (
    <Link href={href} className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface-container px-3 py-2.5 transition hover:border-primary/50">
      <Icon name={icon} className="shrink-0 text-[20px] text-primary" />
      <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">{label}</span>
      {badge && <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", warn ? "bg-amber-400 text-pitch-950" : "bg-primary text-on-primary")}>{badge}</span>}
    </Link>
  );
}
