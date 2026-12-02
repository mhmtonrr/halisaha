-- Admin paneli 3a (Takım/Grup).
-- 1) groups.admin_hidden: uygulama admini takımı/grubu Keşfet'ten gizler; gizliyken discoverable hep false
--    (tetikleyici), kaptan/yetkililer açamaz ve bayrağı değiştiremez (yalnızca service role).
-- 2) Kurallar tek yerde (0078'deki gibi): hedef alan, yalnızca service role'ün çağırdığı çekirdek fonksiyonlar
--    apply_member_role / drop_group_member / close_group; kullanıcı RPC'leri (set_member_role, remove_member,
--    disband_team) yetki kontrolünden sonra onları çağırır. Kullanıcı tarafı davranışı değişmez.
-- 3) admin_search_groups: ad araması (% ve _ düz karakter), filtre, üye/maç sayısı ve kaptan adı.

-- ---------------------------------------------------------------------------
-- 1) Keşfet'ten admin gizlemesi
-- ---------------------------------------------------------------------------
alter table public.groups add column if not exists admin_hidden boolean not null default false;
grant select (admin_hidden) on public.groups to authenticated;

-- Grup tablosunu RLS'le güncelleyen kaptan bayrağı değiştiremez; gizliyken Keşfet açılamaz
create or replace function public.groups_admin_hidden_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.admin_hidden is distinct from old.admin_hidden and current_user in ('authenticated', 'anon') then
    new.admin_hidden := old.admin_hidden;
  end if;
  if new.admin_hidden then
    new.discoverable := false;
  end if;
  return new;
end;
$$;

drop trigger if exists groups_admin_hidden_guard on public.groups;
create trigger groups_admin_hidden_guard
  before update on public.groups
  for each row execute function public.groups_admin_hidden_guard();

create or replace function public.set_group_discovery(p_group uuid, p_discoverable boolean, p_requests_open boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_group_admin(p_group) then raise exception 'Bu ayarı sadece kaptan veya yetkili değiştirir'; end if;
  if p_discoverable and (select admin_hidden from groups where id = p_group) then
    raise exception 'Keşfet''ten uygulama yönetimi tarafından gizlendi; bu ayar açılamaz';
  end if;
  update groups
     set discoverable = coalesce(p_discoverable, discoverable),
         join_requests_open = coalesce(p_requests_open, join_requests_open)
   where id = p_group;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2a) Rol değiştirme çekirdeği (kaptan devri dahil)
