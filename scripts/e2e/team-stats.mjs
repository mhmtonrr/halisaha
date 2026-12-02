// Takım istatistikleri (/g/[id]/istatistik): 4 sekme × 3 dönem, ekrandaki sayılar burada bağımsız hesaplananla
// karşılaştırılır. Oylamadaki maç karnede var / oyuncu sayılarında yok, süresi dolmuş oylama, sayılmaması gereken maçlar,
// misafir/ayrılan, takım sayfasındaki karne, rövanş yetkisi, herkese açıklık, boş durumlar, canlı yenileme, dar telefon.
// Canlı Supabase'e karşı çalışır; test verisini sonunda siler.
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { removeTestUsers } from "./cleanup.mjs";
const PROJ = process.cwd();
const require = createRequire(PROJ + "/package.json");
const { createClient } = require("@supabase/supabase-js");
const { chromium } = require("playwright");
const SHOTS = process.argv[2] ?? path.join(os.tmpdir(), "halisaha-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const env = Object.fromEntries(fs.readFileSync(PROJ + "/.env.local", "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";
let failed = 0, passed = 0;
const check = (label, cond, detail) => {
  if (cond) passed++;
  else failed++;
  console.log(cond ? "  ✓" : "  ✗ HATA:", label, !cond && detail !== undefined ? `\n      ${detail}` : "");
};
const same = (label, actual, expected) => check(label, JSON.stringify(actual) === JSON.stringify(expected), `ekran:    ${JSON.stringify(actual)}\n      beklenen: ${JSON.stringify(expected)}`);
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

const tr = (a, b) => a.localeCompare(b, "tr");
const fmt = (iso) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (iso) => new Date(iso).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" });
const ago = (days) => new Date(Math.floor(Date.now() / 1000) * 1000 - days * 864e5 - 3600e3).toISOString();

// ---------------------------------------------------------------------------
// Beklenen değerler (uygulama kodundan bağımsız); maç listeleri yeniden eskiye
// ---------------------------------------------------------------------------
const PERIOD = {
  tumu: (ms) => ms,
  yil: (ms) => ms.filter((m) => m.t >= Date.parse("2026-01-01T00:00:00+03:00")),
  son10: (ms) => ms.slice(0, 10),
};
const res = (m) => Math.sign(m.f - m.a);
const L = (m) => ["M", "B", "G"][res(m) + 1];

function expTiles(ms) {
  const f = ms.reduce((s, m) => s + m.f, 0), a = ms.reduce((s, m) => s + m.a, 0), w = ms.filter((m) => res(m) > 0).length;
  return {
    "Maç": `${ms.length}`, "Galibiyet": `${w}`, "Beraberlik": `${ms.filter((m) => !res(m)).length}`, "Mağlubiyet": `${ms.filter((m) => res(m) < 0).length}`,
    "Atılan gol": `${f}`, "Yenen gol": `${a}`, "Averaj": f > a ? `+${f - a}` : `${f - a}`, "Galibiyet %": `%${Math.round((w / ms.length) * 100)}`,
  };
}

function expRivals(ms) {
  const by = new Map();
  for (const m of ms) {
    const key = m.rivalId ?? `ad:${m.rival.trim().toLocaleLowerCase("tr")}`;
    by.set(key, [...(by.get(key) ?? []), m]);
  }
  return [...by.values()]
    .sort((a, b) => b.length - a.length || b[0].t - a[0].t)
    .map((list) => {
      const sum = (k) => list.reduce((s, m) => s + m[k], 0), n = (r) => list.filter((m) => res(m) === r).length;
      return {
        name: list[0].rival.trim(),
        line: `${list.length} maç · ${sum("f")}-${sum("a")} gol`,
        last: `Son: ${list[0].f}-${list[0].a} ${L(list[0])} · ${fmt(list[0].at)}`,
        chips: `${n(1)}G ${n(0)}B ${n(-1)}M`,
        matches: list.map((m) => m.id),
      };
    });
}

/** members: asıl kadro; oyuncu rekorları sadece kapanmış maçlardan */
function expRecords(ms, members) {
  const out = [];
  const old = [...ms].reverse();
  const push = (title, value, rows) => out.push({ title, value, rows: rows.slice(0, 5), more: rows.length > 5 ? `+${rows.length - 5} kez daha` : null });
  const matchList = (title, unit, get) => {
    const top = Math.max(0, ...ms.map(get));
    if (top > 0) push(title, `${top} ${unit}`, ms.filter((m) => get(m) === top).map((m) => [`m/${m.id}`, `${m.f}-${m.a} · ${m.rival.trim()}`, fmt(m.at)]));
  };
  const run = (title, keep) => {
    const runs = old.reduce((acc, m) => { if (keep(m)) acc.at(-1).push(m); else acc.push([]); return acc; }, [[]]);
    const top = Math.max(...runs.map((r) => r.length));
    if (top >= 2) push(title, `${top} maç`, runs.filter((r) => r.length === top).reverse().map((r) => [`m/${r.at(-1).id}`, `${day(r[0].at)} – ${day(r.at(-1).at)}`, `Son maç: ${r.at(-1).f}-${r.at(-1).a}`]));
  };
  matchList("En farklı galibiyet", "fark", (m) => m.f - m.a);
  matchList("En ağır mağlubiyet", "fark", (m) => m.a - m.f);
  run("En uzun galibiyet serisi", (m) => res(m) > 0);
  run("En uzun yenilmezlik serisi", (m) => res(m) >= 0);
  matchList("En gollü maç", "gol", (m) => m.f + m.a);
  const entries = ms.filter((m) => !m.voting).flatMap((m) => m.rows.filter((r) => members.includes(r.who)).map((r) => ({ m, r })));
  const player = (title, get, min, label) => {
    const top = Math.max(0, ...entries.map(get));
    if (top < min) return;
    const rows = entries.filter((e) => get(e) === top).sort((a, b) => b.m.t - a.m.t || tr(a.r.who.name, b.r.who.name));
    push(title, label(top), rows.map((e) => [`m/${e.m.id}`, e.r.who.name, fmt(e.m.at)]));
  };
  player("Bir maçta en çok gol", (e) => e.r.goals, 1, (v) => `${v}`);
  player("Bir maçta en çok asist", (e) => e.r.assists, 1, (v) => `${v}`);
  player("En yüksek maç puanı", (e) => (e.r.votes >= 2 ? Math.round(e.r.score * 10) / 10 : 0), 0.1, (v) => v.toFixed(1));
  return out;
}

// ---------------------------------------------------------------------------
// Ekrandan okuma
// ---------------------------------------------------------------------------
const readTiles = (page) => page.$$eval('section[aria-label="Karne"] > div', (cards) => Object.fromEntries(cards.map((c) => [c.children[1].textContent, c.children[0].textContent])));
const readForm = (page) => page.$$eval('[aria-label="Form"] > span', (s) => s.map((x) => x.textContent));
const readRecent = (page) => page.$$eval("main ul li a", (as) => as.map((a) => a.getAttribute("href").split("/").pop()));
const readRivals = (page) => page.$$eval('ul[aria-label="Rakipler"] > li', (items) => items.map((li) => {
  const [, stats, last] = li.querySelector("summary").children;
  return {
    name: li.querySelector("[data-rakip]").textContent, line: stats.children[0].textContent, last: last.textContent,
    chips: [...stats.children[1].children].map((s) => s.textContent).join(" "),
    matches: [...li.querySelectorAll("details ul a")].map((a) => a.getAttribute("href").split("/").pop()),
  };
}));
const readCards = (page) => page.$$eval("main h2", (hs) => hs.map((h) => {
  const card = h.parentElement.parentElement;
  return {
    title: h.textContent,
    value: h.nextElementSibling.textContent,
    rows: [...card.querySelectorAll("li a")].map((a) => [a.getAttribute("href").split("/").slice(-2).join("/"), a.children[0].textContent, a.children[1].textContent]),
    more: [...card.querySelectorAll(":scope > p")].map((p) => p.textContent)[0] ?? null,
  };
}));
const readTable = (page) => page.$$eval('section[aria-label="Puan tablosu"] ol li a', (as) => as.map((a) => {
  const cells = [...a.children];
  return [a.getAttribute("href").split("/").pop(), cells[2].textContent, cells[3].textContent, cells[5].textContent];
}));

// ---------------------------------------------------------------------------
const users = []; let browser;
try {
  console.log("Sahte veri kuruluyor…");
  const stamp = Date.now();
  const mkUser = async (name) => {
    const email = `e2e-tstats-${stamp}-${users.length}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const data = must(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } }));
    const user = { id: data.user.id, email, password, name };
    users.push(user);
    must(await admin.from("profiles").update({ city: "İstanbul", district: "Kadıköy", onboarded_at: new Date().toISOString() }).eq("id", user.id));
    return user;
  };
  const names = ["Ali Atak", "Barış Bek", "Cem Orta", "Deniz Kaleci", "Levent Ayrılan", "Zeki Yabancı"];
  for (const n of names) await mkUser(n);
  const [ua, ub, uc, ud, ul, uz] = users;

  const mkTeam = async (name, owner = ua, extra = {}) => must(await admin.from("groups").insert({ name, kind: "team", discoverable: true, created_by: owner.id, city: "İstanbul", district: "Kadıköy", ...extra }).select("id").single()).id;
  const addPlayer = async (g, u, extra = {}) => {
    if (u) {
      const found = must(await admin.from("group_players").select("id").eq("group_id", g).eq("user_id", u.id).maybeSingle());
      if (found) { if (Object.keys(extra).length) must(await admin.from("group_players").update(extra).eq("id", found.id)); return found.id; }
    }
    return must(await admin.from("group_players").insert({ group_id: g, user_id: u?.id ?? null, display_name: u?.name, ...extra }).select("id").single()).id;
  };
  const G = await mkTeam("E2E İstatistik Takımı");
  const person = {};
  for (const [u, role] of [[ua, "captain"], [ub, "admin"], [uc, "organizer"], [ud, "member"], [ul, "member"]]) person[u.name] = { ...u, gp: await addPlayer(G, u, { role }) };
  const guest = { name: "Misafir Mert", gp: await addPlayer(G, null, { display_name: "Misafir Mert" }) };
  const [pa, pb, pc, pd, left] = [ua, ub, uc, ud, ul].map((u) => person[u.name]);
  const members = [pa, pb, pc, pd];

  const lions = { id: await mkTeam("E2E Aslanlar", uz), name: "E2E Aslanlar" };
  const old = { id: await mkTeam("E2E Çok Uzun Adlı Kapanmış Mahalle Takımı", uz), name: "E2E Çok Uzun Adlı Kapanmış Mahalle Takımı" };
  must(await admin.from("groups").update({ archived_at: new Date().toISOString() }).eq("id", old.id));

  const mkMatch = async (g, at, f, a, rival, rows, { status = "closed", venue = null, deadline = null } = {}) => {
    const live = status === "closed" ? "voting" : status;
    const id = must(await admin.from("matches").insert({ group_id: g, played_at: at, venue, created_by: ua.id, kind: "external", opponent_name: rival.name, opponent_group_id: rival.id ?? null, status: live, voting_deadline: deadline ?? new Date(Date.now() + 864e5).toISOString(), team_size: 7, score_a: f, score_b: a }).select("id").single()).id;
    if (rows.length) must(await admin.from("match_players").insert(rows.map((r) => ({ match_id: id, player_id: r.who.gp, team: "A", goals: r.goals, assists: r.assists, saves: r.saves }))));
    if (status === "closed") {
      if (rows.length) must(await admin.from("match_results").insert(rows.map((r) => ({ match_id: id, player_id: r.who.gp, performance: r.score, match_score: r.score, votes_received: r.votes, weight: 1, rating_before: 70, rating_after: 70, is_mvp: false }))));
      must(await admin.from("matches").update({ status: "closed" }).eq("id", id));
    }
    return { id, at, t: Date.parse(at), f, a, rival: rival.name, rivalId: rival.id ?? null, rows, voting: status === "voting" };
  };
  const row = (who, extra = {}) => ({ who, goals: 0, assists: 0, saves: 0, score: 6, votes: 3, ...extra });
  const manual = { name: "Mahalle Spor" };
  // [kaç gün/hangi an önce, atılan, yenen, rakip]; eskiden yeniye
  const plan = [
    [ago(500), 5, 0, lions], [ago(450), 2, 0, manual], [ago(400), 1, 1, old], ["2025-12-31T18:00:00+00:00", 0, 3, lions],
    ["2025-12-31T22:00:00+00:00", 4, 2, { name: "  mahalle spor " }], [ago(250), 3, 2, lions], [ago(200), 6, 1, manual], [ago(150), 2, 2, lions],
    [ago(100), 0, 5, old], [ago(60), 1, 0, lions], [ago(40), 3, 1, manual], [ago(25), 7, 7, lions], [ago(12), 2, 4, manual],
  ];
  const closed = [];
  for (const [i, [at, f, a, rival]] of plan.entries()) {
    const rows = [row(pa, { goals: i % 3, assists: i % 2, score: 6 + (i % 4) / 2 }), row(pb, { goals: i === 6 ? 4 : 0, assists: i === 9 ? 3 : 0 }), row(pc, { saves: 2 })];
    if (i < 8) rows.push(row(left, { goals: 1 }));
    // Sayılmaması gerekenler: misafirin 9 golü, ayrılanın 8 golü, tek oyla 9,9 puan
    if (i === 2) rows.push(row(guest, { goals: 9, score: 10, votes: 5 }));
    if (i === 4) rows.find((r) => r.who === left).goals = 8;
    if (i === 8) rows[0] = { ...rows[0], score: 9.9, votes: 1 };
    closed.push(await mkMatch(G, at, f, a, rival, rows, { venue: i % 2 ? "Kadıköy Arena Halı Saha Tesisleri" : null }));
  }
  // Süresi dolmuş oylama: sayfa açılınca kapanıp sayılmalı
  closed.push(await mkMatch(G, ago(8), 3, 0, lions, [row(pa, { votes: 0 }), row(pb, { votes: 0 }), row(pc, { votes: 0 }), row(pd, { votes: 0 })], { status: "voting", deadline: new Date(Date.now() - 3600e3).toISOString() }));
  closed.at(-1).voting = false;
  // Oylaması süren maç: karnede var, oyuncu sayılarında yok
  const open_ = await mkMatch(G, ago(2), 12, 0, lions, [row(pa, { goals: 12, assists: 12, score: 10, votes: 5 })], { status: "voting" });
  // Sayılmaması gereken maçlar
  const poison = [row(pa, { goals: 30 })];
  await mkMatch(G, ago(1), 30, 0, lions, poison, { status: "played" });
  await mkMatch(G, new Date(Date.now() + 864e5).toISOString(), null, null, lions, [], { status: "planned" });
  await mkMatch(G, ago(3), 30, 0, lions, [], { status: "cancelled" });
  await mkMatch(lions.id, ago(5), 30, 0, manual, []);
  const matches = [...closed, open_].sort((a, b) => b.t - a.t);
  must(await admin.from("group_players").update({ left_at: new Date().toISOString() }).eq("id", left.gp));

  browser = await chromium.launch();
  const open = async (u, width = 390) => {
    const page = await (await browser.newContext({ viewport: { width, height: 844 } })).newPage();
    page.on("pageerror", (e) => { check("sayfa hatası yok", false, e.message); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|WebSocket/.test(m.text())) console.log("  [konsol]", m.text().slice(0, 300)); });
    await page.goto(BASE + "/login", { waitUntil: "networkidle" }); await page.fill('input[type="email"]', u.email); await page.fill('input[type="password"]', u.password);
    await page.click('form button:has-text("Giriş yap")'); await page.waitForURL(BASE + "/");
    return page;
  };
  const A = await open(ua);
  const url = (g, q = "") => `${BASE}/g/${g}/istatistik${q}`;
  const go = (q, g = G, page = A) => page.goto(url(g, q), { waitUntil: "networkidle" });
  const shot = async (name, page = A) => { await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
  const text = (page = A) => page.locator("main").innerText();
  const fits = (page = A) => page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > window.innerWidth) bad.push("sayfa taşıyor");
    for (const t of document.querySelectorAll('[role="tab"]')) if (t.scrollWidth > t.clientWidth || t.getBoundingClientRect().height > 40) bad.push("sekme sığmıyor: " + t.textContent);
    const h1 = document.querySelector("h1");
    if (h1 && h1.scrollWidth > h1.clientWidth) bad.push("başlık kesiliyor");
    for (const s of document.querySelectorAll("main span, main h2, main div, main a")) {
      if (s.children.length || !s.textContent) continue;
      const r = s.getBoundingClientRect();
      if (r.width && (r.right > window.innerWidth + 0.5 || r.left < -0.5)) bad.push("taşan: " + s.textContent);
    }
    return bad.join(", ");
  });

  console.log("1) Süresi dolmuş oylama + özet");
  await go("");
  const expired = closed.at(-1);
  check("sayfa açılınca maç kapandı", must(await admin.from("matches").select("status").eq("id", expired.id).single()).status === "closed");
  for (const r of must(await admin.from("match_results").select("player_id, match_score, votes_received").eq("match_id", expired.id))) {
    Object.assign(expired.rows.find((y) => y.who.gp === r.player_id), { score: r.match_score ?? 0, votes: r.votes_received });
  }

  console.log("2) Sekmeler × dönemler");
  const formAll = matches.slice(0, 5).map(L);
  for (const [period, filter] of Object.entries(PERIOD)) {
    const ms = filter(matches);
    const q = (tab) => `?sekme=${tab}&donem=${period}`;
    console.log(`   — ${period}: ${ms.length} maç`);
    await go(q("ozet"));
    same(`karne (${period})`, await readTiles(A), expTiles(ms));
    same(`form, tüm maçlardan (${period})`, await readForm(A), formAll);
    // Liste ilk 3 maçı gösterir, "Daha fazla göster" ile açılır (e8313cb)
    same(`son maçlar, en yeni 3 (${period})`, await readRecent(A), ms.slice(0, 3).map((m) => m.id));
    check(`oylamadaki maç işaretli (${period})`, (await text()).includes("Oylamada"));
    check(`özet sığıyor (${period})`, !(await fits()), await fits());
    await shot(`ts-${period}-1-ozet`);

    await go(q("rakipler"));
    same(`rakipler (${period})`, await readRivals(A), expRivals(ms));
    check(`rakipler sığıyor (${period})`, !(await fits()), await fits());
    await shot(`ts-${period}-3-rakipler`);

    await go(q("rekorlar"));
    same(`rekorlar (${period})`, await readCards(A), expRecords(ms, members));
    check(`rekorlar: oylama notu (${period})`, (await text()).includes("1 maç oylamada"));
    check(`rekorlar sığıyor (${period})`, !(await fits()), await fits());
    await shot(`ts-${period}-4-rekorlar`);
  }

  console.log("3) Oyuncular");
  await go("?sekme=oyuncular&donem=son10");
  const counted = matches.filter((m) => !m.voting);
  const expTable = members.map((u) => {
    const mine = counted.flatMap((m) => m.rows.filter((r) => r.who === u));
    return [u.gp, `${mine.length}`, `${mine.reduce((s, r) => s + r.goals, 0)}`, `${mine.reduce((s, r) => s + r.assists, 0)}`];
  }).filter((r) => r[1] !== "0");
  const sortRows = (rows) => [...rows].sort((a, b) => a[0].localeCompare(b[0]));
  same("puan tablosu: kapanmış maçlar, asıl kadro (dönemden bağımsız)", sortRows(await readTable(A)), sortRows(expTable));
  check("oylama notu görünür", (await text()).includes("1 maç oylamada: oyuncu sayıları oylama bitince eklenir."));
  check("Oyuncular'da dönem seçici yok", (await A.locator('nav[aria-label="Dönem"]').count()) === 0);
  check("misafir ve ayrılan tabloda yok", !(await text()).includes(guest.name) && !(await text()).includes(left.name));
  check("oyuncular sığıyor", !(await fits()), await fits());
  await shot("ts-2-oyuncular");

  console.log("4) Takım sayfasındaki karne aynı");
  await A.goto(`${BASE}/g/${G}`, { waitUntil: "networkidle" });
  const box = A.locator(`main a[href="/g/${G}/istatistik"]`);
  const e = expTiles(matches);
  same("takım sayfası karnesi (oylamadaki dahil)", (await box.innerText()).split(/\s+/).filter((x) => /^\d+$/.test(x)), [e["Maç"], e["Galibiyet"], e["Beraberlik"], e["Mağlubiyet"]]);
  await box.click();
  await A.waitForURL(url(G));
  check("karne kutusundan istatistik açılıyor", true);

  console.log("5) Gezinme");
  const at = async (label, expected) => {
    await A.waitForURL(url(G, expected), { timeout: 10000 }).catch(() => {});
    check(label, A.url() === url(G, expected), A.url());
  };
  await A.locator('nav[aria-label="Dönem"] a:has-text("Bu yıl")').click();
  await at("dönem adrese yazılıyor", "?donem=yil");
  await A.locator('[role="tab"]:has-text("Rakipler")').click();
  await at("sekme değişince dönem korunuyor", "?sekme=rakipler&donem=yil");
  await A.locator('[role="tab"]:has-text("Oyuncular")').click();
  await at("Oyuncular sekmesi", "?sekme=oyuncular&donem=yil");
  await A.locator('[role="tab"]:has-text("Rekorlar")').click();
  await at("Oyuncular'dan dönünce dönem duruyor", "?sekme=rekorlar&donem=yil");
  check("seçili sekme işaretli", (await A.locator('[role="tab"][aria-selected="true"]').innerText()) === "Rekorlar");
  await A.goBack({ waitUntil: "networkidle" });
  check("sekme geçişleri geçmişe yığılmıyor (geri → takım sayfası)", A.url() === `${BASE}/g/${G}`, A.url());
  await go("?sekme=siralama&donem=xyz");
  same("bozuk adres parametreleri → Özet / Tümü", await readTiles(A), expTiles(matches));

  console.log("6) Rakipler: açılır satır ve rövanş");
  const rivalRow = (page, name) => page.locator('ul[aria-label="Rakipler"] > li', { hasText: name });
  await go("?sekme=rakipler");
  check("satırlar kapalı başlar", (await A.locator('ul[aria-label="Rakipler"] details[open]').count()) === 0);
  await rivalRow(A, lions.name).locator("summary").click();
  check("dokununca maçlar açılıyor", await rivalRow(A, lions.name).locator("details ul a").first().isVisible());
  const offer = `a[href="/mac-ayarla?grup=${G}&rakip=${lions.id}"]`;
  check("kaptan: rövanş düğmesi", await rivalRow(A, lions.name).locator(offer).isVisible());
  check("takım sayfası bağlantısı", (await rivalRow(A, lions.name).locator(`a[href="/g/${lions.id}"]`).count()) === 1);
  check("elle yazılan rakipte takım bağlantısı/rövanş yok", (await A.locator("li", { hasText: /mahalle spor/i }).locator('a:has-text("Takım sayfası"), a:has-text("Rövanş")').count()) === 0);
  await rivalRow(A, old.name).locator("summary").click();
  check("kapanmış rakipte rövanş yok, sayfası var", (await rivalRow(A, old.name).locator('a:has-text("Rövanş")').count()) === 0 && (await rivalRow(A, old.name).locator(`a[href="/g/${old.id}"]`).count()) === 1);
  await shot("ts-rakip-acik");
  await rivalRow(A, lions.name).locator(offer).click();
  await A.waitForURL(/\/mac-ayarla\?/);
  await A.waitForLoadState("networkidle");
  check("rövanş → Maç ayarla rakip seçili", (await A.locator(`input[name="rivalTeam"][value="${lions.id}"]`).count()) === 1, A.url());
  await shot("ts-rovans-sihirbaz");
  for (const [label, user, expected] of [["yetkili (admin)", ub, 1], ["organizatör", uc, 0], ["üye", ud, 0], ["yabancı", uz, 0], ["ayrılan", ul, 0]]) {
    const page = await open(user);
    const r = await page.goto(url(G, "?sekme=rakipler"), { waitUntil: "networkidle" });
    const outsider = [uz, ul].includes(user);
    if (outsider) {
      // Takım gizliliği (2026-12-02): istatistikler sadece üyelere; dışarıdakine takım sayfasında G/B/M ve engelle düğmesi
      check(`${label}: istatistik kilitli`, (await page.locator("body").innerText()).includes("Bu bölüm takım oyuncularına açık"));
      await page.goto(`${BASE}/g/${G}`, { waitUntil: "networkidle" });
      check(`${label}: takım sayfasında engelle düğmesi var`, (await page.locator('button:has-text("Bu takımı engelle")').count()) === 1);
    } else {
      check(`${label}: sayfa açık`, r.status() === 200 && (await page.locator('ul[aria-label="Rakipler"] > li').count()) === 3);
      check(`${label}: rövanş ${expected ? "var" : "yok"}`, (await page.locator(offer).count()) === expected);
    }
    if (user === uz) {
      // uz rakip takımın (Aslanlar) kaptanı: Aslanlar'a karşı oynanan maçı görür
      const m = await page.goto(`${BASE}/g/${G}/m/${open_.id}`, { waitUntil: "networkidle" });
      const body = await page.locator("body").innerText();
      check("rakip kaptan kendi takımına karşı oynanan maçı açabiliyor", m.status() === 200 && !body.includes("erişimin yok") && !body.includes("takım oyuncularına açık"));
    }
    await page.context().close();
  }
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(url(G), { waitUntil: "networkidle" });
  check("girişsiz → giriş sayfası", anon.url().includes("/login"), anon.url());

  console.log("7) Satır bağlantıları");
  for (const [tab, selector] of [["ozet", "main ul li a"], ["oyuncular", 'section[aria-label="Puan tablosu"] ol li a'], ["rekorlar", "main ul li a"]]) {
    await go(`?sekme=${tab}`);
    const href = await A.locator(selector).first().getAttribute("href");
    const r = await A.goto(BASE + href, { waitUntil: "networkidle" });
    check(`${tab}: satır bağlantısı açılıyor`, r.status() === 200, `${href} ${r.status()}`);
  }

  console.log("8) Dar telefon (360 ve 320 px) + masaüstü");
  for (const width of [360, 320]) {
    await A.setViewportSize({ width, height: 800 });
    for (const tab of ["ozet", "oyuncular", "rakipler", "rekorlar"]) {
      await go(`?sekme=${tab}`);
      if (tab === "rakipler") for (const s of await A.locator('ul[aria-label="Rakipler"] summary').all()) await s.click();
      const bad = await fits();
      check(`${width}px ${tab} sığıyor`, !bad, bad);
      await shot(`ts-${width}-${tab}`);
    }
  }
  await A.setViewportSize({ width: 1280, height: 900 });
  await go(""); await shot("ts-masaustu-ozet");
  await A.setViewportSize({ width: 390, height: 844 });

  console.log("9) Canlı yenileme");
  await go("");
  await A.waitForTimeout(2500);
  await mkMatch(G, ago(0), 1, 0, manual, [row(pa, { goals: 1 })]);
  const live = await A.waitForFunction((n) => document.querySelector('section[aria-label="Karne"] div div')?.textContent === n, `${matches.length + 1}`, { timeout: 20000 }).then(() => true, () => false);
  check("yeni maç yenilemeden göründü", live);

  console.log("10) Boş durumlar");
  const empty = await mkTeam("E2E Boş Takım");
  for (const tab of ["ozet", "rakipler", "rekorlar"]) {
    await go(`?sekme=${tab}`, empty);
    check(`maçsız takım: ${tab} mesajı`, (await text()).includes("Henüz rakibe karşı oynanmış maç yok"));
  }
  await go("?sekme=oyuncular", empty);
  check("maçsız takım: tablo mesajı", (await text()).includes("Henüz tabloya girecek maç yok."));
  await shot("ts-bos-takim");
  const quiet = await mkTeam("E2E Sessiz Takım");
  const qa = { ...pa, gp: await addPlayer(quiet, ua) };
  await mkMatch(quiet, ago(500), 0, 0, manual, [row(qa, { votes: 0 })]);
  await go("?donem=yil", quiet);
  check("bu yıl maç yoksa mesaj", (await text()).includes("Bu yıl rakibe karşı oynanmış maç yok."));
  await go("?sekme=rekorlar", quiet);
  check("golsüz tek beraberlikte rekor yok mesajı", (await text()).includes("Bu dönemde henüz rekor yok."), await text());

  console.log("11) 1000 üstü maç");
  const big = await mkTeam("E2E Büyük Takım");
  const N = 1005;
  must(await admin.from("matches").insert(Array.from({ length: N }, (_, i) => ({ group_id: big, played_at: ago(i + 1), created_by: ua.id, kind: "external", opponent_name: "Rakip", status: "voting", voting_deadline: new Date(Date.now() + 864e5).toISOString(), team_size: 7, score_a: 2, score_b: 1 }))));
  await go("", big);
  same("1005 maçın tamamı sayılıyor", (await readTiles(A))["Maç"], `${N}`);
} catch (e) {
  failed++;
  console.log("  ✗ HATA:", e.stack ?? e.message);
} finally {
  await browser?.close();
  await removeTestUsers(admin, users.map((u) => u.id));
  const { data } = await admin.from("groups").select("id").like("name", "E2E %");
  console.log(`Temizlik sonrası "E2E" adlı grup: ${data?.length ?? "?"}`);
  console.log(`\n${passed} geçti, ${failed} hata. Ekran görüntüleri: ${SHOTS}`);
  process.exit(failed ? 1 : 0);
}
