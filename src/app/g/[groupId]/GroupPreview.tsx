import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { byRanking, getGroupSummaries, isSquadMember, POSITION_LABEL } from "@/lib/data";
import { formatRegion } from "@/lib/regions";
import { isCalibrating } from "@/lib/rating";
import { TeamBadge } from "@/components/TeamBadge";
import { Badge, Card, ErrorNote, Header, SectionTitle, cx } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { OvrBadge } from "@/components/PlayerCard";
import { JoinRequest } from "@/components/JoinRequest";
import { ScrollList } from "@/components/ScrollList";
import { ClosedMatchRow } from "@/components/group/ClosedMatchRow";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ReportButton } from "@/components/ReportDialog";

type PreviewGroup = { id: string; name: string; color: string | null; logo: string | null; city: string | null; district: string | null; description: string | null };

/**
 * Keşfet'te görünen topluluğu üye olmayan biri açınca: grup RLS'te ona kapalı olduğundan
 * servis anahtarıyla okunur. Sadece Keşfet'e açık (discoverable), arşivlenmemiş, engellenmemiş topluluk döner.
 */
export async function loadGroupPreview(supabase: SupabaseClient, groupId: string): Promise<PreviewGroup | null> {
  const admin = createAdminClient();
  const [{ data }, { data: block }] = await Promise.all([
    admin
      .from("groups")
      .select("id, name, color, logo, city, district, description")
      .eq("id", groupId)
      .eq("kind", "community")
      .eq("discoverable", true)
      .eq("is_temporary", false)
      .is("archived_at", null)
      .maybeSingle(),
    supabase.from("user_blocks").select("blocked_group_id").eq("blocked_group_id", groupId).maybeSingle(),
  ]);
  return data && !block ? (data as PreviewGroup) : null;
}

/** Üye olmayana topluluk önizlemesi: üyeler ve son maçlar; maç detayına gidilmez, profili Keşfet'e açık üyenin genel profiline gidilir */
export async function GroupPreview({
  supabase,
  userId,
  group,
  istek,
  error,
}: {
  supabase: SupabaseClient;
  userId: string;
  group: PreviewGroup;
  istek?: string;
  error?: string;
}) {
  const admin = createAdminClient();
  const [players, { data: matches }, { data: acceptsJoin }, { data: myJoin }] = await Promise.all([
    getGroupSummaries(admin, group.id),
    admin
      .from("matches")
      .select("id, played_at, venue, score_a, score_b, kind, opponent_name")
      .eq("group_id", group.id)
      .eq("status", "closed")
      .order("played_at", { ascending: false })
      .limit(20),
    supabase.rpc("accepts_join_requests", { p_group: group.id }),
    supabase.from("group_join_requests").select("id").eq("group_id", group.id).eq("user_id", userId).eq("status", "pending").maybeSingle(),
  ]);
  // Misafirler önizlemede listelenmez; sadece hesabı olan üyeler
  const ranked = players.filter(isSquadMember).sort(byRanking);
  const joinOpen = !!acceptsJoin || !!myJoin;

  return (
    <main>
      <Header title="" back="/kesfet?sekme=grup" />
      <section className="-mt-2 mb-4 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-primary/10 via-surface-container to-surface-container p-4 shadow-md">
        <div className="flex items-center gap-4">
          <TeamBadge id={group.id} name={group.name} color={group.color} logo={group.logo} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="t-label-caps flex items-center gap-1 uppercase text-primary">
              <Icon name="groups" fill className="text-[14px]" />
              Topluluk
            </div>
            <h1 className="line-clamp-2 break-words font-display text-2xl font-bold leading-7">{group.name}</h1>
            <div className="flex items-start gap-1 text-xs text-on-surface-variant">
              {group.city && <Icon name="location_on" className="text-[14px]" />}
              <span>
                {group.city && `${formatRegion(group.city, group.district)} · `}
                {ranked.length} üye
              </span>
            </div>
          </div>
        </div>
        {group.description && <p className="mt-3 text-sm text-on-surface-variant">{group.description}</p>}
      </section>

      <ErrorNote message={error} />
      {istek === "gonderildi" && (
        <p className="mb-2 rounded-xl bg-accent/10 p-3 text-center text-sm text-accent">İsteğin gönderildi. Yönetici karar verince haber gelir.</p>
      )}
      {joinOpen ? (
        <div className="mb-2">
          <JoinRequest groupId={group.id} back={`/g/${group.id}`} pending={!!myJoin} isTeam={false} />
        </div>
      ) : (
        <p className="mb-2 text-center text-xs text-on-surface-variant">Grup şu an katılma isteği almıyor. Katılmak için yöneticiden davet linki iste.</p>
      )}

      <SectionTitle>Üyeler</SectionTitle>
      <Card className="p-0">
        <ScrollList as="ol" className="divide-y divide-line">
          {ranked.map((p, i) => {
            const row = (
              <>
              <span className={cx("w-5 text-right font-display text-sm font-bold tabular-nums", i < 3 ? "text-gold-1" : "text-on-surface-variant")}>{i + 1}</span>
              <OvrBadge overall={p.overall} className={p.matches_played === 0 ? "opacity-50" : ""} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.display_name}</div>
                <div className="text-xs text-on-surface-variant">
                  {p.position ? POSITION_LABEL[p.position] + " · " : ""}
                  {p.totals.played} maç · {p.totals.goals} gol · {p.totals.assists} asist
                </div>
              </div>
              {isCalibrating(p.matches_played) && <Badge>kalibrasyonda</Badge>}
              </>
            );
            // Profili Keşfet'e açık olanın satırı genel profiline gider
            return (
              <li key={p.id}>
                {p.discoverable ? (
                  <Link href={`/oyuncu/${p.user_id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-high">
                    {row}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3">{row}</div>
                )}
              </li>
            );
          })}
        </ScrollList>
      </Card>

      {(matches ?? []).length > 0 && (
        <>
          <SectionTitle>Son maçlar</SectionTitle>
          <ScrollList className="space-y-2">{(matches ?? []).map((m) => <ClosedMatchRow key={m.id} groupId={group.id} m={m} link={false} />)}</ScrollList>
        </>
      )}

      <div className="mt-6 text-center">
        <ReportButton type="group" target={group.id}>
          Bu grubu şikayet et
        </ReportButton>
      </div>
    </main>
  );
}
