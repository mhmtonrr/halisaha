"use client";
import { Icon } from "@/components/Icon";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { notifyChatMessage } from "@/lib/actions";
import { Avatar } from "@/components/Avatar";
import { BackLink } from "@/components/NavHistory";
import { TeamBadge } from "@/components/TeamBadge";
import { cx } from "@/components/ui";
import { useStickToBottom } from "@/components/useStickToBottom";
import { Composer } from "@/components/chat/Composer";
import { isContinued, time } from "@/components/chat/format";
import { DaySeparator, LoadOlder, TextBubble } from "@/components/chat/Messages";
import { ReportDialog } from "@/components/ReportDialog";

export interface ChatMessage {
  id: number;
  author_id: string | null;
  kind: "text" | "system";
  body: string;
  match_id: string | null;
  deleted_at: string | null;
  /** Yönetim kaldırdı (şikayet sonucu, 0084) */
  removed_by_admin?: boolean;
  created_at: string;
  /** Gönderiliyor (iyimser) */
  pending?: boolean;
  failed?: boolean;
}

export interface ChatMember {
  id: string;
  name: string;
  photoUrl?: string | null;
  role: string;
  guest: boolean;
}

const ROLE_TAG: Record<string, Record<string, string>> = {
  team: { captain: "Kaptan", admin: "Yetkili" },
  community: { captain: "Kurucu", admin: "Yetkili" },
};

