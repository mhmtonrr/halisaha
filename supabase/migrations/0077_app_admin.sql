-- Uygulama (platform) admini: /admin paneli. Grup/takım rollerinden (captain/admin…) ayrı kavram.
-- Tek seviye: admin her şeyi yönetir. Admin listesine uygulamadan eklenemez; betikle eklenir
-- (scripts/admin-ekle.mjs, service role). Panel işlemleri sunucuda service role ile yapılır ve
-- admin_audit_log'a yazılır; bu yüzden diğer tabloların RLS'ine dokunulmaz.

create table public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- Kişi sadece kendi satırını görür (menüde panel bağlantısı için); ekleme/silme yalnızca service role
create policy "admin: kendi satırını okur" on public.app_admins
  for select to authenticated using (user_id = auth.uid());

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_admins where user_id = auth.uid());
$$;
revoke execute on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- Denetim kaydı: panelden yapılan her değişiklik. Politika yok → yalnızca service role okur/yazar.
create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  -- Hedefin o anki adı (hedef sonra silinse de kayıt okunur kalsın)
  target_label text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index on public.admin_audit_log (created_at desc);
create index on public.admin_audit_log (target_type, target_id);
alter table public.admin_audit_log enable row level security;

-- Geri bildirim kutusu: durum + admin notu (kullanıcının kendi okuması değişmez)
alter table public.feedback
  add column status text not null default 'yeni' check (status in ('yeni', 'okundu', 'cozuldu')),
  add column admin_note text check (char_length(admin_note) <= 1000);
create index on public.feedback (status, created_at desc);
