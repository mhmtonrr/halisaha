-- Ödünç oyuncu kaptan/kurucu yapılamaz (kullanıcı ve admin paneli için tek kural: apply_member_role, 0080).
-- Ödünç oyuncu takımın asıl kadrosunda değil; kaptanlık asıl üyede kalmalı. Diğer roller önceki gibi verilebilir.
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
  if p_role = 'captain' and v_t.is_loan then
    raise exception 'Ödünç oyuncu kaptan yapılamaz';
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
