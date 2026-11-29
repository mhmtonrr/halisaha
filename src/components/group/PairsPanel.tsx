import Link from "next/link";
import type { ReactNode } from "react";
import { pairsOf, type GroupMatch, type PairRow } from "@/lib/group-stats";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icon";
import { Card, cx } from "@/components/ui";

/** Her listede en fazla bu kadar satır */
const SHOWN = 5;

/** İkililer sekmesi: benim ortağım/rakibim ve grubun ikilileri */
export function PairsPanel({
  groupId,
  matches,
  players,
  photos,
  myId,
}: {
  groupId: string;
  matches: GroupMatch[];
  players: { id: string; name: string }[];
  photos: Map<string, string | null>;
  myId: string;
}) {
  const r = pairsOf(matches, players, myId);

  const avatar = (p: { playerId: string; name: string }, className?: string) => (
    <Avatar name={p.name} photoUrl={photos.get(p.playerId) ?? null} className={cx("h-9 w-9 bg-surface-highest text-[11px]", className)} />
  );
  const personal = (rows: PairRow[], sub: (x: PairRow) => string) =>
    rows.slice(0, SHOWN).map((x) => (
      <li key={x.playerId}>
        <Link href={`/g/${groupId}/p/${x.playerId}`} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-surface-high">
          {avatar(x)}
          <Text title={x.name} sub={sub(x)} />
          <Icon name="chevron_right" className="shrink-0 text-[18px] text-on-surface-variant" />
        </Link>
      </li>
    ));
  const pair = (a: { playerId: string; name: string }, b: { playerId: string; name: string }, sub: string) => (
    <li key={`${a.playerId}:${b.playerId}`} className={cx("flex items-center gap-3 px-4 py-2.5", (a.playerId === myId || b.playerId === myId) && "bg-primary/10")}>
      <div className="flex shrink-0">
        {avatar(a)}
        {avatar(b, "-ml-1.5 ring-2 ring-surface-container")}
      </div>
      <Text title={`${a.name} & ${b.name}`} sub={sub} />
    </li>
  );

  return (
    <div className="space-y-3">
      <PairCard title="En iyi ortağın" icon="star" empty="Birlikte kazandığın maç yok.">
        {personal(r.partners, (x) => `${x.played} maçta ${x.wins} galibiyet`)}
      </PairCard>
      <PairCard title="En zorlu rakibin" icon="local_fire_department" empty="Seni yenen rakip yok.">
        {personal(r.rivals, (x) => `${x.played} maçta ${x.wins} kez yendi`)}
      </PairCard>
      <PairCard title="En çok kazanan ikili" icon="bolt" empty="Birlikte kazanan ikili yok.">
        {r.duos.slice(0, SHOWN).map((d) => pair(d.a, d.b, `${d.played} maçta ${d.won} galibiyet`))}
      </PairCard>
      <PairCard title="En çok karşılaşanlar" icon="target" empty="Karşı karşıya gelen ikili yok.">
        {r.rivalries.slice(0, SHOWN).map((x) => {
          const draws = x.played - x.aWon - x.bWon;
          return pair(x.a, x.b, `${x.played} maçta ${x.aWon}-${x.bWon}${draws ? ` · ${draws} beraberlik` : ""}`);
        })}
      </PairCard>
    </div>
  );
}

function Text({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="min-w-0 flex-1">
      {/* Kesilmez, alt satıra geçer: uzun bir ad ikilideki diğer adı gizlemesin */}
      <div className="break-words text-sm font-medium">{title}</div>
      <div className="text-xs text-on-surface-variant">{sub}</div>
    </div>
  );
}

function PairCard({ title, icon, empty, children }: { title: string; icon: string; empty: string; children: ReactNode[] }) {
  return (
    <Card className="p-0">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Icon name={icon} fill className="text-[22px] text-gold-1" />
        <h2 className="min-w-0 flex-1 text-sm font-semibold">{title}</h2>
      </div>
      {children.length ? <ul className="divide-y divide-line">{children}</ul> : <p className="px-4 py-3 text-xs text-on-surface-variant">{empty}</p>}
    </Card>
  );
}
