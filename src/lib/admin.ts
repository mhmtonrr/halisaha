import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient, getAuthUser, requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Giriş yapan kişi uygulama admini mi (istek başına bir sorgu; kendi app_admins satırını RLS ile okur) */
export const isAppAdmin = cache(async (): Promise<boolean> => {
  const user = await getAuthUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data } = await supabase.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return !!data;
});

/**
 * /admin sayfaları ve admin Server Action'ları için. Admin değilse 404 (panelin varlığı belli olmasın).
 * `db`: service role istemcisi (RLS'i atlar) — yalnızca bu kontrolden sonra kullanılır.
 */
export async function requireAdmin() {
  const { supabase, user } = await requireUser();
  if (!(await isAppAdmin())) notFound();
  return { supabase, user, db: createAdminClient() };
}

export type AuditTarget = "user" | "group" | "match" | "feedback" | "report" | "message" | "announcement";

/** Panelden yapılan değişikliği denetim kaydına yazar (hata fırlatmaz: kayıt düşmezse işlem yine geçerli) */
export async function logAdmin(
  adminId: string,
  action: string,
  target: { type: AuditTarget; id?: string | null; label?: string | null },
  details?: Record<string, unknown>,
) {
  try {
    await createAdminClient().from("admin_audit_log").insert({
      admin_id: adminId,
      action,
      target_type: target.type,
      target_id: target.id ?? null,
      target_label: target.label ?? null,
      details: details ?? null,
    });
  } catch {
    // Denetim kaydı yazılamadı; panel işlemini bozma
  }
}

type Db = ReturnType<typeof createAdminClient>;

/** Duyuru hedefi: ikisi de boşsa herkes, yoksa il veya il + ilçe (profildeki bölge) */
export interface AudienceTarget {
  city: string | null;
  district: string | null;
}

/** Hedefteki hesaplar (dondurulmuşlar hariç; notify zaten atlar ama sayı doğru görünsün) */
function audienceQuery(db: Db, t: AudienceTarget, head: boolean) {
  let q = db.from("profiles").select("id", head ? { count: "exact", head: true } : undefined).is("frozen_at", null);
  if (t.city) q = q.eq("city", t.city);
  if (t.city && t.district) q = q.eq("district", t.district);
  return q;
}

export async function audienceCount(db: Db, t: AudienceTarget): Promise<number> {
  const { count } = await audienceQuery(db, t, true);
  return count ?? 0;
}

/** Hedefteki kullanıcı kimlikleri (PostgREST satır sınırı 1000 olduğu için sayfa sayfa) */
export async function audienceIds(db: Db, t: AudienceTarget): Promise<string[]> {
  const ids: string[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await audienceQuery(db, t, false).order("id").range(from, from + page - 1);
    if (error) throw error;
    ids.push(...(data ?? []).map((r) => r.id as string));
    if (!data || data.length < page) return ids;
  }
}
