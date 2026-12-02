"use server";

// Admin paneli Server Action'ları (bkz. docs/admin-paneli.md). Hepsi önce requireAdmin (admin değilse 404),
// sonra service role (`db`) ile çalışır ve logAdmin ile denetim kaydına yazar.

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { audienceIds, logAdmin, requireAdmin } from "@/lib/admin";
import { cardPhotoPath } from "@/lib/card-photo";
import { logoPath } from "@/lib/crest";
import { canonicalDistrict, formatRegion, isProvince } from "@/lib/regions";
import { FEATURED_TAG } from "@/lib/featured-data";
import { finalizeMatch, recomputeAll } from "@/lib/finalize";
import { cancelSnapshot, notifyMatchCancelled, notifyVotingOpened } from "@/lib/match-notify";
import { announceRole } from "@/lib/membership-notify";
import { later, notify } from "@/lib/notify";
import { text } from "@/lib/notify-rules";
import { REMOVED_TEXT, REPORT_TARGET_LABEL, type ReportTarget } from "@/lib/reports";
import { one } from "@/lib/data";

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

// ---------------------------------------------------------------------------
// Takım/Grup (3a). Kurallar 0080'deki çekirdek fonksiyonlarda; kullanıcı RPC'leri de onları çağırır.
// ---------------------------------------------------------------------------

const groupPage = (id: string) => `/admin/takimlar/${id}`;

/** RPC'nin raise exception metni (P0001) olduğu gibi gösterilir, beklenmeyen hata genel metinle */
function rpcError(error: { code?: string; message?: string }, fallback: string) {
  return error.code === "P0001" && error.message ? error.message : fallback;
}

async function groupRow(db: Awaited<ReturnType<typeof requireAdmin>>["db"], id: string) {
  const { data } = await db.from("groups").select("id, name, kind, city, district, description, logo").eq("id", id).maybeSingle();
  return data as { id: string; name: string; kind: "team" | "community"; city: string | null; district: string | null; description: string | null; logo: string | null } | null;
}

/** Ad, il/ilçe, açıklama (uygunsuz içerik düzeltme). Renk ve logo seçimi kaptanda kalır. */
export async function adminUpdateGroup(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const before = await groupRow(db, id);
  if (!before) fail("/admin/takimlar", "Takım/grup bulunamadı");
  const city = str(fd, "city");
  const fields = {
    name: str(fd, "name").slice(0, 60),
    city: isProvince(city) ? city : null,
    district: canonicalDistrict(city, str(fd, "district")) ?? null,
    description: str(fd, "description").slice(0, 200) || null,
  };
  if (fields.name.length < 2) fail(back, "Ad en az 2 karakter olmalı");
  if (before.kind === "team" && !fields.city) fail(back, "Takımın ilini seç");
  const changed = Object.fromEntries(
    (Object.keys(fields) as (keyof typeof fields)[])
      .filter((k) => fields[k] !== before[k])
      .map((k) => [k, { old: before[k], new: fields[k] }]),
  );
  if (!Object.keys(changed).length) done(back, "Değişiklik yok");
  const { error } = await db.from("groups").update(fields).eq("id", id);
  if (error) fail(back, "Bilgiler kaydedilemedi");
  await logAdmin(user.id, "group.update", { type: "group", id, label: fields.name }, changed);
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Bilgiler kaydedildi");
}

/** Yüklenen/seçilen logoyu kaldırır (otomatik armaya döner; depodaki dosya da silinir) */
export async function adminClearGroupLogo(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const before = await groupRow(db, id);
  if (!before?.logo) fail(back, "Logo zaten yok");
  const { error } = await db.from("groups").update({ logo: null }).eq("id", id);
  if (error) fail(back, "Logo kaldırılamadı");
  await db.storage.from("logos").remove([logoPath(id)]);
  await logAdmin(user.id, "group.logo_clear", { type: "group", id, label: before.name });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Logo kaldırıldı");
}

/** Keşfet'ten gizle (kaptan açamaz; gerekçe zorunlu) / gizlemeyi kaldır (Keşfet ayarı kaptana kalır, kapalı başlar) */
export async function adminSetGroupHidden(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const hide = str(fd, "hidden") === "1";
  const before = await groupRow(db, id);
  if (!before) fail("/admin/takimlar", "Takım/grup bulunamadı");
  const reason = hide ? reasonOf(fd, back) : null;
  const { error } = await db
    .from("groups")
    .update(hide ? { admin_hidden: true, discoverable: false } : { admin_hidden: false })
    .eq("id", id);
  if (error) fail(back, "Kaydedilemedi");
  await logAdmin(user.id, hide ? "group.hide" : "group.unhide", { type: "group", id, label: before.name }, reason ? { reason } : undefined);
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, hide ? "Keşfet'ten gizlendi" : "Gizleme kaldırıldı; Keşfet ayarı kaptana kaldı (şu an kapalı)");
}

