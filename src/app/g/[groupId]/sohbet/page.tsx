import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { ChatRoom, type ChatMember, type ChatMessage } from "./ChatRoom";

const PAGE_SIZE = 50;

export default async function ChatPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { supabase, user } = await requireUser();

  const [{ data: group }, { data: members }] = await Promise.all([
    supabase.from("groups").select("id, name, color, logo, kind").eq("id", groupId).maybeSingle(),
    supabase.from("group_players").select("id, display_name, photo_url, role, user_id, is_loan").eq("group_id", groupId),
  ]);
  if (!group) notFound();
  // Ödünç oyuncu takım sohbetine giremez
  const me = (members ?? []).find((m) => m.user_id === user.id && !m.is_loan);
  // Sohbet sadece üyelere
  if (!me) redirect(`/g/${groupId}`);

  // Sohbeti sildiysem eski mesajlar bana gösterilmez
  const { data: read } = await supabase.from("chat_reads").select("cleared_id").eq("player_id", me.id).maybeSingle();
  const clearedId = Number(read?.cleared_id ?? 0);
  const { data: messages } = await supabase
    .from("group_messages")
    .select("id, author_id, kind, body, match_id, deleted_at, removed_by_admin, created_at")
    .eq("group_id", groupId)
    .gt("id", clearedId)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);

  await supabase.rpc("mark_chat_read", { p_group_id: groupId });

  return (
    <ChatRoom
      groupId={groupId}
      groupName={group.name}
      groupColor={group.color}
      groupLogo={group.logo}
      kind={group.kind as "team" | "community"}
      meId={me.id}
      canModerate={me.role === "captain" || me.role === "admin"}
      members={(members ?? []).map((m): ChatMember => ({ id: m.id, name: m.display_name, photoUrl: m.photo_url, role: m.role, guest: !m.user_id }))}
      initial={((messages ?? []) as ChatMessage[]).reverse()}
      hasMore={(messages?.length ?? 0) === PAGE_SIZE}
      clearedId={clearedId}
    />
  );
}
