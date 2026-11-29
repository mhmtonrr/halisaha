import { notFound } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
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

  const { data: group } = await supabase
    .from("groups")
    .select("id, name, kind, city, district, color, logo, archived_at")
    .eq("id", groupId)
    .maybeSingle();
  if (!group) notFound();
  // Grup istatistikleri ayrı bir ekran: rakip karnesi yok, oyuncular öne çıkar
  if (group.kind !== "team") return <GroupStats supabase={supabase} groupId={groupId} userId={user.id} {...await searchParams} />;
  return <TeamStats supabase={supabase} team={group} userId={user.id} {...await searchParams} />;
}
