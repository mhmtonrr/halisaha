import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { recomputeRatings } from "@/lib/admin-actions";
import { Badge, Card, cx, ErrorNote, Input, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, isSuspended, shortDate } from "../flash";

interface Row {
  id: string;
  display_name: string;
  card_name: string | null;
  email: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  banned_until: string | null;
  overall: number | null;
  matches_played: number | null;
}

const FILTERS = [
  ["all", "Tümü"],
  ["askida", "Askıda"],
  ["pasif", "30+ gündür girmeyen"],
] as const;
const SORTS = [
  ["new", "Yeni kayıt"],
  ["giris", "Son giriş"],
  ["rating", "Rating"],
] as const;

const pick = <T extends readonly (readonly [string, string])[]>(list: T, v: string | undefined) =>
  (list.find(([k]) => k === v) ?? list[0])[0];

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

/** Kullanıcılar: ad/kart adı/e-postayla arama, filtre ve sıralama (en fazla 50 sonuç) */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filtre?: string; sira?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const filter = pick(FILTERS, sp.filtre);
  const sort = pick(SORTS, sp.sira);
  const { db } = await requireAdmin();
  const { data, error: searchError } = await db.rpc("admin_search_users", { p_q: q.slice(0, 100), p_limit: 50, p_filter: filter, p_sort: sort });
  const rows = (data ?? []) as Row[];
  const href = (next: { filtre?: string; sira?: string }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const f = next.filtre ?? filter;
    const so = next.sira ?? sort;
    if (f !== "all") p.set("filtre", f);
    if (so !== "new") p.set("sira", so);
    const s = p.toString();
    return `/admin/kullanicilar${s ? `?${s}` : ""}`;
  };
  const { ok, error } = sp;

  return (
    <>
      <Flash ok={ok} error={error} />
      <form className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Ad, kart adı veya e-posta" autoComplete="off" />
        {filter !== "all" && <input type="hidden" name="filtre" value={filter} />}
        {sort !== "new" && <input type="hidden" name="sira" value={sort} />}
        <button className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
          <Icon name="search" className="text-[18px]" />
          Ara
        </button>
      </form>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {FILTERS.map(([k, l]) => (
          <Chip key={k} href={href({ filtre: k })} active={filter === k}>
            {l}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        Sırala:
        {SORTS.map(([k, l]) => (
          <Chip key={k} href={href({ sira: k })} active={sort === k}>
            {l}
          </Chip>
        ))}
      </div>

      <SectionTitle>{`Sonuçlar (${rows.length}${rows.length === 50 ? "+" : ""})`}</SectionTitle>
      {searchError && <ErrorNote message="Arama yapılamadı" />}
      {!rows.length && !searchError ? (
        <Card className="text-center text-sm text-muted">Kullanıcı bulunamadı.</Card>
      ) : (
        <Card className="divide-y divide-line p-0">
          {rows.map((u) => (
            <Link key={u.id} href={`/admin/kullanicilar/${u.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-high">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-sm font-semibold">
                  <span className="truncate">{u.display_name}</span>
                  {isSuspended(u.banned_until) && <Badge tone="warn">Askıda</Badge>}
                </p>
                <p className="truncate text-xs text-on-surface-variant">
                  {u.email ?? "e-posta yok"}
                  {u.card_name && ` · kart: ${u.card_name}`}
                </p>
                <p className="text-xs text-muted">{u.overall != null ? `Rating ${u.overall} · ${u.matches_played} maç` : "Henüz maçı yok"}</p>
              </div>
              <span className="shrink-0 text-right text-xs text-muted">
                Kayıt {shortDate(u.created_at)}
                <br />
                Giriş {u.last_sign_in_at ? shortDate(u.last_sign_in_at) : "—"}
              </span>
            </Link>
          ))}
        </Card>
      )}

      <SectionTitle>Rating</SectionTitle>
      <Card className="space-y-3 text-sm">
        <p className="text-on-surface-variant">
          Tüm kapanmış maçları baştan oynatıp herkesin rating&apos;ini ve kartını yeniden yazar. Yalnızca formül değişince veya bir maç
          verisi düzeltilince gerekir; maç sayısı arttıkça uzun sürer.
        </p>
        <form action={recomputeRatings}>
          <SubmitButton variant="secondary" className="w-full" pendingLabel="Hesaplanıyor…">
            <Icon name="refresh" className="text-[18px]" />
            Tüm rating&apos;leri yeniden hesapla
          </SubmitButton>
        </form>
      </Card>
    </>
  );
}
