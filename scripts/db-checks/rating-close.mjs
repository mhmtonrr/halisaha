// 0065: oy pusulası (submit_ballot), tek işlemde kapanış (close_match) ve misafir kartının aktarımı (claim_guest)
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
const as = async (n) => { await db.exec(`reset role; delete from auth.current; insert into auth.current values ('${U(n)}'); set role authenticated`); };
const root = () => db.exec(`reset role; delete from auth.current`);
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const q = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];
const count = async (table, where = "true", args) => (await one(`select count(*)::int c from ${table} where ${where}`, args)).c;
/** Sorgu, verilen metne uyan hatayla reddedilmeli (yanlış sebeple düşen kontrol geçmiş sayılmaz) */
const rejects = async (sql, args, re) => {
  try { await db.query(sql, args); return false; } catch (e) { if (re.test(e.message)) return true; console.log(e.message); return false; }
};

// Grup G: u1 kurucu; u2, u3, u4, u7, u8 üye. u5 yabancı. İki misafir.
await as(1);
const G = (await one(`insert into groups (name, created_by) values ('Grup','${U(1)}') returning id`)).id;
const code = (await one(`select group_invite_code($1) c`, [G])).c;
for (const n of [2, 3, 4, 7, 8]) { await as(n); await db.query(`select join_group($1)`, [code]); }
await root();
const gp = async (n) => (await one(`select id from group_players where user_id=$1 and group_id=$2`, [U(n), G])).id;
const [p1, p2, p3, p4, p7, p8] = [await gp(1), await gp(2), await gp(3), await gp(4), await gp(7), await gp(8)];
const newGuest = async (name) => (await one(`insert into group_players (group_id, display_name) values ($1,$2) returning id`, [G, name])).id;
const guest = await newGuest("Misafir");

