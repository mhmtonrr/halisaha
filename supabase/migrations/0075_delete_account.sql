-- Hesap silme (kullanıcı kendi hesabını siler).
-- 1) Kullanıcıya bağlı ama silme kuralı olmayan yabancı anahtarlar silmeyi engelliyordu: boşalır (set null).
-- 2) delete_my_account(): kaptanlığı otomatik devreder, tek başına kalınan grubu/takımı kaldırır,
--    üyelikleri ayrılmış sayar, maç geçmişindeki adı "Silinmiş oyuncu" yapar ve auth hesabını siler.
--    Profil ve kişisel veriler (mesaj, bildirim, rating, arkadaşlık…) auth → profiles basamaklı silmeyle gider;
--    group_players.user_id boşalır (geçmiş maçlarda anonim misafir olarak kalır).

alter table public.groups alter column created_by drop not null;
alter table public.groups drop constraint groups_created_by_fkey,
  add constraint groups_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.matches alter column created_by drop not null;
alter table public.matches drop constraint matches_created_by_fkey,
  add constraint matches_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null;

alter table public.match_challenges alter column created_by drop not null;
alter table public.match_challenges drop constraint match_challenges_created_by_fkey,
  add constraint match_challenges_created_by_fkey foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.match_challenges drop constraint match_challenges_responded_by_fkey,
  add constraint match_challenges_responded_by_fkey foreign key (responded_by) references public.profiles (id) on delete set null;

alter table public.match_proposals drop constraint match_proposals_decided_by_fkey,
  add constraint match_proposals_decided_by_fkey foreign key (decided_by) references public.profiles (id) on delete set null;

-- Dönüş: kaptanlığı devralan oyuncu satırları (uygulama onlara "rolün değişti" bildirimi yollar)
create or replace function public.delete_my_account()
returns uuid[] language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_gp group_players;
  v_heir uuid;
  v_heirs uuid[] := '{}';
  v_kind text;
begin
  if v_uid is null then raise exception 'Giriş yapmalısınız'; end if;

  -- Sonucu girilmiş ve oylaması süren maçın oylarını/ratingini eksik bırakma (ayrılma kuralıyla aynı)
  if exists (
    select 1 from match_players mp
      join group_players gp on gp.id = mp.player_id
      join matches m on m.id = mp.match_id
     where gp.user_id = v_uid and m.status in ('voting', 'played')
  ) then
    raise exception 'Oylaması süren bir maçın var; oylama bitince hesabını silebilirsin';
  end if;

  for v_gp in
    select * from group_players where user_id = v_uid and left_at is null and not is_loan and role = 'captain'
  loop
    -- Kaptanlık en yetkili, en eski aktif üyeye geçer
    select gp.id into v_heir from group_players gp
     where gp.group_id = v_gp.group_id and gp.user_id is not null and gp.user_id <> v_uid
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
      end if;
    end if;
  end loop;

  -- Kalan üyelikler ayrılmış sayılır (gelecek kadrolardan ve açık yanıtlardan çıkar)
  for v_gp in select * from group_players where user_id = v_uid and left_at is null loop
    perform public.deactivate_member(v_gp.id);
  end loop;

  -- Geçmişte kalan satırlar anonim olur
  update group_players
     set display_name = 'Silinmiş oyuncu', card_name = null, photo_url = null, role = 'member'
   where user_id = v_uid;

  delete from auth.users where id = v_uid;
  return v_heirs;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
