import type { createAdminClient } from "@/lib/supabase/admin";
import { one } from "@/lib/data";
import { Card } from "@/components/ui";

type Db = ReturnType<typeof createAdminClient>;

export interface AuditRow {
  id: string;
  action: string;
  target_type: string;
  target_label: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
  admin: string | null;
}

/** İşlem kodlarının Türkçesi; yeni panel işlemi eklenince buraya bir satır (yoksa kod gösterilir) */
const ACTION_LABEL: Record<string, string> = {
  "user.suspend": "Askıya alındı",
  "user.unsuspend": "Askı kaldırıldı",
  "user.delete": "Hesap silindi",
  "user.card_name_clear": "Kart adı kaldırıldı",
  "user.card_photo_clear": "Kart fotoğrafı kaldırıldı",
  "rating.recompute": "Rating yeniden hesaplandı",
  "group.update": "Bilgileri düzenlendi",
  "group.logo_clear": "Logo kaldırıldı",
  "group.hide": "Keşfet'ten gizlendi",
  "group.unhide": "Keşfet gizlemesi kaldırıldı",
  "group.member_role": "Üye rolü değişti",
  "group.member_remove": "Üye çıkarıldı",
  "group.archive": "Arşivlendi",
  "group.delete": "Silindi",
  "group.reopen": "Arşivden çıkarıldı",
  "match.cancel": "Maç iptal edildi",
  "match.close_voting": "Oylama kapatıldı",
  "match.score": "Skor düzeltildi",
  "match.reset": "Sonuç sıfırlandı",
  "feedback.update": "Geri bildirim güncellendi",
  "announcement.send": "Duyuru gönderildi",
  "report.update": "Şikayet güncellendi",
  "message.remove": "Mesaj kaldırıldı",
};

const TARGET_LABEL: Record<string, string> = {
  user: "Kullanıcı",
  group: "Takım/Grup",
  match: "Maç",
  feedback: "Geri bildirim",
  report: "Şikayet",
  message: "Mesaj",
  announcement: "Duyuru",
};

export async function loadAudit(db: Db, limit: number): Promise<AuditRow[]> {
  const { data } = await db
    .from("admin_audit_log")
    .select("id, action, target_type, target_label, details, created_at, admin:profiles(display_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((r) => ({ ...r, admin: one(r.admin)?.display_name ?? null }));
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

export function AuditList({ rows }: { rows: AuditRow[] }) {
  if (!rows.length) return <Card className="text-center text-sm text-muted">Henüz panelden işlem yapılmadı.</Card>;
  return (
    <Card className="divide-y divide-line p-0">
      {rows.map((r) => (
        <div key={r.id} className="px-4 py-3 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">{ACTION_LABEL[r.action] ?? r.action}</span>
            <span className="shrink-0 text-xs text-muted">{when(r.created_at)}</span>
          </div>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            {TARGET_LABEL[r.target_type] ?? r.target_type}
            {r.target_label && `: ${r.target_label}`} · {r.admin ?? "silinmiş admin"}
          </p>
          {typeof r.details?.reason === "string" && <p className="mt-1 text-xs text-muted">Gerekçe: {r.details.reason}</p>}
          {typeof r.details?.status === "string" && <p className="mt-1 text-xs text-muted">Durum: {r.details.status}</p>}
          {typeof r.details?.target === "string" && (
            <p className="mt-1 text-xs text-muted">
              Hedef: {r.details.target} · {String(r.details.recipients ?? 0)} kişi
            </p>
          )}
        </div>
      ))}
    </Card>
  );
}
