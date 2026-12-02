// Admin paneli 4-5 (geri bildirim, duyuru, şikayet): admin olmayan 404 alır. Geri bildirim: kişi/tür/durum filtresi, hızlı durum,
// not (kullanıcıya gitmez), kullanıcı detayında liste. Duyuru: bölge hedefi ve alıcı sayısı (dondurulmuş hariç), onay penceresi,
// sunucu kuralları (başlık, bağlantı, sayı sapması), gönderim → kutuda bildirim, geçmiş. Şikayet: kullanıcı tarafı (profil, takım
// sayfası, grup önizlemesi, grup sohbeti, özel mesaj; "Diğer" açıklaması, tekrar engeli, kendini/göremediği mesajı şikayet edemez,
// RLS), admin kuyruğu (filtreler, aynı hedefe N şikayet), mesajı kaldırma (sohbette ve önizlemede metin), çöz/reddet → yalnızca
// şikayet edene bildirim, karar kesin. Her işlem denetim kaydında.
// Canlı Supabase'e karşı çalışır; test verisini (şikayet, duyuru, denetim satırları dahil) sonunda siler.
// Duyuru yalnızca test kullanıcılarının olduğu bir ilçeye (Bayburt/Aydıntepe) gider; orada başka hesap varsa o adım atlanır.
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
let last = ""; const check = (label, cond) => { console.log(cond ? "  ✓" : "  ✗ HATA:", label); if (!cond) { failed++; if (process.env.DBG) console.log("    [ekran]", last.replace(/\s+/g, " ").slice(0, 900)); } };
const has = (t, x) => t.toLocaleLowerCase("tr").includes(x.toLocaleLowerCase("tr"));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 500)); } return false; };
const REMOVED = "Bu mesaj yönetim tarafından kaldırıldı";
const CITY = "Bayburt", DISTRICT = "Aydıntepe";

