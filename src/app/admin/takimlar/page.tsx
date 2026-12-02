import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { Badge, Card, cx, ErrorNote, Input, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { Flash, shortDate } from "../flash";

interface Row {
  id: string;
  name: string;
  kind: "team" | "community";
  city: string | null;
  district: string | null;
  created_at: string;
  archived_at: string | null;
  discoverable: boolean;
  admin_hidden: boolean;
  members: number;
  matches: number;
  captain: string | null;
}

const FILTERS = [
  ["all", "Tümü"],
  ["takim", "Takımlar"],
  ["grup", "Gruplar"],
  ["arsiv", "Arşiv"],
  ["gizli", "Gizlenen"],
] as const;

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "flex min-h-9 shrink-0 items-center rounded-full px-3 text-xs",
        active ? "bg-primary font-semibold text-on-primary" : "bg-surface-high text-on-surface-variant hover:text-on-surface",
      )}
    >
      {children}
    </Link>
  );
}

/** Takım/Grup: adla arama ve filtre (en fazla 50 sonuç, yeniden eskiye) */
export default async function AdminGroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filtre?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const filter = (FILTERS.find(([k]) => k === sp.filtre) ?? FILTERS[0])[0];
  const { db } = await requireAdmin();
  const { data, error: searchError } = await db.rpc("admin_search_groups", { p_q: q.slice(0, 100), p_filter: filter, p_limit: 50 });
  const rows = (data ?? []) as Row[];
  const href = (f: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (f !== "all") p.set("filtre", f);
    const s = p.toString();
    return `/admin/takimlar${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Takım veya grup adı" autoComplete="off" />
        {filter !== "all" && <input type="hidden" name="filtre" value={filter} />}
        <button className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
          <Icon name="search" className="text-[18px]" />
          Ara
        </button>
      </form>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {FILTERS.map(([k, l]) => (
          <Chip key={k} href={href(k)} active={filter === k}>
            {l}
          </Chip>
        ))}
      </div>

      <SectionTitle>{`Sonuçlar (${rows.length}${rows.length === 50 ? "+" : ""})`}</SectionTitle>
      {searchError && <ErrorNote message="Arama yapılamadı" />}
      {!rows.length && !searchError ? (
        <Card className="text-center text-sm text-muted">Takım/grup bulunamadı.</Card>
      ) : (
        <Card className="divide-y divide-line p-0">
          {rows.map((g) => (
            <Link key={g.id} href={`/admin/takimlar/${g.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-high">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate">{g.name}</span>
                  {g.archived_at && <Badge>Arşivde</Badge>}
                  {g.admin_hidden && <Badge tone="warn">Gizlendi</Badge>}
                </p>
                <p className="truncate text-xs text-on-surface-variant">
                  {g.kind === "team" ? "Takım" : "Grup"}
                  {(g.district || g.city) && ` · ${[g.district, g.city].filter(Boolean).join(", ")}`}
                  {g.captain && ` · ${g.kind === "team" ? "kaptan" : "kurucu"}: ${g.captain}`}
                </p>
                <p className="text-xs text-muted">
                  {g.members} üye · {g.matches} kapanmış maç{!g.discoverable && !g.admin_hidden && " · Keşfet'te değil"}
                </p>
              </div>
              <span className="shrink-0 text-xs text-muted">{shortDate(g.created_at)}</span>
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
