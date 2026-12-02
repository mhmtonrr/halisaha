import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { adminUpdateFeedback } from "@/lib/admin-actions";
import { one } from "@/lib/data";
import { Badge, Card, cx, ErrorNote, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, longDate } from "../flash";

interface Row {
  id: string;
  user_id: string;
  category: string;
  message: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  user: { display_name: string } | { display_name: string }[] | null;
}

const STATUS = [
  ["acik", "Açık"],
  ["yeni", "Yeni"],
  ["okundu", "Okundu"],
  ["cozuldu", "Çözüldü"],
  ["tumu", "Tümü"],
] as const;

const CATEGORY = [
  ["tumu", "Tüm türler"],
  ["hata", "Hata"],
  ["oneri", "Öneri"],
  ["genel", "Genel"],
] as const;

const STATUS_LABEL: Record<string, string> = { yeni: "Yeni", okundu: "Okundu", cozuldu: "Çözüldü" };
const CATEGORY_LABEL: Record<string, string> = { hata: "Hata", oneri: "Öneri", genel: "Genel" };

const fieldCls =
  "mt-1 w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-sm text-on-surface outline-none focus:border-primary";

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

/** Geri bildirim kutusu: durum (varsayılan açık = yeni + okundu), tür ve kişi (`?kisi=`) filtresi, en yeni 50; satırda durum + admin notu */
export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string; tur?: string; kisi?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const status = (STATUS.find(([k]) => k === sp.durum) ?? STATUS[0])[0];
  const category = (CATEGORY.find(([k]) => k === sp.tur) ?? CATEGORY[0])[0];
  // Kullanıcı detayından gelince yalnızca o kişinin geri bildirimleri
  const person = sp.kisi && /^[0-9a-f-]{36}$/i.test(sp.kisi) ? sp.kisi : null;
  const { db } = await requireAdmin();

  let query = db
    .from("feedback")
    .select("id, user_id, category, message, status, admin_note, created_at, user:profiles(display_name)")
    .order("created_at", { ascending: false })
    .limit(50);
  if (status === "acik") query = query.in("status", ["yeni", "okundu"]);
  else if (status !== "tumu") query = query.eq("status", status);
  if (category !== "tumu") query = query.eq("category", category);
  if (person) query = query.eq("user_id", person);
  const { data, error: loadError } = await query;
  const rows = (data ?? []) as Row[];

  const href = (s: string, c: string) => {
    const p = new URLSearchParams();
    if (s !== "acik") p.set("durum", s);
    if (c !== "tumu") p.set("tur", c);
    if (person) p.set("kisi", person);
    const qs = p.toString();
    return `/admin/geri-bildirim${qs ? `?${qs}` : ""}`;
  };
  const back = href(status, category);

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {STATUS.map(([k, l]) => (
          <Chip key={k} href={href(k, category)} active={status === k}>
            {l}
          </Chip>
        ))}
      </div>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {CATEGORY.map(([k, l]) => (
          <Chip key={k} href={href(status, k)} active={category === k}>
            {l}
          </Chip>
        ))}
      </div>

      {person && (
        <p className="mt-3 flex items-center gap-2 text-xs text-on-surface-variant">
          <Icon name="person" className="text-[16px]" />
          Yalnızca bir kişinin geri bildirimleri.
          <Link href="/admin/geri-bildirim" className="text-primary">
            Filtreyi kaldır
          </Link>
        </p>
      )}

      <SectionTitle>{`Geri bildirimler (${rows.length}${rows.length === 50 ? "+" : ""})`}</SectionTitle>
      {loadError && <ErrorNote message="Geri bildirimler yüklenemedi" />}
      {!rows.length && !loadError ? (
        <Card className="text-center text-sm text-muted">Bu filtrede geri bildirim yok.</Card>
      ) : (
        <div className="space-y-3">
          {rows.map((f) => {
            const name = one(f.user)?.display_name ?? "Silinmiş kullanıcı";
            return (
              <Card key={f.id} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={f.category === "hata" ? "warn" : "default"}>{CATEGORY_LABEL[f.category] ?? f.category}</Badge>
                  <Badge tone={f.status === "yeni" ? "accent" : "default"}>{STATUS_LABEL[f.status] ?? f.status}</Badge>
                  <Link href={`/admin/kullanicilar/${f.user_id}`} className="font-semibold text-primary">
                    {name}
                  </Link>
                  <span className="ml-auto text-muted">{longDate(f.created_at)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">{f.message}</p>
                {f.admin_note && (
                  <p className="flex items-start gap-1.5 rounded-xl bg-surface-high px-3 py-2 text-xs text-on-surface-variant">
                    <Icon name="sticky_note_2" className="mt-px text-[16px]" />
                    <span className="min-w-0 whitespace-pre-wrap break-words">{f.admin_note}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {f.status === "yeni" && (
                    <QuickStatus id={f.id} back={back} status="okundu" label="Okundu say" />
                  )}
                  {f.status !== "cozuldu" && <QuickStatus id={f.id} back={back} status="cozuldu" label="Çözüldü" />}
                  {f.status === "cozuldu" && <QuickStatus id={f.id} back={back} status="okundu" label="Yeniden aç" />}
                </div>

                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-on-surface-variant">
                    {f.admin_note ? "Notu düzenle" : "Not ekle"}
                  </summary>
                  <form action={adminUpdateFeedback} className="mt-2 space-y-2">
                    <input type="hidden" name="feedbackId" value={f.id} />
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="status" value={f.status} />
                    <label className="block text-xs text-on-surface-variant">
                      Not (yalnızca panelde görünür)
                      <textarea name="note" rows={3} maxLength={1000} defaultValue={f.admin_note ?? ""} className={fieldCls} />
                    </label>
                    <SubmitButton variant="secondary" className="w-full" pendingLabel="Kaydediliyor…">
                      Notu kaydet
                    </SubmitButton>
                  </form>
                </details>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Tek dokunuşla durum değiştirme (not olduğu gibi kalır) */
function QuickStatus({ id, back, status, label }: { id: string; back: string; status: string; label: string }) {
  return (
    <form action={adminUpdateFeedback}>
      <input type="hidden" name="feedbackId" value={id} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant="secondary" className="min-h-9 px-3 text-xs" pendingLabel="…">
        {label}
      </SubmitButton>
    </form>
  );
}
