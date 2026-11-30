// 0067 (skor maç saatinden sonra) + 0068 (oturumsuz paylaşım önizlemesi link_preview).
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
const as = async (n) => { await db.exec(`reset role; delete from auth.current; insert into auth.current values ('${U(n)}'); set role authenticated`); };
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const fails = async (sql, args) => { try { await db.query(sql, args); return false; } catch { return true; } };
const q = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];

await as(1);
const G = (await one(`insert into groups (name, created_by) values ('Pazar Grubu','${U(1)}') returning id`)).id;
const gcode = (await one(`select group_invite_code($1) c`, [G])).c;
await db.exec("reset role");
const mk = async (when, tbd = false) =>
  (await one(`insert into matches (group_id, played_at, time_tbd, created_by, kind, status, venue) values ($1, ${when}, $2, $3, 'internal', 'planned', 'Yıldız Saha') returning id`, [G, tbd, U(1)])).id;
const toVoting = (id) => db.query(`update matches set status='voting', score_a=2, score_b=1 where id=$1`, [id]);
const status = async (id) => { await db.exec("reset role"); return (await one(`select status::text s from matches where id=$1`, [id])).s; };

// --- 0067
const future = await mk(`now() + interval '2 hour'`);
const past = await mk(`now() - interval '1 hour'`);
const tbdToday = await mk(`now()`, true);
const tbdTomorrow = await mk(`now() + interval '2 day'`, true);
await as(1);
ok("maç saatinden önce skor girilemez (API'den doğrudan)", await fails(`update matches set status='voting', score_a=2, score_b=1 where id=$1`, [future]));
ok("reddedilen güncelleme maçı değiştirmez", (await status(future)) === "planned");
await as(1); await toVoting(past);
ok("maç saati geçince skor girilir", (await status(past)) === "voting");
await as(1); await toVoting(tbdToday);
ok("saati belirsiz maçta maç günü skor girilir", (await status(tbdToday)) === "voting");
await as(1);
ok("saati belirsiz maçta önceki gün skor girilemez", await fails(`update matches set status='voting' where id=$1`, [tbdTomorrow]));
await db.exec("reset role"); await toVoting(future);
ok("servis rolü / zamanlanmış işler etkilenmez", (await status(future)) === "voting");

// --- 0068
const live = await mk(`now() + interval '1 day'`);
await as(1);
const mcode = (await one(`select match_invite_code($1) c`, [live])).c;
await db.exec("reset role; set role anon");
const gp = (await one(`select link_preview('group', $1) j`, [gcode.toLowerCase()])).j;
ok("girişsiz kullanıcı grup önizlemesi alır (küçük harfli kodla)", gp?.name === "Pazar Grubu" && gp.kind === "community");
ok("önizleme yalnızca ad ve tür döner", Object.keys(gp).sort().join() === "kind,name");
const mp = (await one(`select link_preview('match', $1) j`, [mcode])).j;
ok("maç önizlemesi zaman ve saha döner", mp?.venue === "Yıldız Saha" && !!mp.played_at && mp.name === "Pazar Grubu");
ok("maç önizlemesi kadro/not/ücret dönmez", !["note", "fee", "players", "invite_code", "created_by"].some((k) => k in mp));
ok("yanlış kod boş döner", (await one(`select link_preview('group', 'XXXXXXXX') j`)).j === null);
ok("bilinmeyen tür boş döner", (await one(`select link_preview('user', $1) j`, [gcode])).j === null);
ok("girişsiz kullanıcı tabloyu yine okuyamaz", await fails(`select id from groups`) || (await q(`select id from groups`)).length === 0);
await db.exec("reset role");
await db.query(`update matches set status='played' where id=$1`, [live]);
await db.exec("set role anon");
ok("oynanmış maçın önizlemesi verilmez", (await one(`select link_preview('match', $1) j`, [mcode])).j === null);
