// Gerçek kullanıcı gibi gezinti (canlı veritabanı, sahte veri kurulu olmalı; uygulama localhost:3000 açık).
// Kullanım: node scripts/demo/tur.mjs <çıktı klasörü> [tur|is]  — tur: ~46 ekran görüntüsü, is: Geliyorum/oy/istek/teklif işlemleri.
// Kendi hesabına tek kullanımlık giriş bağlantısıyla girer (şifre değişmez); yabancı hesap .env.demo. Çıktı: <klasör>/log.txt (süre, taşma, hata).
import { createRequire } from "module";
import fs from "fs";
const PROJ = "C:/Users/PC1/Desktop/halisaha";
const require = createRequire(PROJ + "/package.json");
const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");
const { chromium } = require("playwright");
const OUT = process.argv[2];
const MODE = process.argv[3] ?? "tur";
fs.mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(PROJ + "/.env.local", "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const demo = Object.fromEntries(fs.readFileSync(PROJ + "/.env.demo", "utf8").trim().split(/\r?\n/).filter((l) => !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";

async function cookiesFor(email, password) {
  const jar = [];
  const ssr = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: { getAll: () => jar, setAll: (cs) => { for (const c of cs) { const i = jar.findIndex((x) => x.name === c.name); if (i >= 0) jar.splice(i, 1); if (c.value) jar.push({ name: c.name, value: c.value }); } } },
  });
  if (password) {
    const { error } = await ssr.auth.signInWithPassword({ email, password }); if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email }); if (error) throw error;
    const r = await ssr.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token }); if (r.error) throw r.error;
  }
  return jar.map((c) => ({ ...c, domain: "localhost", path: "/", sameSite: "Lax" }));
}

const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const me = await one(admin.from("profiles").select("id").eq("display_name", "Mehmet Onur Duman").single());
const { data: { user: meUser } } = await admin.auth.admin.getUserById(me.id);
const G = {};
for (const g of await one(admin.from("groups").select("id, name").in("name", ["Lüleburgaz Kartalları", "Trakya Yıldızları", "Salı Akşamı Tayfası", "Pazar Sabahı Halı Saha", "Babaeski Gücü", "Moda Aslanları"]))) G[g.name] = g.id;
const matchesOf = async (name) => one(admin.from("matches").select("id, status, played_at, opponent_name, challenge_id, score_a, score_b").eq("group_id", G[name]).order("played_at", { ascending: false }));
const K = await matchesOf("Lüleburgaz Kartalları"), T = await matchesOf("Trakya Yıldızları"), S = await matchesOf("Salı Akşamı Tayfası"), P = await matchesOf("Pazar Sabahı Halı Saha"), B = await matchesOf("Babaeski Gücü");
const find = (list, f) => list.find(f)?.id;
const ids = {
  kGather: find(K, (m) => m.status === "gathering"), kPlanned: find(K, (m) => m.status === "planned"), kVoting: find(K, (m) => m.status === "voting"),
  kClosed: find(K, (m) => m.status === "closed" && m.challenge_id), tGather: find(T, (m) => m.status === "gathering"),
  tClosed: find(T, (m) => m.status === "closed" && m.score_a === 8 && m.score_b === 7) ?? find(T, (m) => m.status === "closed"),
  sGather: find(S, (m) => m.status === "gathering"), sPlanned: find(S, (m) => m.status === "planned"), sClosed: find(S, (m) => m.status === "closed"),
  pVoting: find(P, (m) => m.status === "voting"), pPlanned: find(P, (m) => m.status === "planned"), bGather: find(B, (m) => m.status === "gathering"),
};
const tolga = await one(admin.from("profiles").select("id").eq("display_name", "Tolga Demir").maybeSingle());
const thread = await one(admin.from("dm_threads").select("id").or(`user_a.eq.${me.id},user_b.eq.${me.id}`).order("last_message_at", { ascending: false }).limit(1).single());
const k = (n) => G[n];
fs.writeFileSync(OUT + "/ids.json", JSON.stringify({ G, ids, tolga: tolga?.id, thread: thread.id }, null, 1));

const log = [];
const browser = await chromium.launch();
async function session(cookies, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, locale: "tr-TR", timezoneId: "Europe/Istanbul" });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log.push(`[sayfa hatası] ${page.url()} ${e.message.slice(0, 200)}`));
  page.on("console", (m) => { if (m.type() === "error" && !/WebSocket|favicon/.test(m.text())) log.push(`[konsol] ${page.url()} ${m.text().slice(0, 200)}`); });
  page.on("response", (r) => { if (r.status() >= 500) log.push(`[${r.status()}] ${r.url()}`); });
  return page;
}
async function visit(page, name, path, { full = true, after } = {}) {
  const t = Date.now();
  try {
    await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
  } catch (e) { log.push(`[zaman aşımı] ${name} ${path}`); }
  const ms = Date.now() - t;
  if (after) try { await after(page); await page.waitForTimeout(600); } catch (e) { log.push(`[etkileşim] ${name}: ${e.message.slice(0, 150)}`); }
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  const info = await page.evaluate(() => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    const cut = [...document.querySelectorAll("main *")].filter((el) => el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "visible" && el.textContent.trim()).slice(0, 4).map((el) => el.textContent.trim().slice(0, 40));
    return { over, h: document.documentElement.scrollHeight, cut, url: location.pathname + location.search };
  }).catch(() => ({}));
  log.push(`${name}: ${ms} ms, yükseklik ${info.h}${info.over > 0 ? `, YATAY TAŞMA ${info.over}px` : ""}${info.url !== path ? `, yönlendi → ${info.url}` : ""}${info.cut?.length ? `, kesilen: ${info.cut.join(" | ")}` : ""}`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }).catch((e) => log.push(`[görüntü] ${name} ${e.message}`));
}

