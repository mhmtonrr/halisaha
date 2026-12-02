import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import {
  adminClearGroupLogo,
  adminCloseGroup,
  adminReopenGroup,
  adminRemoveMember,
  adminSetGroupHidden,
  adminSetMemberRole,
  adminUpdateGroup,
} from "@/lib/admin-actions";
import { ROLE_LABEL, type GroupKind, type Role } from "@/lib/teams-data";
import { Badge, Card, Input, Label, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { RegionSelect } from "@/components/RegionSelect";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, longDate } from "../../flash";
import { MATCH_STATUS_LABEL } from "../../maclar/status";

const fieldCls =
  "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-low px-3 text-sm text-on-surface outline-none focus:border-primary";

const OPEN_STATUSES = ["gathering", "planned", "played", "voting"];
const ROLE_ORDER: Record<string, number> = { captain: 0, admin: 1, organizer: 2, member: 3 };

function Reason() {
  return (
    <label className="block text-xs text-on-surface-variant">
      Gerekçe (denetim kaydına yazılır)
      <input name="reason" required minLength={3} maxLength={500} autoComplete="off" className={fieldCls} />
    </label>
  );
}

/** Takım/grup detayı: bilgiler, Keşfet gizleme, üyeler (rol/çıkarma), maç özeti ve kaldırma */
export default async function AdminGroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const { db } = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [{ data: group }, { data: members }, { data: matches }] = await Promise.all([
    db
      .from("groups")
      .select("id, name, kind, city, district, description, logo, created_at, archived_at, is_temporary, discoverable, admin_hidden")
      .eq("id", id)
      .maybeSingle(),
    db.from("group_players").select("id, user_id, display_name, role, is_loan, created_at").eq("group_id", id).is("left_at", null),
    db.from("matches").select("status").eq("group_id", id),
  ]);
  if (!group) notFound();

  const kind = group.kind as GroupKind;
  const isTeam = kind === "team";
  const word = isTeam ? "Takım" : "Grup";
  const roster = (members ?? []).sort(
    (a, b) =>
      Number(a.user_id === null) - Number(b.user_id === null) ||
      (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
      a.display_name.localeCompare(b.display_name, "tr"),
  );
  const counts = new Map<string, number>();
  for (const m of matches ?? []) counts.set(m.status as string, (counts.get(m.status as string) ?? 0) + 1);
  const openCount = OPEN_STATUSES.reduce((n, s) => n + (counts.get(s) ?? 0), 0);
  // close_group ile aynı sonuç: maçı olan takım arşivlenir, diğerleri silinir
  const willArchive = isTeam && (matches?.length ?? 0) > 0;

  return (
    <>
      <Flash ok={ok} error={error} />

      <Card className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
          <span className="min-w-0 break-words">{group.name}</span>
          <Badge>{word}</Badge>
          {group.is_temporary && <Badge>Geçici</Badge>}
          {group.archived_at && <Badge>Arşivde</Badge>}
          {group.admin_hidden && <Badge tone="warn">Gizlendi</Badge>}
        </p>
        <p className="text-sm text-on-surface-variant">
          Kuruluş {longDate(group.created_at)}
          {group.archived_at && ` · arşiv ${longDate(group.archived_at)}`}
        </p>
        <Link href={`/g/${id}`} className="inline-flex items-center gap-1 text-sm text-primary">
          Sayfasını gör <Icon name="open_in_new" className="text-[16px]" />
        </Link>
      </Card>

      <SectionTitle>Bilgiler</SectionTitle>
      <Card>
        <form action={adminUpdateGroup} className="space-y-4">
          <input type="hidden" name="groupId" value={id} />
          <label className="block">
            <Label>{word} adı</Label>
            <Input name="name" defaultValue={group.name} required minLength={2} maxLength={60} />
          </label>
          <RegionSelect defaultCity={group.city} defaultDistrict={group.district} requireCity={isTeam} />
          <label className="block">
            <Label hint="isteğe bağlı">Açıklama</Label>
            <textarea
              name="description"
              maxLength={200}
              rows={2}
              defaultValue={group.description ?? ""}
              className="w-full rounded-xl border border-line bg-surface-low p-3 text-sm outline-none focus:border-primary"
            />
          </label>
          <SubmitButton variant="secondary" className="w-full" pendingLabel="Kaydediliyor…">
            Kaydet
          </SubmitButton>
        </form>
        {group.logo && (
          <form action={adminClearGroupLogo} className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <input type="hidden" name="groupId" value={id} />
            <span className="text-sm">Logo (kaldırılınca otomatik armaya döner)</span>
            <SubmitButton variant="danger" className="shrink-0" pendingLabel="…">
              Kaldır
            </SubmitButton>
          </form>
        )}
      </Card>

      <SectionTitle>Keşfet</SectionTitle>
      <Card>
        {group.admin_hidden ? (
          <form action={adminSetGroupHidden} className="space-y-2">
            <input type="hidden" name="groupId" value={id} />
            <input type="hidden" name="hidden" value="0" />
            <p className="text-sm text-on-surface-variant">
              Keşfet&apos;ten gizlendi; {isTeam ? "kaptan" : "kurucu"} açamaz. Sayfası bağlantıyla yine açılır.
            </p>
            <SubmitButton variant="secondary" className="w-full" pendingLabel="Kaldırılıyor…">
              Gizlemeyi kaldır
            </SubmitButton>
          </form>
        ) : (
          <>
            <p className="text-sm text-on-surface-variant">
              Şu an Keşfet&apos;te {group.discoverable ? "görünüyor" : `görünmüyor (${isTeam ? "kaptan" : "kurucu"} kapattı)`}.
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-semibold">Keşfet&apos;ten gizle…</summary>
              <form action={adminSetGroupHidden} className="mt-3 space-y-3">
                <input type="hidden" name="groupId" value={id} />
                <input type="hidden" name="hidden" value="1" />
                <p className="text-xs text-on-surface-variant">
                  Sıralamada, öne çıkanlarda ve rakip aramada çıkmaz; {isTeam ? "kaptan" : "kurucu"} tekrar açamaz. Maç ve teklifler
                  aynen çalışır.
                </p>
                <Reason />
                <SubmitButton variant="danger" className="w-full" pendingLabel="Gizleniyor…">
                  Gizle
                </SubmitButton>
              </form>
            </details>
          </>
        )}
      </Card>

      <SectionTitle>{`Üyeler (${roster.length})`}</SectionTitle>
      {roster.length ? (
        <Card className="divide-y divide-line p-0">
          {roster.map((m) => (
            <div key={m.id} className="space-y-2 px-4 py-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                {m.user_id ? (
                  <Link href={`/admin/kullanicilar/${m.user_id}`} className="min-w-0 truncate font-semibold hover:text-primary">
                    {m.display_name}
                  </Link>
                ) : (
                  <span className="min-w-0 truncate font-semibold">{m.display_name}</span>
                )}
                <span className="shrink-0 text-xs text-on-surface-variant">
                  {m.user_id ? ROLE_LABEL[kind][m.role as Role] : "Misafir"}
                  {m.is_loan && " · ödünç"}
                </span>
              </div>
              {m.role !== "captain" && (
                <div className="flex flex-wrap items-center gap-2">
                  {m.user_id && (
                    <form action={adminSetMemberRole} className="flex flex-1 items-center gap-2">
                      <input type="hidden" name="groupId" value={id} />
                      <input type="hidden" name="playerId" value={m.id} />
                      <select
                        name="role"
                        defaultValue={m.role}
                        aria-label="Rol"
                        className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface-low px-2 text-sm"
                      >
                        {/* Ödünç oyuncu kaptan yapılamaz (0081) */}
                        {(m.is_loan ? (["admin", "organizer", "member"] as const) : (["captain", "admin", "organizer", "member"] as const)).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[kind][r]}
                          </option>
                        ))}
                      </select>
                      <SubmitButton variant="secondary" className="shrink-0" pendingLabel="…">
                        Rolü kaydet
                      </SubmitButton>
                    </form>
                  )}
                  <form action={adminRemoveMember}>
                    <input type="hidden" name="groupId" value={id} />
                    <input type="hidden" name="playerId" value={m.id} />
                    <SubmitButton variant="danger" className="shrink-0" pendingLabel="…">
                      Çıkar
                    </SubmitButton>
                  </form>
                </div>
              )}
            </div>
          ))}
        </Card>
      ) : (
        <Card className="text-center text-sm text-muted">Aktif üye yok.</Card>
      )}
      <p className="mt-2 px-1 text-xs text-muted">
        {ROLE_LABEL[kind].captain} yapılan kişiye geçer, eski {ROLE_LABEL[kind].captain.toLocaleLowerCase("tr")} yetkili olur. Çıkarılan
        hesaplı üye ayrılmış sayılır (geçmişi kalır); misafir silinir.
      </p>

      <SectionTitle
        action={
          matches?.length ? (
            <Link href={`/admin/maclar?q=${encodeURIComponent(group.name)}`} className="text-xs text-primary">
              Maçları gör
            </Link>
          ) : undefined
        }
      >
        Maçlar
      </SectionTitle>
      <Card className="text-sm text-on-surface-variant">
        {matches?.length
          ? [...counts].map(([s, n]) => `${n} ${(MATCH_STATUS_LABEL[s] ?? s).toLocaleLowerCase("tr")}`).join(" · ")
          : "Henüz maçı yok."}
      </Card>

      {group.archived_at && (
        <>
          <SectionTitle>Arşiv</SectionTitle>
          <Card className="space-y-2">
            <p className="text-sm text-on-surface-variant">
              Arşivde: maç geçmişi duruyor, yeni maç ve teklif yok. Yeniden açılınca {ROLE_LABEL[kind].captain.toLocaleLowerCase("tr")} ve
              üyelerle eskisi gibi çalışır.
            </p>
            {roster.some((m) => m.role === "captain" && m.user_id) ? (
              <form action={adminReopenGroup}>
                <input type="hidden" name="groupId" value={id} />
                <SubmitButton variant="secondary" className="w-full" pendingLabel="Açılıyor…">
                  Yeniden aç
                </SubmitButton>
              </form>
            ) : (
              <p className="text-xs text-muted">Aktif {isTeam ? "kaptanı" : "kurucusu"} olmadığı için yeniden açılamaz.</p>
            )}
          </Card>
        </>
      )}

      {!group.archived_at && (
        <>
          <SectionTitle>Kaldır</SectionTitle>
          <div className="rounded-2xl border border-error/30 bg-error-container/20 p-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
              {willArchive ? (
                <li>Maçı olduğu için arşivlenir: maç geçmişi ve puanlar kalır, bekleyen teklif ve davetler iptal olur.</li>
              ) : (
                <li>Kalıcı olarak silinir (üyelikler, sohbet, maçlar); kazanılmış kartlar değişmez.</li>
              )}
              <li>Toplanan, planlı veya oylaması süren maç varken kaldırılamaz{openCount > 0 && ` (şu an ${openCount} tane var)`}.</li>
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-error">Kaldır…</summary>
              <form action={adminCloseGroup} className="mt-3 space-y-3">
                <input type="hidden" name="groupId" value={id} />
                <Reason />
                <label className="block text-xs text-on-surface-variant">
                  Onaylamak için <b className="text-on-surface">KALDIR</b> yaz:
                  <input name="confirm" required autoComplete="off" className={fieldCls} />
                </label>
                <SubmitButton variant="danger" className="w-full" pendingLabel="Kaldırılıyor…">
                  {willArchive ? "Arşivle" : "Kalıcı olarak sil"}
                </SubmitButton>
              </form>
            </details>
          </div>
        </>
      )}
    </>
  );
}
