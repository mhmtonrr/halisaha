-- Admin paneli 2. parça (Kullanıcılar).
-- 1) Hesap silme kuralları tek yerde: delete_user_account(p_uid) (yalnızca service role; admin paneli kullanır),
--    delete_my_account() onu auth.uid() ile çağırır. Kurallar 0076 ile aynı (kaptan devri, tek kişilik grubu
--    silme/arşivleme, oylaması süren maç engeli).
-- 2) admin_search_users(q): ad/kart adı/e-postayla arama; e-posta, son giriş ve askı bitişi auth.users'tan.

create or replace function public.delete_user_account(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_gp group_players;
  v_heir uuid;
  v_heirs uuid[] := '{}';
  v_deleted uuid[] := '{}';
  v_kind text;
begin
  if p_uid is null then raise exception 'Kullanıcı bulunamadı'; end if;

  -- Sonucu girilmiş ve oylaması süren maçın oylarını/ratingini eksik bırakma (ayrılma kuralıyla aynı)
  if exists (
    select 1 from match_players mp
      join group_players gp on gp.id = mp.player_id
      join matches m on m.id = mp.match_id
     where gp.user_id = p_uid and m.status in ('voting', 'played')
  ) then
    raise exception 'Oylaması süren bir maçın var; oylama bitince hesabını silebilirsin';
  end if;

  for v_gp in
    select * from group_players where user_id = p_uid and left_at is null and not is_loan and role = 'captain'
  loop
    -- Kaptanlık en yetkili, en eski aktif üyeye geçer
    select gp.id into v_heir from group_players gp
     where gp.group_id = v_gp.group_id and gp.user_id is not null and gp.user_id <> p_uid
       and gp.left_at is null and not gp.is_loan
     order by case gp.role when 'admin' then 0 when 'organizer' then 1 else 2 end, gp.created_at
     limit 1;

    if v_heir is not null then
      update group_players set role = 'member' where id = v_gp.id;
      update group_players set role = 'captain' where id = v_heir;
      v_heirs := v_heirs || v_heir;
    elsif (select archived_at is null from groups where id = v_gp.group_id) then
      -- Tek başına kalınan grup/takım: grup tamamen silinir; takımın oynanmış maçı varsa rakiplerin
      -- geçmişi bozulmasın diye arşivlenir (disband_team gibi)
      if exists (
        select 1 from matches where group_id = v_gp.group_id
           and (status in ('voting', 'played') or (status = 'planned' and played_at < now()))
      ) then
        raise exception 'Tek başına olduğun bir grupta/takımda skor bekleyen veya oylaması süren maç var; önce o bitmeli';
      end if;
      v_kind := public.group_kind(v_gp.group_id);
      if v_kind = 'team' and exists (select 1 from matches where group_id = v_gp.group_id and status = 'closed') then
        delete from matches where group_id = v_gp.group_id and status in ('gathering', 'planned');
        update groups set archived_at = now() where id = v_gp.group_id;
        update match_challenges set status = 'cancelled'
         where (from_group_id = v_gp.group_id or to_group_id = v_gp.group_id) and status = 'pending';
        update group_invites set status = 'cancelled' where group_id = v_gp.group_id and status = 'pending';
      else
        delete from groups where id = v_gp.group_id;
        v_deleted := v_deleted || v_gp.group_id;
      end if;
    end if;
  end loop;

  -- Kalan üyelikler ayrılmış sayılır (gelecek kadrolardan ve açık yanıtlardan çıkar)
  for v_gp in select * from group_players where user_id = p_uid and left_at is null loop
    perform public.deactivate_member(v_gp.id);
  end loop;

  -- Geçmişte kalan satırlar anonim olur
  update group_players
     set display_name = 'Silinmiş oyuncu', card_name = null, photo_url = null, role = 'member'
   where user_id = p_uid;

  delete from auth.users where id = p_uid;
  return jsonb_build_object('heirs', to_jsonb(v_heirs), 'deleted', to_jsonb(v_deleted));
end;
$$;
revoke all on function public.delete_user_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_account(uuid) to service_role;

-- Dönüş: {heirs: kaptanlığı devralan oyuncu satırları ("rolün değişti" bildirimi), deleted: silinen gruplar (logoları depodan kalkar)}
create or replace function public.delete_my_account()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Giriş yapmalısınız'; end if;
  return public.delete_user_account(auth.uid());
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Admin kullanıcı araması (boş arama = en yeni kayıtlar). Yalnızca service role (panel requireAdmin'den sonra çağırır).
create or replace function public.admin_search_users(p_q text, p_limit int default 50)
returns table (
  id uuid,
  display_name text,
  card_name text,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  banned_until timestamptz
) language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.card_name, u.email::text, p.created_at, u.last_sign_in_at, u.banned_until
    from profiles p
    join auth.users u on u.id = p.id
   where coalesce(trim(p_q), '') = ''
      or p.display_name ilike '%' || trim(p_q) || '%'
      or p.card_name ilike '%' || trim(p_q) || '%'
      or u.email ilike '%' || trim(p_q) || '%'
   order by p.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.admin_search_users(text, int) from public, anon, authenticated;
grant execute on function public.admin_search_users(text, int) to service_role;
