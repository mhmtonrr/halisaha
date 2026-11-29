// 0065: oylamadaki/kapanmış maçın donma kilitleri, misafir ve grup silme kuralları, kartlara doğrudan yazma yasağı
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2, 3]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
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
/** Sorgu hatasız çalışmalı ve en az bir satıra dokunmalı */
const works = async (sql, args) => {
  try { return (await db.query(sql, args)).affectedRows > 0; } catch (e) { console.log(e.message); return false; }
};

// Takım G: u1 kaptan, u2 yetkili, u3 üye
await as(1);
const G = (await one(`insert into groups (name, created_by, kind, city) values ('Takım G','${U(1)}','team','İstanbul') returning id`)).id;
const code = (await one(`select group_invite_code($1) c`, [G])).c;
for (const n of [2, 3]) { await as(n); await db.query(`select join_group($1)`, [code]); }
await root();
const gp = async (n) => (await one(`select id from group_players where user_id=$1 and group_id=$2`, [U(n), G])).id;
const [p1, p2, p3] = [await gp(1), await gp(2), await gp(3)];
await as(1);
await db.query(`select set_member_role($1,'admin')`, [p2]);
const G2 = (await one(`insert into groups (name, created_by, kind, city) values ('Takım H','${U(1)}','team','İstanbul') returning id`)).id;
await root();
const newGuest = async (name, g = G) => (await one(`insert into group_players (group_id, display_name) values ($1,$2) returning id`, [g, name])).id;
const [gScored, gClosed, gPlanned, gFree] = [await newGuest("Oylamada"), await newGuest("Kapanmış"), await newGuest("Planlı"), await newGuest("Boşta")];

const match = async (status, players, when = "now() - interval '1 hour'", g = G) => {
  await root();
  const m = (await one(`insert into matches (group_id, played_at, created_by, kind, opponent_name, status, score_a, score_b, voting_deadline) values ($1, ${when}, $2, 'external', 'Rakip', $3, 2, 1, now() + interval '1 day') returning id`, [g, U(1), status])).id;
  for (const p of players) await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A')`, [m, p]);
  return m;
};
const V = await match("voting", [p1, p2, gScored]);
const C = await match("closed", [p1, p3, gClosed]);
await db.query(`update matches set closed_at = now() where id=$1`, [C]);
const P = await match("played", [p1, p2]);
const F = await match("planned", [p1, p2, gPlanned], "now() + interval '3 day'");

// ---------------------------------------------------------------------------
// Maç kilitleri (kaptan, doğrudan API)
// ---------------------------------------------------------------------------
await as(1);
const ONLY_CLOSE = /yalnızca oylama bitince/;
const FROZEN = /Oylamaya açılmış maç değiştirilemez/;
ok("oylamadaki maç API'den kapatılamaz", await rejects(`update matches set status='closed' where id=$1`, [V], ONLY_CLOSE));
ok("oynanan maç API'den kapatılamaz", await rejects(`update matches set status='closed' where id=$1`, [P], ONLY_CLOSE));
ok("planlı maça kapanış anı yazılamaz", await rejects(`update matches set closed_at=now() where id=$1`, [F], ONLY_CLOSE));
ok("kapanış anı değiştirilemez", await rejects(`update matches set closed_at=now() - interval '1 year' where id=$1`, [C], ONLY_CLOSE));
ok("kapanış anı silinemez", await rejects(`update matches set closed_at=null where id=$1`, [C], ONLY_CLOSE));
const INSERT = (cols, vals) => `insert into matches (group_id, played_at, created_by, kind, opponent_name, ${cols}) values ($1, now(), $2, 'external', 'Rakip', ${vals})`;
ok("kapanmış maç eklenemez", await rejects(INSERT("status", "'closed'"), [G, U(1)], ONLY_CLOSE));
ok("kapanış anıyla maç eklenemez", await rejects(INSERT("status, closed_at", "'planned', now()"), [G, U(1)], ONLY_CLOSE));
const FAKE = "00000000-0000-0000-0000-0000000000aa";
ok("rakip bağlantılı maç elle eklenemez", await rejects(`insert into matches (group_id, played_at, created_by, kind, status, opponent_name, challenge_id) values ($1, now(), $2, 'external', 'planned', 'Rakip', '${FAKE}')`, [G, U(1)], /Rakip bağlantısı|foreign key/));

