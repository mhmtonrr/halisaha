// Grup istatistikleri (/g/[id]/istatistik): sahte üyeler ve maçlarla 5 sekme × 3 dönem + sıralama sütunları, ekrandaki
// sayılar burada bağımsız hesaplananla karşılaştırılır. Misafir/ödünç/ayrılan, dönem dışı ve sayılmaması gereken maçlar,
// süresi dolmuş oylama, canlı yenileme, yetki, boş durumlar, 1000 satır üstü okuma, dar telefon.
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

// Tekrarlanabilir rastgele
let seed = 20261129;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const int = (n) => Math.floor(rnd() * n);

const tr = (a, b) => a.localeCompare(b, "tr");
const fmt = (iso) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ago = (days) => new Date(Math.floor(Date.now() / 1000) * 1000 - days * 864e5 - 3600e3).toISOString();

// ---------------------------------------------------------------------------
// Beklenen değerler (uygulama kodundan bağımsız)
// ---------------------------------------------------------------------------
const PERIOD = {
  tumu: (ms) => ms,
  yil: (ms) => ms.filter((m) => m.t >= Date.parse("2026-01-01T00:00:00+03:00")),
  son10: (ms) => ms.slice(0, 10),
};
const result = (m, p) => Math.sign((m.score[0] - m.score[1]) * (p.team === "A" ? 1 : -1));

function expSummary(ms) {
  const n = ms.length, goals = ms.reduce((s, m) => s + m.score[0] + m.score[1], 0);
  const att = ms.reduce((s, m) => s + m.rows.length, 0);
  const bal = ms.filter((m) => Math.abs(m.score[0] - m.score[1]) <= 2).length;
  const num = (v) => (Math.round(v * 10) / 10).toLocaleString("tr-TR");
  return { tiles: { "Maç": `${n}`, "Toplam gol": `${goals}`, "Maç başı gol": num(goals / n), "Ortalama katılımcı": num(att / n), "Dengeli maç": `%${Math.round((bal / n) * 100)}` }, note: `${n} maçın ${bal} tanesi` };
}

const COLS = ["mac", "g", "b", "m", "puan", "gol", "asist", "kurtaris", "mvp"];
function expStandings(ms, members, sort) {
  const rows = members.map((u) => {
    const mine = ms.flatMap((m) => m.rows.filter((r) => r.who === u).map((r) => ({ ...r, res: result(m, r) })));
    const count = (f) => mine.filter(f).length, sum = (k) => mine.reduce((s, r) => s + r[k], 0);
    const v = { mac: mine.length, g: count((r) => r.res > 0), b: count((r) => r.res === 0), m: count((r) => r.res < 0), gol: sum("goals"), asist: sum("assists"), kurtaris: sum("saves"), mvp: count((r) => r.mvp) };
    v.puan = v.g * 3 + v.b;
    return { u, v };
  }).filter((r) => r.v.mac);
  rows.sort((a, b) => b.v[sort] - a.v[sort] || b.v.puan - a.v.puan || b.v.g / b.v.mac - a.v.g / a.v.mac || b.v.gol - a.v.gol || tr(a.u.name, b.u.name));
  return rows.map((r) => [r.u.gp, r.u.name, ...COLS.map((c) => `${r.v[c]}`)]);
}

