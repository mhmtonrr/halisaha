-- Takımlar da Keşfet'ten gizlenebilir (kullanıcı kararı 2026-12-01). Gizli takım Keşfet sıralamasında, öne çıkanlarda ve
-- rakip aramada listelenmez; takım sayfası bağlantıyla yine açılır, teklif/maç/katılma isteği aynen çalışır.
-- Kurulum formunda soruluyor (grup ve takım); sonradan Grubu/Takımı yönet → bilgiler formundan değişir.

-- Mevcut takımlar şimdiye kadar hep listeleniyordu: açık kalsınlar
update public.groups set discoverable = true where kind = 'team';

-- Ayar artık takımda da geçerli
create or replace function public.set_group_discovery(p_group uuid, p_discoverable boolean, p_requests_open boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_group_admin(p_group) then raise exception 'Bu ayarı sadece kaptan veya yetkili değiştirir'; end if;
  update groups
     set discoverable = coalesce(p_discoverable, discoverable),
         join_requests_open = coalesce(p_requests_open, join_requests_open)
   where id = p_group;
end;
$$;