async function memberRow(db: Awaited<ReturnType<typeof requireAdmin>>["db"], playerId: string) {
  const { data } = await db.from("group_players").select("display_name, role, group_id").eq("id", playerId).maybeSingle();
  return data as { display_name: string; role: string; group_id: string } | null;
}

/** Rol değiştir; kaptan yapınca eski kaptan yetkili olur. Kişiye "rolün değişti" bildirimi gider. */
export async function adminSetMemberRole(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const playerId = str(fd, "playerId");
  const role = str(fd, "role");
  const [g, m] = await Promise.all([groupRow(db, id), memberRow(db, playerId)]);
  if (!g || !m || m.group_id !== id) fail(back, "Oyuncu bulunamadı");
  if (m.role === role) done(back, "Rol zaten bu");
  const { error } = await db.rpc("apply_member_role", { p_player_id: playerId, p_role: role });
  if (error) fail(back, rpcError(error, "Rol değiştirilemedi"));
  announceRole(playerId, user.id);
  await logAdmin(user.id, "group.member_role", { type: "group", id, label: g.name }, { player: m.display_name, old: m.role, new: role });
  revalidatePath(`/g/${id}`, "layout");
  done(back, `${m.display_name}: rol değişti`);
}

/** Üyeyi çıkarır: hesaplı üye ayrılmış sayılır (geçmişi kalır), maçsız misafir silinir */
export async function adminRemoveMember(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const playerId = str(fd, "playerId");
  const [g, m] = await Promise.all([groupRow(db, id), memberRow(db, playerId)]);
  if (!g || !m || m.group_id !== id) fail(back, "Oyuncu bulunamadı");
  const { error } = await db.rpc("drop_group_member", { p_player_id: playerId });
  if (error) fail(back, rpcError(error, "Oyuncu çıkarılamadı"));
  await logAdmin(user.id, "group.member_remove", { type: "group", id, label: g.name }, { player: m.display_name });
  revalidatePath(`/g/${id}`, "layout");
  done(back, `${m.display_name} çıkarıldı`);
}

/** Kaldır ("KALDIR" + gerekçe): maçı olan takım arşivlenir, diğerleri silinir; açık maç varsa olmaz */
export async function adminCloseGroup(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  if (str(fd, "confirm").toLocaleUpperCase("tr") !== "KALDIR") fail(back, "Onaylamak için kutuya KALDIR yaz");
  const reason = reasonOf(fd, back);
  const g = await groupRow(db, id);
  if (!g) fail("/admin/takimlar", "Takım/grup bulunamadı");
  const { data, error } = await db.rpc("close_group", { p_group: id });
  if (error) fail(back, rpcError(error, "Kaldırılamadı"));
  if (data === "deleted") await db.storage.from("logos").remove([logoPath(id)]);
  await logAdmin(user.id, data === "deleted" ? "group.delete" : "group.archive", { type: "group", id, label: g.name }, { reason });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  if (data === "deleted") done("/admin/takimlar", `${g.name} silindi`);
  done(back, "Arşivlendi (maç geçmişi kalır)");
}

/** Arşivdeki takımı yeniden açar (reopen_team gibi; aktif kaptanı olmayan açılmaz) */
export async function adminReopenGroup(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "groupId");
  const back = groupPage(id);
  const g = await groupRow(db, id);
  if (!g) fail("/admin/takimlar", "Takım/grup bulunamadı");
  const { count } = await db
    .from("group_players")
    .select("id", { count: "exact", head: true })
    .eq("group_id", id)
    .eq("role", "captain")
    .is("left_at", null)
    .not("user_id", "is", null);
  if (!count) fail(back, "Aktif kaptanı olmadığı için yeniden açılamaz");
  const { data, error } = await db.from("groups").update({ archived_at: null }).eq("id", id).not("archived_at", "is", null).select("id");
  if (error) fail(back, "Yeniden açılamadı");
  if (!data?.length) fail(back, "Zaten açık");
  await logAdmin(user.id, "group.reopen", { type: "group", id, label: g.name });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Yeniden açıldı");
}