const changes = {
  durum: "status='planned'",
  "A skoru": "score_a=9",
  "B skoru": "score_b=9",
  tarih: "played_at=played_at - interval '1 day'",
  "oylama süresi": "voting_deadline=now() + interval '9 day'",
  tür: "kind='internal'",
  grup: `group_id='${G2}'`,
  "rakip takım": `opponent_group_id='${G2}'`,
};
for (const [m, label] of [[V, "oylamadaki"], [C, "kapanmış"]]) {
  for (const [field, set] of Object.entries(changes)) {
    ok(`${label} maçta ${field} değişmez`, await rejects(`update matches set ${set} where id=$1`, [m], FROZEN));
  }
  ok(`${label} maç silinemez`, await rejects(`delete from matches where id=$1`, [m], /silinemez/));
  ok(`${label} maçta saha adı düzenlenebilir`, await works(`update matches set venue='Saha' where id=$1`, [m]));
}
await as(2);
ok("yetkili de oylamadaki maçın skorunu değiştiremez", await rejects(`update matches set score_a=9 where id=$1`, [V], FROZEN));
await as(1);
ok("planlı maçın tarihi değişir", await works(`update matches set played_at=played_at + interval '1 day' where id=$1`, [F]));
ok("oynanan maçın skoru düzeltilebilir", await works(`update matches set score_a=4 where id=$1`, [P]));

// ---------------------------------------------------------------------------
// Kadro kilitleri
// ---------------------------------------------------------------------------
const ROSTER = /kadrosu değişmez/;
for (const [m, label] of [[V, "oylamadaki"], [C, "kapanmış"]]) {
  ok(`${label} maça oyuncu eklenemez`, await rejects(`insert into match_players (match_id, player_id, team) values ($1,$2,'B')`, [m, gFree], ROSTER));
  ok(`${label} maçtan oyuncu çıkarılamaz`, await rejects(`delete from match_players where match_id=$1 and player_id=$2`, [m, p1], ROSTER));
  ok(`${label} maçta takım değişmez`, await rejects(`update match_players set team='B' where match_id=$1 and player_id=$2`, [m, p1], ROSTER));
  ok(`${label} maçta oyuncu değiştirilemez`, await rejects(`update match_players set player_id=$3 where match_id=$1 and player_id=$2`, [m, p1, gFree], ROSTER));
  ok(`${label} maçtaki satır başka maça taşınamaz`, await rejects(`update match_players set match_id=$3 where match_id=$1 and player_id=$2`, [m, p1, P], ROSTER));
  ok(`${label} maçta mevki ve gol düzenlenebilir`, await works(`update match_players set position='DEF', goals=2 where match_id=$1 and player_id=$2`, [m, p1]));
}
ok("başka maçtan oylamadaki maça satır taşınamaz", await rejects(`update match_players set match_id=$2 where match_id=$1 and player_id=$3`, [F, V, gPlanned], ROSTER));
ok("planlı maçta takım değişir", await works(`update match_players set team='B' where match_id=$1 and player_id=$2`, [F, p2]));
ok("planlı maça oyuncu eklenir", await works(`insert into match_players (match_id, player_id, team) values ($1,$2,'B')`, [F, gFree]));
ok("planlı maçtan oyuncu çıkarılır", await works(`delete from match_players where match_id=$1 and player_id=$2`, [F, gFree]));

// ---------------------------------------------------------------------------
// Misafir silme
// ---------------------------------------------------------------------------
const GUEST = /Oynanmış maçı olan misafir silinemez/;
for (const [g, label] of [[gScored, "oylamada"], [gClosed, "kapanmış"]]) {
  ok(`${label} maçı olan misafir doğrudan silinemez`, await rejects(`delete from group_players where id=$1`, [g], GUEST));
  ok(`${label} maçı olan misafir remove_member ile silinemez`, await rejects(`select remove_member($1)`, [g], GUEST));
}
ok("yalnızca planlı maçı olan misafir silinir", await db.query(`select remove_member($1)`, [gPlanned]).then(() => true, () => false));
ok("maçı olmayan misafir doğrudan silinir", await works(`delete from group_players where id=$1`, [gFree]));

