// Uygulama admini (0077): kimse kendini admin yapamaz; denetim kaydı ve geri bildirim durumu sadece service role'de.
import { setupDb } from "./migrations.mjs";
const db = await setupDb();
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
const as = async (n) => { await db.exec(`reset role; delete from auth.current; insert into auth.current values ('${U(n)}'); set role authenticated`); };
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const fails = async (sql, args) => { try { await db.query(sql, args); return false; } catch { return true; } };
const q = async (sql, args) => (await db.query(sql, args)).rows;
const isAdmin = async () => (await q(`select public.is_app_admin() a`))[0].a;

await as(1);
ok("admin olmayan için is_app_admin() false", (await isAdmin()) === false);
ok("kendini admin yapamaz", await fails(`insert into app_admins (user_id) values ($1)`, [U(1)]));
ok("başkasını admin yapamaz", await fails(`insert into app_admins (user_id) values ($1)`, [U(2)]));
ok("denetim kaydına yazamaz", await fails(`insert into admin_audit_log (action, target_type) values ('x', 'user')`));
await db.query(`insert into feedback (message) values ('Panelde görünecek bir mesaj')`);
ok("kendi geri bildiriminin durumunu değiştiremez", (await db.query(`update feedback set status = 'cozuldu'`)).affectedRows === 0);

// Admin betikle (service role) eklenir
await db.exec(`reset role; insert into app_admins (user_id) values ('${U(1)}'); insert into admin_audit_log (admin_id, action, target_type) values ('${U(1)}', 'deneme', 'user')`);

await as(1);
ok("admin için is_app_admin() true", (await isAdmin()) === true);
ok("admin kendi satırını okur", (await q(`select * from app_admins`)).length === 1);
ok("admin bile başkasını admin yapamaz (sadece betik)", await fails(`insert into app_admins (user_id) values ($1)`, [U(2)]));
ok("admin kendi satırını silemez", (await db.query(`delete from app_admins`)).affectedRows === 0);
ok("denetim kaydı uygulama oturumundan okunmaz (service role)", (await q(`select * from admin_audit_log`)).length === 0);

await as(2);
ok("başkası için is_app_admin() false", (await isAdmin()) === false);
ok("başkası admin listesini göremez", (await q(`select * from app_admins`)).length === 0);

await db.exec(`reset role; set role anon`);
ok("girişsiz is_app_admin() çağıramaz", await fails(`select public.is_app_admin()`));