// ---------------------------------------------------------------------------
// Maçlar (3b). Kurallar 0082'deki fonksiyonlarda; kapanmış maç değişince rating'ler baştan hesaplanır.
// ---------------------------------------------------------------------------

const matchPage = (id: string) => `/admin/maclar/${id}`;

type Db = Awaited<ReturnType<typeof requireAdmin>>["db"];

/** Denetim kaydı etiketi: "Grup adı · 3 Ara 2026" */
async function matchRow(db: Db, id: string) {
  const { data } = await db
    .from("matches")
    .select("id, status, score_a, score_b, played_at, group_id, groups!matches_group_id_fkey(name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const g = Array.isArray(data.groups) ? data.groups[0] : data.groups;
  const date = new Date(data.played_at as string).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" });
  return { ...data, label: `${(g as { name: string } | null)?.name ?? "?"} · ${date}` };
}

/** Kapanmış maç değişti: tüm rating'ler baştan; olmazsa admin Kullanıcılar sayfasından elle çalıştırır */
async function recomputeAfterChange(): Promise<string> {
  try {
    await recomputeAll();
    return "rating'ler yeniden hesaplandı";
  } catch {
    return "rating'ler yeniden hesaplanamadı: Kullanıcılar sayfasından elle hesapla";
  }
}

/** İptal (toplanan/planlı maç; gerekçe zorunlu, maç sayfasında "Yönetim: …" görünür). Katılanlara bildirim gider. */
export async function adminCancelMatch(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "matchId");
  const back = matchPage(id);
  const reason = reasonOf(fd, back);
  const m = await matchRow(db, id);
  if (!m) fail("/admin/maclar", "Maç bulunamadı");
  const snap = await cancelSnapshot(db, id);
  const { error } = await db.rpc("cancel_match_core", { p_match: id, p_reason: `Yönetim: ${reason}`.slice(0, 200), p_by: user.id });
  if (error) fail(back, rpcError(error, "Maç iptal edilemedi"));
  if (snap) later(() => notifyMatchCancelled(db, snap, user.id));
  await logAdmin(user.id, "match.cancel", { type: "match", id, label: m.label }, { reason });
  revalidatePath("/", "layout");
  done(back, "Maç iptal edildi");
}

/** Oylamayı şimdi kapatır (en az oy şartı ve bağlı maç engeli adminde yok); sonuçlar açıklanır */
export async function adminCloseVoting(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "matchId");
  const back = matchPage(id);
  const m = await matchRow(db, id);
  if (!m) fail("/admin/maclar", "Maç bulunamadı");
  if (m.status !== "voting") fail(back, "Maç oylamada değil");
  let closed = false;
  try {
    closed = await finalizeMatch(id);
  } catch {
    fail(back, "Oylama kapatılamadı");
  }
  if (!closed) fail(back, "Oylama kapatılamadı (veri değişiyor olabilir); tekrar dene");
  await logAdmin(user.id, "match.close_voting", { type: "match", id, label: m.label });
  revalidatePath("/", "layout");
  revalidateTag(FEATURED_TAG);
  done(back, "Oylama kapandı, sonuçlar açıklandı");
}

/**
 * Skor düzeltme: oylamadaki/kapanmış maçta skor (bağlı maçta iki taraf); kapanmışta rating'ler baştan hesaplanır.
 * Bağlı maç skor bekliyor veya uyuşmuyorsa iki tarafın skorunu yazıp oylamayı açar.
 */
export async function adminSetScore(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "matchId");
  const back = matchPage(id);
  const a = Number(str(fd, "scoreA"));
  const b = Number(str(fd, "scoreB"));
  if (!Number.isInteger(a) || !Number.isInteger(b) || str(fd, "scoreA") === "" || str(fd, "scoreB") === "") fail(back, "Skoru gir");
  const reason = reasonOf(fd, back);
  const m = await matchRow(db, id);
  if (!m) fail("/admin/maclar", "Maç bulunamadı");
  const { data: state, error } = await db.rpc("admin_set_match_score", { p_match: id, p_a: a, p_b: b });
  if (error) fail(back, rpcError(error, "Skor kaydedilemedi"));
  if (state === "opened") later(() => notifyVotingOpened(db, id, user.id));
  const note = state === "closed" ? `; ${await recomputeAfterChange()}` : state === "opened" ? "; oylama açıldı" : "";
  await logAdmin(
    user.id,
    "match.score",
    { type: "match", id, label: m.label },
    { reason, old: m.score_a == null ? null : `${m.score_a}-${m.score_b}`, new: `${a}-${b}`, state },
  );
  revalidatePath("/", "layout");
  if (state === "closed") revalidateTag(FEATURED_TAG);
  done(back, `Skor ${a}-${b} oldu${note}`);
}

