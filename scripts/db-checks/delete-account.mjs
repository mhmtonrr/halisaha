// Hesap silme (0075-0076): delete_my_account kuralları
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2, 3, 4, 5]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
const as = async (n) => { await db.exec(`reset role; delete from auth.current; insert into auth.current values ('${U(n)}'); set role authenticated`); };
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const fails = async (sql, args) => { try { await db.query(sql, args); return false; } catch { return true; } };
const q = async (sql, args) => (await db.query(sql, args)).rows;

// G: u1 kurucu, u2 yetkili, u3 üye. Y: u1 tek başına grup. T: u1 tek başına takım (kapanmış maçlı). E: u1 tek başına takım (maçsız)
await as(1);
const G = (await q(`insert into groups (name, created_by) values ('Grup', $1) returning id`, [U(1)]))[0].id;
const code = (await q(`select group_invite_code($1) c`, [G]))[0].c;
for (const n of [2, 3]) { await as(n); await db.query(`select join_group($1)`, [code]); }
await as(1);
const gp = async (n, g) => (await q(`select id from group_players where user_id=$1 and group_id=$2`, [U(n), g]))[0].id;
await db.query(`select set_member_role($1, 'admin')`, [await gp(2, G)]);
const Y = (await q(`insert into groups (name, created_by) values ('Yalnız', $1) returning id`, [U(1)]))[0].id;
const T = (await q(`insert into groups (name, created_by, kind, city) values ('Takım', $1, 'team', 'İstanbul') returning id`, [U(1)]))[0].id;
const E = (await q(`insert into groups (name, created_by, kind, city) values ('Boş Takım', $1, 'team', 'İstanbul') returning id`, [U(1)]))[0].id;
const [p1, p2, p3] = [await gp(1, G), await gp(2, G), await gp(3, G)];
await db.exec("reset role");

const past = (await q(`insert into matches (group_id, played_at, created_by, kind, status) values ($1, now() - interval '5 day', $2, 'internal', 'closed') returning id`, [G, U(1)]))[0].id;
await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A'),($1,$3,'B')`, [past, p1, p3]);
const fut = (await q(`insert into matches (group_id, played_at, created_by, kind, status) values ($1, now() + interval '3 day', $2, 'internal', 'planned') returning id`, [G, U(1)]))[0].id;
await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A'),($1,$3,'B')`, [fut, p1, p3]);
await db.query(`insert into matches (group_id, played_at, created_by, kind, status, opponent_name) values ($1, now() - interval '5 day', $2, 'external', 'closed', 'Rakip')`, [T, U(1)]);

// --- yetki
await db.exec("reset role; delete from auth.current; set role anon");
ok("girişsiz çağrılamaz", await fails(`select delete_my_account()`));

// --- oylaması süren maçı olan silemez (u3)
await db.exec("reset role");
const vm = (await q(`insert into matches (group_id, played_at, created_by, kind, status, voting_deadline) values ($1, now() - interval '1 hour', $2, 'internal', 'voting', now() + interval '1 day') returning id`, [G, U(2)]))[0].id;
await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A')`, [vm, p3]);
await as(3);
ok("oylaması süren maçı olan hesabını silemez", await fails(`select delete_my_account()`));
await db.exec("reset role");
ok("başarısız silmede hesap durur", (await q(`select count(*)::int c from profiles where id=$1`, [U(3)]))[0].c === 1);
await db.query(`update matches set status='closed' where id=$1`, [vm]);

// --- u1 siler
await as(1);
const res = (await q(`select delete_my_account() r`))[0].r;
await db.exec("reset role");
ok("hesap ve profil silinir", (await q(`select (select count(*) from auth.users where id=$1) + (select count(*) from profiles where id=$1) c`, [U(1)]))[0].c == 0);
ok("kaptanlık yetkiliye geçer", (await q(`select role from group_players where id=$1`, [p2]))[0].role === "captain");
ok("devralan dönüşte (heirs)", JSON.stringify(res.heirs) === JSON.stringify([p2]));
ok("tek başına grup silinir ve dönüşte (deleted)", (await q(`select count(*)::int c from groups where id=$1`, [Y]))[0].c === 0 && res.deleted.includes(Y));
ok("maçsız tek başına takım silinir", (await q(`select count(*)::int c from groups where id=$1`, [E]))[0].c === 0 && res.deleted.includes(E));
const t = (await q(`select archived_at from groups where id=$1`, [T]))[0];
ok("kapanmış maçlı tek başına takım arşivlenir (silinmez, dönüşte yok)", !!t?.archived_at && !res.deleted.includes(T));
const old = (await q(`select user_id, display_name, left_at, role from group_players where id=$1`, [p1]))[0];
ok("eski satır anonim kalır", old.user_id === null && old.display_name === "Silinmiş oyuncu" && !!old.left_at && old.role === "member");
ok("geçmiş maç kadrosu korunur", (await q(`select count(*)::int c from match_players where match_id=$1 and player_id=$2`, [past, p1]))[0].c === 1);
ok("gelecekteki maç kadrosundan çıkar", (await q(`select count(*)::int c from match_players where match_id=$1 and player_id=$2`, [fut, p1]))[0].c === 0);
ok("açtığı maç ve grup kalır, sahibi boşalır", (await q(`select created_by from matches where id=$1`, [past]))[0].created_by === null && (await q(`select created_by from groups where id=$1`, [G]))[0].created_by === null);
await as(2);
ok("yeni kaptan grubu yönetebilir", (await q(`select is_group_captain($1) c`, [G]))[0].c === true);