function expRecords(ms, members) {
  const old = [...ms].reverse();
  const entries = old.flatMap((m) => m.rows.filter((r) => members.includes(r.who)).map((r) => ({ m, r })));
  const card = (title, value, list, label) => {
    const sorted = [...list].sort((a, b) => b.t - a.t || tr(a.name, b.name));
    return { title, value: label, rows: sorted.slice(0, 5).map((x) => x.row), more: sorted.length > 5 ? `+${sorted.length - 5} kez daha` : null, v: value };
  };
  const out = [];
  const playerCard = (title, get, min, label) => {
    const best = Math.max(0, ...entries.map(get));
    if (best < min) return;
    out.push(card(title, best, entries.filter((e) => get(e) === best).map((e) => ({ t: e.m.t, name: e.r.who.name, row: [`m/${e.m.id}`, e.r.who.name, fmt(e.m.at)] })), label(best)));
  };
  playerCard("Bir maçta en çok gol", (e) => e.r.goals, 1, (v) => `${v}`);
  playerCard("Bir maçta en çok asist", (e) => e.r.assists, 1, (v) => `${v}`);
  playerCard("En yüksek maç puanı", (e) => (e.r.votes >= 2 ? Math.round(e.r.score * 10) / 10 : 0), 0.1, (v) => v.toFixed(1));
  const streaks = members.map((u) => {
    let cur = 0, long = 0, at = 0, atIso = "";
    for (const m of old) {
      const r = m.rows.find((x) => x.who === u);
      if (!r) continue;
      cur = result(m, r) > 0 ? cur + 1 : 0;
      if (cur && cur >= long) { long = cur; at = m.t; atIso = m.at; }
    }
    return { u, long, at, atIso };
  });
  const top = Math.max(0, ...streaks.map((s) => s.long));
  if (top >= 2) out.push(card("En uzun galibiyet serisi", top, streaks.filter((s) => s.long === top).map((s) => ({ t: s.at, name: s.u.name, row: [`p/${s.u.gp}`, s.u.name, `Son galibiyet: ${fmt(s.atIso)}`] })), `${top} maç`));
  const diff = (m) => Math.abs(m.score[0] - m.score[1]);
  const margin = Math.max(0, ...ms.map(diff));
  if (margin) out.push(card("En farklı skor", margin, ms.filter((m) => diff(m) === margin).map((m) => ({ t: m.t, name: "", row: [`m/${m.id}`, `${m.score[0]} - ${m.score[1]}`, fmt(m.at)] })), `${margin} fark`));
  return out.map(({ v, ...c }) => c);
}

function expAttendance(ms, all, members) {
  const old = [...ms].reverse();
  const rows = members.map((u) => {
    const firsts = all.filter((m) => m.rows.some((r) => r.who === u)).map((m) => m.t);
    const from = Math.min(u.joined, ...firsts);
    const came = old.filter((m) => m.t >= from).map((m) => (m.rows.some((r) => r.who === u) ? 1 : 0));
    const runs = came.join("").split("0").map((s) => s.length);
    const played = came.reduce((s, v) => s + v, 0), streak = runs.at(-1), longest = Math.max(...runs);
    return { u, eligible: came.length, played, rate: came.length ? Math.round((played / came.length) * 100) : 0, streak, longest };
  }).filter((r) => r.eligible);
  rows.sort((a, b) => b.rate - a.rate || b.played - a.played || tr(a.u.name, b.u.name));
  return rows.map((r) => [r.u.gp, r.u.name, `%${r.rate}`, `${r.eligible} maçın ${r.played} tanesinde${r.streak >= 2 ? ` · ${r.streak} maçtır üst üste` : ""}${r.longest >= 2 && r.longest > r.streak ? ` · en uzun seri ${r.longest}` : ""}`]);
}

