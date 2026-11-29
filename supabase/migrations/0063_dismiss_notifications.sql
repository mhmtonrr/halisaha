-- Bildirim kutudan kaldırma (kullanıcı kararı 2026-11-29): görülüp aksiyon alınan bildirim listede kalmaz.
-- Satır silinmez, işaretlenir: hatırlatmalar ("kişi başı bir kez") ve sohbet birleştirmesi eski satırlara bakar.

alter table public.notifications add column dismissed_at timestamptz;

-- Sadece kendi bildirimleri: verilen id'ler, bir sayfaya ait olanlar (url'nin yol kısmı) veya hepsi
create function public.dismiss_notifications(p_ids uuid[] default null, p_path text default null, p_all boolean default false)
returns void language sql security definer set search_path = public as $$
  update notifications
     set dismissed_at = now(), read_at = coalesce(read_at, now())
   where user_id = auth.uid() and dismissed_at is null
     and (p_all or id = any (p_ids) or split_part(split_part(url, '#', 1), '?', 1) = p_path)
$$;
revoke all on function public.dismiss_notifications(uuid[], text, boolean) from public, anon;
grant execute on function public.dismiss_notifications(uuid[], text, boolean) to authenticated;