/** Sonucu sıfırla ("SIFIRLA" + gerekçe): skor, oylar ve sonuçlar silinir, maç planlıya döner; yetkilisi sonucu yeniden girer */
export async function adminResetMatch(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "matchId");
  const back = matchPage(id);
  if (str(fd, "confirm").toLocaleUpperCase("tr") !== "SIFIRLA") fail(back, "Onaylamak için kutuya SIFIRLA yaz");
  const reason = reasonOf(fd, back);
  const m = await matchRow(db, id);
  if (!m) fail("/admin/maclar", "Maç bulunamadı");
  const { data: wasClosed, error } = await db.rpc("admin_reset_match", { p_match: id });
  if (error) fail(back, rpcError(error, "Sonuç sıfırlanamadı"));
  const note = wasClosed ? `; ${await recomputeAfterChange()}` : "";
  await logAdmin(user.id, "match.reset", { type: "match", id, label: m.label }, { reason, old_status: m.status, old: m.score_a == null ? null : `${m.score_a}-${m.score_b}` });
  revalidatePath("/", "layout");
  if (wasClosed) revalidateTag(FEATURED_TAG);
  done(back, `Sonuç sıfırlandı, maç planlıya döndü${note}`);
}

// ---------------------------------------------------------------------------
// Geri bildirim kutusu
// ---------------------------------------------------------------------------

const FEEDBACK_STATUSES = ["yeni", "okundu", "cozuldu"] as const;
const FEEDBACK_STATUS_LABEL: Record<string, string> = { yeni: "yeni", okundu: "okundu", cozuldu: "çözüldü" };

/** Geri bildirimin durumu ve admin notu (not yalnızca panelde görünür, kullanıcıya gitmez) */
export async function adminUpdateFeedback(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "feedbackId");
  // Liste filtreleriyle aynı sayfaya dönülür
  const rawBack = str(fd, "back");
  const back = rawBack.startsWith("/admin/geri-bildirim") ? rawBack : "/admin/geri-bildirim";
  const status = str(fd, "status");
  if (!(FEEDBACK_STATUSES as readonly string[]).includes(status)) fail(back, "Durumu seç");
  const hasNote = fd.has("note");
  const note = str(fd, "note");
  if (note.length > 1000) fail(back, "Not en fazla 1000 karakter olabilir");
  const { data: old } = await db
    .from("feedback")
    .select("status, admin_note, message, user:profiles(display_name)")
    .eq("id", id)
    .maybeSingle();
  if (!old) fail(back, "Geri bildirim bulunamadı");
  const newNote = hasNote ? note || null : ((old.admin_note as string | null) ?? null);
  if (old.status === status && (old.admin_note ?? null) === newNote) done(back, "Değişiklik yok");
  const { error } = await db.from("feedback").update({ status, admin_note: newNote }).eq("id", id);
  if (error) fail(back, "Kaydedilemedi");
  const who = (one(old.user) as { display_name?: string } | null)?.display_name ?? "Silinmiş kullanıcı";
  const label = `${who}: ${String(old.message).replace(/\s+/g, " ").slice(0, 40)}`;
  const details: Record<string, unknown> = {};
  if (old.status !== status) details.status = `${FEEDBACK_STATUS_LABEL[old.status as string] ?? old.status} → ${FEEDBACK_STATUS_LABEL[status]}`;
  if ((old.admin_note ?? null) !== newNote) details.note = newNote ?? "(silindi)";
  await logAdmin(user.id, "feedback.update", { type: "feedback", id, label }, details);
  revalidatePath("/admin", "layout");
  done(back, old.status !== status ? `Durum: ${FEEDBACK_STATUS_LABEL[status]}` : "Not kaydedildi");
}

// ---------------------------------------------------------------------------
// Şikayetler
// ---------------------------------------------------------------------------

const REPORT_STATUS_LABEL: Record<string, string> = { yeni: "açık", cozuldu: "çözüldü", reddedildi: "reddedildi" };

/**
 * Şikayet kararı (çöz/reddet) ve admin notu. Karar kesindir: kapanmış şikayet yeniden açılmaz (not düzenlenebilir).
 * Açıktan kapanınca yalnızca şikayet edene "Şikayetin incelendi" bildirimi gider; şikayet edilene hiçbir şey gitmez.
 */