/** Oylamadaki maç (superuser kurar) */
const votingMatch = async (players, deadline = "now() + interval '1 day'") => {
  await root();
  const m = (await one(`insert into matches (group_id, played_at, created_by, kind, status, score_a, score_b, voting_deadline) values ($1, now() - interval '1 hour', $2, 'internal', 'voting', 3, 2, ${deadline}) returning id`, [G, U(1)])).id;
  for (const [i, p] of players.entries()) await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,$3)`, [m, p, i % 2 ? "B" : "A"]);
  return m;
};

// ---------------------------------------------------------------------------
// submit_ballot
// ---------------------------------------------------------------------------
const M = await votingMatch([p1, p2, p3, p4, guest]);
const BALLOT = `select submit_ballot($1, $2::jsonb, $3)`;
const args = (m, scores, mvp = null) => [m, JSON.stringify(scores), mvp];
const three = { [p2]: 7, [p3]: 8, [guest]: 6 };
const empty = async () => (await root(), (await count("votes", "match_id=$1", [M])) === 0 && (await count("mvp_votes", "match_id=$1", [M])) === 0);

await root(); await db.exec(`set role authenticated`);
ok("pusula: oturumsuz gönderilemez", await rejects(BALLOT, args(M, three), /Giriş yapmalısınız/));
await root(); await db.exec(`set role anon`);
ok("pusula: anon fonksiyonu çağıramaz", await rejects(BALLOT, args(M, three), /permission denied/));
await as(5);
ok("pusula: yabancı gönderemez", await rejects(BALLOT, args(M, three), /oy veremezsin/));
await as(7);
ok("pusula: kadroda olmayan üye gönderemez", await rejects(BALLOT, args(M, three), /oy veremezsin/));
await as(1);
ok("pusula: nesne olmayan puan listesi reddedilir", await rejects(BALLOT, args(M, [7, 8, 9]), /Puanlar okunamadı/));
ok("pusula: boş pusula reddedilir", await rejects(BALLOT, args(M, {}), /En az 3/));
ok("pusula: 2 kişilik pusula reddedilir", await rejects(BALLOT, args(M, { [p2]: 7, [p3]: 8 }), /En az 3/));
ok("pusula: 10'dan büyük puan reddedilir", await rejects(BALLOT, args(M, { ...three, [guest]: 11 }), /check constraint/));
ok("pusula: 1'den küçük puan reddedilir", await rejects(BALLOT, args(M, { ...three, [guest]: 0 }), /check constraint/));
await as(1);
ok("pusula: kendine MVP reddedilir", await rejects(BALLOT, args(M, three, p1), /MVP/));
ok("pusula: kadro dışına MVP reddedilir", await rejects(BALLOT, args(M, three, p7), /MVP/));
ok("pusula: reddedilen gönderimlerden hiçbir satır kalmaz", await empty());
await as(1);
await db.query(BALLOT, args(M, three, guest));
await root();
ok("pusula: puanlar ve MVP birlikte yazılır (misafir hedef olabilir)", (await count("votes", "match_id=$1 and voter_id=$2", [M, p1])) === 3 && (await count("mvp_votes", "match_id=$1 and voter_id=$2 and target_id=$3", [M, p1, guest])) === 1);
await as(1);
ok("pusula: ikinci gönderim reddedilir", await rejects(BALLOT, args(M, { [p2]: 1, [p3]: 1, [p4]: 1 }), /zaten gönderdin/));
ok("pusula: MVP sonradan değiştirilemez", (await db.query(`update mvp_votes set target_id=$1`, [p2])).affectedRows === 0);
ok("pusula: gönderilen oy silinemez", (await db.query(`delete from votes`)).affectedRows === 0);
await as(2);
ok("pusula: doğrudan MVP oyu yazılamaz", await rejects(`insert into mvp_votes (match_id, voter_id, target_id) values ($1,$2,$3)`, [M, p2, p3], /row-level security/));
await db.query(BALLOT, args(M, { [p1]: 6, [p3]: 7, [p4]: 8 }));
await root();
ok("pusula: MVP isteğe bağlı", (await count("votes", "match_id=$1 and voter_id=$2", [M, p2])) === 3 && (await count("mvp_votes", "match_id=$1 and voter_id=$2", [M, p2])) === 0);

// Hedef 3'ten azsa hepsi puanlanır
const small = await votingMatch([p1, p2, p3]);
await as(1);
ok("pusula: 2 hedefli maçta 1 kişi yetmez", await rejects(BALLOT, args(small, { [p2]: 7 }), /En az 2/));
await db.query(BALLOT, args(small, { [p2]: 7, [p3]: 7 }));
ok("pusula: 2 hedefli maçta ikisi yeter", true);

const late = await votingMatch([p1, p2, p3, p4], "now() - interval '1 minute'");
await as(1);
ok("pusula: süresi dolmuş oylamaya gönderilemez", await rejects(BALLOT, args(late, { [p2]: 7, [p3]: 7, [p4]: 7 }), /Oylama kapanmış/));

// ---------------------------------------------------------------------------
// close_match
// ---------------------------------------------------------------------------
const CLOSE = `select close_match($1::uuid[], $2::timestamptz, $3::timestamptz, $4::integer, $5::jsonb, $6::jsonb) r`;
const result = (m, p, extra = {}) => ({ match_id: m, player_id: p, performance: 0.7, match_score: 7.2, votes_received: 2, weight: 1, rating_before: 65, rating_after: 67, is_mvp: false, skipped: null, ...extra });
const card = (who, expected, matches = 1, overall = 67) => ({ ...who, overall, raw: overall + 0.123456789, matches_played: matches, played_days: [20000], closed_days: [20001], expected_matches: expected });
const user = (n) => ({ user_id: U(n) });
const guestCard = (id) => ({ player_id: id });
const close = async (matches, { at = "2026-01-10T10:00:00Z", last = null, rows = 0, results = [], cards = [] } = {}) => {
  await db.exec(`reset role; set role service_role`);
  try {
    return (await one(CLOSE, [matches, at, last, rows, JSON.stringify(results), JSON.stringify(cards)])).r;
  } finally {
    await root();
  }
};
/** Hiçbir şey yazılmadı: maç oylamada, sonuç ve kart yok */
const untouched = async (m) => (await count("matches", "id=$1 and status='voting' and closed_at is null", [m])) === 1 && (await count("match_results", "match_id=$1", [m])) === 0 && (await count("user_ratings")) === 0 && (await count("player_ratings")) === 0;

const closeArgs = [[M], "2026-01-10T10:00:00Z", null, 6, "[]", "[]"];
await as(1);
ok("kapanış: oturumlu kullanıcı (kaptan) çağıramaz", await rejects(CLOSE, closeArgs, /permission denied/));
await root(); await db.exec(`set role anon`);
ok("kapanış: anon çağıramaz", await rejects(CLOSE, closeArgs, /permission denied/));
await root();

const good = { rows: 6, results: [result(M, p2, { is_mvp: true }), result(M, guest, { skipped: "votes" })], cards: [card(user(2), null), card(guestCard(guest), null)] };
ok("kapanış: oy satırı sayısı değişmişse 'stale'", (await close([M], { ...good, rows: 5 })) === "stale");
ok("kapanış: son kapanış bilgisi eskiyse 'stale'", (await close([M], { ...good, last: "2025-01-01T00:00:00Z" })) === "stale");
ok("kapanış: kart yokken beklenen maç sayısı verilirse 'stale'", (await close([M], { ...good, cards: [card(user(2), 3)] })) === "stale");
ok("kapanış: hesabı olan oyuncuya misafir kartı 'stale'", (await close([M], { ...good, cards: [card(guestCard(p2), null)] })) === "stale");
ok("kapanış: boş maç listesi 'closed'", (await close([], {})) === "closed");
await db.exec("reset role");
const planned = (await one(`insert into matches (group_id, played_at, created_by, kind, status) values ($1, now() + interval '1 day', $2, 'internal', 'planned') returning id`, [G, U(1)])).id;
ok("kapanış: oylamada olmayan maç 'closed'", (await close([planned], {})) === "closed");
let threw = await close([M], { ...good, results: [result(small, p2)] }).then(() => false, (e) => /ait değil/.test(e.message));
ok("kapanış: başka maçın sonuç satırı reddedilir", threw);
threw = await close([M], { ...good, results: [result(M, p2, { skipped: "baska" })] }).then(() => false, (e) => /check constraint/.test(e.message));
ok("kapanış: tanımsız 'skipped' nedeni reddedilir", threw);
ok("kapanış: reddedilen/bayat çağrılar hiçbir şey yazmaz", await untouched(M));

ok("kapanış: geçerli çağrı 'ok'", (await close([M], good)) === "ok");
const closed = await one(`select status, closed_at::text at from matches where id=$1`, [M]);
ok("kapanış: maç kapanır, kapanış anı yazılır", closed.status === "closed" && !!closed.at);
ok("kapanış: sonuçlar yazılır (MVP ve işlememe nedeni dahil)", (await count("match_results", "match_id=$1", [M])) === 2 && (await count("match_results", "player_id=$1 and is_mvp", [p2])) === 1 && (await count("match_results", "player_id=$1 and skipped='votes'", [guest])) === 1);
const uc = await one(`select * from user_ratings where user_id=$1`, [U(2)]);
const pc = await one(`select * from player_ratings where player_id=$1`, [guest]);
ok("kapanış: hesap ve misafir kartı yazılır", uc?.overall === 67 && uc.matches_played === 1 && pc?.overall === 67 && uc.played_days[0] === 20000 && pc.closed_days[0] === 20001);
ok("kapanış: ham kart ondalık hassasiyetini korur", Math.abs(uc.raw - 67.123456789) < 1e-9);
ok("kapanış: kapanmış maç ikinci kez kapanmaz", (await close([M], { ...good, last: closed.at })) === "closed" && (await count("match_results", "match_id=$1", [M])) === 2);
await as(2);
ok("kapanış sonrası pusula gönderilemez", await rejects(BALLOT, args(M, { [p1]: 5, [p3]: 5, [p4]: 5 }), /zaten gönderdin|Oylama kapanmış/));
await as(3);
ok("kapanış sonrası oy vermemiş oyuncu da gönderemez", await rejects(BALLOT, args(M, { [p1]: 5, [p2]: 5, [p4]: 5 }), /Oylama kapanmış/));

// İkinci kapanış: var olan kart güncellenir; sunucu saati geride olsa da sıra korunur
const M2 = await votingMatch([p1, p2, p3, p4, guest]);
ok("kapanış: son kapanış verilmezse (arada maç kapanmış) 'stale'", (await close([M2], {})) === "stale");
ok("kapanış: okunan maç sayısı eskiyse 'stale'", (await close([M2], { last: closed.at, cards: [card(user(2), 0)] })) === "stale");
ok("kapanış: kartı olana 'kartı yok' beklentisi 'stale'", (await close([M2], { last: closed.at, cards: [card(guestCard(guest), null)] })) === "stale");
ok("kapanış: güncelleme 'ok'", (await close([M2], { at: "2020-01-01T00:00:00Z", last: closed.at, results: [result(M2, p2)], cards: [card(user(2), 1, 2, 70), card(guestCard(guest), 1, 2, 63)] })) === "ok");
ok("kapanış: var olan kartlar güncellenir", (await one(`select overall, matches_played from user_ratings where user_id=$1`, [U(2)])).overall === 70 && (await one(`select matches_played from player_ratings where player_id=$1`, [guest])).matches_played === 2 && (await count("user_ratings")) === 1);
ok("kapanış: kapanış sırası geriye gitmez", (await one(`select (select closed_at from matches where id=$2) > (select closed_at from matches where id=$1) s`, [M, M2])).s);

// Takımlar arası (bağlı) iki maç birlikte kapanır
await as(1);
const A = (await one(`insert into groups (name, created_by, kind, city) values ('Takım A','${U(1)}','team','İstanbul') returning id`)).id;
await as(5);
const B = (await one(`insert into groups (name, created_by, kind, city) values ('Takım B','${U(5)}','team','İstanbul') returning id`)).id;
await root();
const ch = (await one(`insert into match_challenges (from_group_id, to_group_id, created_by, proposed_at, status) values ($1,$2,$3, now(), 'accepted') returning id`, [A, B, U(1)])).id;
const linked = async (g) => (await one(`insert into matches (group_id, played_at, created_by, kind, status, opponent_name, challenge_id, score_a, score_b) values ($1, now() - interval '1 hour', $2, 'external', 'voting', 'Rakip', $3, 1, 1) returning id`, [g, U(1), ch])).id;
const [LA, LB] = [await linked(A), await linked(B)];
const last2 = (await one(`select max(closed_at)::text at from matches`)).at;
ok("bağlı kapanış: tek maçla çağrı 'stale'", (await close([LA], { last: last2 })) === "stale" && (await count("matches", "id=$1 and status='voting'", [LA])) === 1);
ok("bağlı kapanış: ikisi birlikte 'ok'", (await close([LA, LB], { last: last2 })) === "ok");
ok("bağlı kapanış: iki maç aynı anda kapanır", (await one(`select count(*)::int c, count(distinct closed_at)::int d from matches where id in ($1,$2) and status='closed'`, [LA, LB])).d === 1);

// ---------------------------------------------------------------------------
// claim_guest: maçı çok olan kart kalır (eşitlikte hesabınki)
// ---------------------------------------------------------------------------
const setCard = async (table, col, id, overall, matches) => db.query(`insert into ${table} (${col}, overall, raw, matches_played, played_days, closed_days) values ($1,$2::int,$2::int,$3,'{1}','{2}') on conflict (${col}) do update set overall=excluded.overall, raw=excluded.raw, matches_played=excluded.matches_played`, [id, overall, matches]);
const claim = async (n, guestMatches, userMatches) => {
  await root();
  const g = await newGuest(`Aktarılan ${n}`);
  const member = await gp(n);
  if (guestMatches != null) await setCard("player_ratings", "player_id", g, 80, guestMatches);
  await db.query(`delete from user_ratings where user_id=$1`, [U(n)]);
  if (userMatches != null) await setCard("user_ratings", "user_id", U(n), 60, userMatches);
  await as(1);
  await db.query(`select claim_guest($1,$2)`, [g, member]);
  await root();
  const u = (await q(`select * from user_ratings where user_id=$1`, [U(n)]))[0];
  const moved = (await count("group_players", "id=$1 and user_id=$2", [g, U(n)])) === 1 && (await count("player_ratings", "player_id=$1", [g])) === 0;
  // Sonraki senaryo için üyeyi eski haline getir
  await db.query(`delete from group_players where id=$1`, [g]);
  await as(n); await db.query(`select join_group($1)`, [code]); await root();
  return { u, moved };
};
await as(3);
ok("aktarım: yetkisiz üye yapamaz", await rejects(`select claim_guest($1,$2)`, [guest, p7], /yönetici/));
await as(1);
ok("aktarım: maç geçmişi olan üyeye yapılamaz", await rejects(`select claim_guest($1,$2)`, [guest, p3], /maç geçmişi/));
let r = await claim(7, 4, null);
ok("aktarım: hesabın kartı yoksa misafir kartı geçer", r.moved && r.u?.overall === 80 && r.u.matches_played === 4 && r.u.played_days[0] === 1);
r = await claim(8, 5, 2);
ok("aktarım: misafirin maçı çoksa misafir kartı kalır", r.moved && r.u.overall === 80 && r.u.matches_played === 5);
r = await claim(7, 2, 5);
ok("aktarım: hesabın maçı çoksa hesap kartı kalır", r.moved && r.u.overall === 60 && r.u.matches_played === 5);
r = await claim(7, 3, 3);
ok("aktarım: eşitlikte hesabın kartı kalır", r.moved && r.u.overall === 60);
r = await claim(8, null, 3);
ok("aktarım: kartsız misafir hesabın kartını bozmaz", r.moved && r.u.overall === 60 && r.u.matches_played === 3);
