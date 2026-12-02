import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { matchWhen } from "@/lib/match-rules";
import { Badge, Card, cx, ErrorNote, Input, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { Flash } from "../flash";
import { MATCH_STATUS_LABEL } from "./status";

interface Row {
  id: string;
  group_id: string;
  group_name: string;
  group_kind: "team" | "community";
  kind: string;
  status: string;
  played_at: string;
  time_tbd: boolean;
  score_a: number | null;
  score_b: number | null;
  opponent_name: string | null;
  linked: boolean;
  roster_count: number;
}

const FILTERS = [
  ["all", "Tümü"],
  ["gathering", "Toplanıyor"],
  ["planned", "Planlı"],
  ["played", "Skor bekliyor"],
  ["voting", "Oylamada"],
  ["closed", "Kapandı"],
  ["no_result", "Sonuçsuz"],
  ["cancelled", "İptal"],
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

/** Maçlar: takım/grup veya rakip adıyla arama, durum filtresi (en fazla 50, maç tarihine göre yeniden eskiye) */
export default async function AdminMatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; durum?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const status = (FILTERS.find(([k]) => k === sp.durum) ?? FILTERS[0])[0];
  const { db } = await requireAdmin();
  const { data, error: searchError } = await db.rpc("admin_search_matches", { p_q: q.slice(0, 100), p_status: status, p_limit: 50 });
  const rows = (data ?? []) as Row[];
  const href = (s: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (s !== "all") p.set("durum", s);
    const qs = p.toString();
    return `/admin/maclar${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Takım, grup veya rakip adı" autoComplete="off" />
        {status !== "all" && <input type="hidden" name="durum" value={status} />}
        <button className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
          <Icon name="search" className="text-[18px]" />
          Ara
        </button>
      </form>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {FILTERS.map(([k, l]) => (
          <Chip key={k} href={href(k)} active={status === k}>
            {l}
          </Chip>
        ))}
      </div>

      <SectionTitle>{`Sonuçlar (${rows.length}${rows.length === 50 ? "+" : ""})`}</SectionTitle>
      {searchError && <ErrorNote message="Arama yapılamadı" />}
      {!rows.length && !searchError ? (
        <Card className="text-center text-sm text-muted">Maç bulunamadı.</Card>
      ) : (
        <Card className="divide-y divide-line p-0">
          {rows.map((m) => (
            <Link key={m.id} href={`/admin/maclar/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-high">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate">
                    {m.group_name}
                    {m.opponent_name && <span className="font-normal text-on-surface-variant"> vs {m.opponent_name}</span>}
                  </span>
                  {m.linked && <Badge>Bağlı</Badge>}
                </p>
                <p className="truncate text-xs text-on-surface-variant">{matchWhen(m.played_at, m.time_tbd)}</p>
                <p className="text-xs text-muted">
                  {MATCH_STATUS_LABEL[m.status] ?? m.status} · {m.roster_count} kişi
                </p>
              </div>
              {m.score_a != null && (
                <span className="shrink-0 font-display text-base font-bold">
                  {m.score_a}-{m.score_b}
                </span>
              )}
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