export async function adminUpdateReport(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "reportId");
  const rawBack = str(fd, "back");
  const back = rawBack.startsWith("/admin/sikayetler") ? rawBack : "/admin/sikayetler";
  const status = str(fd, "status");
  if (!(status in REPORT_STATUS_LABEL)) fail(back, "Durumu seç");
  const hasNote = fd.has("note");
  const note = str(fd, "note");
  if (note.length > 1000) fail(back, "Not en fazla 1000 karakter olabilir");
  const { data: old } = await db
    .from("reports")
    .select("status, admin_note, reporter_id, target_type, target_label")
    .eq("id", id)
    .maybeSingle();
  if (!old) fail(back, "Şikayet bulunamadı");
  if (old.status !== "yeni" && status !== old.status) fail(back, "Karar verilmiş şikayet yeniden açılamaz");
  const newNote = hasNote ? note || null : ((old.admin_note as string | null) ?? null);
  if (old.status === status && (old.admin_note ?? null) === newNote) done(back, "Değişiklik yok");
  const closing = old.status === "yeni" && status !== "yeni";
  const { error } = await db
    .from("reports")
    .update({
      status,
      admin_note: newNote,
      ...(closing ? { resolved_at: new Date().toISOString(), resolved_by: user.id } : {}),
    })
    .eq("id", id);
  if (error) fail(back, "Kaydedilemedi");

  const type = old.target_type as ReportTarget;
  const label = `${REPORT_TARGET_LABEL[type] ?? type}: ${old.target_label}`;
  const details: Record<string, unknown> = {};
  if (old.status !== status) details.status = `${REPORT_STATUS_LABEL[old.status as string]} → ${REPORT_STATUS_LABEL[status]}`;
  if ((old.admin_note ?? null) !== newNote) details.note = newNote ?? "(silindi)";
  await logAdmin(user.id, "report.update", { type: "report", id, label }, details);

  if (closing && old.reporter_id) {
    const about = type === "user" || type === "group" ? `“${old.target_label}”` : "Bir mesaj";
    const content = text.reportReviewed(id, about, status === "cozuldu");
    later(async () => {
      await notify([old.reporter_id as string], "report", content);
    });
  }
  revalidatePath("/admin", "layout");
  done(back, closing ? `Şikayet ${REPORT_STATUS_LABEL[status]}; şikayet edene bildirildi` : "Not kaydedildi");
}

/**
 * Şikayet edilen mesajı kaldırır: sohbette "Bu mesaj yönetim tarafından kaldırıldı" görünür, metnin kopyası şikayette kalır.
 * Şikayeti kendiliğinden çözmez (ayrıca Çöz denir). Özel mesajda son mesajsa konuşma önizlemesi de değişir.
 */
export async function adminRemoveMessage(fd: FormData) {
  const { db, user } = await requireAdmin();
  const id = str(fd, "reportId");
  const rawBack = str(fd, "back");
  const back = rawBack.startsWith("/admin/sikayetler") ? rawBack : "/admin/sikayetler";
  const reason = reasonOf(fd, back);
  const { data: report } = await db
    .from("reports")
    .select("target_type, target_label, message_body, group_message_id, dm_message_id")
    .eq("id", id)
    .maybeSingle();
  if (!report) fail(back, "Şikayet bulunamadı");
  const isGroup = report.target_type === "group_message";
  const messageId = (isGroup ? report.group_message_id : report.dm_message_id) as number | null;
  if (!isGroup && report.target_type !== "dm_message") fail(back, "Bu şikayet bir mesaj hakkında değil");
  if (!messageId) fail(back, "Mesaj artık yok");
  const table = isGroup ? "group_messages" : "dm_messages";
  const { data: msg } = await db
    .from(table)
    .select(isGroup ? "id, deleted_at" : "id, deleted_at, thread_id")
    .eq("id", messageId)
    .maybeSingle<{ id: number; deleted_at: string | null; thread_id?: string }>();
  if (!msg) fail(back, "Mesaj artık yok");
  if (msg.deleted_at) fail(back, "Mesaj zaten silinmiş");
  const { error } = await db
    .from(table)
    .update({ deleted_at: new Date().toISOString(), body: "—", removed_by_admin: true })
    .eq("id", messageId)
    .is("deleted_at", null);
  if (error) fail(back, "Mesaj kaldırılamadı");
  if (!isGroup && msg.thread_id) {
    // Önizleme yalnızca arada yeni mesaj gelmediyse değişir: okunan last_message_at hâlâ aynıysa yazılır
    // (send_dm mesajı ve last_message_at'i aynı işlemde yazar; yarışta güncelleme boşa düşer, yeni önizleme ezilmez)
    const { data: thread } = await db.from("dm_threads").select("last_message_at").eq("id", msg.thread_id).maybeSingle();
    const { count } = await db
      .from("dm_messages")
      .select("id", { count: "exact", head: true })
      .eq("thread_id", msg.thread_id)
      .gt("id", messageId);
    if (!count && thread) {
      await db
        .from("dm_threads")
        .update({ last_body: REMOVED_TEXT })
        .eq("id", msg.thread_id)
        .eq("last_message_at", thread.last_message_at as string);
    }
  }
  const preview = String(report.message_body ?? "").replace(/\s+/g, " ").slice(0, 40);
  await logAdmin(user.id, "message.remove", { type: "message", id: String(messageId), label: `${report.target_label}: ${preview}` }, { reason });
  revalidatePath("/admin", "layout");
  done(back, "Mesaj kaldırıldı; şikayeti ayrıca çözmeyi unutma");
}

