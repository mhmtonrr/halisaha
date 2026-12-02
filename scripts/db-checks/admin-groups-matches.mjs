// Admin paneli 3 (0080-0082): Keşfet gizlemesi, rol/çıkarma/kaldırma çekirdekleri, maç iptali, skor düzeltme, sonucu sıfırlama.
// Çekirdek fonksiyonlar yalnızca service role'de; kullanıcı RPC'leri (set_member_role, remove_member, disband_team, cancel_match) aynen çalışır.
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2, 3, 4, 5, 6]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
// Supabase'de service role tüm tablolara erişir; burada elle verilir
await db.exec(`alter role service_role bypassrls; grant usage on schema public to service_role; grant all on all tables in schema public to service_role;`);
const as = async (n) => { await db.exec(`reset role; delete from auth.current; insert into auth.current values ('${U(n)}'); set role authenticated`); };
const asService = async () => { await db.exec(`reset role; delete from auth.current; set role service_role`); };
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const fails = async (sql, args) => { try { await db.query(sql, args); return false; } catch { return true; } };
const q = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];

// Takım T: u1 kaptan, u2 ve u3 üye, u4 ödünç, bir misafir. Takım R: u5 kaptan. Grup C: u6 kurucu (tek başına).
await db.exec("reset role");
const T = (await one(`insert into groups (name, kind, city, created_by, discoverable) values ('Kartallar','team','İstanbul',$1,true) returning id`, [U(1)])).id;
const R = (await one(`insert into groups (name, kind, city, created_by, discoverable) values ('Rakip FK','team','İstanbul',$1,true) returning id`, [U(5)])).id;
const C = (await one(`insert into groups (name, created_by) values ('Mahalle','${U(6)}') returning id`)).id;
for (const n of [2, 3]) await db.query(`insert into group_players (group_id, user_id, display_name, role) values ($1,$2,$3,'member') on conflict do nothing`, [T, U(n), `U${n}`]);
await db.query(`insert into group_players (group_id, user_id, display_name, role, is_loan) values ($1,$2,'U4','member',true) on conflict do nothing`, [T, U(4)]);
const guest = (await one(`insert into group_players (group_id, display_name) values ($1,'Misafir') returning id`, [T])).id;
const gp = async (g, n) => (await one(`select id from group_players where group_id=$1 and user_id=$2`, [g, U(n)])).id;
const [p1, p2, p3, p4] = [await gp(T, 1), await gp(T, 2), await gp(T, 3), await gp(T, 4)];
const role = async (id) => (await one(`select role from group_players where id=$1`, [id])).role;

// --- yetki: çekirdekler uygulama oturumundan çağrılamaz
await as(1);
for (const [name, sql, args] of [
  ["apply_member_role", `select apply_member_role($1,'captain')`, [p2]],
  ["drop_group_member", `select drop_group_member($1)`, [p2]],
  ["close_group", `select close_group($1)`, [C]],
  ["admin_search_groups", `select * from admin_search_groups('')`, []],
  ["cancel_match_core", `select cancel_match_core(gen_random_uuid(), null, null)`, []],
  ["admin_set_match_score", `select admin_set_match_score(gen_random_uuid(), 1, 0)`, []],
  ["admin_reset_match", `select admin_reset_match(gen_random_uuid())`, []],
  ["admin_search_matches", `select * from admin_search_matches('')`, []],
]) ok(`kaptan bile ${name} çağıramaz`, await fails(sql, args));

// --- Keşfet gizlemesi (0080)
await asService();
await db.query(`update groups set admin_hidden = true where id = $1`, [T]);
ok("gizlenince discoverable false olur", (await one(`select discoverable from groups where id=$1`, [T])).discoverable === false);
await as(1);
await db.query(`update groups set admin_hidden = false, discoverable = true where id = $1`, [T]);
const h = await one(`select admin_hidden, discoverable from groups where id=$1`, [T]);
ok("kaptan doğrudan güncellemeyle gizlemeyi kaldıramaz, Keşfet'i açamaz", h.admin_hidden === true && h.discoverable === false);
ok("kaptan set_group_discovery ile Keşfet'i açamaz", await fails(`select set_group_discovery($1, true, null)`, [T]));
ok("kapalı tutup katılma isteği ayarını değiştirebilir", !(await fails(`select set_group_discovery($1, false, true)`, [T])));
await asService();
ok("admin_search_groups 'gizli' filtresi gizleneni bulur", (await q(`select id from admin_search_groups('', 'gizli')`)).map((r) => r.id).join() === T);
ok("aramada % joker değil", (await q(`select id from admin_search_groups('%')`)).length === 0);
await db.query(`update groups set admin_hidden = false where id = $1`, [T]);
await as(1);
ok("gizleme kalkınca kaptan Keşfet'i açabilir", !(await fails(`select set_group_discovery($1, true, null)`, [T])));

