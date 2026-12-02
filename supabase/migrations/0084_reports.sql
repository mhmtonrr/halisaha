-- Admin paneli 5 (Şikayet sistemi): kullanıcı oyuncuyu, takımı/grubu veya bir sohbet mesajını şikayet eder; admin kuyruktan inceler.
-- 1) reports: RLS açık, politika yok. Kullanıcı yalnızca submit_report ile ekler, hiçbir şikayeti okuyamaz;
--    kuyruğu admin paneli service role ile okur/yazar. Şikayet eden hiçbir zaman şikayet edilene gösterilmez.
-- 2) Mesajlara removed_by_admin: admin kaldırınca sohbette "Bu mesaj yönetim tarafından kaldırıldı" yazar
--    (deleted_at ile birlikte; metnin kopyası reports.message_body'de kalır).
-- 3) Bildirim türü 'report' ("Şikayetin incelendi"; eski kodla uyumlu: kısıt sadece genişler).

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null check (target_type in ('user', 'group', 'group_message', 'dm_message')),
  -- Tekrar kontrolü için hedefin kimliği (kullanıcı/grup uuid'si veya mesaj no)
  target_key text not null,
  -- Oyuncu şikayetinde kişi, mesaj şikayetinde mesajın yazarı
  target_user_id uuid references public.profiles (id) on delete set null,
  -- Takım/grup şikayetinde grup, grup mesajında mesajın grubu
  target_group_id uuid references public.groups (id) on delete set null,
  group_message_id bigint references public.group_messages (id) on delete set null,
  dm_message_id bigint references public.dm_messages (id) on delete set null,
  -- Hedefin o anki adı ve (mesajsa) metninin kopyası: hedef silinse/değişse de kuyrukta okunur
  target_label text not null,
  message_body text,
  reason text not null check (reason in ('hakaret', 'taciz', 'spam', 'uygunsuz', 'sahte', 'sportmenlik', 'diger')),
  details text check (char_length(details) <= 500),
  status text not null default 'yeni' check (status in ('yeni', 'cozuldu', 'reddedildi')),
  admin_note text check (char_length(admin_note) <= 1000),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (reason <> 'diger' or char_length(btrim(coalesce(details, ''))) >= 5)
);
create index on public.reports (status, created_at desc);
create index on public.reports (target_user_id);
create index on public.reports (reporter_id, created_at desc);
-- Aynı kişi aynı hedefi, şikayeti açıkken tekrar şikayet edemez
create unique index reports_one_open on public.reports (reporter_id, target_type, target_key) where status = 'yeni';
alter table public.reports enable row level security;

alter table public.group_messages add column removed_by_admin boolean not null default false;
alter table public.dm_messages add column removed_by_admin boolean not null default false;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('vote', 'poll', 'match', 'offer', 'listing', 'chat', 'dm', 'invite', 'friend', 'announcement', 'report'));

-- Şikayet gönderme. p_target: user/group için uuid, mesajlarda mesaj no. Mesajı yalnızca görebilen (grup üyesi /
-- sohbetin tarafı) şikayet edebilir; kendini/kendi mesajını şikayet edemez. Günde (son 24 saat) en fazla 10 şikayet.
create function public.submit_report(p_type text, p_target text, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_user uuid;
  v_group uuid;
  v_gmsg bigint;
  v_dmsg bigint;
  v_label text;
  v_body text;
begin
  if v_me is null then
    raise exception 'Giriş yapmalısın';
  end if;
  if p_reason is null or p_reason not in ('hakaret', 'taciz', 'spam', 'uygunsuz', 'sahte', 'sportmenlik', 'diger') then
    raise exception 'Bir gerekçe seç';
  end if;
  if p_reason = 'diger' and char_length(coalesce(v_details, '')) < 5 then
    raise exception '"Diğer" için ne olduğunu kısaca yaz';
  end if;
  if char_length(coalesce(v_details, '')) > 500 then
    raise exception 'Açıklama en fazla 500 karakter olabilir';
  end if;
  if p_target is null or p_target !~ '^[0-9a-fA-F-]{1,36}$' then
    raise exception 'Şikayet edilecek şey bulunamadı';
  end if;

  if p_type = 'user' then
    select id, display_name into v_user, v_label from profiles where id::text = lower(p_target);
    if v_user is null then
      raise exception 'Oyuncu bulunamadı';
    end if;
    if v_user = v_me then
      raise exception 'Kendini şikayet edemezsin';
    end if;
  elsif p_type = 'group' then
    select id, name into v_group, v_label from groups where id::text = lower(p_target);
    if v_group is null then
      raise exception 'Takım/grup bulunamadı';
    end if;
  elsif p_type = 'group_message' then
    if p_target !~ '^[0-9]{1,18}$' then
      raise exception 'Mesaj bulunamadı';
    end if;
    select m.id, m.group_id, m.body, gp.user_id, coalesce(pr.display_name, gp.display_name)
      into v_gmsg, v_group, v_body, v_user, v_label
      from group_messages m
      left join group_players gp on gp.id = m.author_id
      left join profiles pr on pr.id = gp.user_id
     where m.id = p_target::bigint and m.kind = 'text' and m.deleted_at is null;
    if v_gmsg is null or not public.is_group_member(v_group) then
      raise exception 'Mesaj bulunamadı';
    end if;
    if v_user = v_me then
      raise exception 'Kendi mesajını şikayet edemezsin';
    end if;
  elsif p_type = 'dm_message' then
    if p_target !~ '^[0-9]{1,18}$' then
      raise exception 'Mesaj bulunamadı';
    end if;
    select m.id, m.body, m.author_id, pr.display_name
      into v_dmsg, v_body, v_user, v_label
      from dm_messages m
      join dm_threads t on t.id = m.thread_id
      join profiles pr on pr.id = m.author_id
     where m.id = p_target::bigint and m.kind = 'text' and m.deleted_at is null
       and v_me in (t.user_a, t.user_b);
    if v_dmsg is null then
      raise exception 'Mesaj bulunamadı';
    end if;
    if v_user = v_me then
      raise exception 'Kendi mesajını şikayet edemezsin';
    end if;
  else
    raise exception 'Geçersiz şikayet';
  end if;

  if exists (select 1 from reports where reporter_id = v_me and target_type = p_type
               and target_key = lower(p_target) and status = 'yeni') then
    raise exception 'Bunu zaten şikayet ettin; inceleniyor';
  end if;
  if (select count(*) from reports where reporter_id = v_me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Bugün çok fazla şikayet gönderdin; yarın tekrar dene';
  end if;

  insert into reports (reporter_id, target_type, target_key, target_user_id, target_group_id,
                       group_message_id, dm_message_id, target_label, message_body, reason, details)
  values (v_me, p_type, lower(p_target), v_user, v_group, v_gmsg, v_dmsg,
          coalesce(v_label, '—'), v_body, p_reason, v_details);
end;
$$;

revoke all on function public.submit_report(text, text, text, text) from public, anon;
grant execute on function public.submit_report(text, text, text, text) to authenticated;
