-- Takım gizliliği, parça 2 (kullanıcı kararı 2026-12-02): rakip takım bir takımın oyuncularını, dizilişini ve
-- maç ayrıntılarını gözlemleyemesin. Oynanmış takım maçları artık herkese açık değil: maç, kadro, sonuç satırları
-- takım üyesine, maçı yönetene, kaydı/kadrosu olana, açık ilanı görene ve rakip takımın üyesine görünür.
-- Herkese açık vitrin (G/B/M, son maç skorları) team_public_results ile gelir. Keşfet/öne çıkanlar servis anahtarıyla
-- okur, etkilenmez. Kart (user_ratings/user_skills) kişisel ve takım puanı ondan hesaplanır: değişmedi.

create or replace function public.can_view_match(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches m
     where m.id = p_match
       and not public.match_blocked(m.id)
       and (public.is_group_member(m.group_id)
            or public.can_manage_match(m.id)
            or exists (select 1 from match_entries e where e.match_id = m.id and e.user_id = auth.uid()
                        and e.status in ('in', 'reserve', 'invited', 'pending', 'declined'))
            or public.is_match_participant(m.id)
            or exists (select 1 from match_listings l
                        where l.match_id = m.id and l.status = 'active'
                          and (l.target_group_id is null or public.is_group_member(l.target_group_id)))
            or (m.opponent_group_id is not null and public.is_group_member(m.opponent_group_id))
            or (m.challenge_id is not null
                and exists (select 1 from matches o where o.challenge_id = m.challenge_id and public.is_group_member(o.group_id))))
  )
$$;

-- Misafir satırının (takıma bağlı) rating/yetenek kopyası: takımda herkese açık değil, üyeye ve maçta gördüğüne
drop policy "ratingleri görür" on public.player_ratings;
create policy "ratingleri görür" on public.player_ratings
  for select to authenticated
  using (exists (
    select 1 from public.group_players gp
     where gp.id = player_id and (public.is_group_member(gp.group_id) or public.can_see_player(gp.id))
  ));

drop policy "yetenekleri gör" on public.player_skills;
create policy "yetenekleri gör" on public.player_skills
  for select to authenticated
  using (exists (
    select 1 from public.group_players gp
     where gp.id = player_id and (public.is_group_member(gp.group_id) or public.can_see_player(gp.id))
  ));

-- Vitrin: takımın skoru açıklanan rakip maçları (oylamadakiler dahil). Kadro/oyuncu bilgisi yok.
create or replace function public.team_public_results(p_group uuid)
returns table (id uuid, played_at timestamptz, venue text, status text, score_a int, score_b int, opponent_name text, opponent_group_id uuid)
language sql stable security definer set search_path = public as $$
  select m.id, m.played_at, m.venue, m.status::text, m.score_a::int, m.score_b::int, m.opponent_name, m.opponent_group_id
    from matches m
    join groups g on g.id = m.group_id and g.kind = 'team'
   where m.group_id = p_group
     and m.kind = 'external'
     and m.status::text in ('voting', 'closed')
$$;
revoke all on function public.team_public_results(uuid) from public, anon;
grant execute on function public.team_public_results(uuid) to authenticated;
