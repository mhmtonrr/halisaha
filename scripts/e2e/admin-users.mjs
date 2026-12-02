// Admin paneli 1-2 (pano, kullanıcılar, denetim kaydı): admin olmayan 404 alır ve menüde bağlantı görmez; pano sayıları,
// sekmeler, kullanıcı arama/filtre/sıralama, detay, kart adı/foto kaldırma, askı (giriş engeli → kaldırma), hesap silme
// (engel, yanlış onay, gerekçe), rating yeniden hesaplama, kendi sayfasında askı/silme yok, her işlem denetim kaydında.
// Canlı Supabase'e karşı çalışır; test verisini (denetim kaydı satırları dahil) sonunda siler.
import { createRequire } from "module";
import fs from "fs";
import { removeTestUsers } from "./cleanup.mjs";
const PROJ = process.cwd();
const require = createRequire(PROJ + "/package.json");
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const SHOTS = process.argv[2] ?? "/tmp/halisaha-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(PROJ + "/.env.local", "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";
let failed = 0;
const check = (label, cond) => { console.log(cond ? "  ✓" : "  ✗ HATA:", label); if (!cond) failed++; };
const has = (t, x) => t.toLocaleLowerCase("tr").includes(x.toLocaleLowerCase("tr"));

// Aramada yalnızca bu koşunun kullanıcıları çıksın diye adlarda ortak, rastgele bir iz
const TOK = "Qz" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6);
const names = [`Ayla Yönetici ${TOK}`, `Tarık Hedef ${TOK}`, `Nevin Normal ${TOK}`, `Deniz Silinecek ${TOK}`];
const users = []; let browser; let adminId = null;
try {
  for (const [i, n] of names.entries()) {
    const email = `e2e-admusr-${Date.now()}-${i}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: n } });
    if (error) throw error;
    await admin.from("profiles").update({ city: "İstanbul", preferred_position: "MID", onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
    users.push({ id: data.user.id, email, password, name: n });
  }
  const [A, T, N, D] = users;
  adminId = A.id;
  { const { error } = await admin.from("app_admins").insert({ user_id: A.id }); if (error) throw error; }
  // Hedef: kart adı, kart fotoğrafı (depoda gerçek dosya), rating, takım kaptanı
  await admin.from("profiles").update({ card_name: `KartAdi${TOK}` }).eq("id", T.id);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  { const { error } = await admin.storage.from("avatars").upload(`${T.id}/card`, png, { contentType: "image/png", upsert: true }); if (error) throw error; }
  await admin.from("profiles").update({ photo_url: `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${T.id}/card?v=1` }).eq("id", T.id);
  { const { error } = await admin.from("user_ratings").upsert([
    { user_id: T.id, overall: 88, raw: 88, matches_played: 7 },
    { user_id: N.id, overall: 55, raw: 55, matches_played: 2 },
  ]); if (error) throw error; }
  const TEAM = (await admin.from("groups").insert({ name: `E2E Admin Takımı ${TOK}`, kind: "team", city: "İstanbul", created_by: T.id }).select("id").single()).data.id;
  // Deniz: 40 gün önce kayıtlı, hiç girmemiş → "30+ gündür girmeyen" (diğerleri testte giriş yapıyor)
  await admin.from("profiles").update({ created_at: new Date(Date.now() - 40 * 864e5).toISOString() }).eq("id", D.id);
  // Deniz: oylaması süren maçı var → silme engellenir
  const DG = (await admin.from("groups").insert({ name: `E2E Silme Grubu ${TOK}`, created_by: D.id }).select("id").single()).data.id;
  await admin.from("group_players").insert({ group_id: DG, user_id: N.id, display_name: N.name, position: "MID" });
  const dgp = async (u) => (await admin.from("group_players").select("id").eq("group_id", DG).eq("user_id", u.id).single()).data.id;
  const VM = (await admin.from("matches").insert({ group_id: DG, played_at: new Date(Date.now() - 2 * 3600e3).toISOString(), created_by: D.id, kind: "internal", status: "voting", team_size: 5, score_a: 1, score_b: 0, voting_deadline: new Date(Date.now() + 864e5).toISOString() }).select("id").single()).data.id;
  const row = (p, team) => ({ match_id: VM, player_id: p, team, goals: 0, assists: 0, saves: 0, position: null, is_goalkeeper: false });
  await admin.from("match_players").insert([row(await dgp(D), "A"), row(await dgp(N), "B")]);

  browser = await chromium.launch();
  const errors = [];
  const ctx = async () => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.on("pageerror", (e) => { errors.push(e.message); console.log("  [sayfa hatası]", e.message); });
    return page;
  };
  const login = async (page, u) => {
    await page.goto(BASE + "/login"); await page.fill('input[type="email"]', u.email); await page.fill('input[type="password"]', u.password);
    await page.click('form button:has-text("Giriş yap")');
  };
  const open = async (u) => { const p = await ctx(); await login(p, u); await p.waitForURL(BASE + "/"); return p; };
  const body = async (p) => p.locator("body").innerText();
  const menuLinks = async (p) => {
    await p.click('button[aria-label="Menüyü aç"]');
    const dlg = p.getByRole("dialog");
    await dlg.locator("text=Ayarlar").first().waitFor({ timeout: 10000 });
    await p.waitForTimeout(800); // menü verisi (isAdmin) sunucudan gelir
    return dlg;
  };
  const auditHas = async (action, targetId) => {
    const { data } = await admin.from("admin_audit_log").select("id, details").eq("admin_id", A.id).eq("action", action).eq("target_id", targetId);
    return data?.[0] ?? null;
  };
  /**
   * Formu gönderip sonucu bekler. Adreste önceki işlemin ?ok= değeri olabilir: önce işlemin (POST) yanıtını,
   * sonra adresin değişmesini ve sayfa gövdesinin çizilmesini bekler (admin-groups-matches ile aynı).
   */
  const submit = async (p, button, { form = p, timeout = 30000 } = {}) => {
    const before = p.url();
    await Promise.all([
      p.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(BASE), { timeout }),
      form.locator("button", { hasText: button }).last().click(),
    ]);
    await p.waitForFunction((old) => location.href !== old && /[?&](ok|error)=/.test(location.href), before, { timeout: 15000 }).catch(() => {});
    await p.waitForURL(/[?&](ok|error)=/, { timeout: 15000 });
    await p.waitForLoadState("networkidle").catch(() => {});
    await p.waitForFunction(() => document.body.innerText.length > 400, null, { timeout: 15000 }).catch(() => {});
  };

  // 1) Admin olmayan: panel 404, menüde bağlantı yok
  const nP = await open(N);
  const r404 = await nP.goto(`${BASE}/admin`);
  check("admin olmayan /admin'de 404 alır", r404?.status() === 404 && has(await body(nP), "Sayfa bulunamadı"));
  const r404b = await nP.goto(`${BASE}/admin/kullanicilar/${T.id}`);
  check("admin olmayan kullanıcı detayında da 404", r404b?.status() === 404 && !has(await body(nP), T.email));
  await nP.goto(BASE + "/");
  const nDlg = await menuLinks(nP);
  check("admin olmayanın menüsünde 'Admin paneli' yok", (await nDlg.locator("a", { hasText: "Admin paneli" }).count()) === 0);

  // 2) Admin: menüden panele, pano sayıları, sekmeler
  const aP = await open(A);
  const aDlg = await menuLinks(aP);
  await aDlg.locator("a", { hasText: "Admin paneli" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("adminin menüsünde 'Admin paneli' var", (await aDlg.locator("a", { hasText: "Admin paneli" }).count()) === 1);
  await aDlg.locator("a", { hasText: "Admin paneli" }).click();
  await aP.waitForURL(BASE + "/admin");
  const { count: profCount } = await admin.from("profiles").select("id", { count: "exact", head: true });
  const { count: fbCount } = await admin.from("feedback").select("id", { count: "exact", head: true }).eq("status", "yeni");
  const dash = await body(aP);
  check("pano: kullanıcı sayısı veritabanıyla aynı", has(dash, "Kullanıcı") && dash.includes(profCount.toLocaleString("tr-TR")));
  check("pano: kutucuklar ve son işlemler", ["Takım", "Yaklaşan maç", "Son 7 gün açılan maç", "Yeni geri bildirim", "Açık şikayet", "Son işlemler"].every((x) => has(dash, x)) && dash.includes(String(fbCount)));
  await aP.screenshot({ path: `${SHOTS}/300-admin-pano.png`, fullPage: true });
  for (const [label, path] of [["Kullanıcılar", "/admin/kullanicilar"], ["Takım/Grup", "/admin/takimlar"], ["Maçlar", "/admin/maclar"], ["Şikayetler", "/admin/sikayetler"], ["Geri bildirim", "/admin/geri-bildirim"], ["Duyuru", "/admin/duyuru"], ["Kayıt", "/admin/kayit"], ["Pano", "/admin"]]) {
    await aP.locator("nav a", { hasText: label }).first().click();
    await aP.waitForURL(BASE + path, { timeout: 15000 });
    const t = await body(aP);
    check(`sekme '${label}' açılır, hata yok`, !has(t, "Sayfa bulunamadı") && !has(t, "Bir şeyler ters gitti") && !has(t, "Application error"));
  }

  // 3) Arama, filtre, sıralama
  const search = async (qs) => { await aP.goto(`${BASE}/admin/kullanicilar?${qs}`); return body(aP); };
  let t = await search(`q=${TOK}`);
  check("aramada bu koşunun 4 kullanıcısı (ad ile)", has(t, "Sonuçlar (4)") && names.every((n) => has(t, n)));
  await aP.screenshot({ path: `${SHOTS}/301-admin-kullanici-arama.png`, fullPage: true });
  t = await search(`q=${encodeURIComponent(T.email)}`);
  check("e-postayla arama tek kişiyi bulur", has(t, "Sonuçlar (1)") && has(t, T.name));
  t = await search(`q=KartAdi${TOK}`);
  check("kart adıyla arama bulur, satırda 'kart:' görünür", has(t, "Sonuçlar (1)") && has(t, `kart: KartAdi${TOK}`));
  t = await search(`q=${TOK}%25`);
  check("% düz karakter: joker gibi davranmaz", has(t, "Kullanıcı bulunamadı"));
  t = await search(`q=${TOK}&sira=rating`);
  const order = names.map((n) => t.indexOf(n));
  check("rating sıralaması: 88 → 55 → rating'siz", order[1] >= 0 && order[1] < order[2] && order[2] < order[0] && order[2] < order[3] && has(t, "Rating 88 · 7 maç") && has(t, "Henüz maçı yok"));
  t = await search(`q=${TOK}&filtre=pasif`);
  check("'30+ gündür girmeyen' yalnızca hiç girmeyen Deniz", has(t, "Sonuçlar (1)") && has(t, D.name));
  await aP.locator("a", { hasText: "Askıda" }).first().click();
  await aP.waitForURL(/filtre=askida/);
  t = await body(aP);
  check("filtre çipi aramayı korur; askıda kimse yok", aP.url().includes(`q=${TOK}`) && has(t, "Kullanıcı bulunamadı"));

  // 4) Detay
  await aP.goto(`${BASE}/admin/kullanicilar?q=${TOK}`);
  await aP.locator("a", { hasText: T.name }).click();
  await aP.waitForURL(`${BASE}/admin/kullanicilar/${T.id}`);
  t = await body(aP);
  check("detay: e-posta, giriş yolu şifre, bölge, rating", has(t, T.email) && has(t, "şifre") && has(t, "İstanbul") && has(t, "88 · 7 maç"));
  check("detay: takım üyeliği ve rolü", has(t, `E2E Admin Takımı ${TOK}`) && has(t, "Takım ·") && has(t, "Takım ve gruplar (1)"));
  check("detay: kart adı ve fotoğraf kaldırma düğmeleri", has(t, `Kart adı: KartAdi${TOK}`) && has(t, "Kart fotoğrafı"));
  check("detay: askı ve silme bölümleri", has(t, "Askıya al") && has(t, "Hesabı sil"));
  await aP.screenshot({ path: `${SHOTS}/302-admin-kullanici-detay.png`, fullPage: true });

  // 5) Kart adı ve fotoğraf kaldırma
  await submit(aP, "Kaldır", { form: aP.locator("form", { hasText: "Kart adı:" }) });
  check("kart adı kaldırıldı (mesaj + veritabanı)", has(await body(aP), "Kart adı kaldırıldı") && (await admin.from("profiles").select("card_name").eq("id", T.id).single()).data.card_name === null);
  await submit(aP, "Kaldır", { form: aP.locator("form", { hasText: "Kart fotoğrafı" }) });
  const { data: files } = await admin.storage.from("avatars").list(T.id);
  check("kart fotoğrafı kaldırıldı (mesaj, profil, depodaki dosya)", has(await body(aP), "Kart fotoğrafı kaldırıldı") && (await admin.from("profiles").select("photo_url").eq("id", T.id).single()).data.photo_url === null && !(files ?? []).some((f) => f.name === "card"));
  check("kart bölümü boş: 'Özel kart adı veya fotoğraf yok'", has(await body(aP), "Özel kart adı veya fotoğraf yok"));

  // 6) Askı: sunucu gerekçe kontrolü, askıya alma, giriş engeli, filtre, kaldırma
  const tP = await open(T); // askıdan önce açık oturum
  await aP.goto(`${BASE}/admin/kullanicilar/${T.id}`);
  await aP.locator("summary", { hasText: "Askıya al" }).click();
  await aP.locator('label:has-text("1 gün")').click();
  // Tarayıcı kontrolünü aşıp sunucunun da gerekçeyi istediğini dene
  await aP.locator('form:has(input[name="duration"]) input[name="reason"]').evaluate((el) => { el.removeAttribute("required"); el.removeAttribute("minlength"); el.value = "ab"; });
  await submit(aP, "Askıya al");
  check("kısa gerekçeyle askı reddedilir (sunucu)", has(await body(aP), "Gerekçe yaz") && !(await admin.auth.admin.getUserById(T.id)).data.user.banned_until);
  await aP.goto(`${BASE}/admin/kullanicilar/${T.id}`);
  await aP.locator("summary", { hasText: "Askıya al" }).click();
  await aP.locator('label:has-text("1 gün")').click();
  await aP.fill('form:has(input[name="duration"]) input[name="reason"]', "E2E test askısı");
  await submit(aP, "Askıya al");
  t = await body(aP);
  const banned = (await admin.auth.admin.getUserById(T.id)).data.user.banned_until;
  const hours = banned ? (new Date(banned).getTime() - Date.now()) / 3600e3 : 0;
  check("askıya alındı: mesaj, rozet, bitiş ~24 saat", has(t, "Hesap askıya alındı (1 gün)") && has(t, "Askıda") && has(t, "Askı bitişi") && hours > 23 && hours < 25);
  check("askıdayken 'Askıyı kaldır' düğmesi", has(t, "Askıyı kaldır"));
  await aP.screenshot({ path: `${SHOTS}/303-admin-askida.png`, fullPage: true });
  const sus = await auditHas("user.suspend", T.id);
  check("denetim: askı gerekçe ve süreyle", sus?.details?.reason === "E2E test askısı" && sus?.details?.duration === "1 gün");
  const loginP = await ctx();
  await login(loginP, T);
  await loginP.locator("text=Hesabın askıya alındı").waitFor({ timeout: 15000 }).catch(() => {});
  check("askıdaki kişi giriş yapamaz: 'Hesabın askıya alındı'", has(await body(loginP), "Hesabın askıya alındı") && loginP.url().includes("/login"));
  await loginP.screenshot({ path: `${SHOTS}/304-askida-giris.png`, fullPage: true });
  await loginP.goto(`${BASE}/login?error=askida`);
  check("Google dönüşü (?error=askida) aynı mesajı gösterir", has(await body(loginP), "Hesabın askıya alındı"));
  // Açık oturum: token süresi dolana dek (~1 saat) çalışır, sayfa yine açılır (bilinen davranış; sadece çökmediğini gör)
  await tP.goto(BASE + "/");
  check("askı öncesi açık oturum çökmez", !has(await body(tP), "Application error"));
  t = await search(`q=${TOK}&filtre=askida`);
  check("'Askıda' filtresi ve listede rozet", has(t, "Sonuçlar (1)") && has(t, T.name) && has(t, "Askıda"));
  await aP.goto(`${BASE}/admin/kullanicilar/${T.id}`);
  await submit(aP, "Askıyı kaldır");
  t = await body(aP);
  check("askı kaldırıldı", has(t, "Askı kaldırıldı") && !has(t, "Askı bitişi") && !(await admin.auth.admin.getUserById(T.id)).data.user.banned_until?.startsWith("2"));
  check("denetim: askı kaldırma", !!(await auditHas("user.unsuspend", T.id)));
  const t2 = await ctx();
  await login(t2, T);
  await t2.waitForURL(BASE + "/", { timeout: 20000 }).catch(() => {});
  check("askı kalkınca giriş yapabilir", t2.url() === BASE + "/");

  // 7) Kendi sayfası: askı/silme yok
  await aP.goto(`${BASE}/admin/kullanicilar/${A.id}`);
  t = await body(aP);
  check("kendi sayfasında 'Admin' rozeti, askı/silme yok", has(t, "Admin") && !has(t, "Askıya al") && !has(t, "Hesabı sil"));

  // 8) Hesap silme: yanlış onay, oylama engeli, sonra silme
  const del = async (confirm, reason = "E2E test silmesi") => {
    await aP.goto(`${BASE}/admin/kullanicilar/${D.id}`);
    await aP.locator("summary", { hasText: "Hesabı sil" }).click();
    await aP.fill('form:has(input[name="confirm"]) input[name="reason"]', reason);
    await aP.fill('input[name="confirm"]', confirm);
    await submit(aP, "Hesabı kalıcı olarak sil");
    return body(aP);
  };
  const exists = async (u) => !!(await admin.auth.admin.getUserById(u.id)).data?.user;
  t = await del("evet");
  check("yanlış onayla silinmez", has(t, "SİL yaz") && (await exists(D)));
  t = await del("SİL");
  check("oylaması süren maçı olan silinmez, admine göre mesaj", has(t, "kullanıcının oylaması süren maçı var") && (await exists(D)));
  await admin.from("matches").update({ status: "closed", voting_deadline: null }).eq("id", VM);
  t = await del("sil");
  check("küçük harf 'sil' kabul: liste sayfasına döner, mesaj", aP.url().includes("/admin/kullanicilar?") && has(t, `${D.name} silindi`));
  check("auth hesabı silindi", !(await exists(D)));
  const { data: heir } = await admin.from("group_players").select("role").eq("group_id", DG).eq("user_id", N.id).single();
  check("kaptanlık kalan üyeye geçti", heir?.role === "captain");
  const delLog = (await admin.from("admin_audit_log").select("target_label, details").eq("admin_id", A.id).eq("action", "user.delete").eq("target_id", D.id)).data?.[0];
  check("denetim: silinen kişinin adı ve gerekçe kalır", delLog?.target_label === D.name && delLog?.details?.reason === "E2E test silmesi");
  t = await search(`q=${TOK}`);
  check("silinen aramada yok", has(t, "Sonuçlar (3)") && !has(t, D.name));

  // 9) Rating yeniden hesaplama (platform geneli)
  await aP.goto(`${BASE}/admin/kullanicilar`);
  await submit(aP, "yeniden hesapla", { timeout: 180000 });
  await aP.locator("text=yeniden hesaplandı (").waitFor({ timeout: 15000 }).catch(() => {});
  t = await body(aP);
  check("rating'ler yeniden hesaplandı (süre ile)", /Rating'ler yeniden hesaplandı \([\d.,]+ sn\)/.test(t));
  check("denetim: rating yeniden hesaplama", !!(await admin.from("admin_audit_log").select("id").eq("admin_id", A.id).eq("action", "rating.recompute")).data?.length);

  // 10) Denetim kaydı ve panodaki son işlemler
  await aP.goto(`${BASE}/admin/kayit`);
  t = await body(aP);
  check("kayıt: tüm işlemler Türkçe etiketle", ["Askıya alındı", "Askı kaldırıldı", "Kart adı kaldırıldı", "Kart fotoğrafı kaldırıldı", "Hesap silindi", "Rating yeniden hesaplandı"].every((x) => has(t, x)));
  check("kayıt: hedef, admin adı ve gerekçe", has(t, `Kullanıcı: ${T.name} · ${A.name}`) && has(t, "Gerekçe: E2E test askısı") && has(t, `Kullanıcı: ${D.name}`));
  await aP.screenshot({ path: `${SHOTS}/305-admin-kayit.png`, fullPage: true });
  await aP.goto(`${BASE}/admin`);
  check("pano son işlemlerde en yeni: rating", has(await body(aP), "Rating yeniden hesaplandı"));
  check("sayfalarda tarayıcı hatası yok", errors.length === 0);
} catch (e) {
  console.log("  ✗ ÇÖKTÜ:", e?.message ?? e);
  failed++;
} finally {
  await browser?.close();
  // Test adminin denetim satırları (admin silinince admin_id boşalır, satır kalırdı) ve depo dosyası
  if (adminId) await admin.from("admin_audit_log").delete().eq("admin_id", adminId);
  for (const u of users) await admin.storage.from("avatars").remove([`${u.id}/card`]);
  const alive = [];
  for (const u of users) if ((await admin.auth.admin.getUserById(u.id)).data?.user) alive.push(u.id);
  await removeTestUsers(admin, alive);
  console.log(failed ? `\n${failed} kontrol BAŞARISIZ` : "\nTüm kontroller geçti");
  process.exit(failed ? 1 : 0);
}
