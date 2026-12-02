// Admin paneli 3 (takım/grup + maçlar): admin olmayan 404 alır; takım/grup arama ve filtreler, detay, bilgi düzenleme,
// logo kaldırma, Keşfet'ten gizleme (kaptan açamaz) ve geri alma, üye rolü (kaptanlık devri + bildirim), üye/misafir çıkarma,
// açık maç varken kaldırma engeli, arşivleme ve yeniden açma, grubu silme. Maçlar: arama/durum filtresi, detay, iptal
// (gerekçe maç sayfasında + bildirim), skor düzeltme (oylamada/kapanmışta), oylamayı kapatma, sonucu sıfırlama, bağlı maçta
// uyuşmayan skoru belirleyip oylamayı açma (iki taraf ayna) ve iki tarafı birlikte iptal. Her işlem denetim kaydında.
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
let last = ""; const check = (label, cond) => { console.log(cond ? "  ✓" : "  ✗ HATA:", label); if (!cond) { failed++; if (process.env.DBG) console.log("    [ekran]", last.replace(/\s+/g, " ").slice(0, 900)); } };
const has = (t, x) => t.toLocaleLowerCase("tr").includes(x.toLocaleLowerCase("tr"));
/** Arka planda (later) yapılan işi bekler: koşul doğru olana dek yoklar */
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 500)); } return false; };

