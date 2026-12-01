import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { MembersOnly } from "@/components/MembersOnly";
import { GroupStats } from "@/components/group/GroupStats";
import { TeamStats } from "@/components/team/TeamStats";

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ sekme?: string; donem?: string; sirala?: string }>;
}) {
  const { groupId } = await params;
  const { supabase, user } = await requireUser();

  const [{ data: group }, { data: isMember }] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name, kind, city, district, color, logo, archived_at")
      .eq("id", groupId)
      .maybeSingle(),
    supabase.rpc("is_group_member", { p_group_id: groupId }),
  ]);
  if (!group) notFound();
  // İstatistikler sadece üyelere (2026-12-02): rakip takım oyuncuları ve dizilişi gözlemesin; G/B/M takım sayfasında
  if (!isMember) return <MembersOnly groupId={groupId} isTeam={group.kind === "team"} title="İstatistikler" />;
  // Grup istatistikleri ayrı bir ekran: rakip karnesi yok, oyuncular öne çıkar
  if (group.kind !== "team") return <GroupStats supabase={supabase} groupId={groupId} userId={user.id} {...await searchParams} />;
  return <TeamStats supabase={supabase} team={group} userId={user.id} {...await searchParams} />;
}
