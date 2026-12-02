import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { adminDeleteUser, clearCardName, clearCardPhoto, suspendUser, unsuspendUser } from "@/lib/admin-actions";
import { one } from "@/lib/data";
import { REPORT_REASON_LABEL, REPORT_TARGET_LABEL, type ReportReason, type ReportTarget } from "@/lib/reports";
import { ROLE_LABEL, type GroupKind, type Role } from "@/lib/teams-data";
import { Badge, Card, SectionTitle } from "@/components/ui";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, isSuspended, longDate } from "../../flash";

const fieldCls =
  "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-low px-3 text-sm text-on-surface outline-none focus:border-primary";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
      <span className="shrink-0 text-on-surface-variant">{label}</span>
      <span className="min-w-0 break-words text-right">{children}</span>
    </div>
  );
}

function Reason() {
  return (
    <label className="block text-xs text-on-surface-variant">
      Gerekçe (denetim kaydına yazılır)
      <input name="reason" required minLength={3} maxLength={500} autoComplete="off" className={fieldCls} />
    </label>
  );
}

const FEEDBACK_CATEGORY: Record<string, string> = { hata: "Hata", oneri: "Öneri", genel: "Genel" };
const FEEDBACK_STATUS: Record<string, string> = { yeni: "Yeni", okundu: "Okundu", cozuldu: "Çözüldü" };
const REPORT_STATUS: Record<string, string> = { yeni: "Açık", cozuldu: "Çözüldü", reddedildi: "Reddedildi" };

