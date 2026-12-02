// Bildirim kutusunda aynı yerden gelenleri toplama (saf fonksiyonlar).

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  url: string;
  created_at: string;
  read_at: string | null;
  group_id?: string | null;
  group_name?: string | null;
}

/** Bildirimin geldiği yer: takım/grup, birebir konuşma, arkadaşlık, duyuru, şikayet sonucu veya diğer */
export type Source =
  | { kind: "group"; id: string }
  | { kind: "dm"; id: string }
  | { kind: "social" }
  | { kind: "announcement" }
  | { kind: "report" }
  | { kind: "other" };

export function sourceOf(n: Pick<NotificationItem, "type" | "url" | "group_id">): Source {
  if (n.type === "announcement") return { kind: "announcement" };
  if (n.type === "report") return { kind: "report" };
  if (n.group_id) return { kind: "group", id: n.group_id };
  const group = n.url.match(/^\/g\/([0-9a-f-]{36})/i);
  if (group) return { kind: "group", id: group[1] };
  const thread = n.url.match(/^\/sohbet\/([0-9a-f-]{36})/i);
  if (thread) return { kind: "dm", id: thread[1] };
  if (n.type === "friend" || n.url.startsWith("/sosyal")) return { kind: "social" };
  return { kind: "other" };
}

/** Kartın anahtarı: aynı anahtarlı bildirimler tek kartta */
export const sourceKey = (source: Source) => ("id" in source ? `${source.kind}:${source.id}` : source.kind);

/** Kart içindeki satır: en yeni bildirim + (sohbet mesajlarında) birleşenlerin kimlikleri */
export interface NotificationRow {
  item: NotificationItem;
  ids: string[];
  unread: boolean;
}

export interface NotificationGroup {
  key: string;
  source: Source;
  rows: NotificationRow[];
  unread: number;
}

/**
 * En yeniden eskiye sıralı bildirimleri kaynağa göre toplar; kartlar en son bildirimine göre sıralı kalır.
 * Aynı sohbetin mesaj bildirimleri tek satırda birleşir.
 */
export function groupNotifications(items: NotificationItem[]): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>();
  const chats = new Map<string, NotificationRow>();
  for (const item of items) {
    const source = sourceOf(item);
    const key = sourceKey(source);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, source, rows: [], unread: 0 }));
    const unread = !item.read_at;
    if (unread) group.unread++;

    const chatKey = item.type === "chat" || item.type === "dm" ? `${item.type}:${item.url}` : null;
    const merged = chatKey ? chats.get(chatKey) : undefined;
    if (merged) {
      merged.ids.push(item.id);
      merged.unread ||= unread;
      continue;
    }
    const row = { item, ids: [item.id], unread };
    if (chatKey) chats.set(chatKey, row);
    group.rows.push(row);
  }
  return [...groups.values()];
}
