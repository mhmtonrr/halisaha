-- Yeni puanlama, 2. adım. ESKİ KODU BOZAR ve VERİ SİLER: yalnızca yeni sunucu kodu yayınlanırken, 0065'ten sonra uygulanır.

-- Oy yalnızca submit_ballot ile yazılır; gönderilen oy değiştirilemez
drop policy "oy ver" on public.votes;
drop policy "oyunu değiştir" on public.votes;
drop policy "MVP oyu ver" on public.mvp_votes;
drop policy "MVP oyunu değiştir" on public.mvp_votes;

alter table public.user_ratings drop column confidence;
alter table public.player_ratings drop column confidence;

-- Sıfırlama (uygulama henüz kullanıma açılmadı): skoru girilmiş, oylamadaki ve kapanmış maçlar (bağlı eşleriyle),
-- teklifleri, bildirimleri ve sohbet kartları; tüm kartlar 65'ten başlar. Yetenekler, hesaplar, takım ve gruplar kalır.
do $$
declare
  v_matches uuid[];
  v_challenges uuid[];
begin
  select coalesce(array_agg(distinct challenge_id) filter (where challenge_id is not null), '{}')
    into v_challenges
    from matches where status in ('played', 'voting', 'closed');
  select coalesce(array_agg(id), '{}')
    into v_matches
    from matches where status in ('played', 'voting', 'closed') or challenge_id = any(v_challenges);

  -- Maç silinince bağlantı boşa düşeceği için kartlar ve bildirimler önce silinir
  delete from group_messages where match_id = any(v_matches);
  delete from dm_messages where match_id = any(v_matches);
  delete from notifications n
   where exists (
     select 1 from unnest(v_matches) as d(id)
      where n.url like '%/m/' || d.id::text || '%' or n.tag like '%:' || d.id::text
   );
  -- Kadro, oy, sonuç ve maça bağlı diğer kayıtlar basamaklı gider
  delete from matches where id = any(v_matches);
  delete from match_challenges where id = any(v_challenges);
  -- Teklif sohbet mesajları maça bağlı değil: kalan hiçbir teklifin gönderim veya yanıt anına denk gelmeyenler silinir
  delete from group_messages g
   where g.kind = 'system' and g.match_id is null
     and (g.body like '🤝 % maç teklif etti: %'
       or g.body like '✅ % maç teklifini kabul etti: %'
       or g.body like '❌ % maç teklifini reddetti.')
     and not exists (
       select 1 from match_challenges c
        where g.group_id in (c.from_group_id, c.to_group_id) and g.created_at in (c.created_at, c.responded_at)
     );

  delete from user_ratings;
  delete from player_ratings;
end $$;
