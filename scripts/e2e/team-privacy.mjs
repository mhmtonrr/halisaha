// Takım gizliliği (2026-12-02): takım dışındakine vitrin, iç bölümler kilitli; rakip takım ortak maçı görür;
// açık ilandan gelen toplanan maça bakabilir; Keşfet'e açık topluluk üye olmayana önizlemeyle açılır.
// Canlı Supabase'e karşı çalışır; test verisini sonunda siler.
import { createRequire } from "module";
import fs from "fs";
import { removeTestUsers } from "./cleanup.mjs";
const PROJ = process.cwd();
const require = createRequire(PROJ + "/package.json");
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const env = Object.fromEntries(fs.readFileSync(PROJ + "/.env.local", "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";
let failed = 0, passed = 0;
const check = (label, cond, detail) => {
  if (cond) passed++;
  else failed++;
  console.log(cond ? "  ✓" : "  ✗ HATA:", label, !cond && detail !== undefined ? `\n      ${detail}` : "");
};
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const LOCK = "bu bölüm takım oyuncularına açık";
const MATCH_LOCK = "maç detayları takım oyuncularına açık";

const users = []; let browser;
try {
  console.log("Sahte veri kuruluyor…");
  const stamp = Date.now();
  const mkUser = async (name) => {
    const email = `e2e-tpriv-${stamp}-${users.length}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const data = must(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } }));
    const user = { id: data.user.id, email, password, name };
    users.push(user);
    must(await admin.from("profiles").update({ display_name: name, city: "İstanbul", district: "Kadıköy", onboarded_at: new Date().toISOString() }).eq("id", user.id));
    return user;
  };
  const [A, M, R, O, P] = [await mkUser("Ali Kaptan"), await mkUser("Mert Üye"), await mkUser("Rıza Rakip"), await mkUser("Osman Dışarı"), await mkUser("Pelin Başvuran")];
  const mkGroup = async (name, owner, kind, extra = {}) =>
    must(await admin.from("groups").insert({ name, kind, discoverable: true, created_by: owner.id, city: "İstanbul", district: "Kadıköy", ...extra }).select("id").single()).id;
  const gp = async (g, u, role) => {
    const found = must(await admin.from("group_players").select("id").eq("group_id", g).eq("user_id", u.id).maybeSingle());
    if (found) { must(await admin.from("group_players").update({ role }).eq("id", found.id)); return found.id; }
    return must(await admin.from("group_players").insert({ group_id: g, user_id: u.id, display_name: u.name, role }).select("id").single()).id;
  };
  const T = await mkGroup("E2E Gizli Takım", A, "team");
  const RT = await mkGroup("E2E Rakip Takım", R, "team");
  const [ga, gm] = [await gp(T, A, "captain"), await gp(T, M, "member")];
  await gp(RT, R, "captain");

  const mkMatch = async (g, at, f, a, opp, rows) => {
    const id = must(await admin.from("matches").insert({ group_id: g, played_at: at, created_by: A.id, kind: "external", opponent_name: opp.name, opponent_group_id: opp.id ?? null, status: "voting", voting_deadline: ago(-1), team_size: 7, score_a: f, score_b: a }).select("id").single()).id;
    must(await admin.from("match_players").insert(rows.map((p) => ({ match_id: id, player_id: p, team: "A", goals: 1, assists: 0, saves: 0 }))));
    must(await admin.from("match_results").insert(rows.map((p) => ({ match_id: id, player_id: p, performance: 7, match_score: 7, votes_received: 3, weight: 1, rating_before: 70, rating_after: 70, is_mvp: false }))));
    must(await admin.from("matches").update({ status: "closed" }).eq("id", id));
    return id;
  };
  const vsRival = await mkMatch(T, ago(10), 3, 1, { id: RT, name: "E2E Rakip Takım" }, [ga, gm]);
  const vsManual = await mkMatch(T, ago(5), 2, 2, { name: "Mahalle Spor" }, [ga, gm]);
  // Toplanan maç + Keşfet ilanı (herkese açık)
  const gathering = must(await admin.from("matches").insert({ group_id: T, played_at: ago(-3), created_by: A.id, kind: "external", status: "gathering", team_size: 7, capacity: 14 }).select("id").single()).id;
  must(await admin.from("match_listings").insert({ match_id: gathering, status: "active", created_by: A.id }));
  // Keşfet'e açık topluluk
  const C = await mkGroup("E2E Açık Topluluk", A, "community");
  const [ca] = [await gp(C, A, "admin"), await gp(C, M, "member")];
  const cm = must(await admin.from("matches").insert({ group_id: C, played_at: ago(3), created_by: A.id, kind: "internal", status: "voting", voting_deadline: ago(-1), team_size: 7, score_a: 4, score_b: 2 }).select("id").single()).id;
  must(await admin.from("match_players").insert({ match_id: cm, player_id: ca, team: "A", goals: 2, assists: 0, saves: 0 }));
  must(await admin.from("matches").update({ status: "closed" }).eq("id", cm));

  browser = await chromium.launch();
  const open = async (u) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await page.goto(BASE + "/login", { waitUntil: "networkidle" });
    await page.fill('input[type="email"]', u.email); await page.fill('input[type="password"]', u.password);
    await page.click('form button:has-text("Giriş yap")'); await page.waitForURL(BASE + "/", { timeout: 60000 });
    return page;
  };
  const text = async (page, path) => {
    const r = await page.goto(BASE + path, { waitUntil: "networkidle" });
    // Başlıklar CSS ile büyük harf; karşılaştırma küçük harfle
    return { status: r.status(), body: (await page.locator("body").innerText()).toLocaleLowerCase("tr") };
  };

  console.log("1) Dışarıdan biri (Osman)");
  const o = await open(O);
  let t = await text(o, `/g/${T}`);
  check("takım sayfası açılır", t.status === 200 && t.body.includes("e2e gizli takım"), t.status);
  check("vitrin: oyuncu adları var", t.body.includes("ali kaptan") && t.body.includes("mert üye") && /oyuncular · 2/.test(t.body));
  check("vitrin: G/B/M var", t.body.includes("galibiyet") && t.body.includes("mağlubiyet"));
  check("kadro sıralaması / liderler / istatistik bağlantısı yok", !t.body.includes("kadro sıralaması") && !t.body.includes("gol kralı") && !t.body.includes("tüm istatistikler"));
  check("son maç satırları bağlantısız", (await o.locator(`a[href*="/m/${vsRival}"], a[href*="/m/${vsManual}"]`).count()) === 0);
  check("Kadro kutucuğu yok", (await o.locator(`a[href="/g/${T}/kadro"]`).count()) === 0);
  for (const sub of ["istatistik", "kadro", "players"]) {
    t = await text(o, `/g/${T}/${sub}`);
    check(`/${sub} kilitli`, t.body.includes(LOCK), t.body.slice(0, 120));
  }
  t = await text(o, `/g/${T}/m/${vsManual}`);
  check("oynanmış maç detayı kilitli", t.body.includes(MATCH_LOCK), t.body.slice(0, 120));
  t = await text(o, `/g/${T}/m/${vsRival}`);
  check("rakip takımlı maç da kilitli", t.body.includes(MATCH_LOCK));
  t = await text(o, `/oyuncu/${A.id}?sekme=maclar`);
  check("profilde takım maçları listelenmez", !t.body.includes("mahalle spor") && !t.body.includes("vs e2e rakip"), t.body.match(/son \d+ müsabaka/)?.[0]);
  t = await text(o, `/g/${C}`);
  check("açık topluluk önizlemesi: üyeler + son maç", t.body.includes("üyeler") && t.body.includes("ali kaptan") && t.body.includes("son maçlar"), t.body.slice(0, 200));
  check("önizlemede maç bağlantısı yok", (await o.locator(`a[href*="/m/${cm}"]`).count()) === 0);
  t = await text(o, `/g/${C}/m/${cm}`);
  check("topluluk maç detayı açılmaz", t.status === 404 || t.body.includes("erişimin yok") || t.body.includes("bulunamadı") || t.body.includes("404"), `${t.status} ${t.body.slice(0, 80)}`);
  await o.context().close();

  console.log("2) Rakip takım (Rıza)");
  const r = await open(R);
  t = await text(r, `/g/${T}/m/${vsRival}`);
  check("ortak maçın detayını görür", t.status === 200 && !t.body.includes(MATCH_LOCK) && !t.body.includes("erişimin yok") && t.body.includes("ali kaptan"), t.body.slice(0, 160));
  t = await text(r, `/g/${T}/m/${vsManual}`);
  check("başka maçın detayı kilitli", t.body.includes(MATCH_LOCK));
  t = await text(r, `/g/${T}/istatistik`);
  check("istatistik kilitli", t.body.includes(LOCK));
  await r.context().close();

  console.log("3) İlandan gelen (Pelin)");
  const p = await open(P);
  t = await text(p, `/g/${T}/m/${gathering}`);
  check("toplanan maç açılır (kilit yok)", t.status === 200 && !t.body.includes(MATCH_LOCK) && !t.body.includes("erişimin yok"), t.body.slice(0, 160));
  await p.context().close();

  console.log("4) Takım üyesi (Mert)");
  const m = await open(M);
  t = await text(m, `/g/${T}`);
  check("kadro sıralaması ve istatistik bağlantısı var", t.body.includes("kadro sıralaması") && t.body.includes("tüm istatistikler"));
  check("son maç bağlantılı", (await m.locator(`a[href="/g/${T}/m/${vsManual}"]`).count()) === 1);
  for (const sub of ["istatistik", "kadro"]) {
    t = await text(m, `/g/${T}/${sub}`);
    check(`/${sub} açık`, !t.body.includes(LOCK));
  }
  t = await text(m, `/g/${T}/m/${vsManual}`);
  check("maç detayı açık", !t.body.includes(MATCH_LOCK) && !t.body.includes("erişimin yok"));
  t = await text(m, `/oyuncu/${A.id}?sekme=maclar`);
  check("takım arkadaşının profilinde takım maçları var", t.body.includes("mahalle spor") || /son [1-9]\d* müsabaka/.test(t.body), t.body.match(/son \d+ müsabaka/)?.[0]);
  await m.context().close();
} catch (e) {
  failed++;
  console.error("  ✗ HATA:", e.message);
} finally {
  await browser?.close();
  await removeTestUsers(admin, users.map((u) => u.id));
  console.log(`\n${passed} geçti, ${failed} hata`);
  process.exit(failed ? 1 : 0);
}