function expPairs(ms, members, me) {
  const pairs = [];
  const sorted = [...members].sort((a, b) => (a.gp < b.gp ? -1 : 1));
  sorted.forEach((a, i) => {
    for (const b of sorted.slice(i + 1)) {
      const duo = { a, b, n: 0, w: 0 }, riv = { a, b, n: 0, aw: 0, bw: 0, last: 0 };
      for (const m of ms) {
        const x = m.rows.find((r) => r.who === a), y = m.rows.find((r) => r.who === b);
        if (!x || !y) continue;
        if (x.team === y.team) { duo.n++; if (result(m, x) > 0) duo.w++; }
        else { riv.n++; if (result(m, x) > 0) riv.aw++; if (result(m, y) > 0) riv.bw++; riv.last = Math.max(riv.last, m.t); }
      }
      pairs.push({ duo, riv });
    }
  });
  const mine = (list, wins) => list.filter((x) => x.w > 0).sort((a, b) => b.w - a.w || a.n - b.n || tr(a.u.name, b.u.name)).slice(0, 5).map((x) => [`p/${x.u.gp}`, x.u.name, wins(x)]);
  const partners = pairs.map((p) => p.duo).filter((d) => d.a === me || d.b === me).map((d) => ({ u: d.a === me ? d.b : d.a, n: d.n, w: d.w }));
  const rivals = pairs.map((p) => p.riv).filter((r) => r.a === me || r.b === me).map((r) => ({ u: r.a === me ? r.b : r.a, n: r.n, w: r.a === me ? r.bw : r.aw }));
  const label = (p) => `${p.a.name} ${p.b.name}`;
  const duos = pairs.map((p) => p.duo).filter((d) => d.w > 0).sort((a, b) => b.w - a.w || a.n - b.n || tr(label(a), label(b)));
  const faced = pairs.map((p) => p.riv).filter((r) => r.n > 0)
    .map((r) => (r.bw > r.aw ? { ...r, a: r.b, b: r.a, aw: r.bw, bw: r.aw } : r))
    .sort((a, b) => b.n - a.n || b.last - a.last || tr(label(a), label(b)));
  const card = (title, empty, rows) => ({ title, rows, empty: rows.length ? null : empty });
  return [
    card("En iyi ortağın", "Birlikte kazandığın maç yok.", mine(partners, (x) => `${x.n} maçta ${x.w} galibiyet`)),
    card("En zorlu rakibin", "Seni yenen rakip yok.", mine(rivals, (x) => `${x.n} maçta ${x.w} kez yendi`)),
    card("En çok kazanan ikili", "Birlikte kazanan ikili yok.", duos.slice(0, 5).map((d) => [null, `${d.a.name} & ${d.b.name}`, `${d.n} maçta ${d.w} galibiyet`])),
    card("En çok karşılaşanlar", "Karşı karşıya gelen ikili yok.", faced.slice(0, 5).map((r) => { const draw = r.n - r.aw - r.bw; return [null, `${r.a.name} & ${r.b.name}`, `${r.n} maçta ${r.aw}-${r.bw}${draw ? ` · ${draw} beraberlik` : ""}`]; })),
  ];
}

// ---------------------------------------------------------------------------
// Ekrandan okuma
// ---------------------------------------------------------------------------
const readSummary = (page) => page.evaluate(() => ({
  tiles: Object.fromEntries([...document.querySelectorAll("main .t-stat-md")].map((v) => [v.nextElementSibling.textContent, v.textContent])),
  note: document.querySelector("main p")?.textContent ?? "",
  recent: [...document.querySelectorAll("main ul li a")].map((a) => a.getAttribute("href").split("/").pop()),
}));
const readStandings = (page) => page.$$eval('section[aria-label="Sıralama"] ol li a', (as) => as.map((a) => {
  const [, name, ...values] = [...a.children];
  return [a.getAttribute("href").split("/").pop(), name.lastElementChild.textContent, ...values.map((v) => v.textContent)];
}));
const readCards = (page) => page.$$eval("main h2", (hs) => hs.map((h) => {
  const card = h.parentElement.parentElement;
  const rel = (a) => (a ? a.getAttribute("href").split("/").slice(-2).join("/") : null);
  return {
    title: h.textContent,
    value: h.nextElementSibling?.textContent ?? null,
    rows: [...card.querySelectorAll("li")].map((li) => {
      const a = li.querySelector("a");
      const title = li.querySelector(".truncate, .break-words");
      return [rel(a), title.textContent.trim(), (title.nextElementSibling).textContent];
    }),
    more: [...card.querySelectorAll(":scope > p")].map((p) => p.textContent).find((t) => t.includes("kez daha")) ?? null,
    empty: [...card.querySelectorAll(":scope > p")].map((p) => p.textContent).find((t) => !t.includes("kez daha")) ?? null,
  };
}));
const readAttendance = (page) => page.$$eval("main ol li a", (as) => as.map((a) => {
  const box = a.lastElementChild;
  const [head, , sub] = box.children;
  return [a.getAttribute("href").split("/").pop(), head.children[0].textContent, head.children[1].textContent, sub.textContent];
}));

