import Link from "next/link";
import type { Attendance } from "@/lib/group-stats";
import { Avatar } from "@/components/Avatar";
import { Card, cx } from "@/components/ui";

/** Üyelerin katılım yüzdesi ve üst üste katılım serisi */
export function AttendanceList({ groupId, rows, photos, myId }: { groupId: string; rows: Attendance[]; photos: Map<string, string | null>; myId: string }) {
  if (!rows.length) return <Card className="text-center text-sm text-on-surface-variant">Bu dönemde sayılacak maç yok.</Card>;
  return (
    <>
      <Card className="p-0">
        <ol className="divide-y divide-line">
          {rows.map((r, i) => (
            <li key={r.playerId}>
              <Link href={`/g/${groupId}/p/${r.playerId}`} className={cx("flex items-center gap-3 px-4 py-3 transition hover:bg-surface-high", r.playerId === myId && "bg-primary/10")}>
                <span className="w-5 text-right font-display text-sm font-bold tabular-nums text-on-surface-variant">{i + 1}</span>
                <Avatar name={r.name} photoUrl={photos.get(r.playerId) ?? null} className="h-9 w-9 bg-surface-highest text-[11px]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                    <span className="shrink-0 font-display text-base font-bold tabular-nums">%{r.rate}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-highest">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${r.rate}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-on-surface-variant">
                    {r.eligible} maçın {r.played} tanesinde
                    {r.streak >= 2 && ` · ${r.streak} maçtır üst üste`}
                    {r.longest >= 2 && r.longest > r.streak && ` · en uzun seri ${r.longest}`}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </Card>
      <p className="mt-2 text-center text-xs text-on-surface-variant">
        Her üye için gruba girişinden (daha erken maçı varsa ilk maçından) sonraki maçlar sayılır.
      </p>
    </>
  );
}