/** Kullanıcı detayı: hesap bilgisi, üyelikler, kart, geri bildirimleri ve yönetim işlemleri */

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const { db, user: me } = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [{ data: profile }, { data: priv }, { data: auth }, { data: rating }, { data: members }, { data: isAdmin }, feedback, reports] = await Promise.all([
    db
      .from("profiles")
      .select("display_name, card_name, photo_url, city, district, preferred_position, created_at, onboarded_at")
      .eq("id", id)
      .maybeSingle(),
    // Doğum tarihi profiles'ta değil, gizli tabloda (0027)
    db.from("profile_private").select("birth_date").eq("user_id", id).maybeSingle(),
    db.auth.admin.getUserById(id),
    db.from("user_ratings").select("overall, matches_played").eq("user_id", id).maybeSingle(),
    db
      .from("group_players")
      .select("id, role, left_at, is_loan, groups(id, name, kind, archived_at)")
      .eq("user_id", id)
      .order("created_at", { ascending: false }),
    db.from("app_admins").select("user_id").eq("user_id", id).maybeSingle(),
    db
      .from("feedback")
      .select("id, category, message, status, created_at", { count: "exact" })
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(5),
    db
      .from("reports")
      .select("id, target_type, reason, details, message_body, status, created_at", { count: "exact" })
      .eq("target_user_id", id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const reportRows = (reports.data ?? []) as {
    id: string;
    target_type: ReportTarget;
    reason: ReportReason;
    details: string | null;
    message_body: string | null;
    status: string;
    created_at: string;
  }[];
  const feedbackRows = (feedback.data ?? []) as { id: string; category: string; message: string; status: string; created_at: string }[];
  if (!profile) notFound();

  const authUser = auth?.user;
  const bannedUntil = (authUser as { banned_until?: string } | undefined)?.banned_until ?? null;
  const suspended = isSuspended(bannedUntil);
  // "Süresiz" askı ~100 yıl verilir
  const indefinite = suspended && new Date(bannedUntil!).getFullYear() - new Date().getFullYear() > 50;
  const providers = (authUser?.app_metadata?.providers as string[] | undefined) ?? [];
  const self = id === me.id;

  type G = { id: string; name: string; kind: GroupKind; archived_at: string | null };
  const memberships = (members ?? [])
    .map((m) => ({ ...m, group: one(m.groups as G | G[] | null) }))
    .filter((m): m is typeof m & { group: G } => !!m.group);
  const active = memberships.filter((m) => !m.left_at);
  const past = memberships.length - active.length;

  return (
    <>
      <Flash ok={ok} error={error} />

      <Card className="flex items-center gap-4">
        <Avatar name={profile.display_name} photoUrl={profile.photo_url} className="h-16 w-16 bg-surface-high text-lg" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
            <span className="min-w-0 break-words">{profile.display_name}</span>
            {suspended && <Badge tone="warn">Askıda</Badge>}
            {isAdmin && <Badge tone="accent">Admin</Badge>}
          </p>
          {profile.card_name && <p className="text-sm text-on-surface-variant">Kart adı: {profile.card_name}</p>}
          <Link href={`/oyuncu/${id}`} className="mt-1 inline-flex items-center gap-1 text-sm text-primary">
            Profili gör <Icon name="open_in_new" className="text-[16px]" />
          </Link>
        </div>
      </Card>

      <SectionTitle>Hesap</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Row label="E-posta">{authUser?.email ?? "—"}</Row>
        <Row label="Giriş yolu">{providers.length ? providers.map((p) => (p === "email" ? "şifre" : p)).join(", ") : "—"}</Row>
        <Row label="Kayıt">{longDate(profile.created_at)}</Row>
        <Row label="Son giriş">{authUser?.last_sign_in_at ? longDate(authUser.last_sign_in_at) : "—"}</Row>
        <Row label="Karşılama">{profile.onboarded_at ? "tamamlandı" : "tamamlanmadı"}</Row>
        <Row label="Bölge">{[profile.district, profile.city].filter(Boolean).join(", ") || "—"}</Row>
        <Row label="Doğum tarihi">{priv?.birth_date ? new Date(priv.birth_date as string).toLocaleDateString("tr-TR", { timeZone: "UTC" }) : "—"}</Row>
        <Row label="Rating">{rating ? `${rating.overall} · ${rating.matches_played} maç` : "henüz maçı yok"}</Row>
        {suspended && <Row label="Askı bitişi">{indefinite ? "süresiz" : longDate(bannedUntil!)}</Row>}
      </Card>

      <SectionTitle>Takım ve gruplar ({active.length})</SectionTitle>
      {active.length ? (
        <Card className="divide-y divide-line p-0">
          {active.map((m) => (
            <Link key={m.id} href={`/g/${m.group.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-high">
              <span className="min-w-0 truncate">
                {m.group.name}
                {m.group.archived_at && <span className="text-muted"> (arşivde)</span>}
              </span>
              <span className="shrink-0 text-xs text-on-surface-variant">
                {m.group.kind === "team" ? "Takım" : "Grup"} · {ROLE_LABEL[m.group.kind][m.role as Role]}
                {m.is_loan && " · ödünç"}
              </span>
            </Link>
          ))}
        </Card>
      ) : (
        <Card className="text-center text-sm text-muted">Aktif üyeliği yok.</Card>
      )}
      {past > 0 && <p className="mt-2 px-1 text-xs text-muted">Ayrıldığı {past} takım/grup daha var.</p>}

      {feedbackRows.length > 0 && (
        <>
          <SectionTitle
            action={
              <Link href={`/admin/geri-bildirim?durum=tumu&kisi=${id}`} className="text-sm text-primary">
                Tümü
              </Link>
            }
          >
            {`Geri bildirimleri (${feedback.count ?? feedbackRows.length})`}
          </SectionTitle>
          <Card className="divide-y divide-line p-0">
            {feedbackRows.map((f) => (
              <div key={f.id} className="px-4 py-2.5 text-sm">
                <p className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <span>{FEEDBACK_CATEGORY[f.category] ?? f.category}</span>·<span>{FEEDBACK_STATUS[f.status] ?? f.status}</span>
                  <span className="ml-auto text-muted">{longDate(f.created_at)}</span>
                </p>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words">{f.message}</p>
              </div>
            ))}
          </Card>
        </>
      )}

      {reportRows.length > 0 && (
        <>
          <SectionTitle
            action={
              <Link href={`/admin/sikayetler?durum=tumu&kisi=${id}`} className="text-sm text-primary">
                Tümü
              </Link>
            }
          >
            {`Hakkındaki şikayetler (${reports.count ?? reportRows.length})`}
          </SectionTitle>
          <Card className="divide-y divide-line p-0">
            {reportRows.map((r) => (
              <div key={r.id} className="px-4 py-2.5 text-sm">
                <p className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <span>{REPORT_TARGET_LABEL[r.target_type] ?? r.target_type}</span>·<span>{REPORT_STATUS[r.status] ?? r.status}</span>
                  <span className="ml-auto text-muted">{longDate(r.created_at)}</span>
                </p>
                <p className="mt-0.5 font-semibold">{REPORT_REASON_LABEL[r.reason] ?? r.reason}</p>
                {(r.message_body || r.details) && (
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words text-on-surface-variant">{r.message_body ?? r.details}</p>
                )}
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Kart</SectionTitle>
      <Card className="space-y-2">
        {!profile.card_name && !profile.photo_url && <p className="text-sm text-muted">Özel kart adı veya fotoğraf yok.</p>}
        {profile.card_name && (
          <form action={clearCardName} className="flex items-center justify-between gap-3">
            <input type="hidden" name="userId" value={id} />
            <span className="min-w-0 truncate text-sm">Kart adı: {profile.card_name}</span>
            <SubmitButton variant="danger" className="shrink-0" pendingLabel="…">
              Kaldır
            </SubmitButton>
          </form>
        )}
        {profile.photo_url && (
          <form action={clearCardPhoto} className="flex items-center justify-between gap-3">
            <input type="hidden" name="userId" value={id} />
            <span className="text-sm">Kart fotoğrafı</span>
            <SubmitButton variant="danger" className="shrink-0" pendingLabel="…">
              Kaldır
            </SubmitButton>
          </form>
        )}
      </Card>

      {!self && (
        <>
          <SectionTitle>Askı</SectionTitle>
          <Card>
            {suspended ? (
              <form action={unsuspendUser} className="space-y-2">
                <input type="hidden" name="userId" value={id} />
                <p className="text-sm text-on-surface-variant">
                  Hesap {indefinite ? "süresiz" : `${longDate(bannedUntil!)} tarihine kadar`} askıda; giriş yapamaz.
                </p>
                <SubmitButton variant="secondary" className="w-full" pendingLabel="Kaldırılıyor…">
                  Askıyı kaldır
                </SubmitButton>
              </form>
            ) : (
              <details>
                <summary className="cursor-pointer text-sm font-semibold">Askıya al…</summary>
                <form action={suspendUser} className="mt-3 space-y-3">
                  <input type="hidden" name="userId" value={id} />
                  <p className="text-xs text-on-surface-variant">
                    Giriş yapamaz; açık oturumu en geç ~1 saatte düşer. Verisi ve maç geçmişi kalır.
                  </p>
                  <fieldset className="grid grid-cols-4 gap-2">
                    {[
                      ["1g", "1 gün"],
                      ["7g", "7 gün"],
                      ["30g", "30 gün"],
                      ["suresiz", "Süresiz"],
                    ].map(([v, l]) => (
                      <label
                        key={v}
                        className="flex min-h-10 cursor-pointer items-center justify-center rounded-full bg-surface-high text-xs has-checked:bg-primary has-checked:font-semibold has-checked:text-on-primary"
                      >
                        <input type="radio" name="duration" value={v} required className="sr-only" defaultChecked={v === "7g"} />
                        {l}
                      </label>
                    ))}
                  </fieldset>
                  <Reason />
                  <SubmitButton variant="danger" className="w-full" pendingLabel="Askıya alınıyor…">
                    Askıya al
                  </SubmitButton>
                </form>
              </details>
            )}
          </Card>

          <SectionTitle>Hesabı sil</SectionTitle>
          <div className="rounded-2xl border border-error/30 bg-error-container/20 p-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
              <li>Profil, kart, mesajlar, bildirimler ve puanlar kalıcı olarak silinir; geçmiş maçlarda &quot;Silinmiş oyuncu&quot; görünür.</li>
              <li>Kaptanlık en yetkili üyeye geçer; tek başına olduğu takım/grup kaldırılır.</li>
              <li>Oylaması süren maçı varsa silinemez.</li>
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-error">Hesabı sil…</summary>
              <form action={adminDeleteUser} className="mt-3 space-y-3">
                <input type="hidden" name="userId" value={id} />
                <Reason />
                <label className="block text-xs text-on-surface-variant">
                  Geri alınamaz. Onaylamak için <b className="text-on-surface">SİL</b> yaz:
                  <input name="confirm" required autoComplete="off" className={fieldCls} />
                </label>
                <SubmitButton variant="danger" className="w-full" pendingLabel="Siliniyor…">
                  Hesabı kalıcı olarak sil
                </SubmitButton>
              </form>
            </details>
          </div>
        </>
      )}
    </>
  );
}
