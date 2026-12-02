// Uygulama adminini ekler/kaldırır (app_admins; panelden admin atanamaz).
// Kullanım: node --env-file=.env.local scripts/admin-ekle.mjs <e-posta> [--kaldir]
// Gerekli: .env.local'da NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY. Değerler ekrana basılmaz.
import { createClient } from "@supabase/supabase-js";

const email = process.argv[2]?.trim().toLowerCase();
const remove = process.argv.includes("--kaldir");
if (!email || !email.includes("@")) {
  console.error("Kullanım: node --env-file=.env.local scripts/admin-ekle.mjs <e-posta> [--kaldir]");
  process.exit(1);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let user = null;
for (let page = 1; !user; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
  if (data.users.length < 200) break;
}

if (!user) {
  console.error("Bu e-postayla kayıtlı hesap yok.");
  process.exitCode = 1;
} else if (remove) {
  const { error } = await db.from("app_admins").delete().eq("user_id", user.id);
  console.log(error ? `Hata: ${error.message}` : "Admin yetkisi kaldırıldı.");
  process.exitCode = error ? 1 : 0;
} else {
  const { error } = await db.from("app_admins").upsert({ user_id: user.id });
  console.log(error ? `Hata: ${error.message}` : "Admin eklendi. Menüde 'Admin paneli' görünür (sayfayı yenile).");
  process.exitCode = error ? 1 : 0;
}
