import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { recomputeRatings } from "@/lib/admin-actions";
import { Badge, Card, ErrorNote, Input, SectionTitle } from "@/components/ui";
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
}

/** Kullanıcılar: ad/kart adı/e-postayla arama (boşsa en yeni 50 kayıt) */
export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; error?: string }> }) {
  const { q = "", ok, error } = await searchParams;
  const { db } = await requireAdmin();
  const { data, error: searchError } = await db.rpc("admin_search_users", { p_q: q.slice(0, 100), p_limit: 50 });
  const rows = (data ?? []) as Row[];

  return (
    <>
      <Flash ok={ok} error={error} />
      <form className="flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Ad, kart adı veya e-posta" autoComplete="off" />
        <button className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">
          <Icon name="search" className="text-[18px]" />
          Ara
        </button>
      </form>

      <SectionTitle>{q ? `Sonuçlar (${rows.length})` : "En yeni kayıtlar"}</SectionTitle>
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
