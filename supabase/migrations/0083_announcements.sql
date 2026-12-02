-- Admin paneli 4b (Duyuru): admin herkese veya bir il/ilçeye bildirim (+ push) gönderir.
-- 1) announcements: gönderilen duyuruların geçmişi. RLS açık, politika yok: yalnızca service role (admin paneli) okur/yazar.
-- 2) Bildirim türü 'announcement' (eski kodla uyumlu: kısıt sadece genişler). Kullanıcı tercihine bağlı değil, hep gider.

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  body text not null check (char_length(btrim(body)) between 3 and 300),
  url text not null default '/' check (url like '/%' and url not like '//%' and char_length(url) <= 200),
  -- Hedef: ikisi de boşsa herkes; il; il + ilçe
  city text,
  district text,
  recipients integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (district is null or city is not null)
);
create index on public.announcements (created_at desc);
alter table public.announcements enable row level security;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('vote', 'poll', 'match', 'offer', 'listing', 'chat', 'dm', 'invite', 'friend', 'announcement'));