const TOK = "Qz" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6);
const names = [`Ayla Yönetici ${TOK}`, `Selin Şikayetçi ${TOK}`, `Berk Kaba ${TOK}`, `Nevin Normal ${TOK}`, `Fikret Donuk ${TOK}`];
const users = []; let browser; let adminId = null;
try {
  for (const [i, n] of names.entries()) {
    const email = `e2e-admfb-${Date.now()}-${i}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: n } });
    if (error) throw error;
    await admin.from("profiles").update({ city: CITY, district: DISTRICT, preferred_position: "MID", onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
    users.push({ id: data.user.id, email, password, name: n });
  }
  const [A, S, B, N, F] = users;
  adminId = A.id;
  { const { error } = await admin.from("app_admins").insert({ user_id: A.id }); if (error) throw error; }
  await admin.from("profiles").update({ frozen_at: new Date().toISOString() }).eq("id", F.id);

  // Topluluk (Selin kurucu, Berk üye; Keşfet'e açık), takım (Berk kaptan; Selin dışarıda)
  const teamName = `E2E Kabalar ${TOK}`, commName = `E2E Mahalle ${TOK}`;
  const ins = async (row) => { const { data, error } = await admin.from("groups").insert(row).select("id").single(); if (error) throw error; return data.id; };
  const G = await ins({ name: commName, created_by: S.id, city: CITY, discoverable: true });
  const T = await ins({ name: teamName, kind: "team", city: CITY, created_by: B.id });
  { const { error } = await admin.from("group_players").insert({ group_id: G, user_id: B.id, display_name: B.name, position: "MID" }); if (error) throw error; }
  const gp = async (g, u) => (await admin.from("group_players").select("id").eq("group_id", g).eq("user_id", u.id).single()).data.id;
  const [pS, pB] = [await gp(G, S), await gp(G, B)];
  const myMsg = `E2E benim mesajım ${TOK}`, badMsg = `E2E kaba grup mesajı ${TOK}`;
  const gm = async (author, body) => { const { data, error } = await admin.from("group_messages").insert({ group_id: G, author_id: author, body }).select("id").single(); if (error) throw error; return data.id; };
  await gm(pS, myMsg);
  const GM = await gm(pB, badMsg);
  // Özel mesaj: kabul edilmiş sohbet, son mesaj Berk'in
  const [ua, ub] = [S.id, B.id].sort();
  const TH = (await admin.from("dm_threads").insert({ user_a: ua, user_b: ub, status: "accepted", requested_by: S.id }).select("id").single()).data.id;
  const dmBad = `E2E özel kaba mesaj ${TOK}`;
  { const { error } = await admin.from("dm_messages").insert({ thread_id: TH, author_id: S.id, body: `Selam ${TOK}` }); if (error) throw error; }
  const DM = (await admin.from("dm_messages").insert({ thread_id: TH, author_id: B.id, body: dmBad }).select("id, created_at").single()).data;
  await admin.from("dm_threads").update({ last_body: dmBad, last_author_id: B.id, last_message_at: DM.created_at }).eq("id", TH);

  browser = await chromium.launch();
  const errors = [];
  const ctx = async () => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.on("pageerror", (e) => { errors.push(e.message); console.log("  [sayfa hatası]", e.message); });
    return page;
  };
  const open = async (u) => {
    const p = await ctx();
    await p.goto(BASE + "/login"); await p.fill('input[type="email"]', u.email); await p.fill('input[type="password"]', u.password);
    await p.click('form button:has-text("Giriş yap")');
    await p.waitForURL(BASE + "/");
    return p;
  };
  const client = async (u) => {
    const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password });
    if (error) throw error;
    return c;
  };
  const body = async (p) => p.locator("body").innerText();
  const auditHas = async (action, targetId) => {
    const { data } = await admin.from("admin_audit_log").select("id, details, target_label").eq("admin_id", A.id).eq("action", action).eq("target_id", targetId).order("created_at", { ascending: false });
    return data?.[0] ?? null;
  };
  /** Formdaki düğmeyle gönderir; POST yanıtını, ?ok=/?error= adresini ve gövdenin çizilmesini bekler */
  const send = async (p, form, button, timeout = 30000) => {
    const before = p.url();
    await Promise.all([
      p.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(BASE), { timeout }),
      form.locator("button", { hasText: button }).click(),
    ]);
    await p.waitForFunction((old) => location.href !== old && /[?&](ok|error)=/.test(location.href), before, { timeout: 15000 }).catch(() => {});
    await p.waitForURL(/[?&](ok|error)=/, { timeout: 15000 });
    await p.waitForLoadState("networkidle").catch(() => {});
    await p.waitForFunction(() => document.body.innerText.length > 400, null, { timeout: 15000 }).catch(() => {});
    return (last = await body(p));
  };
  const notifs = async (u, title) => ((await admin.from("notifications").select("type, title, body, url").eq("user_id", u.id)).data ?? []).filter((n) => !title || has(n.title, title));
  /** Kullanıcı tarafı şikayet penceresi: gerekçe (+ açıklama) seçip gönderir, pencerenin son metnini döndürür */
  const report = async (p, reason, details) => {
    const dlg = p.locator("dialog[open]");
    await dlg.waitFor();
    await dlg.locator("label", { hasText: reason }).click();
    if (details != null) await dlg.locator('textarea[aria-label="Açıklama"]').fill(details);
    await dlg.locator("button", { hasText: "Şikayeti gönder" }).click();
    await p.waitForFunction(() => { const d = document.querySelector("dialog[open]"); return !d || /Şikayetin alındı|text-error|şikayet ettin|kısaca yaz/.test(d.innerText + d.innerHTML); }, null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(300);
    return (last = (await dlg.count()) ? await dlg.innerText() : "");
  };
  const closeDialog = async (p) => { await p.locator("dialog[open] button[aria-label='Kapat']").click(); };

  // 1) Admin olmayan: üç sayfa 404
  const nP = await open(N);
  for (const path of ["/admin/geri-bildirim", "/admin/duyuru", "/admin/sikayetler"]) {
    const r = await nP.goto(BASE + path);
    check(`admin olmayan ${path} için 404 alır`, r?.status() === 404);
  }

  // 2) Geri bildirim: Selin iki geri bildirim gönderir
  const sc = await client(S);
  const fbBug = `E2E uygulama çöküyor ${TOK}`, fbIdea = `E2E karanlık tema önerisi ${TOK}`;
  { const { error } = await sc.from("feedback").insert([{ category: "hata", message: fbBug }, { category: "oneri", message: fbIdea }]); if (error) throw error; }
  const fbId = (await admin.from("feedback").select("id").eq("user_id", S.id).eq("category", "hata").single()).data.id;
  const fbRow = async () => (await admin.from("feedback").select("status, admin_note").eq("id", fbId).single()).data;
  const aP = await open(A);
  const fbList = async (qs) => { await aP.goto(`${BASE}/admin/geri-bildirim?${qs}`); return (last = await body(aP)); };
  let t = await fbList(`kisi=${S.id}`);
  check("kişi filtresi: Selin'in 2 geri bildirimi, uyarı satırı", has(t, "Geri bildirimler (2)") && has(t, fbBug) && has(t, fbIdea) && has(t, "Yalnızca bir kişinin geri bildirimleri"));
  check("satırda tür, durum ve gönderen", has(t, "Hata") && has(t, "Öneri") && has(t, "Yeni") && has(t, S.name));
  await aP.screenshot({ path: `${SHOTS}/320-admin-geri-bildirim.png`, fullPage: true });
  t = await fbList(`kisi=${S.id}&tur=hata`);
  check("'Hata' filtresi: yalnızca hata", has(t, "Geri bildirimler (1)") && has(t, fbBug) && !has(t, fbIdea));
  const fbCard = () => aP.locator("div.space-y-2", { hasText: fbBug }).filter({ has: aP.locator('input[name="feedbackId"]') }).last();
  t = await send(aP, fbCard().locator("form").filter({ hasText: "Okundu say" }), "Okundu say");
  check("'Okundu say': mesaj, veritabanı, filtre korunur", has(t, "Durum: okundu") && (await fbRow()).status === "okundu" && aP.url().includes("tur=hata") && aP.url().includes(`kisi=${S.id}`));
  check("denetim: durum 'yeni → okundu'", (await auditHas("feedback.update", fbId))?.details?.status === "yeni → okundu");
  check("okunduda 'Okundu say' yok, 'Çözüldü' var", (await fbCard().locator("button", { hasText: "Okundu say" }).count()) === 0 && (await fbCard().locator("button", { hasText: "Çözüldü" }).count()) === 1);
  const addNote = async (summary, note) => {
    await fbCard().locator("summary", { hasText: summary }).click();
    await fbCard().locator('textarea[name="note"]').fill(note);
    return send(aP, fbCard().locator("form", { has: aP.locator('textarea[name="note"]') }), "Notu kaydet");
  };
  t = await addNote("Not ekle", "E2E: sürüm 1.2'de düzelecek");
  check("not kaydedildi, kartta görünür, durum aynı", has(t, "Not kaydedildi") && has(t, "E2E: sürüm 1.2'de düzelecek") && (await fbRow()).status === "okundu" && (await fbRow()).admin_note === "E2E: sürüm 1.2'de düzelecek");
  check("denetim: not", (await auditHas("feedback.update", fbId))?.details?.note === "E2E: sürüm 1.2'de düzelecek");
  t = await addNote("Notu düzenle", "E2E: sürüm 1.2'de düzelecek");
  check("aynı not: 'Değişiklik yok'", has(t, "Değişiklik yok"));
  check("not kullanıcıya bildirim göndermez", (await notifs(S)).length === 0);
  t = await send(aP, fbCard().locator("form").filter({ hasText: "Çözüldü" }), "Çözüldü");
  check("'Çözüldü': açık listeden düşer", has(t, "Durum: çözüldü") && !has(t, fbBug) && (await fbRow()).status === "cozuldu");
  t = await fbList(`kisi=${S.id}&durum=cozuldu`);
  check("'Çözüldü' filtresinde görünür, notu korunur", has(t, "Geri bildirimler (1)") && has(t, fbBug) && has(t, "E2E: sürüm 1.2'de düzelecek"));
  t = await send(aP, fbCard().locator("form").filter({ hasText: "Yeniden aç" }), "Yeniden aç");
  check("'Yeniden aç': okunduya döner", has(t, "Durum: okundu") && (await fbRow()).status === "okundu" && (await fbRow()).admin_note === "E2E: sürüm 1.2'de düzelecek");
  await aP.goto(`${BASE}/admin/kullanicilar/${S.id}`);
  t = await body(aP);
  check("kullanıcı detayında 'Geri bildirimleri (2)' ve 'Tümü'", has(t, "Geri bildirimleri (2)") && has(t, fbIdea) && (await aP.locator(`a[href="/admin/geri-bildirim?durum=tumu&kisi=${S.id}"]`).count()) === 1);

  // 3) Şikayet: kullanıcı tarafı
  const sP = await open(S);
  // 3a) Oyuncu profili: "Diğer" açıklamasız → hata; hakaret + açıklama → alındı; tekrar → engel
  await sP.goto(`${BASE}/oyuncu/${B.id}`);
  await sP.locator("button", { hasText: "Şikayet et" }).click();
  t = await report(sP, "Diğer");
  check("'Diğer' açıklamasız gönderilemez", has(t, "için ne olduğunu kısaca yaz"));
  t = await report(sP, "Hakaret / küfür", "Maçta küfretti");
  check("oyuncu şikayeti alındı (kimin şikayet ettiği gizli)", has(t, "Şikayetin alındı") && has(t, "Kimin şikayet ettiği hiç kimseye gösterilmez"));
  await sP.screenshot({ path: `${SHOTS}/321-sikayet-alindi.png` });
  await closeDialog(sP);
  await sP.locator("button", { hasText: "Şikayet et" }).click();
  t = await report(sP, "Spam / reklam");
  check("açık şikayet varken aynı oyuncu tekrar şikayet edilemez", has(t, "Bunu zaten şikayet ettin; inceleniyor"));
  await closeDialog(sP);
  // 3b) Takım sayfası (takım dışı)
  await sP.goto(`${BASE}/g/${T}`);
  await sP.locator("button", { hasText: "Şikayet et" }).click();
  check("takım şikayetinde 'Sahte hesap' gerekçesi yok", (await sP.locator("dialog[open] label", { hasText: "Sahte hesap" }).count()) === 0);
  t = await report(sP, "Uygunsuz ad / fotoğraf / içerik");
  check("takım şikayeti alındı", has(t, "Şikayetin alındı"));
  await closeDialog(sP);
  // 3c) Grup sohbeti: kendi mesajında "Şikayet et" yok, Berk'inkinde var
  await sP.goto(`${BASE}/g/${G}/sohbet`);
  await sP.locator("button", { hasText: myMsg }).click();
  check("kendi mesajında 'Mesajı sil' var, 'Şikayet et' yok", (await sP.locator("button", { hasText: "Mesajı sil" }).count()) === 1 && (await sP.locator("button", { hasText: /^Şikayet et$/ }).count()) === 0);
  await sP.locator("button", { hasText: badMsg }).click();
  await sP.locator("button", { hasText: /^Şikayet et$/ }).click();
  t = await report(sP, "Hakaret / küfür");
  check("grup mesajı şikayeti alındı", has(t, "Şikayetin alındı"));
  await closeDialog(sP);
  // 3d) Özel mesaj
  await sP.goto(`${BASE}/sohbet/${TH}`);
  await sP.locator("button", { hasText: dmBad }).click();
  await sP.locator("button", { hasText: /^Şikayet et$/ }).click();
  t = await report(sP, "Taciz / tehdit", "Tehdit içeriyor");
  check("özel mesaj şikayeti alındı", has(t, "Şikayetin alındı"));
  await closeDialog(sP);
  // 3e) Grup önizlemesi (üye olmayan Nevin) + Nevin de Berk'i şikayet eder
  await nP.goto(`${BASE}/g/${G}`);
  await nP.locator("button", { hasText: "Bu grubu şikayet et" }).click();
  t = await report(nP, "Spam / reklam");
  check("grup önizlemesinden şikayet alındı", has(t, "Şikayetin alındı"));
  const nc = await client(N), bc = await client(B);
  const { error: nRepErr } = await nc.rpc("submit_report", { p_type: "user", p_target: B.id, p_reason: "spam", p_details: null });
  check("ikinci kişi aynı oyuncuyu şikayet edebilir", !nRepErr);
  // 3f) Kurallar (RPC) ve RLS
  const { error: selfErr } = await sc.rpc("submit_report", { p_type: "user", p_target: S.id, p_reason: "spam", p_details: null });
  check("kendini şikayet edemez", has(selfErr?.message ?? "", "Kendini şikayet edemezsin"));
  const { error: unseenErr } = await nc.rpc("submit_report", { p_type: "group_message", p_target: String(GM), p_reason: "spam", p_details: null });
  check("üye olmadığı grubun mesajını şikayet edemez", has(unseenErr?.message ?? "", "Mesaj bulunamadı"));
  const { error: longErr } = await nc.rpc("submit_report", { p_type: "group", p_target: T, p_reason: "spam", p_details: "x".repeat(501) });
  check("açıklama 500 karakteri geçemez", has(longErr?.message ?? "", "en fazla 500"));
  const { data: bRead } = await bc.from("reports").select("id");
  const { data: sRead } = await sc.from("reports").select("id");
  check("şikayetleri kullanıcı okuyamaz (şikayet edilen de eden de)", (bRead ?? []).length === 0 && (sRead ?? []).length === 0);
  const { data: reps } = await admin.from("reports").select("id, reporter_id, target_type, target_user_id, target_group_id, target_label, message_body, reason, details, status").in("reporter_id", [S.id, N.id]);
  const rep = (type, who = S) => reps.find((r) => r.target_type === type && r.reporter_id === who.id);
  check("veritabanı: 6 şikayet, hedefler ve kopyalar doğru", reps.length === 6 && rep("user").target_user_id === B.id && rep("user").details === "Maçta küfretti" && rep("group").target_group_id === T && rep("group").target_label === teamName
    && rep("group_message").message_body === badMsg && rep("group_message").target_user_id === B.id && rep("dm_message").message_body === dmBad && rep("group", N).target_group_id === G);

  // 4) Admin kuyruğu
  const rList = async (qs) => { await aP.goto(`${BASE}/admin/sikayetler?${qs}`); return (last = await body(aP)); };
  t = await rList(`kisi=${B.id}`);
  check("kişi filtresi: Berk hakkında 4 açık şikayet", has(t, "Şikayetler (4)") && has(t, "Yalnızca bir kişi hakkındaki şikayetler"));
  check("kartta gerekçe, açıklama, mesaj kopyası, şikayet eden", has(t, "Hakaret / küfür · Maçta küfretti") && has(t, badMsg) && has(t, dmBad) && has(t, `Şikayet eden: ${S.name}`) && has(t, `Şikayet eden: ${N.name}`) && has(t, `${commName} sohbeti`) && has(t, "özel mesaj"));
  check("aynı oyuncuya 2 açık şikayet bağlantısı", has(t, "bu hedefe 2 açık şikayet"));
  await aP.screenshot({ path: `${SHOTS}/322-admin-sikayetler.png`, fullPage: true });
  t = await rList(`kisi=${B.id}&tur=mesaj`);
  check("'Mesaj' filtresi: 2 mesaj şikayeti", has(t, "Şikayetler (2)") && !has(t, "Maçta küfretti"));
  await rList(`kisi=${B.id}`);
  await aP.locator("a", { hasText: "bu hedefe 2 açık şikayet" }).first().click();
  await aP.waitForURL(/hedef=user/);
  t = (last = await body(aP));
  check("aynı hedef filtresi: 2 şikayet, bağlantı gizlenir", has(t, "Şikayetler (2)") && has(t, "Yalnızca aynı hedefe yapılan şikayetler") && !has(t, "bu hedefe 2 açık şikayet"));
  t = await rList(`hedef=group:${T}`);
  check("takım şikayeti: hedef takım ve admin bağlantısı", has(t, "Şikayetler (1)") && has(t, teamName) && (await aP.locator(`a[href="/admin/takimlar/${T}"]`).count()) >= 1);
  await aP.goto(`${BASE}/admin/kullanicilar/${B.id}`);
  t = await body(aP);
  check("kullanıcı detayında 'Hakkındaki şikayetler (4)'", has(t, "Hakkındaki şikayetler (4)") && (await aP.locator(`a[href="/admin/sikayetler?durum=tumu&kisi=${B.id}"]`).count()) === 1);

  // 5) Mesajı kaldır (grup + özel); şikayet açık kalır
  const repCard = (txt) => aP.locator("div.space-y-2", { hasText: txt }).filter({ has: aP.locator('input[name="reportId"]') }).last();
  const removeMsg = async (txt, reason) => {
    await rList(`kisi=${B.id}&tur=mesaj`);
    await repCard(txt).locator("summary", { hasText: "Mesajı kaldır" }).click();
    const form = repCard(txt).locator("form", { has: aP.locator('input[name="reason"]') });
    await form.locator('input[name="reason"]').evaluate((el, v) => { el.removeAttribute("minlength"); el.removeAttribute("required"); el.value = v; }, reason);
    return send(aP, form, "Mesajı kaldır");
  };
  const gmRow = async () => (await admin.from("group_messages").select("body, deleted_at, removed_by_admin").eq("id", GM).single()).data;
  t = await removeMsg(badMsg, "x");
  check("gerekçesiz kaldırılmaz (sunucu)", has(t, "Gerekçe yaz") && !(await gmRow()).deleted_at);
  t = await removeMsg(badMsg, "E2E küfür");
  let g = await gmRow();
  check("grup mesajı kaldırıldı: mesaj, veritabanı (gövde '—')", has(t, "Mesaj kaldırıldı; şikayeti ayrıca çözmeyi unutma") && g.removed_by_admin && !!g.deleted_at && g.body === "—");
  check("kartta durum yazar, kopya kalır, şikayet açık, kaldır bölümü gider", has(await repCard(badMsg).innerText(), "Mesaj yönetim tarafından kaldırıldı") && has(t, badMsg) && (await repCard(badMsg).locator("summary", { hasText: "Mesajı kaldır" }).count()) === 0 && (await repCard(badMsg).locator("button", { hasText: "Çöz" }).count()) === 1);
  const mr = await auditHas("message.remove", String(GM));
  check("denetim: mesaj kaldırma gerekçe ve önizlemeyle", mr?.details?.reason === "E2E küfür" && has(mr?.target_label ?? "", badMsg.slice(0, 20)));
  t = await removeMsg(dmBad, "E2E tehdit");
  const dmRow = (await admin.from("dm_messages").select("removed_by_admin").eq("id", DM.id).single()).data;
  const th = (await admin.from("dm_threads").select("last_body").eq("id", TH).single()).data;
  check("özel mesaj kaldırıldı, konuşma önizlemesi değişti", has(t, "Mesaj kaldırıldı") && dmRow.removed_by_admin && th.last_body === REMOVED);
  // Selin sohbetlerde görür
  await sP.goto(`${BASE}/g/${G}/sohbet`);
  await sP.waitForLoadState("networkidle").catch(() => {});
  t = await body(sP);
  check("grup sohbetinde 'yönetim tarafından kaldırıldı', asıl metin yok", has(t, REMOVED) && !has(t, badMsg) && has(t, myMsg));
  await sP.goto(`${BASE}/sohbet/${TH}`);
  await sP.waitForLoadState("networkidle").catch(() => {});
  t = await body(sP);
  check("özel sohbette 'yönetim tarafından kaldırıldı', asıl metin yok", has(t, REMOVED) && !has(t, dmBad));
  await sP.goto(`${BASE}/sohbet`);
  await sP.waitForLoadState("networkidle").catch(() => {});
  t = await body(sP);
  check("sohbet listesinde önizleme kaldırıldı metni", has(t, REMOVED) && !has(t, dmBad) && !has(t, badMsg));
  await sP.screenshot({ path: `${SHOTS}/323-sohbet-kaldirildi.png`, fullPage: true });

  // 6) Çöz / reddet → yalnızca şikayet edene bildirim; karar kesin
  const repRow = async (id) => (await admin.from("reports").select("status, resolved_by, resolved_at, admin_note").eq("id", id).single()).data;
  await rList(`kisi=${B.id}&tur=mesaj`);
  t = await send(aP, repCard(badMsg).locator("form").filter({ hasText: "Çöz" }), "Çöz");
  let rr = await repRow(rep("group_message").id);
  check("çözüldü: mesaj, açık listeden düşer, karar veren yazılır", has(t, "Şikayet çözüldü; şikayet edene bildirildi") && !has(t, badMsg) && rr.status === "cozuldu" && rr.resolved_by === A.id && !!rr.resolved_at);
  check("denetim: 'açık → çözüldü'", (await auditHas("report.update", rep("group_message").id))?.details?.status === "açık → çözüldü");
  check("şikayet edene 'Şikayetin incelendi' (mesaj, gerekeni yaptık)", await until(async () => { const n = await notifs(S, "Şikayetin incelendi"); return n.length === 1 && has(n[0].body, "Bir mesaj hakkındaki") && has(n[0].body, "Gerekeni yaptık") && n[0].type === "report"; }));
  await rList(`hedef=group:${T}`);
  t = await send(aP, repCard(teamName).locator("form").filter({ hasText: "Reddet" }), "Reddet");
  check("reddedildi: mesaj ve veritabanı", has(t, "Şikayet reddedildi; şikayet edene bildirildi") && (await repRow(rep("group").id)).status === "reddedildi");
  check("şikayet edene takım adıyla 'kurallara aykırı bulmadık'", await until(async () => (await notifs(S, "Şikayetin incelendi")).some((n) => has(n.body, `“${teamName}”`) && has(n.body, "Kurallara aykırı bir durum bulmadık"))));
  t = await rList(`hedef=group:${T}&durum=reddedildi`);
  check("kapanmış şikayet: 'Reddedildi: … · admin', Çöz/Reddet yok", has(t, `· ${A.name}`) && has(t, "Reddedildi:") && (await repCard(teamName).locator("button", { hasText: "Reddet" }).count()) === 0);
  // Not formundaki durumu "yeni"ye çevirerek yeniden açma denemesi
  await repCard(teamName).locator("summary", { hasText: "Not ekle" }).click();
  const noteForm = () => repCard(teamName).locator("form", { has: aP.locator('textarea[name="note"]') });
  await noteForm().locator('input[name="status"]').evaluate((el) => { el.value = "yeni"; });
  await noteForm().locator('textarea[name="note"]').fill("E2E yeniden açma");
  t = await send(aP, noteForm(), "Notu kaydet");
  check("karar verilmiş şikayet yeniden açılamaz (sunucu)", has(t, "Karar verilmiş şikayet yeniden açılamaz") && (await repRow(rep("group").id)).status === "reddedildi");
  await rList(`hedef=group:${T}&durum=reddedildi`);
  await repCard(teamName).locator("summary", { hasText: "Not ekle" }).click();
  await noteForm().locator('textarea[name="note"]').fill("E2E: ad uygun bulundu");
  t = await send(aP, noteForm(), "Notu kaydet");
  check("kapanmış şikayete not eklenir, ikinci bildirim gitmez", has(t, "Not kaydedildi") && has(t, "E2E: ad uygun bulundu") && (await repRow(rep("group").id)).admin_note === "E2E: ad uygun bulundu" && (await notifs(S, "Şikayetin incelendi")).length === 2);
  // Oyuncu şikayeti çözülünce aynı kişi yeniden şikayet edebilir
  await rList(`hedef=user:${B.id}`);
  t = await send(aP, repCard("Maçta küfretti").locator("form").filter({ hasText: "Çöz" }), "Çöz");
  const { error: againErr } = await sc.rpc("submit_report", { p_type: "user", p_target: B.id, p_reason: "taciz", p_details: null });
  check("kapanan şikayetten sonra aynı hedef yeniden şikayet edilebilir", has(t, "Şikayet çözüldü") && !againErr);
  check("şikayet edilene ve diğerlerine şikayet bildirimi gitmez", (await notifs(B)).every((n) => n.type !== "report") && (await notifs(N)).every((n) => n.type !== "report"));

  // 7) Duyuru: hedef, sayı (dondurulmuş hariç), sunucu kuralları, iptal, gönderim
  const { count: live } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("city", CITY).eq("district", DISTRICT).is("frozen_at", null);
  if (live !== 4) {
    console.log(`  ⚠ duyuru adımı ATLANDI: ${DISTRICT}/${CITY}'ta test dışı ${live - 4} hesap var (gerçek kullanıcıya bildirim gitmesin)`);
  } else {
    const where = `${DISTRICT}, ${CITY}`;
    const annUrl = `${BASE}/admin/duyuru?il=${encodeURIComponent(CITY)}&ilce=${encodeURIComponent(DISTRICT)}`;
    await aP.goto(annUrl);
    t = (last = await body(aP));
    check("hedef: ilçe ve 4 alıcı (dondurulmuş hariç), düğmede sayı", has(t, `${where}: 4 kişi`) && has(t, "4 kişiye gönder"));
    const annForm = () => aP.locator("form", { has: aP.locator('input[name="title"]') });
    const fill = async (title, text, url = "") => {
      await aP.fill('input[name="title"]', title); await aP.fill('textarea[name="body"]', text); await aP.fill('input[name="url"]', url);
    };
    const annTitle = `E2E Duyuru ${TOK}`;
    const annRows = async () => (await admin.from("announcements").select("id, title, recipients, url, city, district").eq("created_by", A.id)).data ?? [];
    // Onay penceresinde vazgeç → gönderilmez
    await fill(annTitle, "Hafta sonu saha bakımı var", "/kesfet");
    aP.once("dialog", (d) => d.dismiss());
    await annForm().locator("button", { hasText: "kişiye gönder" }).click();
    await aP.waitForTimeout(1500);
    check("onay penceresinde vazgeçince gönderilmez", (await annRows()).length === 0 && !aP.url().includes("ok="));
    aP.on("dialog", (d) => d.accept());
    await aP.locator('input[name="title"]').evaluate((el) => el.removeAttribute("minlength"));
    await fill("ab", "Hafta sonu saha bakımı var");
    t = await send(aP, annForm(), "kişiye gönder");
    check("kısa başlık reddedilir (sunucu), hedef korunur", has(t, "Başlık 3-80 karakter olmalı") && aP.url().includes("ilce=") && (await annRows()).length === 0);
    await fill(annTitle, "Hafta sonu saha bakımı var", "https://kotu.example.com");
    t = await send(aP, annForm(), "kişiye gönder");
    check("dış bağlantı reddedilir", has(t, "Bağlantı / ile başlayan uygulama içi bir adres olmalı") && (await annRows()).length === 0);
    await fill(annTitle, "Hafta sonu saha bakımı var", "/kesfet");
    await aP.locator('input[name="expected"]').evaluate((el) => { el.value = "100"; });
    t = await send(aP, annForm(), "kişiye gönder");
    check("alıcı sayısı formdakinden çok saptıysa durur", has(t, "Alıcı sayısı değişti (100 → 4)") && (await annRows()).length === 0);
    await fill(annTitle, "Hafta sonu saha bakımı var", "/kesfet");
    t = await send(aP, annForm(), "kişiye gönder");
    const rows = await annRows();
    check("duyuru gönderildi: mesaj, kayıt (bölge, 4 kişi, bağlantı)", has(t, `Duyuru gönderiliyor: ${where}, 4 kişi`) && rows.length === 1 && rows[0].recipients === 4 && rows[0].url === "/kesfet" && rows[0].district === DISTRICT);
    check("gönderilenler listesinde başlık, bölge, sayı, bağlantı, admin", has(t, annTitle) && has(t, `${where} · 4 kişi · /kesfet · ${A.name}`));
    const an = rows[0] && (await auditHas("announcement.send", rows[0].id));
    check("denetim: duyuru hedef ve alıcı sayısıyla", an?.details?.target === where && an?.details?.recipients === 4 && an?.target_label === annTitle);
    await aP.screenshot({ path: `${SHOTS}/324-admin-duyuru.png`, fullPage: true });
    check("4 kişinin kutusuna duyuru (bağlantı /kesfet), dondurulmuşa yok", await until(async () => {
      for (const u of [A, S, B, N]) { const n = await notifs(u, annTitle); if (n.length !== 1 || n[0].url !== "/kesfet" || n[0].type !== "announcement") return false; }
      return (await notifs(F, annTitle)).length === 0;
    }));
    await sP.goto(`${BASE}/bildirimler`);
    t = await body(sP);
    check("bildirim kutusunda 'Duyurular' ve 'Şikayetlerin' kartları", has(t, "Duyurular") && has(t, "Şikayetlerin"));
    await sP.screenshot({ path: `${SHOTS}/325-bildirimler-duyuru-sikayet.png`, fullPage: true });
  }

  // 8) Denetim kaydı
  await aP.goto(`${BASE}/admin/kayit`);
  t = (last = await body(aP));
  const labels = ["Geri bildirim güncellendi", "Şikayet güncellendi", "Mesaj kaldırıldı", ...(live === 4 ? ["Duyuru gönderildi"] : [])];
  check("kayıt: geri bildirim/şikayet/mesaj/duyuru işlemleri Türkçe etiketle", labels.every((x) => has(t, x)));
  check("kayıt: hedef türleri ve gerekçe", has(t, `Geri bildirim: ${S.name}`) && has(t, "Şikayet: Takım / grup") && has(t, "Gerekçe: E2E küfür"));
  await aP.screenshot({ path: `${SHOTS}/326-admin-kayit-sikayet.png`, fullPage: true });
  check("sayfalarda tarayıcı hatası yok", errors.length === 0);
} catch (e) {
  console.log("  ✗ ÇÖKTÜ:", e?.message ?? e);
  failed++;
} finally {
  await browser?.close();
  const ids = users.map((u) => u.id);
  if (ids.length) await admin.from("reports").delete().in("reporter_id", ids);
  if (adminId) {
    await admin.from("announcements").delete().eq("created_by", adminId);
    await admin.from("admin_audit_log").delete().eq("admin_id", adminId);
  }
  await removeTestUsers(admin, ids);
  console.log(failed ? `\n${failed} kontrol BAŞARISIZ` : "\nTüm kontroller geçti");
  process.exit(failed ? 1 : 0);
}
