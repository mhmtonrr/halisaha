import { LiveRefresh } from "@/components/LiveRefresh";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { MembersOnly } from "@/components/MembersOnly";
import { getGroupSummaries, isGuestLike, isSquadMember } from "@/lib/data";
import { isCalibrating } from "@/lib/rating";
import { Header } from "@/components/ui";
import { SquadGrid } from "./SquadGrid";
import { RosterTabs } from "@/components/RosterTabs";

export default async function SquadPage({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ sekme?: string }>;
}) {
  const { groupId } = await params;
  const { sekme } = await searchParams;
  const { supabase } = await requireUser();
  const [{ data: group }, { data: isMember }] = await Promise.all([
    supabase.from("groups").select("id, name, kind").eq("id", groupId).maybeSingle(),
    supabase.rpc("is_group_member", { p_group_id: groupId }),
  ]);
  if (!group) notFound();
  const isTeam = group.kind === "team";
  // Kartlar (puan, mevki, yetenek) sadece üyelere: rakip takım gözlemesin
  if (!isMember) return <MembersOnly groupId={groupId} isTeam={isTeam} title={isTeam ? "Kadro" : "Üye kartları"} />;

  const all = await getGroupSummaries(supabase, groupId);
  // Asıl kadro ile misafirler ayrı sekmelerde; ikisi de gelir, sekme istemcide değişir
  const toCard = (p: (typeof all)[number]) => ({
    id: p.id,
    name: p.display_name,
    cardName: p.card_name,
    photoUrl: p.photo_url,
    overall: p.overall,
    position: p.position,
    secondary: p.secondary_positions,
    shirt: p.shirt_number,
    calibrating: isCalibrating(p.matches_played),
    hasMatches: p.matches_played > 0,
    guest: isGuestLike(p),
    loan: p.is_loan,
    form: p.form,
    goals: p.totals.goals,
    assists: p.totals.assists,
    mvps: p.totals.mvps,
    played: p.totals.played,
    skills: p.skills,
    city: p.city,
    district: p.district,
  });
  const members = all.filter(isSquadMember).map(toCard);
  const guests = all.filter(isGuestLike).map(toCard);

  return (
    <main>
      <LiveRefresh
        watches={[
          { table: "group_players", filter: `group_id=eq.${groupId}` },
          { table: "matches", filter: `group_id=eq.${groupId}` },
        ]}
      />
      <Header title={isTeam ? "Kadro" : "Üye kartları"} back={`/g/${groupId}`} />
      <RosterTabs
        initial={sekme === "misafir" ? "misafir" : "kadro"}
        members={members.length}
        guests={guests.length}
        memberLabel={isTeam ? "Kadro" : "Üyeler"}
        memberPanel={<SquadGrid key="kadro" groupId={groupId} players={members} />}
        guestPanel={<SquadGrid key="misafir" groupId={groupId} players={guests} />}
      />
    </main>
  );
}