-- ---------------------------------------------------------------------------
create or replace function public.apply_member_role(p_player_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t group_players;
begin
  select * into v_t from group_players where id = p_player_id for update;
  if not found then raise exception 'Oyuncu bulunamadı'; end if;
  if p_role is null or p_role not in ('captain', 'admin', 'organizer', 'member') then raise exception 'Geçersiz rol'; end if;
  if v_t.user_id is null then raise exception 'Misafirlere yetki verilemez'; end if;
  if v_t.left_at is not null then raise exception 'Ayrılmış oyuncuya yetki verilemez'; end if;
  if v_t.role = p_role then return; end if;
  if v_t.role = 'captain' then
    raise exception 'Kaptanın/kurucunun rolü değiştirilemez; önce başka birini kaptan yap';
  end if;
  if p_role = 'captain' then
    -- Devir: eski kaptan/kurucu yetkili olur
    update group_players set role = 'admin'
     where group_id = v_t.group_id and role = 'captain' and id <> p_player_id;
  end if;
  update group_players set role = p_role where id = p_player_id;
end;
$$;
revoke all on function public.apply_member_role(uuid, text) from public, anon, authenticated;
grant execute on function public.apply_member_role(uuid, text) to service_role;

create or replace function public.set_member_role(p_player_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_target group_players;
begin
  select * into v_target from group_players where id = p_player_id;
  if v_target is null then raise exception 'Oyuncu bulunamadı'; end if;
  if v_target.id = public.my_player_id(v_target.group_id) then
    raise exception 'Kendi rolünüzü değiştiremezsiniz';
  end if;
  if not public.is_group_captain(v_target.group_id) then
    raise exception 'Yetkileri sadece kaptan/kurucu değiştirebilir';
  end if;
  perform public.apply_member_role(p_player_id, p_role);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2b) Üye çıkarma çekirdeği: hesaplı üye ayrılmış sayılır (geçmişi kalır), misafir silinir
-- ---------------------------------------------------------------------------
create or replace function public.drop_group_member(p_player_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t group_players;
begin
  select * into v_t from group_players where id = p_player_id;
  if not found then raise exception 'Oyuncu bulunamadı'; end if;
  if v_t.role = 'captain' then raise exception 'Kaptan çıkarılamaz'; end if;
  if v_t.user_id is null then
    if public.player_has_scored_match(v_t.id) then
      raise exception 'Oynanmış maçı olan misafir silinemez';
    end if;
    delete from group_players where id = v_t.id;
  elsif v_t.left_at is null then
    perform public.deactivate_member(v_t.id);
  end if;
end;
$$;
revoke all on function public.drop_group_member(uuid) from public, anon, authenticated;
grant execute on function public.drop_group_member(uuid) to service_role;

create or replace function public.remove_member(p_player_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t group_players;
begin
  select * into v_t from group_players where id = p_player_id;
  if not found then raise exception 'Oyuncu bulunamadı'; end if;
  if not public.is_group_admin(v_t.group_id) then raise exception 'Bu işlem için yetkili olmalısınız'; end if;
  if v_t.user_id = auth.uid() then raise exception 'Kendini çıkaramazsın; "Ayrıl" düğmesini kullan'; end if;
  if v_t.role = 'admin' and not (public.is_group_captain(v_t.group_id) or public.group_kind(v_t.group_id) = 'community') then
    raise exception 'Yetkilileri sadece kaptan çıkarabilir';
  end if;
  perform public.drop_group_member(p_player_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2c) Kaldırma çekirdeği: açık maç varsa olmaz; maçı olan takım arşivlenir (rakiplerin geçmişi bozulmasın),
--     maçsız takım ve grup silinir (grup silmede kazanılmış kartlar değişmez, delete_group gibi)
-- ---------------------------------------------------------------------------
create or replace function public.close_group(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_kind text := public.group_kind(p_group);
begin
  if v_kind is null then raise exception 'Takım/grup bulunamadı'; end if;
  if exists (select 1 from matches where group_id = p_group and status in ('gathering', 'planned', 'played', 'voting')) then
    raise exception 'Toplanan, planlı veya oylaması süren maç var; önce o bitmeli ya da iptal edilmeli';
  end if;
  if v_kind = 'team' and exists (select 1 from matches where group_id = p_group) then
    update groups set archived_at = coalesce(archived_at, now()) where id = p_group;
    update match_challenges set status = 'cancelled'
     where (from_group_id = p_group or to_group_id = p_group) and status = 'pending';
    update group_invites set status = 'cancelled' where group_id = p_group and status = 'pending';
    return 'archived';
  end if;
  delete from groups where id = p_group;
  return 'deleted';
end;
$$;
revoke all on function public.close_group(uuid) from public, anon, authenticated;
grant execute on function public.close_group(uuid) to service_role;

create or replace function public.disband_team(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if public.group_kind(p_group) is distinct from 'team' then raise exception 'Sadece takım dağıtılır'; end if;
  if not public.is_group_captain(p_group) then raise exception 'Takımı sadece kaptan dağıtır'; end if;
  return public.close_group(p_group);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Admin takım/grup araması
-- ---------------------------------------------------------------------------
create or replace function public.admin_search_groups(p_q text, p_filter text default 'all', p_limit int default 50)
returns table (
  id uuid,
  name text,
  kind text,
  city text,
  district text,
  created_at timestamptz,
  archived_at timestamptz,
  discoverable boolean,
  admin_hidden boolean,
  members bigint,
  matches bigint,
  captain text
) language sql stable security definer set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           coalesce(trim(p_q), '') = '' as empty
  )
  select g.id, g.name, g.kind, g.city, g.district, g.created_at, g.archived_at, g.discoverable, g.admin_hidden,
         (select count(*) from group_players gp
           where gp.group_id = g.id and gp.user_id is not null and gp.left_at is null and not gp.is_loan),
         (select count(*) from matches m where m.group_id = g.id and m.status = 'closed'),
         (select gp.display_name from group_players gp
           where gp.group_id = g.id and gp.role = 'captain' and gp.left_at is null limit 1)
    from groups g
    cross join q
   where (q.empty or g.name ilike q.pat)
     and case p_filter
           when 'takim' then g.kind = 'team' and g.archived_at is null
           when 'grup' then g.kind = 'community' and g.archived_at is null
           when 'arsiv' then g.archived_at is not null
           when 'gizli' then g.admin_hidden
           else true
         end
   order by g.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.admin_search_groups(text, text, int) from public, anon, authenticated;
grant execute on function public.admin_search_groups(text, text, int) to service_role;
