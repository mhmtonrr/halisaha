-- İnceleme 7.4 ve 7.2:
-- 1) match_pending_rivals bekleyen rakibin logosunu/rengini ve teklif edilen tarihi de döndürür
--    (teklifi okuyamayan yabancı otomatik logo ve tarihsiz kart görüyordu). Dönüş tipi değiştiği için düşürülüp yeniden kurulur.
-- 2) apply_match: rakip takımın üyesi karşı tarafın ilanına başvuramaz.

drop function if exists public.match_pending_rivals(uuid[]);
create function public.match_pending_rivals(p_ids uuid[])
returns table (match_id uuid, group_id uuid, name text, color text, logo text, proposed_at timestamptz, proposed_tbd boolean)
language sql stable security definer set search_path = public as $$
  select c.from_match_id,
         (array_agg(g.id order by c.created_at, g.name))[1],
         (array_agg(g.name order by c.created_at, g.name))[1]
           || case when count(*) > 1 then ' +' || (count(*) - 1) else '' end,
         (array_agg(g.color order by c.created_at, g.name))[1],
         (array_agg(g.logo order by c.created_at, g.name))[1],
         (array_agg(c.proposed_at order by c.created_at, g.name))[1],
         (array_agg(c.proposed_tbd order by c.created_at, g.name))[1]
    from match_challenges c
    join groups g on g.id = c.to_group_id
   where c.from_match_id = any(p_ids) and c.status = 'pending' and public.can_view_match(c.from_match_id)
   group by c.from_match_id
$$;
revoke all on function public.match_pending_rivals(uuid[]) from public, anon;
grant execute on function public.match_pending_rivals(uuid[]) to authenticated;

create or replace function public.apply_match(p_match uuid, p_listing uuid default null, p_code text default null,
                                              p_position text default null, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_m matches;
  v_e match_entries;
  v_source text;
begin
  if v_me is null then raise exception 'Giriş yapmalısınız'; end if;
  if p_position is not null and p_position not in ('GK', 'DEF', 'MID', 'FWD') then raise exception 'Geçersiz mevki'; end if;
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null then raise exception 'Maç bulunamadı'; end if;
  if v_m.status::text not in ('gathering', 'planned') or public.match_time_passed(v_m) then
    raise exception 'Bu maça artık başvurulamaz';
  end if;
  if public.match_blocked(p_match) then raise exception 'Bu maça erişimin yok'; end if;
  if p_listing is not null and exists (select 1 from match_listings where id = p_listing and match_id = p_match and status = 'active')
     and public.can_view_listing(p_listing) then
    v_source := 'listing';
  elsif p_code is not null and exists (select 1 from match_codes where match_id = p_match and code = public.norm_invite(p_code)) then
    v_source := 'link';
  else
    raise exception 'Bu maça başvurmak için geçerli bir ilan veya bağlantı gerekir';
  end if;
  if public.dm_blocked(v_me, v_m.created_by) then raise exception 'Bu maça başvuramazsın'; end if;
  -- Rakip takımın oyuncusu (bekleyen teklif veya bağlı maç) karşı tarafın ilanına başvuramaz (inceleme 7.2)
  if exists (select 1 from group_players gp
              where gp.user_id = v_me and gp.left_at is null and not gp.is_loan
                and (gp.group_id = v_m.opponent_group_id
                     or gp.group_id in (select to_group_id from match_challenges where from_match_id = p_match and status = 'pending'))) then
    raise exception 'Rakip takımın oyuncusu bu maça başvuramaz';
  end if;
  select * into v_e from match_entries where match_id = p_match and user_id = v_me;
  if v_e.status in ('in', 'reserve') then raise exception 'Zaten bu maçtasın'; end if;
  if v_e.status = 'invited' then raise exception 'Bu maça davetlisin; "Geliyorum" demen yeterli'; end if;
  if v_e.status = 'pending' then raise exception 'Başvurun zaten onay bekliyor'; end if;
  if v_e.status = 'rejected' then raise exception 'Bu maça başvurun reddedildi'; end if;
  if (select count(*) from match_entries where user_id = v_me and status = 'pending') >= 5 then
    raise exception 'Aynı anda en fazla 5 bekleyen başvurun olabilir';
  end if;
  if v_e.id is null then
    insert into match_entries (match_id, user_id, status, source, listing_id, position, note)
    values (p_match, v_me, 'pending', v_source, case when v_source = 'listing' then p_listing end,
            p_position, nullif(left(btrim(p_note), 200), ''));
  else
    update match_entries
       set status = 'pending', source = v_source, listing_id = case when v_source = 'listing' then p_listing end,
           position = p_position, note = nullif(left(btrim(p_note), 200), ''), queued_at = null, updated_at = now()
     where id = v_e.id;
  end if;
  return 'pending';
end;
$$;
