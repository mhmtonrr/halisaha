-- Yetenek sırası: hesap kimliği de döner ve tek kişiye süzülebilir (profilde "Yeteneklerini değerlendir" düğmesi için).
-- Eski çağrı skill_queue(p_limit) aynen çalışır; yeni sütun sona eklendi.
drop function public.skill_queue(integer);

create function public.skill_queue(p_limit integer default 5, p_target_user uuid default null)
returns table (target_player uuid, display_name text, is_guest boolean, keeper boolean,
               matches integer, last_played timestamptz, target_user uuid)
language sql stable security definer set search_path = public as $$
  select s.target_player, s.display_name, s.target_user is null, s.keeper, s.matches, s.last_played, s.target_user
    from shared_players(auth.uid()) s
   where auth.uid() is not null
     and s.matches >= 2
     and (p_target_user is null or s.target_user = p_target_user)
     and not exists (
       select 1 from skill_ratings r
        where r.voter_id = auth.uid()
          and r.updated_at > now() - interval '30 days'
          and (r.target_user = s.target_user or r.target_player = s.target_player)
     )
   order by s.last_played desc, s.display_name
   limit least(greatest(coalesce(p_limit, 5), 1), 20)
$$;
revoke all on function public.skill_queue(integer, uuid) from public, anon;
grant execute on function public.skill_queue(integer, uuid) to authenticated;