// ---------------------------------------------------------------------------
// Sonuç ve kartlara doğrudan yazılamaz
// ---------------------------------------------------------------------------
await root();
await db.query(`insert into match_results (match_id, player_id, performance, match_score, votes_received, weight, rating_before, rating_after) values ($1,$2,0.7,7,3,1,65,67)`, [C, p1]);
await db.query(`insert into user_ratings (user_id, overall, raw, matches_played) values ($1,67,67,1)`, [U(1)]);
const gCard = await newGuest("Kartlı");
await db.query(`insert into player_ratings (player_id, overall, raw, matches_played) values ($1,67,67,1)`, [gCard]);
await as(1);
const RLS = /row-level security/;
ok("sonuç satırı eklenemez", await rejects(`insert into match_results (match_id, player_id, performance, match_score, votes_received, weight, rating_before, rating_after) values ($1,$2,1,10,9,1,65,99)`, [C, p3], RLS));
ok("hesap kartı eklenemez", await rejects(`insert into user_ratings (user_id, overall, raw, matches_played) values ($1,99,99,9)`, [U(2)], RLS));
ok("misafir kartı eklenemez", await rejects(`insert into player_ratings (player_id, overall, raw, matches_played) values ($1,99,99,9)`, [gClosed], RLS));
for (const [table, set] of [["match_results", "rating_after=99"], ["user_ratings", "overall=99"], ["player_ratings", "overall=99"]]) {
  ok(`${table} güncellenemez`, (await db.query(`update ${table} set ${set}`)).affectedRows === 0);
  ok(`${table} silinemez`, (await db.query(`delete from ${table}`)).affectedRows === 0);
}
await db.exec(`reset role; set role anon`);
ok("anon match_is_scored çağıramaz", await rejects(`select match_is_scored($1)`, [V], /permission denied/));
ok("anon player_has_scored_match çağıramaz", await rejects(`select player_has_scored_match($1)`, [p1], /permission denied/));

// Kilitler yalnızca API rolleri için: sunucu (RPC / service role) değiştirebilir
await root();
ok("sunucu kapanmış maçı düzeltebilir", await works(`update matches set score_a=5 where id=$1`, [C]));

// ---------------------------------------------------------------------------
// Grup silme: oylaması süren veya skor bekleyen maç varken olmaz
// ---------------------------------------------------------------------------
const BUSY = /skor bekleyen maç var/;
const lone = async (status, when) => {
  await as(1);
  const g = (await one(`insert into groups (name, created_by, kind, city) values ('Silinecek','${U(1)}','team','İstanbul') returning id`)).id;
  await root();
  const guest = await newGuest("Misafir", g);
  const m = await match(status, [guest], when, g);
  await as(1);
  return { g, m };
};
for (const [status, when, label] of [
  ["voting", "now() - interval '1 hour'", "oylaması süren maç"],
  ["played", "now() - interval '1 hour'", "skor onayındaki maç"],
  ["planned", "now() - interval '1 hour'", "saati geçmiş planlı maç"],
]) {
  const { g } = await lone(status, when);
  ok(`${label} varken grup silinemez`, await rejects(`select delete_group($1)`, [g], BUSY));
}
for (const [status, when, label] of [
  ["closed", "now() - interval '2 day'", "kapanmış maçı (ve maçı olan misafiri)"],
  ["planned", "now() + interval '2 day'", "ileri tarihli planlı maçı"],
]) {
  const { g, m } = await lone(status, when);
  const deleted = await db.query(`select delete_group($1)`, [g]).then(() => true, (e) => (console.log(e.message), false));
  await root();
  ok(`${label} olan grup silinir`, deleted && (await count("matches", "id=$1", [m])) === 0 && (await count("group_players", "group_id=$1", [g])) === 0);
}