// --- roller (apply_member_role; 0081 ödünç)
await asService();
ok("ödünç oyuncu kaptan yapılamaz", await fails(`select apply_member_role($1,'captain')`, [p4]));
ok("ödünç oyuncuya rol verilemez (0015 tetikleyici)", await fails(`select apply_member_role($1,'admin')`, [p4]));
ok("misafire yetki verilemez", await fails(`select apply_member_role($1,'admin')`, [guest]));
ok("kaptanın rolü doğrudan düşürülemez", await fails(`select apply_member_role($1,'member')`, [p1]));
await db.query(`select apply_member_role($1,'captain')`, [p2]);
ok("admin kaptanlığı devreder: yeni kaptan u2, eski kaptan yetkili", (await role(p2)) === "captain" && (await role(p1)) === "admin");
ok("takımda tek kaptan kalır", (await one(`select count(*)::int c from group_players where group_id=$1 and role='captain'`, [T])).c === 1);
await as(1);
ok("eski kaptan artık rol değiştiremez (kullanıcı yolu)", await fails(`select set_member_role($1,'admin')`, [p3]));
await as(2);
await db.query(`select set_member_role($1,'captain')`, [p1]);
ok("kullanıcı yolu: kaptan devri aynen çalışır", (await role(p1)) === "captain" && (await role(p2)) === "admin");
ok("kullanıcı yolu: kendi rolünü değiştiremez", await fails(`select set_member_role($1,'member')`, [p2]));

// --- üye çıkarma (drop_group_member)
await asService();
ok("kaptan çıkarılamaz", await fails(`select drop_group_member($1)`, [p1]));
await db.query(`select drop_group_member($1)`, [p3]);
ok("hesaplı üye ayrılmış sayılır (satır kalır)", !!(await one(`select left_at from group_players where id=$1`, [p3])).left_at);
await db.query(`select drop_group_member($1)`, [guest]);
ok("maçsız misafir silinir", (await q(`select id from group_players where id=$1`, [guest])).length === 0);
await as(2);
ok("kullanıcı yolu: yetkili kaptanı çıkaramaz", await fails(`select remove_member($1)`, [p1]));
await as(1);
ok("kullanıcı yolu: kaptan ödünç oyuncuyu çıkarır", !(await fails(`select remove_member($1)`, [p4])));

// --- maçlar (0082)
await db.exec("reset role");
/** Takım maçı ekler (takım yalnızca rakibe karşı oynar; varsayılan: 1 saat önce oynanmış) */
const mk = async (g, by, status, extra = {}) => {
  const row = { group_id: g, created_by: by, kind: "external", opponent_name: "Rakip", status, played_at: new Date(Date.now() - 3600e3).toISOString(), ...extra };
  const cols = Object.keys(row);
  return (await one(`insert into matches (${cols.join(",")}) values (${cols.map((_, i) => "$" + (i + 1)).join(",")}) returning id`, Object.values(row))).id;
};
const planned = await mk(T, U(1), "planned", { played_at: new Date(Date.now() + 86400e3).toISOString() });
await as(3);
ok("kullanıcı yolu: yönetmeyen maçı iptal edemez", await fails(`select cancel_match($1, null)`, [planned]));
await asService();
await db.query(`select cancel_match_core($1, 'Yönetim: deneme', $2)`, [planned, U(6)]);
const c1 = await one(`select status, cancelled_by, cancel_reason from matches where id=$1`, [planned]);
ok("admin iptali: iptal, gerekçe ve iptal eden yazılır", c1.status === "cancelled" && c1.cancelled_by === U(6) && c1.cancel_reason === "Yönetim: deneme");
ok("iptal edilmiş maç yeniden iptal edilemez", await fails(`select cancel_match_core($1, null, null)`, [planned]));
const planned2 = await mk(T, U(1), "planned", { played_at: new Date(Date.now() + 86400e3).toISOString() });
await as(1);
await db.query(`select cancel_match($1, 'Saha yok')`, [planned2]);
ok("kullanıcı yolu: kaptan iptali aynen çalışır", (await one(`select status, cancelled_by from matches where id=$1`, [planned2])).cancelled_by === U(1));

// Skor: kendi aramızda
await asService();
const plannedPast = await mk(T, U(1), "planned");
ok("planlı (bağsız) maçta admin skoru girmez", await fails(`select admin_set_match_score($1, 2, 1)`, [plannedPast]));
const voting = await mk(T, U(1), "voting", { score_a: 1, score_b: 1 });
ok("oylamadaki maçta skor düzelir", (await one(`select admin_set_match_score($1, 3, 2) s`, [voting])).s === "voting");
ok("skor yazıldı", (await one(`select score_a, score_b from matches where id=$1`, [voting])).score_a === 3);
ok("geçersiz skor reddedilir", await fails(`select admin_set_match_score($1, -1, 2)`, [voting]));

