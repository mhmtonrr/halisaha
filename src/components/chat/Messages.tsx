import { cx } from "@/components/ui";
import { REMOVED_TEXT } from "@/lib/reports";
import { dayKey, dayLabel, Linkify, time } from "./format";

export function LoadOlder({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <div className="py-2 text-center">
      <button onClick={onClick} disabled={loading} className="rounded-full bg-pitch-800 px-3 py-1 text-xs text-muted hover:text-white">
        {loading ? "Yükleniyor…" : "Daha eski mesajlar"}
      </button>
    </div>
  );
}

/** Önceki mesajdan farklı bir gündeyse gün etiketi */
export function DaySeparator({ prev, at }: { prev: string | undefined; at: string }) {
  if (prev && dayKey(prev) === dayKey(at)) return null;
  return (
    <div className="my-3 text-center">
      <span className="rounded-full bg-pitch-800 px-3 py-1 text-[11px] text-muted">{dayLabel(at)}</span>
    </div>
  );
}

/** Metin mesajı balonu; dokununca (verildiyse) "Mesajı sil" ve "Şikayet et" açılır */
export function TextBubble({
  message: m,
  mine,
  continued,
  selected,
  onToggle,
  onDelete,
  onReport,
  avatar,
  author,
}: {
  message: { id: number; body: string; created_at: string; deleted_at: string | null; removed_by_admin?: boolean; pending?: boolean; failed?: boolean };
  mine: boolean;
  continued: boolean;
  selected: boolean;
  onToggle: () => void;
  onDelete?: () => void;
  /** Başkasının mesajı: şikayet penceresini açar */
  onReport?: () => void;
  /** Grup sohbetinde karşı tarafın avatarı ve adı */
  avatar?: React.ReactNode;
  author?: React.ReactNode;
}) {
  return (
    <div className={cx("flex items-end gap-2", mine ? "justify-end" : "justify-start", !continued && "mt-2")}>
      {avatar}
      <div className="max-w-[78%]">
        {author}
        <button
          type="button"
          onClick={onToggle}
          className={cx(
            "block w-full whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-left text-[15px] leading-snug",
            m.deleted_at ? "border border-line italic text-muted" : mine ? "bg-accent text-pitch-950" : "bg-pitch-800",
            mine ? "rounded-br-md" : "rounded-bl-md",
            m.pending && "opacity-60",
            m.failed && "ring-1 ring-red-400",
          )}
        >
          {m.deleted_at ? (m.removed_by_admin ? REMOVED_TEXT : "Bu mesaj silindi") : <Linkify text={m.body} />}
          <span className={cx("ml-2 inline-block align-bottom text-[10px]", mine && !m.deleted_at ? "text-pitch-900/70" : "text-muted")}>
            {m.failed ? "gönderilemedi" : m.pending ? "…" : time(m.created_at)}
          </span>
        </button>
        {selected && (onDelete || onReport) && !m.deleted_at && m.id > 0 && (
          <div className={cx("mt-1 flex gap-2", mine ? "justify-end" : "justify-start")}>
            {onDelete && (
              <button onClick={onDelete} className="rounded-lg bg-red-950 px-2 py-1 text-xs text-red-300">
                Mesajı sil
              </button>
            )}
            {onReport && (
              <button onClick={onReport} className="rounded-lg bg-pitch-800 px-2 py-1 text-xs text-on-surface-variant">
                Şikayet et
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
