import Link from "next/link";
import { formatDate } from "@/lib/data";
import { cx } from "@/components/ui";

export interface ClosedMatch {
  id: string;
  played_at: string;
  venue: string | null;
  score_a: number | null;
  score_b: number | null;
  kind: string;
  opponent_name: string | null;
}

/** Tamamlanmış maç satırı (grup/takım sayfasında "Son maçlar" ve /maclar sayfası) */
export function ClosedMatchRow({ groupId, m, link = true }: { groupId: string; m: ClosedMatch; link?: boolean }) {
  const a = m.score_a ?? 0;
  const b = m.score_b ?? 0;
  const row = "flex items-center justify-between rounded-xl border border-line bg-surface-container px-4 py-3";
  // Üye olmayan önizlemede (link=false) maç detayına gidilmez
  const Wrap = ({ children }: { children: React.ReactNode }) =>
    link ? (
      <Link href={`/g/${groupId}/m/${m.id}`} className={cx(row, "transition hover:border-primary/50")}>
        {children}
      </Link>
    ) : (
      <div className={row}>{children}</div>
    );
  return (
    <li>
      <Wrap>
        <div className="min-w-0 text-sm">
          <div className="truncate">{m.kind === "external" ? `vs ${m.opponent_name}` : "Kendi aramızda"}</div>
          <div className="truncate text-xs text-on-surface-variant">
            {formatDate(m.played_at)}
            {m.venue ? ` · ${m.venue}` : ""}
          </div>
        </div>
        {m.kind === "external" ? (
          <div className="flex shrink-0 items-center gap-2">
            <span
              className={cx(
                "rounded-md px-1.5 py-0.5 font-display text-xs font-bold",
                a > b ? "bg-primary/20 text-primary" : a < b ? "bg-error/20 text-error" : "bg-surface-highest text-on-surface-variant",
              )}
            >
              {a > b ? "G" : a < b ? "M" : "B"}
            </span>
            <span className="font-display text-lg font-bold tabular-nums">
              {m.score_a} - {m.score_b}
            </span>
          </div>
        ) : (
          <div className="shrink-0 font-display text-lg font-bold tabular-nums">
            <span className="text-team-a">{m.score_a}</span>
            <span className="mx-1 text-on-surface-variant">-</span>
            <span className="text-team-b">{m.score_b}</span>
          </div>
        )}
      </Wrap>
    </li>
  );
}