const mine = await session(await cookiesFor(meUser.email));
if (MODE === "tur") {
  const tab = (label) => async (p) => { await p.getByRole("tab", { name: label }).first().click(); };
  const plan = [
    ["01-ana-sayfa", "/"], ["02-bildirimler", "/bildirimler"], ["03-kesfet", "/kesfet"], ["04-kesfet-oyuncu", "/kesfet?sekme=oyuncu"], ["05-kesfet-mac", "/kesfet?sekme=mac"],
    ["06-profil", "/profil"], ["07-profil-istatistik", "/profil", { after: tab("İstatistik") }], ["08-profil-maclar", "/profil", { after: tab("Maçlar") }],
    ["09-sosyal", "/sosyal"], ["10-sohbet", "/sohbet"], ["11-dm", `/sohbet/${thread.id}`],
    ["12-kartal", `/g/${k("Lüleburgaz Kartalları")}`], ["13-kartal-istekler", `/g/${k("Lüleburgaz Kartalları")}/istekler`], ["14-kartal-teklifler", `/g/${k("Lüleburgaz Kartalları")}/teklifler`],
    ["15-kartal-istatistik", `/g/${k("Lüleburgaz Kartalları")}/istatistik`], ["16-kartal-kadro", `/g/${k("Lüleburgaz Kartalları")}/kadro`], ["17-kartal-sohbet", `/g/${k("Lüleburgaz Kartalları")}/sohbet`],
    ["18-mac-kesin-rakip", `/g/${k("Lüleburgaz Kartalları")}/m/${ids.kPlanned}`], ["19-mac-toplanan-kaptan", `/g/${k("Lüleburgaz Kartalları")}/m/${ids.kGather}`],
    ["20-mac-oylama", `/g/${k("Lüleburgaz Kartalları")}/m/${ids.kVoting}`], ["21-mac-sonuc-bagli", `/g/${k("Lüleburgaz Kartalları")}/m/${ids.kClosed}`],
    ["22-trakya", `/g/${k("Trakya Yıldızları")}`], ["23-mac-davetli", `/g/${k("Trakya Yıldızları")}/m/${ids.tGather}`], ["24-mac-sonuc-8-7", `/g/${k("Trakya Yıldızları")}/m/${ids.tClosed}`],
    ["25-sali", `/g/${k("Salı Akşamı Tayfası")}`], ["26-mac-skor-bekliyor", `/g/${k("Salı Akşamı Tayfası")}/m/${ids.sPlanned}`], ["27-mac-toplanan-grup", `/g/${k("Salı Akşamı Tayfası")}/m/${ids.sGather}`],
    ["28-sali-istatistik", `/g/${k("Salı Akşamı Tayfası")}/istatistik`], ["29-mac-sonuc-grup", `/g/${k("Salı Akşamı Tayfası")}/m/${ids.sClosed}`],
    ["30-pazar", `/g/${k("Pazar Sabahı Halı Saha")}`], ["31-mac-oylama-grup", `/g/${k("Pazar Sabahı Halı Saha")}/m/${ids.pVoting}`], ["32-mac-kesin-grup", `/g/${k("Pazar Sabahı Halı Saha")}/m/${ids.pPlanned}`],
    ["33-oyuncu-tolga", `/oyuncu/${tolga?.id}`], ["34-mac-ayarla", "/mac-ayarla"], ["35-yetenek", "/yetenek"], ["36-ayarlar", "/profil", { after: tab("Ayarlar") }],
    ["37-baska-takim-maci", `/g/${k("Babaeski Gücü")}/m/${ids.bGather}`], ["38-takim-kur", "/takim-kur"], ["39-yardim", "/yardim"],
  ];
  for (const [n, p, o] of plan) await visit(mine, n, p, o);
  const out = await session(await cookiesFor(demo.DEMO_EPOSTA, demo.DEMO_SIFRE));
  for (const [n, p] of [
    ["50-yabanci-ana-sayfa", "/"], ["51-yabanci-kartal", `/g/${k("Lüleburgaz Kartalları")}`], ["52-yabanci-grup-ozel", `/g/${k("Salı Akşamı Tayfası")}`],
    ["53-yabanci-ilanli-mac", `/g/${k("Babaeski Gücü")}/m/${ids.bGather}`], ["54-yabanci-kartal-istatistik", `/g/${k("Lüleburgaz Kartalları")}/istatistik`],
    ["55-yabanci-profil", "/profil"], ["56-yabanci-oyuncu-mehmet", `/oyuncu/${me.id}`],
  ]) await visit(out, n, p);
  const wide = await session(await cookiesFor(meUser.email), 1280);
  await visit(wide, "60-masaustu-ana", "/", { full: false });
  await visit(wide, "61-masaustu-mac", `/g/${k("Lüleburgaz Kartalları")}/m/${ids.kPlanned}`, { full: false });
  const anon = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ap = await anon.newPage();
  await visit(ap, "70-girissiz", "/");
  // İnceleme 3.1 / 3.5: tanıtım, davet bağlantısının girişsiz önizlemesi, paylaşım görseli
  const codes = await one(admin.from("groups").select("name, invite_code").in("id", [k("Lüleburgaz Kartalları"), k("Salı Akşamı Tayfası")]));
  for (const c of codes) await visit(ap, `71-girissiz-davet-${c.name.split(" ")[0]}`, `/join/${c.invite_code}`);
  await visit(ap, "73-og-gorsel", "/opengraph-image", { full: false });
  const og = await ap.evaluate(async (u) => { const h = await (await fetch(u)).text(); return [...h.matchAll(/<meta (?:property|name)="(og:[a-z:]+|twitter:[a-z]+)" content="([^"]*)"/g)].map((m) => m[1] + "=" + m[2]).join(" | "); }, `${BASE}/login?next=/join/${codes[0].invite_code}`);
  log.push(`[og] ${og}`);
  // 2.3: yetenek formu (ilk bekleyen oyuncuyu aç)
  await visit(mine, "40-yetenek-form", "/yetenek", { after: async (p) => { await p.locator('main a[href^="/yetenek?oyuncu="]').first().click(); await p.waitForLoadState("networkidle"); } });
}
if (MODE === "is") {
  const p = mine; p.on("dialog", (d) => d.accept());
  const step = async (name, fn) => { const t = Date.now(); try { await fn(); await p.waitForLoadState("networkidle"); log.push(name + ": tamam " + (Date.now() - t) + " ms"); } catch (e) { log.push(name + ": HATA " + e.message.split(String.fromCharCode(10))[0].slice(0, 160)); } await p.screenshot({ path: OUT + "/" + name + ".png", fullPage: true }); };
  const go = (u) => p.goto(BASE + u, { waitUntil: "networkidle" });
  await step("a1-geliyorum", async () => { await go("/g/" + G["Trakya Yıldızları"] + "/m/" + ids.tGather); await p.getByRole("button", { name: "Geliyorum" }).first().click(); await p.waitForTimeout(2500); });
  await step("a2-oy-ver", async () => { await go("/g/" + G["Lüleburgaz Kartalları"] + "/m/" + ids.kVoting);
    // Satırlar katlanıyor (2.2): kapalı satırı önce aç, sonra puanla
    const rows = p.locator("[data-vote-row]"), n = await rows.count();
    for (let i = 0; i < n; i++) { const r = rows.nth(i); if (!(await r.locator("[role=radio]").count())) await r.locator("button").first().click(); await r.locator("[role=radio]").nth(5 + Math.floor(Math.random()*3)).click(); }
    const r0 = rows.first(); if (!(await r0.getByRole("button", { name: "MVP" }).count())) await r0.locator("button").first().click(); await r0.getByRole("button", { name: "MVP" }).click();
    await p.getByRole("button", { name: "Oylarımı gönder" }).click(); await p.waitForURL(/voted=1/, { timeout: 20000 }); });
  await step("a3-istek-kabul", async () => { await go("/g/" + G["Lüleburgaz Kartalları"] + "/istekler"); await p.getByRole("button", { name: "Takıma al" }).first().click(); await p.waitForTimeout(2500); });
  await step("a4-basvuru-kabul", async () => { await go("/g/" + G["Lüleburgaz Kartalları"] + "/m/" + ids.kGather); await p.getByRole("button", { name: "Kadroya al" }).first().click(); await p.waitForTimeout(2500); });
  await step("a5-arkadas-kabul", async () => { await go("/sosyal"); await p.getByRole("button", { name: "Kabul" }).first().click(); await p.waitForTimeout(2000); });
  await step("a6-takim-sohbet", async () => { await go("/g/" + G["Lüleburgaz Kartalları"] + "/sohbet"); const box = p.locator("textarea, input[type=text]").last(); await box.fill("Serhat maçına herkes 20:45te sahada olsun."); await box.press("Enter"); await p.waitForTimeout(2500); });
  await step("a7-teklif-kabul", async () => { await go("/g/" + G["Lüleburgaz Kartalları"] + "/teklifler"); await p.getByRole("button", { name: "Kabul et" }).first().click(); await p.waitForTimeout(3000); });
  await step("a8-mac-ayarla-1", async () => { await go("/mac-ayarla?grup=" + G["Salı Akşamı Tayfası"]); });
  await step("a9-bildirim-sonra", async () => { await go("/bildirimler"); });
  await step("a10-ana-sonra", async () => { await go("/"); });
}
fs.writeFileSync(OUT + "/log.txt", log.join("\n"));
console.log(log.join("\n"));
await browser.close();