// ---------------------------------------------------------------------------
const users = []; let browser;
try {
  console.log("Sahte veri kuruluyor…");
  const stamp = Date.now();
  const mkUser = async (name) => {
    const email = `e2e-gstats-${stamp}-${users.length}@example.com`, password = "Sifre-" + Math.random().toString(36).slice(2, 8) + "9";
    const data = must(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } }));
    const user = { id: data.user.id, email, password, name };
    users.push(user);
    must(await admin.from("profiles").update({ city: "İstanbul", district: "Kadıköy", onboarded_at: new Date().toISOString() }).eq("id", user.id));
    return user;
  };
  const names = ["Ali Atak", "Barış Bek", "Cem Orta", "Deniz Kaleci", "Işıl Er", "İlker Karahasanoğlu Uzunsoyadlı", "Gamze Geç", "Hakan Hiç", "Levent Ayrılan", "Ömer Ödünç", "Zeki Yabancı"];
  for (const n of names) await mkUser(n);
  const [ua, , , , , , ug, uh, ul, uo, uz] = users;

  const mkGroup = async (name, owner = ua) => must(await admin.from("groups").insert({ name, kind: "community", created_by: owner.id, city: "İstanbul", district: "Kadıköy" }).select("id").single()).id;
  const addPlayer = async (g, u, extra = {}) => {
    if (u) {
      const found = must(await admin.from("group_players").select("id").eq("group_id", g).eq("user_id", u.id).maybeSingle());
      if (found) { if (Object.keys(extra).length) must(await admin.from("group_players").update(extra).eq("id", found.id)); return found.id; }
    }
    return must(await admin.from("group_players").insert({ group_id: g, user_id: u?.id ?? null, display_name: u?.name, ...extra }).select("id").single()).id;
  };
  const G = await mkGroup("E2E İstatistik Grubu");
  const joinedLong = ago(700), joinedLate = ago(40);
  const person = {};
  for (const u of users.slice(0, 10)) {
    const joined = u === ug || u === uh ? joinedLate : joinedLong;
    const gp = await addPlayer(G, u, { created_at: joined, ...(u === uo ? { is_loan: true } : {}) });
    person[u.name] = { ...u, gp, joined: Date.parse(joined) };
  }
  const guest = { name: "Misafir Mert", gp: await addPlayer(G, null, { display_name: "Misafir Mert" }) };
  const all = names.slice(0, 10).map((n) => person[n]);
  const members = all.filter((p) => ![ul.name, uo.name].includes(p.name));
  const me = person[ua.name], late = person[ug.name], never = person[uh.name], left = person[ul.name], loan = person[uo.name];
  const regulars = members.filter((p) => p !== late && p !== never);

  /** Maç + kadro + sonuç; döner: beklenen değer hesabında kullanılan kayıt */
  const mkMatch = async (g, at, score, rows, { status = "closed", kind = "internal", venue = null, deadline = null } = {}) => {
    const id = must(await admin.from("matches").insert({ group_id: g, played_at: at, venue, created_by: ua.id, kind: "internal", status: status === "planned" ? "planned" : "voting", voting_deadline: deadline ?? new Date(Date.now() + 864e5).toISOString(), team_size: 7, score_a: score?.[0] ?? null, score_b: score?.[1] ?? null }).select("id").single()).id;
    if (rows.length) must(await admin.from("match_players").insert(rows.map((r) => ({ match_id: id, player_id: r.who.gp, team: r.team, goals: r.goals, assists: r.assists, saves: r.saves }))));
    if (status === "closed") {
      if (rows.length) must(await admin.from("match_results").insert(rows.map((r) => ({ match_id: id, player_id: r.who.gp, performance: r.score, match_score: r.score, votes_received: r.votes, weight: 0.5, rating_before: 70, rating_after: 70, is_mvp: r.mvp }))));
      must(await admin.from("matches").update({ status: "closed", kind }).eq("id", id));
    }
    return { id, at, t: Date.parse(at), score, rows, venue };
  };
  const row = (who, team, extra = {}) => ({ who, team, goals: 0, assists: 0, saves: 0, mvp: false, score: 6, votes: 3, ...extra });
  const randomRows = (pool) => {
    const picked = [...pool].map((who) => ({ who, k: rnd() })).sort((a, b) => a.k - b.k).slice(0, Math.max(4, pool.length - int(4))).map((x) => x.who);
    const mvp = int(picked.length);
    return picked.map((who, i) => row(who, i % 2 ? "B" : "A", { goals: int(4), assists: int(3), saves: int(3), mvp: i === mvp, score: 5 + int(35) / 10, votes: 1 + int(4) }));
  };

  const ats = [ago(520), ago(460), ago(400), "2025-12-31T18:00:00+00:00", "2025-12-31T22:00:00+00:00", ago(250), ago(200), ago(150), ago(100), ago(60), ago(35), ago(28), ago(20), ago(12), ago(6)];
  const closed = [];
  for (const [i, at] of ats.entries()) {
    const pool = [...regulars, guest];
    if (i < 9) pool.push(left);
    if (i % 3 === 0) pool.push(loan);
    if (i >= 9) pool.push(late); // 60 gün önceki maç girişinden (40 gün) önce
    const rows = randomRows(pool);
    if (i === 9 && !rows.some((r) => r.who === late)) rows.push(row(late, "A"));
    const score = i === 2 ? [9, 1] : i === 11 ? [0, 8] : [int(7), int(7)];
    // Sayılmaması gerekenler: misafirin 9 golü ve tek oyla 9,9 puan
    if (i === 6) { const gr = rows.find((r) => r.who === guest) ?? rows[rows.push(row(guest, "B")) - 1]; gr.goals = 9; gr.score = 10; gr.votes = 5; }
    if (i === 8) { rows[0].score = 9.9; rows[0].votes = 1; }
    closed.push(await mkMatch(G, at, score, rows, { venue: i % 2 ? "Kadıköy Arena Halı Saha Tesisleri" : null }));
  }
  // Süresi dolmuş oylama: sayfa açılınca kapanıp sayılmalı
  const expiredRows = [row(me, "A", { goals: 2, votes: 0 }), row(person["Barış Bek"], "A", { votes: 0 }), row(person["Cem Orta"], "B", { goals: 1, votes: 0 }), row(person["Deniz Kaleci"], "B", { saves: 4, votes: 0 })];
  closed.push(await mkMatch(G, ago(3), [2, 1], expiredRows, { status: "voting", deadline: new Date(Date.now() - 3600e3).toISOString() }));
  // Sayılmaması gereken maçlar
  const poison = [row(me, "A", { goals: 30, assists: 30, mvp: true, score: 10, votes: 5 }), row(person["Barış Bek"], "B")];
  await mkMatch(G, ago(2), [30, 0], poison, { status: "voting" });
  await mkMatch(G, new Date(Date.now() + 864e5).toISOString(), null, poison.map((r) => ({ ...r, goals: 0, assists: 0 })), { status: "planned" });
  await mkMatch(G, ago(15), [30, 0], poison, { kind: "external" });
  const other = await mkGroup("E2E Öteki Grup");
  const otherMe = { ...me, gp: await addPlayer(other, ua) };
  await mkMatch(other, ago(15), [30, 0], [row(otherMe, "A", { goals: 30 })]);
  const matches = [...closed].sort((a, b) => b.t - a.t);
  // Maçlarını oynadıktan sonra ayrıldı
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
  const A = await open(me);
  const url = (g, q = "") => `${BASE}/g/${g}/istatistik${q}`;
  const go = (q, g = G, page = A) => page.goto(url(g, q), { waitUntil: "networkidle" });
  const shot = (name, page = A) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  const text = async (page = A) => page.locator("main").innerText();
  /** Sayfa yatay taşmıyor ve sekme yazıları kutularına sığıyor */
  const fits = (page = A) => page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > window.innerWidth) bad.push("sayfa taşıyor");
    for (const t of document.querySelectorAll('[role="tab"]')) if (t.scrollWidth > t.clientWidth || t.getBoundingClientRect().height > 40) bad.push("sekme sığmıyor: " + t.textContent);
    const h1 = document.querySelector("h1");
    if (h1 && h1.scrollWidth > h1.clientWidth) bad.push("başlık kesiliyor");
    for (const s of document.querySelectorAll("main section span, main h2, main li div")) {
      if (s.children.length || !s.textContent) continue;
      const r = s.getBoundingClientRect();
      if (r.width && (r.right > window.innerWidth + 0.5 || r.left < -0.5)) bad.push("taşan: " + s.textContent);
    }
    return bad.join(", ");
  });

  console.log("1) Süresi dolmuş oylama");
  await go("");
  const expired = closed.at(-1);
  check("sayfa açılınca maç kapandı", must(await admin.from("matches").select("status").eq("id", expired.id).single()).status === "closed");
  // Oysuz kapanışta sonuç satırları sunucudan okunur
  for (const r of must(await admin.from("match_results").select("player_id, match_score, votes_received, is_mvp").eq("match_id", expired.id))) {
    const x = expired.rows.find((y) => y.who.gp === r.player_id);
    Object.assign(x, { score: r.match_score, votes: r.votes_received, mvp: r.is_mvp });
  }

  console.log("2) Beş sekme × üç dönem");
  for (const [period, filter] of Object.entries(PERIOD)) {
    const ms = filter(matches);
    const q = (tab) => `?sekme=${tab}&donem=${period}`;
    console.log(`   — ${period}: ${ms.length} maç`);
    await go(q("ozet"));
    const s = await readSummary(A), es = expSummary(ms);
    same(`özet kutuları (${period})`, s.tiles, es.tiles);
    check(`dengeli maç notu (${period})`, s.note.startsWith(es.note), s.note);
    same(`son maçlar, en yeni 8 (${period})`, s.recent, ms.slice(0, 8).map((m) => m.id));
    check(`özet sığıyor (${period})`, !(await fits()), await fits());
    await shot(`gs-${period}-1-ozet`);

    await go(q("siralama"));
    same(`sıralama (${period})`, await readStandings(A), expStandings(ms, members, "puan"));
    check(`sıralama sığıyor (${period})`, !(await fits()), await fits());
    await shot(`gs-${period}-2-siralama`);

    await go(q("rekorlar"));
    same(`rekorlar (${period})`, (await readCards(A)).map(({ empty, ...c }) => c), expRecords(ms, members));
    check(`rekorlar sığıyor (${period})`, !(await fits()), await fits());
    await shot(`gs-${period}-3-rekorlar`);

    await go(q("katilim"));
    same(`katılım (${period})`, await readAttendance(A), expAttendance(ms, matches, members));
    check(`katılım sığıyor (${period})`, !(await fits()), await fits());
    await shot(`gs-${period}-4-katilim`);

    await go(q("ikililer"));
    same(`ikililer (${period})`, (await readCards(A)).map(({ title, rows, empty }) => ({ title, rows, empty })), expPairs(ms, members, me));
    check(`ikililer sığıyor (${period})`, !(await fits()), await fits());
    await shot(`gs-${period}-5-ikililer`);
  }

  console.log("3) Sıralama sütunları");
  for (const sort of COLS) {
    await go(`?sekme=siralama&sirala=${sort}`);
    same(`sütun: ${sort}`, await readStandings(A), expStandings(matches, members, sort));
  }

  console.log("4) Gezinme");
  await A.goto(`${BASE}/g/${G}`, { waitUntil: "networkidle" });
  await A.locator(`main a[href="/g/${G}/istatistik"]`).click();
  await A.waitForURL(url(G));
  check("grup sayfasındaki kutudan istatistik açılıyor", true);
  const at = async (label, expected) => {
    await A.waitForURL(url(G, expected), { timeout: 10000 }).catch(() => {});
    check(label, A.url() === url(G, expected), A.url());
  };
  await A.locator('nav[aria-label="Dönem"] a:has-text("Bu yıl")').click();
  await at("dönem seçimi adrese yazılıyor", "?donem=yil");
  await A.locator('[role="tab"]:has-text("Sıralama")').click();
  await at("sekme değişince dönem korunuyor", "?sekme=siralama&donem=yil");
  await A.locator('a[title="Asist"]').click();
  await at("başlığa dokununca sıralama", "?sekme=siralama&donem=yil&sirala=asist");
  await A.locator('nav[aria-label="Dönem"] a:has-text("Son 10")').click();
  await at("dönem değişince sekme ve sütun korunuyor", "?sekme=siralama&donem=son10&sirala=asist");
  await A.locator('[role="tab"]:has-text("İkililer")').click();
  await at("İkililer sekmesi", "?sekme=ikililer&donem=son10");
  check("seçili sekme işaretli", (await A.locator('[role="tab"][aria-selected="true"]').innerText()) === "İkililer");
  await A.goBack({ waitUntil: "networkidle" });
  check("sekme geçişleri geçmişe yığılmıyor (geri → grup sayfası)", A.url() === `${BASE}/g/${G}`, A.url());
  for (const [tab, selector, pattern] of [
    ["ozet", "main ul li a", /\/m\//],
    ["siralama", 'section[aria-label="Sıralama"] ol li a', /\/p\//],
    ["rekorlar", "main ul li a", /\/m\//],
    ["katilim", "main ol li a", /\/p\//],
    ["ikililer", "main ul li a", /\/p\//],
  ]) {
    await go(`?sekme=${tab}`);
    const href = await A.locator(selector).first().getAttribute("href");
    const res = await A.goto(BASE + href, { waitUntil: "networkidle" });
    check(`${tab}: satır bağlantısı açılıyor`, pattern.test(href) && res.status() === 200, `${href} ${res.status()}`);
  }
  for (const sort of ["gol", "asist", "mvp"]) {
    await A.goto(`${BASE}/g/${G}`, { waitUntil: "networkidle" });
    const box = A.locator(`a[href="/g/${G}/istatistik?sekme=siralama&sirala=${sort}"]`);
    if (!(await box.count())) { console.log(`  – grup sayfasında ${sort} lider kutusu yok`); continue; }
    await box.click();
    await at(`grup sayfası lider kutusu → ${sort}`, `?sekme=siralama&sirala=${sort}`);
  }
  await go("?sekme=abc&donem=xyz&sirala=__proto__");
  same("bozuk adres parametreleri → Özet / Tümü", (await readSummary(A)).tiles, expSummary(matches).tiles);
  await go("?sekme=siralama&sirala=toString");
  same("bozuk sıralama → puan", await readStandings(A), expStandings(matches, members, "puan"));
  await go("");
  const all_ = await text();
  check("misafir/ödünç/ayrılan listede yok", await (async () => {
    for (const tab of ["siralama", "rekorlar", "katilim", "ikililer"]) {
      await go(`?sekme=${tab}`);
      const t = await text();
      if ([guest.name, loan.name, left.name].some((n) => t.includes(n))) return false;
    }
    return !!all_;
  })());

  console.log("5) Dar telefon (360 ve 320 px)");
  for (const width of [360, 320]) {
    await A.setViewportSize({ width, height: 800 });
    for (const tab of ["ozet", "siralama", "rekorlar", "katilim", "ikililer"]) {
      await go(`?sekme=${tab}`);
      const bad = await fits();
      check(`${width}px ${tab} sığıyor`, !bad, bad);
      await shot(`gs-${width}-${tab}`);
    }
  }
  await A.setViewportSize({ width: 1280, height: 900 });
  await go("?sekme=ikililer"); await shot("gs-masaustu-ikililer");
  await go("?sekme=siralama"); await shot("gs-masaustu-siralama");
  await A.setViewportSize({ width: 390, height: 844 });

  console.log("6) Canlı yenileme");
  await go("");
  await A.waitForTimeout(2500);
  const liveRows = [row(me, "A", { goals: 1 }), row(person["Barış Bek"], "B")];
  await mkMatch(G, ago(1), [1, 0], liveRows);
  const expectCount = `${matches.length + 1}`;
  const live = await A.waitForFunction((n) => document.querySelector("main .t-stat-md")?.textContent === n, expectCount, { timeout: 20000 }).then(() => true, () => false);
  check("yeni kapanan maç yenilemeden göründü", live);

  console.log("7) Yetki");
  for (const [label, user] of [["üye olmayan", uz], ["ödünç oyuncu", uo], ["ayrılan üye", ul]]) {
    const page = await open(user);
    const res = await page.goto(url(G), { waitUntil: "networkidle" });
    const t = await page.locator("body").innerText();
    check(`${label}: istatistik kapalı`, res.status() === 404 && !t.includes("Toplam gol"), `${res.status()} ${page.url()}`);
    await page.context().close();
  }
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(url(G), { waitUntil: "networkidle" });
  check("girişsiz → giriş sayfası", anon.url().includes("/login"), anon.url());
  const H = await open(never);
  await go("?sekme=ikililer", G, H);
  same("hiç oynamayan üye: kişisel kartlar boş", (await readCards(H)).slice(0, 2).map((c) => c.empty), ["Birlikte kazandığın maç yok.", "Seni yenen rakip yok."]);
  await shot("gs-bos-kisisel", H);

  console.log("8) Boş durumlar");
  const empty = await mkGroup("E2E Boş Grup");
  await go("", empty);
  check("maçsız grup mesajı", (await text()).includes("Henüz tamamlanmış maç yok"));
  await shot("gs-bos-grup");
  const quiet = await mkGroup("E2E Sessiz Grup");
  const qa = { ...me, gp: await addPlayer(quiet, ua) }, qb = { ...person["Barış Bek"], gp: await addPlayer(quiet, users[1]) };
  await mkMatch(quiet, ago(500), [0, 0], [row(qa, "A", { votes: 0 }), row(qb, "A", { votes: 0 })]);
  await go("?donem=yil", quiet);
  check("bu yıl maç yoksa mesaj", (await text()).includes("Bu yıl tamamlanmış maç yok."));
  await go("?sekme=rekorlar", quiet);
  check("golsüz beraberlikte rekor yok mesajı", (await text()).includes("Bu dönemde henüz rekor yok."), await text());
  await go("?sekme=ikililer", quiet);
  check("kazanan/karşılaşan yoksa dört boş kart", (await readCards(A)).every((c) => c.empty && !c.rows.length));
  await shot("gs-bos-ikililer");

  console.log("9) 1000 satır üstü");
  const big = await mkGroup("E2E Büyük Grup");
  const squad = [{ ...me, gp: await addPlayer(big, ua) }];
  for (let i = 0; i < 11; i++) squad.push({ name: `Misafir ${i + 1}`, gp: await addPlayer(big, null, { display_name: `Misafir ${i + 1}` }) });
  const N = 90;
  const ids = must(await admin.from("matches").insert(Array.from({ length: N }, (_, i) => ({ group_id: big, played_at: ago(i + 1), created_by: ua.id, kind: "internal", status: "voting", voting_deadline: new Date(Date.now() + 864e5).toISOString(), team_size: 6, score_a: 2, score_b: 1 }))).select("id")).map((m) => m.id);
  must(await admin.from("match_players").insert(ids.flatMap((id) => squad.map((p, i) => ({ match_id: id, player_id: p.gp, team: i < 6 ? "A" : "B", goals: i === 0 ? 1 : 0 })))));
  must(await admin.from("match_results").insert(ids.flatMap((id) => squad.map((p, i) => ({ match_id: id, player_id: p.gp, performance: 6, match_score: 6, votes_received: 3, weight: 0.5, rating_before: 70, rating_after: 70, is_mvp: i === 0 })))));
  must(await admin.from("matches").update({ status: "closed" }).in("id", ids));
  const t0 = Date.now();
  await go("", big);
  console.log(`     büyük grup özeti ${Date.now() - t0} ms`);
  same("1080 satırın tamamı okunuyor", (await readSummary(A)).tiles, { "Maç": "90", "Toplam gol": "270", "Maç başı gol": "3", "Ortalama katılımcı": "12", "Dengeli maç": "%100" });
  await go("?sekme=siralama", big);
  same("büyük grupta sıralama toplamları", (await readStandings(A)).map((r) => r.slice(2)), [["90", "90", "0", "0", "270", "90", "0", "0", "90"]]);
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
