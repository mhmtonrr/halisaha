import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { adminRemoveMessage, adminUpdateReport } from "@/lib/admin-actions";
import { one } from "@/lib/data";
import { REPORT_REASON_LABEL, REPORT_TARGET_LABEL, type ReportReason, type ReportTarget } from "@/lib/reports";
import { Badge, Card, ErrorNote, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { Chip, Flash, longDate } from "../flash";

type Name = { display_name: string } | { display_name: string }[] | null;

interface Row {
  id: string;
  reporter_id: string | null;
  target_type: ReportTarget;
  target_key: string;
  target_user_id: string | null;
  target_group_id: string | null;
  target_label: string;
  message_body: string | null;
  reason: ReportReason;
  details: string | null;
  status: string;
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
  reporter: Name;
  resolver: Name;
  group: { name: string } | { name: string }[] | null;
  gmsg: MessageState | MessageState[] | null;
  dmsg: MessageState | MessageState[] | null;
}

type MessageState = { deleted_at: string | null; removed_by_admin: boolean };

const STATUS = [
  ["acik", "Açık"],
  ["cozuldu", "Çözüldü"],
  ["reddedildi", "Reddedildi"],
  ["tumu", "Tümü"],
] as const;

const KIND = [
  ["tumu", "Tüm türler"],
  ["oyuncu", "Oyuncu"],
  ["takim", "Takım / grup"],
  ["mesaj", "Mesaj"],
] as const;

const KIND_TYPES: Record<string, ReportTarget[]> = {
  oyuncu: ["user"],
  takim: ["group"],
  mesaj: ["group_message", "dm_message"],
};

const STATUS_LABEL: Record<string, string> = { yeni: "Açık", cozuldu: "Çözüldü", reddedildi: "Reddedildi" };

const fieldCls =
  "mt-1 w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-sm text-on-surface outline-none focus:border-primary";

const uuidRe = /^[0-9a-f-]{36}$/i;

/**
 * Şikayet kuyruğu: durum (varsayılan açık), tür, kişi (`?kisi=` şikayet edilen) ve hedef (`?hedef=<tür>:<anahtar>`) filtresi, en yeni 50.
 * Satırda çöz/reddet (şikayet edene bildirim gider) ve admin notu. Şikayet eden yalnızca burada görünür.
 */
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string; tur?: string; kisi?: string; hedef?: string; ok?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const status = (STATUS.find(([k]) => k === sp.durum) ?? STATUS[0])[0];
  const kind = (KIND.find(([k]) => k === sp.tur) ?? KIND[0])[0];
  const person = sp.kisi && uuidRe.test(sp.kisi) ? sp.kisi : null;
  const targetMatch = sp.hedef?.match(/^(user|group|group_message|dm_message):([0-9a-f-]{1,36})$/i);
  const target = targetMatch ? { type: targetMatch[1] as ReportTarget, key: targetMatch[2].toLowerCase() } : null;
  const { db } = await requireAdmin();

  let query = db
    .from("reports")
    .select(
      "id, reporter_id, target_type, target_key, target_user_id, target_group_id, target_label, message_body, reason, details, status, admin_note, resolved_at, created_at, reporter:profiles!reports_reporter_id_fkey(display_name), resolver:profiles!reports_resolved_by_fkey(display_name), group:groups(name), gmsg:group_messages(deleted_at, removed_by_admin), dmsg:dm_messages(deleted_at, removed_by_admin)",
    )
    .order("created_at", { ascending: false })
    .limit(50);
  if (status === "acik") query = query.eq("status", "yeni");
  else if (status !== "tumu") query = query.eq("status", status);
  if (kind !== "tumu") query = query.in("target_type", KIND_TYPES[kind]);
  if (person) query = query.eq("target_user_id", person);
  if (target) query = query.eq("target_type", target.type).eq("target_key", target.key);
  const { data, error: loadError } = await query;
  const rows = (data ?? []) as unknown as Row[];

  // Aynı hedefe açık şikayet sayısı (birden çok kişi şikayet ettiyse kartta görünür)
  const keys = [...new Set(rows.map((r) => r.target_key))];
  const { data: openRows } = keys.length
    ? await db.from("reports").select("target_type, target_key").eq("status", "yeni").in("target_key", keys)
    : { data: [] as { target_type: string; target_key: string }[] };
  const openCount = new Map<string, number>();
  for (const r of openRows ?? []) {
    const k = `${r.target_type}:${r.target_key}`;
    openCount.set(k, (openCount.get(k) ?? 0) + 1);
  }

  const href = (s: string, c: string) => {
    const p = new URLSearchParams();
    if (s !== "acik") p.set("durum", s);
    if (c !== "tumu") p.set("tur", c);
    if (person) p.set("kisi", person);
    if (target) p.set("hedef", `${target.type}:${target.key}`);
    const qs = p.toString();
    return `/admin/sikayetler${qs ? `?${qs}` : ""}`;
  };
  const back = href(status, kind);

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {STATUS.map(([k, l]) => (
          <Chip key={k} href={href(k, kind)} active={status === k}>
            {l}
          </Chip>
        ))}
      </div>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {KIND.map(([k, l]) => (
          <Chip key={k} href={href(status, k)} active={kind === k}>
            {l}
          </Chip>
        ))}
      </div>

      {(person || target) && (
        <p className="mt-3 flex items-center gap-2 text-xs text-on-surface-variant">
          <Icon name="filter_alt" className="text-[16px]" />
          {person ? "Yalnızca bir kişi hakkındaki şikayetler." : "Yalnızca aynı hedefe yapılan şikayetler."}
          <Link href="/admin/sikayetler" className="text-primary">
            Filtreyi kaldır
          </Link>
        </p>
      )}

      <SectionTitle>{`Şikayetler (${rows.length}${rows.length === 50 ? "+" : ""})`}</SectionTitle>
      {loadError && <ErrorNote message="Şikayetler yüklenemedi" />}
      {!rows.length && !loadError ? (
        <Card className="text-center text-sm text-muted">Bu filtrede şikayet yok.</Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const reporter = one(r.reporter)?.display_name;
            const resolver = one(r.resolver)?.display_name;
            const groupName = one(r.group)?.name;
            const isMessage = r.target_type === "group_message" || r.target_type === "dm_message";
            const msg = one(r.target_type === "group_message" ? r.gmsg : r.dmsg);
            const msgState = !msg ? "Mesaj artık yok" : msg.removed_by_admin ? "Mesaj yönetim tarafından kaldırıldı" : msg.deleted_at ? "Mesajı yazarı sildi" : null;
            const sameOpen = openCount.get(`${r.target_type}:${r.target_key}`) ?? 0;
            const sameHref = `/admin/sikayetler?hedef=${r.target_type}:${r.target_key}`;
            return (
              <Card key={r.id} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="default">{REPORT_TARGET_LABEL[r.target_type] ?? r.target_type}</Badge>
                  <Badge tone={r.status === "yeni" ? "accent" : "default"}>{STATUS_LABEL[r.status] ?? r.status}</Badge>
                  <span className="ml-auto text-muted">{longDate(r.created_at)}</span>
                </div>

                <p className="text-sm">
                  {r.target_type === "group" ? (
                    <TargetLink href={r.target_group_id && `/admin/takimlar/${r.target_group_id}`} label={r.target_label} />
                  ) : (
                    <TargetLink href={r.target_user_id && `/admin/kullanicilar/${r.target_user_id}`} label={r.target_label} />
                  )}
                  {isMessage && (
                    <span className="text-on-surface-variant">
                      {" "}
                      · {r.target_type === "dm_message" ? "özel mesaj" : (
                        <>
                          <TargetLink href={r.target_group_id && `/admin/takimlar/${r.target_group_id}`} label={groupName ?? "silinmiş takım/grup"} /> sohbeti
                        </>
                      )}
                    </span>
                  )}
                </p>

                {isMessage && r.message_body && (
                  <blockquote className="whitespace-pre-wrap break-words rounded-xl border-l-2 border-line bg-surface-high px-3 py-2 text-sm">
                    {r.message_body}
                  </blockquote>
                )}
                {isMessage && msgState && (
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <Icon name="block" className="text-[16px]" />
                    {msgState}
                  </p>
                )}

                <p className="text-sm">
                  <span className="font-semibold">{REPORT_REASON_LABEL[r.reason] ?? r.reason}</span>
                  {r.details && <span className="whitespace-pre-wrap break-words text-on-surface-variant"> · {r.details}</span>}
                </p>

                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span>
                    Şikayet eden:{" "}
                    {r.reporter_id && reporter ? (
                      <Link href={`/admin/kullanicilar/${r.reporter_id}`} className="text-primary">
                        {reporter}
                      </Link>
                    ) : (
                      "silinmiş kullanıcı"
                    )}
                  </span>
                  {sameOpen > 1 && !target && (
                    <Link href={sameHref} className="text-primary">
                      · bu hedefe {sameOpen} açık şikayet
                    </Link>
                  )}
                </p>

                {r.status !== "yeni" && r.resolved_at && (
                  <p className="text-xs text-muted">
                    {STATUS_LABEL[r.status]}: {longDate(r.resolved_at)} · {resolver ?? "silinmiş admin"}
                  </p>
                )}

                {r.admin_note && (
                  <p className="flex items-start gap-1.5 rounded-xl bg-surface-high px-3 py-2 text-xs text-on-surface-variant">
                    <Icon name="sticky_note_2" className="mt-px text-[16px]" />
                    <span className="min-w-0 whitespace-pre-wrap break-words">{r.admin_note}</span>
                  </p>
                )}

                {r.status === "yeni" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <QuickStatus id={r.id} back={back} status="cozuldu" label="Çöz" />
                    <QuickStatus id={r.id} back={back} status="reddedildi" label="Reddet" />
                    <span className="text-xs text-muted">Şikayet edene bildirim gider</span>
                  </div>
                )}

                {isMessage && !msgState && (
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-red-300">Mesajı kaldır</summary>
                    <form action={adminRemoveMessage} className="mt-2 space-y-2">
                      <input type="hidden" name="reportId" value={r.id} />
                      <input type="hidden" name="back" value={back} />
                      <label className="block text-xs text-on-surface-variant">
                        Gerekçe (denetim kaydında görünür)
                        <input name="reason" required minLength={3} maxLength={500} autoComplete="off" className={fieldCls} />
                      </label>
                      <p className="text-xs text-muted">Sohbette “Bu mesaj yönetim tarafından kaldırıldı” görünür. Şikayet açık kalır; ayrıca çöz.</p>
                      <SubmitButton variant="danger" className="w-full" pendingLabel="Kaldırılıyor…">
                        Mesajı kaldır
                      </SubmitButton>
                    </form>
                  </details>
                )}

                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-on-surface-variant">
                    {r.admin_note ? "Notu düzenle" : "Not ekle"}
                  </summary>
                  <form action={adminUpdateReport} className="mt-2 space-y-2">
                    <input type="hidden" name="reportId" value={r.id} />
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="status" value={r.status} />
                    <label className="block text-xs text-on-surface-variant">
                      Not (yalnızca panelde görünür)
                      <textarea name="note" rows={3} maxLength={1000} defaultValue={r.admin_note ?? ""} className={fieldCls} />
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

/** Hedefin admin sayfası (hedef silindiyse yalnızca o anki adı) */
function TargetLink({ href, label }: { href: string | null; label: string }) {
  if (!href) return <span className="font-semibold">{label}</span>;
  return (
    <Link href={href} className="font-semibold text-primary">
      {label}
    </Link>
  );
}

/** Tek dokunuşla karar (not olduğu gibi kalır) */
function QuickStatus({ id, back, status, label }: { id: string; back: string; status: string; label: string }) {
  return (
    <form action={adminUpdateReport}>
      <input type="hidden" name="reportId" value={id} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant="secondary" className="min-h-9 px-3 text-xs" pendingLabel="…">
        {label}
      </SubmitButton>
    </form>
  );
}
