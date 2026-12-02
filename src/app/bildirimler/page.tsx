import { Icon } from "@/components/Icon";
import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Avatar } from "@/components/Avatar";
import { TeamBadge } from "@/components/TeamBadge";
import { Card, Header, cx } from "@/components/ui";
import type { NotificationType } from "@/lib/notify-rules";
import { groupNotifications, type NotificationGroup, type NotificationRow } from "@/lib/notification-groups";
import { ConfirmButton } from "@/components/settings/Interactive";
import { dismissNotifications, dismissNotificationSource } from "@/lib/actions";
import { MarkRead } from "./MarkRead";
import { DismissLink } from "./DismissLink";
import { SwipeRow } from "@/components/SwipeRow";

const ICON: Record<NotificationType, string> = { vote: "how_to_vote", poll: "campaign", match: "sports_soccer", offer: "handshake", listing: "person_search", chat: "forum", dm: "mail", invite: "shield", friend: "waving_hand", announcement: "campaign", report: "flag" };

/** Kartta açık duran satır sayısı; kalanı "daha" altında */
const VISIBLE = 2;

function timeAgo(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "şimdi";
  if (min < 60) return `${min} dk önce`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} sa önce`;
  const d = Math.floor(h / 24);
  return d < 7 ? `${d} gün önce` : new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" });
}

/** Başlığın başındaki emoji push içindir; kutuda ikon var */
const clean = (title: string) => title.replace(/^[^\p{L}\p{N}]+/u, "");

function rowTitle({ item, ids }: NotificationRow) {
  // Sohbet bildiriminin başlığı grup/kişi adı: kart başlığında zaten yazıyor
  if (item.type === "chat" || (item.type === "dm" && !item.title.endsWith("mesaj isteği gönderdi"))) {
    return ids.length > 1 ? "Yeni mesajlar" : "Yeni mesaj";
  }
  return item.type === "dm" ? "Mesaj isteği" : clean(item.title);
}

function Row({ row, place }: { row: NotificationRow; place: string }) {
  const n = row.item;
  // Takım/grup adı kart başlığında: gövdenin başında tekrarlanmasın
  const body = n.body?.startsWith(`${place} · `) ? n.body.slice(place.length + 3) : n.body;
  return (
    <SwipeRow mode="dismiss" onDelete={dismissNotifications.bind(null, row.ids)}>
      <div className={cx("flex items-start", row.unread && "bg-accent/5")}>
        <DismissLink href={n.url} ids={row.ids} className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 pr-1 transition hover:bg-surface-high">
          <Icon name={ICON[n.type as NotificationType] ?? "notifications"} fill className={cx("mt-0.5 text-[20px]", row.unread ? "text-primary" : "text-muted")} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cx("line-clamp-2 min-w-0 text-sm", row.unread ? "font-bold" : "font-medium")}>{rowTitle(row)}</span>
              <span className="shrink-0 text-[11px] text-muted">{timeAgo(n.created_at)}</span>
            </div>
            {body && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{body}</p>}
          </div>
          {row.unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-label="okunmamış" />}
        </DismissLink>
        <form action={dismissNotifications.bind(null, row.ids)}>
          <button type="submit" aria-label="Bildirimi sil" className="flex h-11 w-11 items-center justify-center text-muted transition hover:text-on-surface">
            <Icon name="close" className="text-[18px]" />
          </button>
        </form>
      </div>
    </SwipeRow>
  );
}

interface Place {
  name: string;
  hint?: string;
  href?: string;
  mark: React.ReactNode;
}

function IconMark({ name }: { name: string }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
      <Icon name={name} fill className="text-[18px]" />
    </span>
  );
}

function GroupCard({ group, place }: { group: NotificationGroup; place: Place }) {
  const head = group.rows.slice(0, VISIBLE);
  const rest = group.rows.slice(VISIBLE);
  const restUnread = rest.filter((r) => r.unread).length;
  const title = (
    <>
      {place.mark}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-sm font-bold">{place.name}</span>
        {place.hint && <span className="block text-[11px] text-muted">{place.hint}</span>}
      </span>
    </>
  );
  return (
    <Card className={cx("overflow-hidden p-0", group.unread > 0 && "border-accent/40")}>
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        {place.href ? (
          <Link href={place.href} className="flex min-w-0 flex-1 items-center gap-3">
            {title}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{title}</div>
        )}
        {group.unread > 0 && <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-black">{group.unread} yeni</span>}
        <form action={dismissNotificationSource.bind(null, group.key)} className="-mr-3 shrink-0">
          <ConfirmButton message={`“${place.name}” bildirimlerinin hepsi silinsin mi?`} className="flex h-11 w-11 items-center justify-center text-muted transition hover:text-red-300">
            <Icon name="delete" className="text-[20px]" />
            <span className="sr-only">{place.name} bildirimlerini sil</span>
          </ConfirmButton>
        </form>
      </div>
      <div className="divide-y divide-line">
        {head.map((row) => (
          <Row key={row.item.id} row={row} place={place.name} />
        ))}
      </div>
      {rest.length > 0 && (
        <details className="group border-t border-line">
          <summary className="flex cursor-pointer list-none items-center justify-center gap-1 py-2.5 text-[13px] font-semibold text-accent [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              {rest.length} bildirim daha{restUnread > 0 && ` (${restUnread} yeni)`}
            </span>
            <span className="hidden group-open:inline">Daha az göster</span>
          </summary>
          <div className="divide-y divide-line border-t border-line">
            {rest.map((row) => (
              <Row key={row.item.id} row={row} place={place.name} />
            ))}
          </div>
        </details>
      )}
    </Card>
  );
}

/** Bildirim kutusu: son 100 bildirim, geldiği yere (takım/grup, kişi) göre toplu (push izni olmasa da buradan görünür) */
export default async function NotificationsPage() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, url, created_at, read_at, group_id, group_name")
    .is("dismissed_at", null)
    .order("created_at", { ascending: false })
    .limit(100);
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;
  const groups = groupNotifications(items);

  const groupIds = groups.flatMap((g) => (g.source.kind === "group" ? [g.source.id] : []));
  const threadIds = groups.flatMap((g) => (g.source.kind === "dm" ? [g.source.id] : []));
  const [{ data: teams }, { data: threads }] = await Promise.all([
    groupIds.length
      ? supabase.from("groups").select("id, name, kind, color, logo").in("id", groupIds)
      : { data: [] as { id: string; name: string; kind: string; color: string | null; logo: string | null }[] },
    threadIds.length
      ? supabase.from("dm_threads").select("id, user_a, user_b").in("id", threadIds)
      : { data: [] as { id: string; user_a: string; user_b: string }[] },
  ]);
  const otherOf = new Map((threads ?? []).map((t) => [t.id, t.user_a === user.id ? t.user_b : t.user_a]));
  const { data: people } = otherOf.size
    ? await supabase.from("profiles").select("id, display_name, photo_url").in("id", [...otherOf.values()])
    : { data: [] as { id: string; display_name: string; photo_url: string | null }[] };
  const teamOf = new Map((teams ?? []).map((t) => [t.id, t]));
  const personOf = new Map((people ?? []).map((p) => [p.id, p]));

  function placeOf({ source, rows }: NotificationGroup): Place {
    if (source.kind === "group") {
      const t = teamOf.get(source.id);
      // Görme yetkisi kalmamış (ayrılınan özel grup) veya silinmiş
      if (!t) return { name: rows.find((r) => r.item.group_name)?.item.group_name ?? "Takım / grup", mark: <IconMark name="shield" /> };
      return {
        name: t.name,
        hint: t.kind === "team" ? "Takım" : "Grup",
        href: `/g/${t.id}`,
        mark: <TeamBadge id={t.id} name={t.name} color={t.color} logo={t.logo} size="sm" />,
      };
    }
    if (source.kind === "dm") {
      const p = personOf.get(otherOf.get(source.id) ?? "");
      const name = p?.display_name ?? "Oyuncu";
      return {
        name,
        hint: "Kişi",
        href: `/sohbet/${source.id}`,
        mark: <Avatar name={name} photoUrl={p?.photo_url} className="h-8 w-8 bg-primary/15 text-xs text-primary" />,
      };
    }
    if (source.kind === "social") return { name: "Arkadaşlık", href: "/sosyal", mark: <IconMark name="waving_hand" /> };
    if (source.kind === "announcement") return { name: "Duyurular", hint: "Halısaha ekibinden", mark: <IconMark name="campaign" /> };
    if (source.kind === "report") return { name: "Şikayetlerin", hint: "Halısaha ekibinden", mark: <IconMark name="flag" /> };
    return { name: "Diğer", mark: <IconMark name="notifications" /> };
  }

  return (
    <main>
      <LiveRefresh watches={[{ table: "notifications", filter: `user_id=eq.${user.id}` }]} />
      <MarkRead unread={unread} />
      <Header title="Bildirimler" back="/" />
      {items.length === 0 ? (
        <Card className="space-y-2 text-center text-sm text-muted">
          <Icon name="notifications" className="text-[36px] text-primary" />
          <p>Bildirimin yok. Oylama, maç çağrısı, teklif ve ilan gelişmeleri burada görünür.</p>
          <Link href="/profil?sekme=ayarlar#bildirimler" className="text-accent">
            Push bildirimlerini aç ›
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Link href="/profil?sekme=ayarlar#bildirimler" className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-accent hover:bg-pitch-800">
              <Icon name="settings" className="text-[18px]" />
              Ayarlar
            </Link>
            <form action={dismissNotifications.bind(null, null)}>
              <ConfirmButton message="Tüm bildirimler silinsin mi?" className="min-h-11 rounded-lg px-2 text-sm text-muted hover:bg-pitch-800">
                Tümünü temizle
              </ConfirmButton>
            </form>
          </div>
          {groups.map((g) => (
            <GroupCard key={g.key} group={g} place={placeOf(g)} />
          ))}
        </div>
      )}
    </main>
  );
}