// ---------------------------------------------------------------------------
// Duyuru
// ---------------------------------------------------------------------------

/** notify alıcı listesini sorgu adresine koyduğu için (in-filtresi) parça parça gönderilir */
const ANNOUNCE_CHUNK = 200;

/**
 * Duyuru: herkese / bir ile / il + ilçeye bildirim kutusu + push (tercihle kapatılamaz).
 * Kayıt `announcements`'a yazılır; gönderim yanıt döndükten sonra (later) parça parça yapılır.
 */
export async function adminSendAnnouncement(fd: FormData) {
  const { db, user } = await requireAdmin();
  const rawCity = str(fd, "city");
  const city = rawCity && isProvince(rawCity) ? rawCity : null;
  const district = city ? canonicalDistrict(city, str(fd, "district")) : null;
  const target = new URLSearchParams();
  if (city) target.set("il", city);
  if (district) target.set("ilce", district);
  const back = `/admin/duyuru${target.size ? `?${target}` : ""}`;
  if (rawCity && !city) fail(back, "İl geçersiz");

  const title = str(fd, "title").replace(/\s+/g, " ");
  const body = str(fd, "body");
  if (title.length < 3 || title.length > 80) fail(back, "Başlık 3-80 karakter olmalı");
  if (body.length < 3 || body.length > 300) fail(back, "Metin 3-300 karakter olmalı");
  const rawUrl = str(fd, "url");
  // Yalnızca uygulama içi adres (dışarı bağlantı bildirimden açılmasın)
  const url = rawUrl || "/";
  if (!url.startsWith("/") || url.startsWith("//") || url.length > 200) fail(back, "Bağlantı / ile başlayan uygulama içi bir adres olmalı (ör. /kesfet)");

  let ids: string[];
  try {
    ids = await audienceIds(db, { city, district });
  } catch {
    fail(back, "Alıcılar bulunamadı");
  }
  if (!ids.length) fail(back, "Bu bölgede kullanıcı yok");
  const expected = Number(str(fd, "expected"));
  // Form açıldıktan sonra sayı çok değiştiyse (ör. yanlış bölge) admin bir daha görsün
  if (Number.isFinite(expected) && expected > 0 && Math.abs(ids.length - expected) > Math.max(5, expected * 0.1)) {
    fail(back, `Alıcı sayısı değişti (${expected} → ${ids.length}); kontrol edip yeniden gönder`);
  }

  const { data: row, error } = await db
    .from("announcements")
    .insert({ title, body, url, city, district, recipients: ids.length, created_by: user.id })
    .select("id")
    .single();
  if (error || !row) fail(back, "Duyuru kaydedilemedi");
  const where = city ? formatRegion(city, district) : "Herkes";
  await logAdmin(user.id, "announcement.send", { type: "announcement", id: row.id as string, label: title }, { target: where, recipients: ids.length });

  const content = { title: `📢 ${title}`, body, url, tag: `announcement:${row.id}` };
  later(async () => {
    for (let i = 0; i < ids.length; i += ANNOUNCE_CHUNK) await notify(ids.slice(i, i + ANNOUNCE_CHUNK), "announcement", content);
  });
  revalidatePath("/admin", "layout");
  done("/admin/duyuru", `Duyuru gönderiliyor: ${where}, ${ids.length} kişi`);
}