export function ChatRoom({
  groupId,
  groupName,
  groupColor,
  groupLogo,
  kind,
  meId,
  canModerate,
  members: initialMembers,
  initial,
  hasMore: initialHasMore,
  clearedId = 0,
}: {
  groupId: string;
  groupName: string;
  groupColor: string | null;
  groupLogo: string | null;
  kind: "team" | "community";
  meId: string;
  canModerate: boolean;
  members: ChatMember[];
  initial: ChatMessage[];
  hasMore: boolean;
  /** Sohbeti sildiğim andaki son mesaj: bu ve öncesi bana gösterilmez */
  clearedId?: number;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [members, setMembers] = useState(() => new Map(initialMembers.map((m) => [m.id, m])));
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const stickToBottom = useStickToBottom();
  const tempId = useRef(-1);

  const upsert = useCallback((msg: ChatMessage) => {
    if (msg.id > 0 && msg.id <= clearedId) return;
    setMessages((prev) => {
      const i = prev.findIndex((m) => m.id === msg.id);
      if (i >= 0) {
        const next = [...prev];
        next[i] = msg;
        return next;
      }
      return [...prev, msg].sort((a, b) => (a.id < 0 ? 1 : b.id < 0 ? -1 : a.id - b.id));
    });
  }, [clearedId]);

  // Okundu işareti (gelen mesajlarda, sayfa görünürken)
  const markRead = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRead = useCallback(() => {
    if (markRead.current) clearTimeout(markRead.current);
    markRead.current = setTimeout(() => {
      if (document.visibilityState === "visible") supabase.rpc("mark_chat_read", { p_group_id: groupId });
    }, 800);
  }, [supabase, groupId]);

  // Kaçırılan mesajları yakala: (yeniden) bağlanınca ve sekme öne gelince
  const lastId = useRef(0);
  useEffect(() => {
    lastId.current = messages.reduce((a, m) => (m.id > a ? m.id : a), clearedId);
  }, [messages, clearedId]);
  const catchUp = useCallback(async () => {
    const { data } = await supabase
      .from("group_messages")
      .select("id, author_id, kind, body, match_id, deleted_at, removed_by_admin, created_at")
      .eq("group_id", groupId)
      .gt("id", lastId.current)
      .order("id")
      .limit(100);
    for (const m of (data ?? []) as ChatMessage[]) upsert(m);
    if (data?.length) scheduleRead();
  }, [supabase, groupId, upsert, scheduleRead]);

  // Gerçek zamanlı abonelik
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    (async () => {
      // Kanal kurulmadan önce oturum anahtarını ver; yoksa RLS mesajları bize göndermez
      const { data } = await supabase.auth.getSession();
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase
        .channel(`chat:${groupId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` },
          async (payload) => {
            const msg = payload.new as ChatMessage;
            upsert(msg);
            if (msg.author_id !== meId) scheduleRead();
            // Sonradan katılan biri yazdıysa adını getir
            if (msg.author_id && !members.has(msg.author_id)) {
              const { data } = await supabase.from("group_players").select("id, display_name, photo_url, role, user_id").eq("id", msg.author_id).maybeSingle();
              if (data) setMembers((m) => new Map(m).set(data.id, { id: data.id, name: data.display_name, photoUrl: data.photo_url, role: data.role, guest: !data.user_id }));
            }
          },
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` },
          (payload) => upsert(payload.new as ChatMessage),
        )
        .subscribe((status) => {
          setLive(status === "SUBSCRIBED");
          if (status === "SUBSCRIBED") catchUp();
        });
    })();

    const onVisible = () => {
      if (document.visibilityState === "visible") catchUp();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
    // members kasıtlı olarak bağımlılık değil: her yeni üyede yeniden abone olmayalım
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, groupId, meId, upsert, scheduleRead, catchUp]);

  async function loadOlder() {
    const oldest = messages.find((m) => m.id > 0);
    if (!oldest) return;
    setLoadingOlder(true);
    const before = document.body.scrollHeight;
    const { data } = await supabase
      .from("group_messages")
      .select("id, author_id, kind, body, match_id, deleted_at, removed_by_admin, created_at")
      .eq("group_id", groupId)
      .lt("id", oldest.id)
      .gt("id", clearedId)
      .order("id", { ascending: false })
      .limit(50);
    setLoadingOlder(false);
    if (!data) return;
    setHasMore(data.length === 50);
    stickToBottom.current = false;
    setMessages((prev) => [...(data as ChatMessage[]).reverse(), ...prev]);
    // Kaydırma konumunu koru
    requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight - before + window.scrollY));
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    setError("");
    setText("");
    stickToBottom.current = true;
    const temp: ChatMessage = {
      id: tempId.current--,
      author_id: meId,
      kind: "text",
      body,
      match_id: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setMessages((prev) => [...prev, temp]);
    const { data, error } = await supabase
      .from("group_messages")
      .insert({ group_id: groupId, author_id: meId, body })
      .select("id, author_id, kind, body, match_id, deleted_at, removed_by_admin, created_at")
      .single();
    if (error || !data) {
      setMessages((prev) => prev.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)));
      setError(error?.message.includes("hızlı") ? "Çok hızlı mesaj gönderiyorsun, biraz bekle." : "Mesaj gönderilemedi.");
      return;
    }
    // Diğer üyelere bildirim (mesaj doğrudan veritabanına yazıldığı için sunucuya haber veririz; hata sohbeti etkilemez)
    void notifyChatMessage(groupId, data.id).catch(() => {});
    // Gerçek zamanlı kopya önce geldiyse geçiciyi at, gelmediyse yerine koy
    setMessages((prev) => {
      const withoutTemp = prev.filter((m) => m.id !== temp.id);
      return withoutTemp.some((m) => m.id === data.id) ? withoutTemp : [...withoutTemp, data as ChatMessage];
    });
  }

  async function remove(id: number) {
    setSelected(null);
    const { error } = await supabase.rpc("delete_message", { p_message_id: id });
    if (error) setError("Mesaj silinemedi.");
    else upsert({ ...messages.find((m) => m.id === id)!, deleted_at: new Date().toISOString(), body: "—" });
  }

  const roleTag = ROLE_TAG[kind];

  return (
    <main className="-mb-28 pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 -mx-4 mb-2 flex items-center gap-3 border-b border-line bg-pitch-950/95 px-4 py-3 backdrop-blur">
        <BackLink fallback={`/g/${groupId}`} className="-ml-2 rounded-lg p-2 text-muted hover:bg-pitch-800">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
        </BackLink>
        <TeamBadge id={groupId} name={groupName} color={groupColor} logo={groupLogo} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{groupName}</div>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <span className={cx("h-1.5 w-1.5 rounded-full", live ? "bg-accent" : "bg-muted/50")} />
            {[...members.values()].filter((m) => !m.guest).length} üye · {live ? "canlı" : "bağlanıyor…"}
          </div>
        </div>
      </header>

      {hasMore && <LoadOlder loading={loadingOlder} onClick={loadOlder} />}

      {messages.length === 0 && (
        <div className="py-16 text-center text-muted">
          <Icon name="forum" className="text-[40px] text-primary" />
          <p className="mt-2">Henüz mesaj yok. İlk mesajı sen yaz!</p>
        </div>
      )}

      <ol className="space-y-0.5">
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const mine = m.author_id === meId;
          const author = m.author_id ? members.get(m.author_id) : null;
          const continued = isContinued(prev, m);

          return (
            <li key={m.id}>
              <DaySeparator prev={prev?.created_at} at={m.created_at} />
              {m.kind === "system" ? (
                <Link
                  href={m.match_id ? `/g/${groupId}/m/${m.match_id}` : `/g/${groupId}`}
                  className="mx-auto my-2 block max-w-[90%] rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-center text-sm transition hover:border-accent"
                >
                  {m.body}
                  <span className="ml-2 text-[10px] text-muted">{time(m.created_at)} ›</span>
                </Link>
              ) : (
                <TextBubble
                  message={m}
                  mine={mine}
                  continued={continued}
                  selected={selected === m.id}
                  onToggle={() => setSelected(selected === m.id ? null : m.id)}
                  onDelete={mine || canModerate ? () => remove(m.id) : undefined}
                  onReport={mine ? undefined : () => setReporting(m.id)}
                  avatar={
                    !mine && (
                      <Avatar
                        name={author?.name ?? "?"}
                        photoUrl={author?.photoUrl}
                        className={cx("h-7 w-7 bg-pitch-700 text-[10px]", continued && "invisible")}
                      />
                    )
                  }
                  author={
                    !mine &&
                    !continued && (
                      <div className="mb-0.5 ml-1 text-[11px] text-muted">
                        {author?.name ?? "Eski üye"}
                        {author && roleTag[author.role] && <span className="ml-1 text-amber-300">· {roleTag[author.role]}</span>}
                      </div>
                    )
                  }
                />
              )}
            </li>
          );
        })}
      </ol>

      <Composer value={text} onChange={setText} onSend={send} error={error} />
      <ReportDialog type="group_message" target={String(reporting ?? "")} open={reporting !== null} onClose={() => setReporting(null)} />
    </main>
  );
}
