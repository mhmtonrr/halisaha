// Hesap silme (Ayarlar > Şifre & Hesap Güvenliği): oylaması süren maçı olan silemez, yanlış onay reddedilir,
// "sil" yazınca hesap silinir → giriş sayfasında not, kaptanlık üyeye geçer, maç geçmişinde "Silinmiş oyuncu".
// Canlı Supabase'e karşı çalışır; test verisini sonunda siler.
import { createRequire } from "module";
import fs from "fs";
import { removeTestUsers } from "./cleanup.mjs";
const PROJ = process.cwd();
const require = createRequire(PROJ + "/package.json");
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const SHOTS = process.argv[2] ?? "/tmp/halisaha-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(PROJ + "/.env.local", "utf8").trim().split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";
let failed = 0;
const check = (label, cond) => { console.log(cond ? "  ✓" : "  ✗ HATA:", label); if (!cond) failed++; };
const has = (t, x) => t.toLocaleLowerCase("tr").includes(x.toLocaleLowerCase("tr"));

const names = ["Selim Silinen", "Burak Devralan", "Ceyda Oylamada"];
const users = []; const groupIds = []; let browser;
try {
  for (const [i, n] of names.entries()) {
    const email = `e2e-delacc-${Date.now()}-${i}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: n } });
    if (error) throw error;
    await admin.from("profiles").update({ city: "İstanbul", preferred_position: "MID", onboarded_at: new Date().toISOString() }).eq("id", data.user.id);
    users.push({ id: data.user.id, email, password, name: n });
  }
  const [a, b, c] = users;
  const G = (await admin.from("groups").insert({ name: "E2E Hesap Silme Grubu", created_by: a.id }).select("id").single()).data.id;
  groupIds.push(G);
  for (const u of [b, c]) await admin.from("group_players").insert({ group_id: G, user_id: u.id, display_name: u.name, position: "MID" });
  const gp = async (u) => (await admin.from("group_players").select("id").eq("group_id", G).eq("user_id", u.id).single()).data.id;
  const [aG, bG, cG] = [await gp(a), await gp(b), await gp(c)];
  const mk = async (status, hours) => (await admin.from("matches").insert({ group_id: G, played_at: new Date(Date.now() + hours * 3600e3).toISOString(), created_by: a.id, kind: "internal", status, team_size: 5, score_a: 2, score_b: 1, voting_deadline: status === "voting" ? new Date(Date.now() + 864e5).toISOString() : null }).select("id").single()).data.id;
  const row = (m, p, team) => ({ match_id: m, player_id: p, team, goals: 0, assists: 0, saves: 0, position: null, is_goalkeeper: false });
  const past = await mk("closed", -72), voting = await mk("voting", -2);
  await admin.from("match_players").insert([row(past, aG, "A"), row(past, bG, "B"), row(voting, cG, "A"), row(voting, bG, "B")]);

  browser = await chromium.launch();
  const open = async (u) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.on("pageerror", (e) => console.log("  [sayfa hatası]", e.message));
    await page.goto(BASE + "/login"); await page.fill('input[type="email"]', u.email); await page.fill('input[type="password"]', u.password);
    await page.click('form button:has-text("Giriş yap")'); await page.waitForURL(BASE + "/");
    return page;
  };
  const tryDelete = async (page, confirm) => {
    await page.goto(`${BASE}/profil/ayarlar/guvenlik`);
    await page.locator("summary:has-text('Hesabımı sil')").click();
    await page.fill('input[name="confirm"]', confirm);
    await page.click('button:has-text("Hesabımı kalıcı olarak sil")');
  };
  const exists = async (u) => !!(await admin.auth.admin.getUserById(u.id)).data?.user;

  // 1) Oylaması süren maçı olan silemez
  const cP = await open(c);
  await cP.goto(`${BASE}/profil/ayarlar/guvenlik`);
  const t0 = await cP.locator("body").innerText();
  check("ayarlarda 'Hesabı sil' bölümü ve açıklama görünür", has(t0, "Hesabı sil") && has(t0, "Silinmiş oyuncu"));
  await cP.screenshot({ path: `${SHOTS}/120-hesap-sil-bolum.png`, fullPage: true });
  await tryDelete(cP, "SİL");
  await cP.waitForURL(/error=/, { timeout: 15000 });
  await cP.locator("p.text-error").waitFor({ timeout: 10000 });
  check("oylaması süren maçı olan silemez, hata görünür", has(await cP.locator("body").innerText(), "oylama bitince") && await exists(c));

  // 2) Yanlış onay metni
  const aP = await open(a);
  await tryDelete(aP, "evet");
  await aP.waitForURL(/error=/, { timeout: 15000 });
  await aP.locator("p.text-error").waitFor({ timeout: 10000 });
  check("yanlış onayla silinmez", has(await aP.locator("body").innerText(), "SİL yaz") && await exists(a));

  // 3) Küçük harfle "sil" de kabul; silinir ve giriş sayfasında not
  await tryDelete(aP, "sil");
  await aP.waitForURL(/\/login\?silindi=1/, { timeout: 20000 });
  check("giriş sayfasında 'hesabın silindi' notu", has(await aP.locator("body").innerText(), "Hesabın ve kişisel verilerin silindi"));
  await aP.screenshot({ path: `${SHOTS}/121-hesap-silindi.png`, fullPage: true });
  check("auth hesabı silindi", !(await exists(a)));
  await aP.goto(`${BASE}/profil/ayarlar/guvenlik`);
  check("oturum kapandı (ayarlar girişe yönlenir)", aP.url().includes("/login"));
  const { data: rows } = await admin.from("group_players").select("id, role, user_id, display_name, left_at").in("id", [aG, bG]);
  const ra = rows.find((r) => r.id === aG), rb = rows.find((r) => r.id === bG);
  check("kaptanlık kalan üyeye geçti", rb?.role === "captain");
  check("eski satır anonim: 'Silinmiş oyuncu', hesap bağı yok", ra?.user_id === null && ra?.display_name === "Silinmiş oyuncu" && !!ra?.left_at);
  const { data: m } = await admin.from("matches").select("created_by").eq("id", past).single();
  check("geçmiş maç durur, sahibi boşaldı", m?.created_by === null);

  // 4) Takım arkadaşı maç ekranında anonim adı görür
  const bP = await open(b);
  await bP.goto(`${BASE}/g/${G}/m/${past}`);
  check("maç ekranında 'Silinmiş oyuncu' görünür, eski ad yok", has(await bP.locator("body").innerText(), "Silinmiş oyuncu") && !has(await bP.locator("body").innerText(), a.name));
  await bP.screenshot({ path: `${SHOTS}/122-mac-silinmis-oyuncu.png`, fullPage: true });
} catch (e) {
  console.log("  ✗ ÇÖKTÜ:", e?.message ?? e);
  failed++;
} finally {
  await browser?.close();
  for (const g of groupIds) await admin.from("groups").delete().eq("id", g);
  // Arayüzden silinmiş hesap yeniden silinmeye çalışılmaz (yoksa "TEMİZLİK EKSİK" yazar)
  const alive = [];
  for (const u of users) if ((await admin.auth.admin.getUserById(u.id)).data?.user) alive.push(u.id);
  await removeTestUsers(admin, alive);
  console.log(failed ? `\n${failed} kontrol BAŞARISIZ` : "\nTüm kontroller geçti");
  process.exit(failed ? 1 : 0);
}