// Skor: bağlı maç, iki taraf farklı girmiş (played/played) → admin belirler, oylama açılır
await db.exec("reset role");
const ch = (await one(`insert into match_challenges (from_group_id, to_group_id, created_by, proposed_at, status) values ($1,$2,$3, now(), 'accepted') returning id`, [T, R, U(1)])).id;
const lt = await mk(T, U(1), "played", { challenge_id: ch, score_a: 2, score_b: 1 });
const lr = await mk(R, U(5), "played", { challenge_id: ch, score_a: 3, score_b: 0 });
await asService();
ok("uyuşmayan bağlı maçta admin skoru oylamayı açar", (await one(`select admin_set_match_score($1, 2, 1) s`, [lt])).s === "opened");
const [a, b] = [await one(`select status, score_a, score_b, voting_deadline from matches where id=$1`, [lt]), await one(`select status, score_a, score_b from matches where id=$1`, [lr])];
ok("iki taraf oylamada, skorlar ayna (2-1 / 1-2)", a.status === "voting" && b.status === "voting" && a.score_a === 2 && b.score_a === 1 && b.score_b === 2 && !!a.voting_deadline);

// Sonucu sıfırla: kapanmış bağlı maç (oylar ve sonuçlar silinir, ikisi de planlı)
await db.exec(`reset role; update matches set status = 'closed', closed_at = now() where challenge_id = '${ch}'`);
await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A'),($1,$3,'A')`, [lt, p1, p2]);
await db.query(`insert into votes (match_id, voter_id, target_id, score) values ($1,$2,$3,7)`, [lt, p1, p2]);
await db.query(`insert into match_results (match_id, player_id, performance, match_score, votes_received, weight, rating_before, rating_after) values ($1,$2,0.7,7,1,1,65,66)`, [lt, p2]);
await asService();
ok("kapanmış bağlı maçta skor iki tarafta düzelir", (await one(`select admin_set_match_score($1, 4, 1) s`, [lr])).s === "closed" && (await one(`select score_a from matches where id=$1`, [lt])).score_a === 1);
ok("sıfırlama kapanmış maç için true döner", (await one(`select admin_reset_match($1) r`, [lt])).r === true);
const [ra, rb] = [await one(`select status, score_a, closed_at, results_reopened_at from matches where id=$1`, [lt]), await one(`select status from matches where id=$1`, [lr])];
ok("iki maç da planlı, skor ve kapanış boş, yeniden açılma zamanı dolu", ra.status === "planned" && rb.status === "planned" && ra.score_a === null && ra.closed_at === null && !!ra.results_reopened_at);
ok("oylar ve sonuçlar silindi", (await one(`select (select count(*) from votes where match_id=$1) + (select count(*) from match_results where match_id=$1) c`, [lt])).c == 0);
ok("sonucu olmayan maç sıfırlanamaz", await fails(`select admin_reset_match($1)`, [lt]));
ok("iptal edilmiş maç sıfırlanamaz", await fails(`select admin_reset_match($1)`, [planned]));

// cron_no_result: sıfırlanan eski maç 2 gün daha bekler, sıfırlanmamış eski maç sonuçsuz olur
await db.exec("reset role");
const oldReset = await mk(T, U(1), "voting", { played_at: new Date(Date.now() - 5 * 86400e3).toISOString(), score_a: 1, score_b: 0 });
const oldPlain = await mk(T, U(1), "planned", { played_at: new Date(Date.now() - 5 * 86400e3).toISOString() });
await asService();
await db.query(`select admin_reset_match($1)`, [oldReset]);
await db.exec("reset role");
await db.query(`select * from cron_no_result()`);
ok("sıfırlanan eski maç sonuçsuz olmaz", (await one(`select status from matches where id=$1`, [oldReset])).status === "planned");
ok("sıfırlanmamış eski maç sonuçsuz olur", (await one(`select status from matches where id=$1`, [oldPlain])).status === "no_result");

await asService();
ok("admin_search_matches takım adıyla ve durumla bulur", (await q(`select id from admin_search_matches('kartal', 'no_result')`)).map((r) => r.id).join() === oldPlain);

// --- kaldırma (close_group)
const open = await mk(T, U(1), "planned", { played_at: new Date(Date.now() + 86400e3).toISOString() });
ok("açık maçı olan takım kaldırılamaz", await fails(`select close_group($1)`, [T]));
await db.query(`select cancel_match_core($1, null, null)`, [open]);
await db.exec(`reset role; update matches set status = 'cancelled' where group_id in ('${T}', '${R}') and status in ('planned','played','voting','gathering')`);
await asService();
ok("maçı olan takım arşivlenir", (await one(`select close_group($1) r`, [T])).r === "archived" && !!(await one(`select archived_at from groups where id=$1`, [T])).archived_at);
ok("maçsız grup silinir", (await one(`select close_group($1) r`, [C])).r === "deleted" && (await q(`select id from groups where id=$1`, [C])).length === 0);
await as(5);
ok("kullanıcı yolu: kaptan maçı olan takımı dağıtınca arşivlenir (disband_team)", (await one(`select disband_team($1) r`, [R])).r === "archived");
