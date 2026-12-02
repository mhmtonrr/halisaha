"use server";

// Admin paneli Server Action'ları (bkz. docs/admin-paneli.md). Hepsi önce requireAdmin (admin değilse 404),
// sonra service role (`db`) ile çalışır ve logAdmin ile denetim kaydına yazar.

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { logAdmin, requireAdmin } from "@/lib/admin";
import { cardPhotoPath } from "@/lib/card-photo";
import { logoPath } from "@/lib/crest";
import { FEATURED_TAG } from "@/lib/featured-data";
import { recomputeAll } from "@/lib/finalize";
import { announceRole } from "@/lib/membership-notify";
import { later } from "@/lib/notify";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

function fail(path: string, message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}error=${encodeURIComponent(message)}`);
}

function done(path: string, ok: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}ok=${encodeURIComponent(ok)}`);
}

const userPage = (id: string) => `/admin/kullanicilar/${id}`;

/** Gerekçe zorunlu (denetim kaydında görünür) */
function reasonOf(fd: FormData, back: string) {
  const reason = str(fd, "reason").slice(0, 500);
  if (reason.length < 3) fail(back, "Gerekçe yaz (en az 3 karakter)");
  return reason;
}

async function userLabel(db: Awaited<ReturnType<typeof requireAdmin>>["db"], id: string) {
  const { data } = await db.from("profiles").select("display_name").eq("id", id).maybeSingle();
  return (data?.display_name as string | undefined) ?? null;
}

/** Askı süreleri (Supabase Auth ban_duration); "suresiz" ~100 yıl */
const BAN_DURATION: Record<string, { value: string; label: string }> = {
  "1g": { value: "24h", label: "1 gün" },
  "7g": { value: "168h", label: "7 gün" },
  "30g": { value: "720h", label: "30 gün" },
  suresiz: { value: "876000h", label: "süresiz" },
};

/** Askıya al = giriş engeli (Auth ban). Açık oturum yenilenemediği için en geç ~1 saatte düşer; veri kalır. */
export async function suspendUser(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "userId");
  const back = userPage(id);
  if (id === user.id) fail(back, "Kendini askıya alamazsın");
  const duration = BAN_DURATION[str(fd, "duration")];
  if (!duration) fail(back, "Askı süresini seç");
  const reason = reasonOf(fd, back);
  const { error } = await db.auth.admin.updateUserById(id, { ban_duration: duration.value });
  if (error) fail(back, "Askıya alınamadı");
  await logAdmin(user.id, "user.suspend", { type: "user", id, label: await userLabel(db, id) }, { reason, duration: duration.label });
  revalidatePath("/admin", "layout");
  done(back, `Hesap askıya alındı (${duration.label})`);
}

export async function unsuspendUser(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "userId");
  const back = userPage(id);
  const { error } = await db.auth.admin.updateUserById(id, { ban_duration: "none" });
  if (error) fail(back, "Askı kaldırılamadı");
  await logAdmin(user.id, "user.unsuspend", { type: "user", id, label: await userLabel(db, id) });
  revalidatePath("/admin", "layout");
  done(back, "Askı kaldırıldı");
}

/**
 * delete_user_account engel mesajları kullanıcının kendi silmesi için yazıldı ("maçın var…"); panelde admine göre söylenir.
 * Mesajlar 0078'deki raise exception metinleriyle eşleşir; tanınmayan engel olduğu gibi gösterilir.
 */
function deleteBlockedMessage(error: { code?: string; message?: string }) {
  if (error.code !== "P0001" || !error.message) return "Hesap silinemedi";
  if (error.message.startsWith("Oylaması süren bir maçın var"))
    return "Silinemedi: kullanıcının oylaması süren maçı var; oylama bitince tekrar dene";
  if (error.message.startsWith("Tek başına olduğun"))
    return "Silinemedi: kullanıcının tek başına olduğu bir grupta/takımda skor bekleyen veya oylaması süren maç var; önce o bitmeli";
  return `Silinemedi: ${error.message}`;
}

/**
 * Hesabı kalıcı sil ("SİL" + gerekçe). Kurallar kullanıcının kendi silmesiyle aynı (delete_user_account):
 * kaptanlık devri, tek kişilik grubu silme/arşivleme, oylaması süren maç varsa engel.
 */
export async function adminDeleteUser(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "userId");
  const back = userPage(id);
  if (id === user.id) fail(back, "Kendi hesabını buradan silemezsin");
  if (str(fd, "confirm").toLocaleUpperCase("tr") !== "SİL") fail(back, "Onaylamak için kutuya SİL yaz");
  const reason = reasonOf(fd, back);
  const label = await userLabel(db, id);
  const { data, error } = await db.rpc("delete_user_account", { p_uid: id });
  if (error) fail(back, deleteBlockedMessage(error));
  const { heirs = [], deleted = [] } = (data ?? {}) as { heirs?: string[]; deleted?: string[] };
  for (const heir of heirs) announceRole(heir, user.id);
  later(async () => {
    await db.storage.from("avatars").remove([cardPhotoPath(id)]);
    if (deleted.length) await db.storage.from("logos").remove(deleted.map(logoPath));
  });
  await logAdmin(user.id, "user.delete", { type: "user", id, label }, { reason });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done("/admin/kullanicilar", `${label ?? "Kullanıcı"} silindi`);
}

/** Uygunsuz kart adını kaldırır (kart gerçek adı gösterir); group_players kopyasını tetikleyici eşitler */
export async function clearCardName(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "userId");
  const back = userPage(id);
  const { data: before } = await db.from("profiles").select("display_name, card_name").eq("id", id).maybeSingle();
  if (!before?.card_name) fail(back, "Kart adı zaten yok");
  const { error } = await db.from("profiles").update({ card_name: null }).eq("id", id);
  if (error) fail(back, "Kart adı kaldırılamadı");
  await logAdmin(user.id, "user.card_name_clear", { type: "user", id, label: before.display_name as string }, { old: before.card_name });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Kart adı kaldırıldı");
}

/** Uygunsuz kart fotoğrafını kaldırır (profil adresi + depodaki dosya) */
export async function clearCardPhoto(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "userId");
  const back = userPage(id);
  const { error } = await db.from("profiles").update({ photo_url: null }).eq("id", id);
  if (error) fail(back, "Fotoğraf kaldırılamadı");
  await db.storage.from("avatars").remove([cardPhotoPath(id)]);
  await logAdmin(user.id, "user.card_photo_clear", { type: "user", id, label: await userLabel(db, id) });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Kart fotoğrafı kaldırıldı");
}

/**
 * Tüm kapanmış maçları baştan oynatıp rating/kartları yeniden yazar (platform geneli; hesap zaten tüm maçlara bağlı).
 * Yalnızca formül değişince veya veri düzeltilince gerekir.
 */
export async function recomputeRatings() {
  const { user } = await requireAdmin();
  const back = "/admin/kullanicilar";
  const started = Date.now();
  try {
    await recomputeAll();
  } catch (e) {
    fail(back, e instanceof Error && e.message.includes("maç kapandı") ? e.message : "Yeniden hesaplanamadı");
  }
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  await logAdmin(user.id, "rating.recompute", { type: "user", label: "Tüm kullanıcılar" }, { seconds });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, `Rating'ler yeniden hesaplandı (${seconds} sn)`);
}