const TOK = "Qz" + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6);
const names = [`Ayla Yönetici ${TOK}`, `Kaan Kaptan ${TOK}`, `Mert Oyuncu ${TOK}`, `Rüya Rakip ${TOK}`, `Nevin Normal ${TOK}`];
const users = []; let browser; let adminId = null;
try {
  for (const [i, n] of names.entries()) {
    const email = `e2e-admgrp-${Date.now()}-${i}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: n } });
    if (error) throw error;
    await admin.from("profiles").update({ city: "İstanbul", preferred_position: "MID", onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
    users.push({ id: data.user.id, email, password, name: n });
  }
  const [A, K, M, R, N] = users;
  adminId = A.id;
  { const { error } = await admin.from("app_admins").insert({ user_id: A.id }); if (error) throw error; }

  // Takım (Kaan kaptan, Mert oyuncu, misafir), rakip takım (Rüya), maçsız grup (Mert kurucu)
  let teamName = `E2E Kartal ${TOK}`;
  const rivalName = `E2E Rakip ${TOK}`, commName = `E2E Topluluk ${TOK}`;
  const ins = async (row) => { const { data, error } = await admin.from("groups").insert(row).select("id").single(); if (error) throw error; return data.id; };
  const T = await ins({ name: teamName, kind: "team", city: "İstanbul", created_by: K.id, discoverable: true, logo: "crest:kalkan.kartal.duz.ff0000" });
  const RT = await ins({ name: rivalName, kind: "team", city: "İstanbul", created_by: R.id });
  const C = await ins({ name: commName, created_by: M.id });
  const guestName = `Misafir Ali ${TOK}`;
  { const { error } = await admin.from("group_players").insert([
    { group_id: T, user_id: M.id, display_name: M.name, position: "MID" },
    { group_id: T, user_id: null, display_name: guestName, position: "MID" },
  ]); if (error) throw error; }
  const gp = async (g, u) => (await admin.from("group_players").select("id").eq("group_id", g).eq("user_id", u.id).single()).data.id;
  const [pK, pM, pR] = [await gp(T, K), await gp(T, M), await gp(RT, R)];
  const pG = (await admin.from("group_players").select("id").eq("group_id", T).is("user_id", null).single()).data.id;

  // Maçlar: planlı (iptal edilecek), oylamada (skor/kapama/sıfırlama), bağlı ve skoru uyuşmayan (iki taraf "skor bekliyor")
  const hour = 3600e3;
  const mk = async (row) => { const { data, error } = await admin.from("matches").insert({ team_size: 5, kind: "external", opponent_name: "Dış Rakip FC", ...row }).select("id").single(); if (error) throw error; return data.id; };
  const roster = async (match, rows) => { const { error } = await admin.from("match_players").insert(rows.map(([p, team]) => ({ match_id: match, player_id: p, team, goals: 0, assists: 0, saves: 0, position: null, is_goalkeeper: false }))); if (error) throw error; };
  const MP = await mk({ group_id: T, played_at: new Date(Date.now() + 48 * hour).toISOString(), created_by: K.id, status: "planned" });
  await roster(MP, [[pK, "A"], [pM, "A"]]);
  const MV = await mk({ group_id: T, played_at: new Date(Date.now() - 3 * hour).toISOString(), created_by: K.id, status: "voting", score_a: 2, score_b: 1, voting_deadline: new Date(Date.now() + 24 * hour).toISOString() });
  await roster(MV, [[pK, "A"], [pM, "A"], [pG, "A"]]);
  { const { error } = await admin.from("votes").insert({ match_id: MV, voter_id: pK, target_id: pM, score: 7 }); if (error) throw error; }
  const CH = (await admin.from("match_challenges").insert({ from_group_id: T, to_group_id: RT, created_by: K.id, proposed_at: new Date(Date.now() - 4 * hour).toISOString(), status: "accepted" }).select("id").single()).data.id;
  const linked = { played_at: new Date(Date.now() - 4 * hour).toISOString(), status: "played", kind: "external", challenge_id: CH };
  const ML = await mk({ ...linked, group_id: T, created_by: K.id, opponent_name: rivalName, opponent_group_id: RT, score_a: 2, score_b: 1 });
  const MLR = await mk({ ...linked, group_id: RT, created_by: R.id, opponent_name: teamName, opponent_group_id: T, score_a: 3, score_b: 0 });
  await roster(ML, [[pK, "A"], [pM, "A"]]);
  await roster(MLR, [[pR, "A"]]);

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
  const body = async (p) => p.locator("body").innerText();
  const auditHas = async (action, targetId) => {
    const { data } = await admin.from("admin_audit_log").select("id, details").eq("admin_id", A.id).eq("action", action).eq("target_id", targetId).order("created_at", { ascending: false });
    return data?.[0] ?? null;
  };
  /** Formdaki düğmeyle gönderir, ?ok=/?error= yönlenmesini bekler (yavaş işlemlerde uzun süre) */
  // Adreste önceki işlemin ?ok= değeri olabilir: önce işlemin (POST) yanıtını, sonra adresin değişmesini bekle
  const send = async (p, form, button, timeout = 30000) => {
    const before = p.url();
    await Promise.all([
      p.waitForResponse((r) => r.request().method() === "POST" && r.url().startsWith(BASE), { timeout }),
      form.locator("button", { hasText: button }).click(),
    ]);
    await p.waitForFunction((old) => location.href !== old && /[?&](ok|error)=/.test(location.href), before, { timeout: 15000 }).catch(() => {});
    await p.waitForURL(/[?&](ok|error)=/, { timeout: 15000 });
    await p.waitForLoadState("networkidle").catch(() => {});
    // Adres içerikten önce değişebiliyor: sayfa gövdesi (yalnızca sekmeler değil) çizilene dek
    await p.waitForFunction(() => document.body.innerText.length > 400, null, { timeout: 15000 }).catch(() => {});
    return (last = await body(p));
  };
  /** <details> içindeki formu açar */
  const openDetails = async (p, summary) => { await p.locator("summary", { hasText: summary }).click(); };
  const gRow = async () => (await admin.from("groups").select("name, description, logo, admin_hidden, discoverable, archived_at").eq("id", T).single()).data;
  const mRow = async (id) => (await admin.from("matches").select("status, score_a, score_b, cancel_reason, voting_deadline, closed_at, challenge_id").eq("id", id).single()).data;
  const notifs = async (u, title) => ((await admin.from("notifications").select("title, url").eq("user_id", u.id)).data ?? []).filter((n) => has(n.title, title));

  // 1) Admin olmayan: takım/maç sayfaları 404
  const nP = await open(N);
  for (const path of [`/admin/takimlar`, `/admin/takimlar/${T}`, `/admin/maclar`, `/admin/maclar/${MV}`]) {
    const r = await nP.goto(BASE + path);
    check(`admin olmayan ${path.replace(/[0-9a-f-]{36}/, "<id>")} için 404 alır`, r?.status() === 404 && !has(await body(nP), teamName));
  }

  // 2) Takım/grup listesi: arama, filtreler, % düz karakter
  const aP = await open(A);
  const list = async (qs) => { await aP.goto(`${BASE}/admin/takimlar?${qs}`); return (last = await body(aP)); };
  let t = await list(`q=${TOK}`);
  check("aramada bu koşunun 3 takım/grubu", has(t, "Sonuçlar (3)") && [teamName, rivalName, commName].every((n) => has(t, n)));
  check("satırda tür, kaptan, üye ve kapanmış maç sayısı", has(t, `Takım · İstanbul · kaptan: ${K.name}`) && has(t, "2 üye · 0 kapanmış maç") && has(t, `kurucu: ${M.name}`));
  await aP.screenshot({ path: `${SHOTS}/310-admin-takim-listesi.png`, fullPage: true });
  t = await list(`q=${TOK}&filtre=takim`);
  check("'Takımlar' filtresi: 2 takım, grup yok", has(t, "Sonuçlar (2)") && !has(t, commName));
  await aP.locator("a", { hasText: "Gruplar" }).first().click();
  await aP.waitForURL(/filtre=grup/);
  t = await body(aP);
  check("filtre çipi aramayı korur; 'Gruplar': yalnızca topluluk", aP.url().includes(`q=${TOK}`) && has(t, "Sonuçlar (1)") && has(t, commName));
  t = await list(`q=${TOK}%25`);
  check("% düz karakter: joker gibi davranmaz", has(t, "Takım/grup bulunamadı"));

  // 3) Detay
  await aP.goto(`${BASE}/admin/takimlar?q=${TOK}`);
  await aP.locator("a", { hasText: teamName }).click();
  await aP.waitForURL(`${BASE}/admin/takimlar/${T}`);
  t = await body(aP);
  check("detay: ad, tür, Keşfet'te görünüyor", has(t, teamName) && has(t, "Takım") && has(t, "Şu an Keşfet'te görünüyor"));
  check("detay: üyeler, roller, misafir", has(t, "Üyeler (3)") && has(t, K.name) && has(t, "Kaptan") && has(t, M.name) && has(t, "Oyuncu") && has(t, guestName) && has(t, "Misafir"));
  check("detay: maç sayımı (durumlara göre)", has(t, "1 planlı") && has(t, "1 oylamada") && has(t, "1 skor bekliyor"));
  check("detay: maçı olduğu için 'Arşivle', açık maç uyarısı", has(t, "Maçı olduğu için arşivlenir") && has(t, "şu an 3 tane var"));
  await aP.screenshot({ path: `${SHOTS}/311-admin-takim-detay.png`, fullPage: true });

  // 4) Bilgi düzenleme: değişiklik yok → ad + açıklama değişir → denetimde eski/yeni
  const info = aP.locator("form", { has: aP.locator('input[name="name"]') });
  t = await send(aP, info, "Kaydet");
  check("değişiklik yoksa 'Değişiklik yok', denetim yazılmaz", has(t, "Değişiklik yok") && !(await auditHas("group.update", T)));
  const newName = `E2E Kartal Yeni ${TOK}`;
  await aP.fill('input[name="name"]', newName);
  await aP.fill('textarea[name="description"]', "Yönetimce düzeltildi");
  t = await send(aP, info, "Kaydet");
  let g = await gRow();
  check("bilgiler kaydedildi (mesaj + veritabanı)", has(t, "Bilgiler kaydedildi") && g.name === newName && g.description === "Yönetimce düzeltildi");
  const upd = await auditHas("group.update", T);
  check("denetim: yalnızca değişen alanlar eski/yeni ile", upd?.details?.name?.old === teamName && upd?.details?.name?.new === newName && !!upd?.details?.description && !upd?.details?.city);
  teamName = newName;
  await aP.fill('input[name="name"]', "x");
  await aP.locator('input[name="name"]').evaluate((el) => el.removeAttribute("minlength"));
  t = await send(aP, info, "Kaydet");
  check("tek harfli ad reddedilir (sunucu)", has(t, "Ad en az 2 karakter olmalı") && (await gRow()).name === newName);

  // 5) Logo kaldırma
  await aP.goto(`${BASE}/admin/takimlar/${T}`);
  t = await send(aP, aP.locator("form", { hasText: "Logo (kaldırılınca" }), "Kaldır");
  check("logo kaldırıldı (mesaj + veritabanı), düğme gider", has(t, "Logo kaldırıldı") && (await gRow()).logo === null && !has(t, "Logo (kaldırılınca"));
  check("denetim: logo kaldırma", !!(await auditHas("group.logo_clear", T)));

  // 6) Keşfet'ten gizleme: gerekçe sunucuda da zorunlu, kaptan açamaz, filtre, gizlemeyi kaldırma
  await openDetails(aP, "Keşfet'ten gizle");
  const hideForm = aP.locator("form", { has: aP.locator('input[name="hidden"][value="1"]') });
  await hideForm.locator('input[name="reason"]').evaluate((el) => { el.removeAttribute("required"); el.removeAttribute("minlength"); el.value = "ab"; });
  t = await send(aP, hideForm, "Gizle");
  check("kısa gerekçeyle gizleme reddedilir (sunucu)", has(t, "Gerekçe yaz") && !(await gRow()).admin_hidden);
  await aP.goto(`${BASE}/admin/takimlar/${T}`);
  await openDetails(aP, "Keşfet'ten gizle");
  await hideForm.locator('input[name="reason"]').fill("E2E uygunsuz ad");
  t = await send(aP, hideForm, "Gizle");
  g = await gRow();
  check("gizlendi: mesaj, rozet, veritabanı (Keşfet kapalı)", has(t, "Keşfet'ten gizlendi") && has(t, "Gizlendi") && g.admin_hidden && !g.discoverable);
  check("denetim: gizleme gerekçeyle", (await auditHas("group.hide", T))?.details?.reason === "E2E uygunsuz ad");
  const kc = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  await kc.auth.signInWithPassword({ email: K.email, password: K.password });
  const { error: discErr } = await kc.rpc("set_group_discovery", { p_group: T, p_discoverable: true, p_requests_open: true });
  const { error: flagErr } = await kc.from("groups").update({ admin_hidden: false }).eq("id", T);
  g = await gRow();
  check("kaptan Keşfet'i açamaz, gizleme bayrağını değiştiremez", has(discErr?.message ?? "", "uygulama yönetimi tarafından gizlendi") && g.admin_hidden && !g.discoverable);
  if (!flagErr && !g.admin_hidden) console.log("  (bayrak güncellemesi hata vermeden yok sayıldı)");
  t = await list(`q=${TOK}&filtre=gizli`);
  check("'Gizlenen' filtresi: yalnızca bu takım, rozetle", has(t, "Sonuçlar (1)") && has(t, teamName) && has(t, "Gizlendi"));
  await aP.goto(`${BASE}/admin/takimlar/${T}`);
  t = await send(aP, aP.locator("form", { hasText: "Gizlemeyi kaldır" }), "Gizlemeyi kaldır");
  g = await gRow();
  check("gizleme kalktı, Keşfet kapalı kalır (kaptana kaldı)", has(t, "Gizleme kaldırıldı") && !g.admin_hidden && !g.discoverable && has(t, "kaptan kapattı"));
  check("denetim: gizlemeyi kaldırma", !!(await auditHas("group.unhide", T)));
  const { error: discErr2 } = await kc.rpc("set_group_discovery", { p_group: T, p_discoverable: true, p_requests_open: true });
  check("gizleme kalkınca kaptan Keşfet'i yeniden açabilir", !discErr2 && (await gRow()).discoverable);

  // 7) Maç listesi: arama, durum filtresi, rakip adıyla arama, bağlı rozeti
  const mlist = async (qs) => { await aP.goto(`${BASE}/admin/maclar?${qs}`); return body(aP); };
  t = await mlist(`q=${TOK}`);
  check("maç aramasında bu koşunun 4 maçı", has(t, "Sonuçlar (4)"));
  check("satırlarda durum, kadro ve bağlı maç", has(t, "Planlı ·") && has(t, "Oylamada ·") && has(t, "Skor bekliyor") && has(t, "Bağlı") && has(t, "2-1"));
  await aP.screenshot({ path: `${SHOTS}/312-admin-mac-listesi.png`, fullPage: true });
  t = await mlist(`q=${TOK}&durum=voting`);
  check("'Oylamada' filtresi: tek maç", has(t, "Sonuçlar (1)") && has(t, "Oylamada ·"));
  t = await mlist(`q=${encodeURIComponent(rivalName)}&durum=played`);
  check("rakip adıyla arama iki tarafın maçını bulur", has(t, "Sonuçlar (2)") && has(t, `vs ${rivalName}`));

  // 8) Planlı maç: detay, iptal (gerekçe), maç sayfasında "Yönetim: …", bildirim
  await aP.goto(`${BASE}/admin/maclar/${MP}`);
  t = await body(aP);
  check("planlı maç detayı: durum, kadro, iptal var; skor/sıfırlama yok", has(t, "Planlı") && has(t, "Kadro (2)") && has(t, "Maçı iptal et") && !has(t, "Skoru düzelt") && !has(t, "Sonucu sıfırla"));
  await openDetails(aP, "Maçı iptal et");
  const cancelForm = () => aP.locator("form", { has: aP.locator('input[name="reason"]') }).filter({ hasText: "İptal et" });
  await cancelForm().locator('input[name="reason"]').fill("Saha kapandı E2E");
  t = await send(aP, cancelForm(), "İptal et");
  let mr = await mRow(MP);
  check("maç iptal edildi: mesaj, rozet, gerekçe 'Yönetim: …'", has(t, "Maç iptal edildi") && has(t, "İptal gerekçesi") && mr.status === "cancelled" && mr.cancel_reason === "Yönetim: Saha kapandı E2E");
  check("iptal sonrası iptal bölümü yok", !has(t, "Maçı iptal et"));
  check("denetim: iptal gerekçeyle", (await auditHas("match.cancel", MP))?.details?.reason === "Saha kapandı E2E");
  check("kadrodaki oyuncuya 'Maç iptal edildi' bildirimi", await until(async () => (await notifs(M, "Maç iptal edildi")).length === 1));
  const mP = await open(M);
  await mP.goto(`${BASE}/g/${T}/m/${MP}`);
  t = await body(mP);
  check("oyuncu maç sayfasında iptali ve 'Yönetim: …' gerekçesini görür", has(t, "Bu maç iptal edildi") && has(t, "Yönetim: Saha kapandı E2E"));

  // 9) Oylamadaki maç: skor düzeltme → oylamayı kapat → kapanmışta skor (rating baştan) → sıfırla
  await aP.goto(`${BASE}/admin/maclar/${MV}`);
  t = await body(aP);
  check("oylamadaki maç: oy veren sayısı, oylama bitişi, misafir", has(t, "Oy veren") && has(t, "1 kişi") && has(t, "Oylama bitişi") && has(t, `${guestName} (misafir)`));
  check("oylamadaki maç: kapat, skor düzelt, sıfırla var; iptal yok", has(t, "Oylamayı kapat") && has(t, "Skoru düzelt") && has(t, "Sıfırla") && !has(t, "Maçı iptal et"));
  const scoreForm = () => aP.locator("form", { has: aP.locator('input[name="scoreA"]') });
  const setScore = async (a, b, reason = "E2E skor düzeltme", timeout = 30000) => {
    await openDetails(aP, "Skor");
    await scoreForm().locator('input[name="scoreA"]').fill(String(a));
    await scoreForm().locator('input[name="scoreB"]').fill(String(b));
    await scoreForm().locator('input[name="reason"]').fill(reason);
    return send(aP, scoreForm(), "Kaydet", timeout);
  };
  t = await setScore(3, 1);
  mr = await mRow(MV);
  check("oylamada skor düzeldi, oylama sürer", has(t, "Skor 3-1 oldu") && mr.status === "voting" && mr.score_a === 3 && mr.score_b === 1);
  const sc = await auditHas("match.score", MV);
  check("denetim: skor eski/yeni ve gerekçe", sc?.details?.old === "2-1" && sc?.details?.new === "3-1" && sc?.details?.reason === "E2E skor düzeltme" && sc?.details?.state === "voting");
  await aP.goto(`${BASE}/admin/maclar/${MV}`);
  t = await send(aP, aP.locator("form", { hasText: "Oylamayı kapat" }), "Oylamayı kapat", 60000);
  mr = await mRow(MV);
  const { count: results } = await admin.from("match_results").select("match_id", { count: "exact", head: true }).eq("match_id", MV);
  check("oylama kapandı: mesaj, durum, sonuçlar yazıldı", has(t, "Oylama kapandı, sonuçlar açıklandı") && mr.status === "closed" && !!mr.closed_at && results > 0);
  check("denetim: oylamayı kapatma", !!(await auditHas("match.close_voting", MV)));
  check("kapanmış maçta sıfırla var, kapat yok", has(t, "Sıfırla") && !has(t, "Oylamayı kapat") && has(t, "Kapandı"));
  t = await setScore(1, 1, "E2E kapanmış skor", 180000);
  mr = await mRow(MV);
  check("kapanmış maçta skor düzeldi, rating'ler baştan hesaplandı", has(t, "Skor 1-1 oldu; rating'ler yeniden hesaplandı") && mr.status === "closed" && mr.score_a === 1);
  // Sıfırla: yanlış onay → doğru onay (küçük harf)
  const resetForm = () => aP.locator("form", { has: aP.locator('input[name="confirm"]') });
  const reset = async (confirm) => {
    await openDetails(aP, "Sıfırla");
    await resetForm().locator('input[name="reason"]').fill("E2E yanlış sonuç");
    await resetForm().locator('input[name="confirm"]').fill(confirm);
    return send(aP, resetForm(), "Sonucu sıfırla", 180000);
  };
  t = await reset("evet");
  check("yanlış onayla sıfırlanmaz", has(t, "SIFIRLA yaz") && (await mRow(MV)).status === "closed");
  await aP.goto(`${BASE}/admin/maclar/${MV}`);
  t = await reset("sıfırla");
  mr = await mRow(MV);
  const { count: leftVotes } = await admin.from("votes").select("match_id", { count: "exact", head: true }).eq("match_id", MV);
  const { count: leftResults } = await admin.from("match_results").select("match_id", { count: "exact", head: true }).eq("match_id", MV);
  check("sıfırlandı: planlı, skor/kapanış boş, oy ve sonuç yok; rating baştan", has(t, "Sonuç sıfırlandı, maç planlıya döndü; rating'ler yeniden hesaplandı") && mr.status === "planned" && mr.score_a === null && mr.closed_at === null && leftVotes === 0 && leftResults === 0);
  const rs = await auditHas("match.reset", MV);
  check("denetim: sıfırlama eski durum ve skorla", rs?.details?.old_status === "closed" && rs?.details?.old === "1-1" && rs?.details?.reason === "E2E yanlış sonuç");
  await aP.screenshot({ path: `${SHOTS}/313-admin-mac-sifirlandi.png`, fullPage: true });

  // 10) Bağlı maç: iki taraf farklı skor girmiş → admin belirler, ikisinin oylaması açılır (ayna skor); sıfırla; birlikte iptal
  await aP.goto(`${BASE}/admin/maclar/${ML}`);
  t = await body(aP);
  check("bağlı maç detayı: tür, rakibin maçı bağlantısı, 'Skoru belirle ve oylamayı aç'", has(t, "Takımlar arası (bağlı)") && has(t, "Rakibin maçı (skor bekliyor)") && has(t, "Skoru belirle ve oylamayı aç"));
  check("bağlı maçta skor alanları takım adlarıyla", has(t, teamName) && has(t, rivalName));
  await openDetails(aP, "Skoru belirle");
  await scoreForm().locator('input[name="scoreA"]').fill("2");
  await scoreForm().locator('input[name="scoreB"]').fill("1");
  await scoreForm().locator('input[name="reason"]').fill("E2E skor anlaşmazlığı");
  t = await send(aP, scoreForm(), "Kaydet");
  const [la, lb] = [await mRow(ML), await mRow(MLR)];
  check("oylama açıldı: iki maç oylamada, skorlar ayna (2-1 / 1-2), 24 saat", has(t, "Skor 2-1 oldu; oylama açıldı") && la.status === "voting" && lb.status === "voting" && la.score_a === 2 && la.score_b === 1 && lb.score_a === 1 && lb.score_b === 2 && Math.abs(new Date(la.voting_deadline).getTime() - Date.now() - 24 * hour) < 10 * 60e3);
  check("denetim: skor 'opened' ve eski skor", (await auditHas("match.score", ML))?.details?.state === "opened");
  check("rakip kadrosuna da 'Oylama açıldı' bildirimi", await until(async () => (await notifs(R, "Oylama açıldı")).length === 1 && (await notifs(M, "Oylama açıldı")).length === 1));
  await aP.goto(`${BASE}/admin/maclar/${MLR}`);
  t = await body(aP);
  check("rakibin maç sayfası: 1-2 ve 'Rakibin maçı (oylamada)'", has(t, "1 - 2") && has(t, "Rakibin maçı (oylamada)"));
  await aP.goto(`${BASE}/admin/maclar/${ML}`);
  t = await reset("SIFIRLA");
  const [lc, ld] = [await mRow(ML), await mRow(MLR)];
  check("bağlı maç sıfırlandı: ikisi de planlı, skor boş, rating hesabı yok", has(t, "Sonuç sıfırlandı, maç planlıya döndü") && !has(t, "rating'ler yeniden") && lc.status === "planned" && ld.status === "planned" && lc.score_a === null && ld.score_a === null);
  await openDetails(aP, "Maçı iptal et");
  await cancelForm().locator('input[name="reason"]').fill("E2E iki taraf iptal");
  t = await send(aP, cancelForm(), "İptal et");
  const [le, lf] = [await mRow(ML), await mRow(MLR)];
  const chStatus = (await admin.from("match_challenges").select("status").eq("id", CH).single()).data.status;
  check("planlı bağlı maç iptali: iki taraf iptal, teklif iptal", has(t, "Maç iptal edildi") && le.status === "cancelled" && lf.status === "cancelled" && chStatus === "cancelled");
  check("rakibe de 'Maç iptal edildi' bildirimi", await until(async () => (await notifs(R, "Maç iptal edildi")).length === 1));

  // 11) Üyeler: rol (yetkili → kaptan devri), bildirim, misafir ve üye çıkarma
  const member = (name) => aP.locator("div.space-y-2", { hasText: name }).filter({ has: aP.locator('input[name="playerId"]') }).first();
  const role = async (name, r) => {
    await aP.goto(`${BASE}/admin/takimlar/${T}`);
    await member(name).locator('select[name="role"]').selectOption(r);
    return send(aP, member(name).locator("form", { has: aP.locator('select[name="role"]') }), "Rolü kaydet");
  };
  const roleOf = async (p) => (await admin.from("group_players").select("role, left_at").eq("id", p).single()).data;
  t = await role(M.name, "admin");
  check("rol değişti: Mert yetkili (mesaj + veritabanı)", has(t, `${M.name}: rol değişti`) && (await roleOf(pM)).role === "admin");
  check("kişiye 'Rolün değişti' bildirimi (Yetkili)", await until(async () => (await notifs(M, "Rolün değişti")).length === 1));
  const ra = await auditHas("group.member_role", T);
  check("denetim: rol eski/yeni ve oyuncu adı", ra?.details?.player === M.name && ra?.details?.old === "member" && ra?.details?.new === "admin");
  t = await role(M.name, "captain");
  check("kaptanlık devri: Mert kaptan, Kaan yetkili", has(t, `${M.name}: rol değişti`) && (await roleOf(pM)).role === "captain" && (await roleOf(pK)).role === "admin");
  check("yeni kaptanın satırında rol/çıkar düğmesi yok", (await member(M.name).locator("button").count()) === 0);
  check("misafirde rol listesi yok, yalnızca çıkar", (await member(guestName).locator('select[name="role"]').count()) === 0 && (await member(guestName).locator("button", { hasText: "Çıkar" }).count()) === 1);
  t = await send(aP, member(guestName).locator("form"), "Çıkar");
  check("skorlu maçı olmayan misafir silindi", has(t, `${guestName} çıkarıldı`) && !(await admin.from("group_players").select("id").eq("id", pG).maybeSingle()).data);
  await aP.goto(`${BASE}/admin/takimlar/${T}`);
  t = await send(aP, member(K.name).locator("form").filter({ hasText: "Çıkar" }), "Çıkar");
  const kRow = await roleOf(pK);
  check("hesaplı üye çıkarıldı: ayrılmış sayılır (satır kalır)", has(t, `${K.name} çıkarıldı`) && !!kRow.left_at && has(t, "Üyeler (1)"));
  check("denetim: üye çıkarma", !!(await auditHas("group.member_remove", T)));

  // 12) Kaldırma: açık maç engeli, yanlış onay, arşivleme, yeniden açma; maçsız grup silinir
  const closeForm = () => aP.locator("form", { has: aP.locator('input[name="confirm"]') });
  const closeGroup = async (id, confirm, reason = "E2E kaldırma") => {
    await aP.goto(`${BASE}/admin/takimlar/${id}`);
    await openDetails(aP, "Kaldır…");
    await closeForm().locator('input[name="reason"]').fill(reason);
    await closeForm().locator('input[name="confirm"]').fill(confirm);
    return send(aP, closeForm(), id === C ? "Kalıcı olarak sil" : "Arşivle");
  };
  t = await closeGroup(T, "KALDIR");
  check("planlı maç varken kaldırılamaz (sunucu mesajı)", has(t, "Toplanan, planlı veya oylaması süren maç var") && !(await gRow()).archived_at);
  await admin.from("matches").update({ status: "cancelled" }).eq("id", MV);
  t = await closeGroup(T, "sil");
  check("yanlış onayla kaldırılmaz", has(t, "KALDIR yaz") && !(await gRow()).archived_at);
  t = await closeGroup(T, "kaldır");
  check("maçı olan takım arşivlendi (küçük harf onay)", has(t, "Arşivlendi (maç geçmişi kalır)") && has(t, "Arşivde") && !!(await gRow()).archived_at);
  check("denetim: arşivleme gerekçeyle", (await auditHas("group.archive", T))?.details?.reason === "E2E kaldırma");
  t = await list(`q=${TOK}&filtre=arsiv`);
  check("'Arşiv' filtresi: yalnızca bu takım", has(t, "Sonuçlar (1)") && has(t, teamName) && has(t, "Arşivde"));
  await aP.goto(`${BASE}/admin/takimlar/${T}`);
  check("arşivde kaldır bölümü yok, 'Yeniden aç' var", !has(await body(aP), "Kalıcı olarak sil") && (await aP.locator("button", { hasText: "Yeniden aç" }).count()) === 1);
  t = await send(aP, aP.locator("form", { hasText: "Yeniden aç" }), "Yeniden aç");
  check("arşivden çıktı", has(t, "Yeniden açıldı") && !(await gRow()).archived_at && !!(await auditHas("group.reopen", T)));
  await aP.goto(`${BASE}/admin/takimlar/${C}`);
  check("maçsız grup: 'Kalıcı olarak silinir' uyarısı", has(await body(aP), "Kalıcı olarak silinir"));
  t = await closeGroup(C, "KALDIR", "E2E grup silme");
  check("maçsız grup silindi: listeye döner, mesaj", aP.url().includes("/admin/takimlar?") && has(t, `${commName} silindi`) && !(await admin.from("groups").select("id").eq("id", C).maybeSingle()).data);
  check("denetim: silinen grubun adı kalır", (await admin.from("admin_audit_log").select("target_label").eq("admin_id", A.id).eq("action", "group.delete").eq("target_id", C)).data?.[0]?.target_label === commName);

  // 13) Denetim kaydı
  await aP.goto(`${BASE}/admin/kayit`);
  t = await body(aP);
  const labels = ["Bilgileri düzenlendi", "Keşfet'ten gizlendi", "Keşfet gizlemesi kaldırıldı", "Üye rolü değişti", "Üye çıkarıldı", "Arşivlendi", "Arşivden çıkarıldı", "Silindi", "Maç iptal edildi", "Oylama kapatıldı", "Skor düzeltildi", "Sonuç sıfırlandı", "Logo kaldırıldı"];
  check("kayıt: tüm takım/maç işlemleri Türkçe etiketle", labels.every((x) => has(t, x)));
  check("kayıt: hedef türü, ad ve gerekçe", has(t, `Takım/Grup: ${teamName} · ${A.name}`) && has(t, `Maç: ${teamName} ·`) && has(t, "Gerekçe: Saha kapandı E2E") && has(t, `Takım/Grup: ${commName}`));
  await aP.screenshot({ path: `${SHOTS}/314-admin-kayit-takim-mac.png`, fullPage: true });
  check("sayfalarda tarayıcı hatası yok", errors.length === 0);
} catch (e) {
  console.log("  ✗ ÇÖKTÜ:", e?.message ?? e);
  failed++;
} finally {
  await browser?.close();
  if (adminId) await admin.from("admin_audit_log").delete().eq("admin_id", adminId);
  await removeTestUsers(admin, users.map((u) => u.id));
  console.log(failed ? `\n${failed} kontrol BAŞARISIZ` : "\nTüm kontroller geçti");
  process.exit(failed ? 1 : 0);
}
