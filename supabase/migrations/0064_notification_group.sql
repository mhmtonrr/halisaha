-- Adresi takım/grup sayfası olmayan bildirimler de (reddedilen davet, takım dışından çıkarılma…) doğru kartta görünsün.
-- Ad da saklanır: alıcı özel grubu göremeyebilir.

alter table public.notifications
  add column group_id uuid,
  add column group_name text;
