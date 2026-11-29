// Demo (sahte) veri betiklerinin ortak parçaları. CANLI veritabanına yazar.
// Sahte olan her şeyin işareti: hesaplar @demo.example.com, grupların `created_by`'ı bu hesaplardan biri.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env: Record<string, string> = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
// finalize.ts / skills-data.ts ortam değişkenlerini process.env'den okur
Object.assign(process.env, env);

export const DOMAIN = "@demo.example.com";
export const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

export function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

export function chunks<T>(xs: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

export async function listUsers() {
  const out: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    out.push(...data.users);
    if (data.users.length < 200) return out;
  }
}

/** Tüm sahte veriyi siler ve kartları baştan hesaplar. Gerçek hesaplara ve onların gruplarına dokunmaz. */
export async function removeDemo(): Promise<void> {
  const ids = (await listUsers()).filter((u) => u.email?.endsWith(DOMAIN)).map((u) => u.id);
  if (!ids.length) return console.log("Silinecek sahte veri yok.");

  const groups: string[] = [];
  const affected = new Set<string>(); // sahte gruplarda yer alan gerçek hesaplar
  for (const part of chunks(ids)) groups.push(...must(await admin.from("groups").select("id").in("created_by", part)).map((g) => g.id as string));
  if (groups.length) {
    const rows = must(await admin.from("group_players").select("user_id").in("group_id", groups).not("user_id", "is", null));
    for (const r of rows) if (!ids.includes(r.user_id)) affected.add(r.user_id);
    // Davet kartı varken grup silinemiyor → önce davet mesajları
    const invites = must(await admin.from("group_invites").select("id").in("group_id", groups));
    if (invites.length) must(await admin.from("dm_messages").delete().in("invite_id", invites.map((i) => i.id)));
    must(await admin.from("notifications").delete().in("group_id", groups));
    must(await admin.from("groups").delete().in("id", groups));
  }
  // Grupsuz bildirimler (arkadaşlık, davet, sohbet) hesap silinince kendiliğinden gitmez
  for (const part of chunks(ids)) {
    const list = `(${part.join(",")})`;
    const threads = must(await admin.from("dm_threads").select("id").or(`user_a.in.${list},user_b.in.${list}`));
    for (const t of chunks(threads.map((x) => `/sohbet/${x.id}`), 50)) must(await admin.from("notifications").delete().in("url", t));
    const names = must(await admin.from("profiles").select("display_name").in("id", part));
    must(await admin.from("notifications").delete().in("tag", names.map((n) => `friend-request:${n.display_name}`)));
  }
  for (const part of chunks(ids)) {
    const list = `(${part.join(",")})`;
    must(await admin.from("match_challenges").delete().or(`created_by.in.${list},responded_by.in.${list}`));
  }
  const errors: string[] = [];
  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) errors.push(`${id.slice(0, 8)}: ${error.message}`);
  }
  console.log(`Silindi: ${groups.length} grup/takım, ${ids.length - errors.length} sahte hesap.`);
  if (errors.length) console.log("⚠ Silinemeyen hesaplar:", errors.join(" | "));

  const { recomputeAll } = await import("@/lib/finalize");
  await recomputeAll();
  if (affected.size) {
    const { recomputeSkills } = await import("@/lib/skills-data");
    const rows = must(await admin.from("group_players").select("id").in("user_id", [...affected]));
    await recomputeSkills(admin, rows.map((r) => r.id as string));
  }
  console.log("Kartlar ve yetenekler yeniden hesaplandı.");
}
