-- Yeni puanlama (docs/puanlama-tasarimi.md), 1. adım: yeni sütunlar, kilitli oy, tek işlemde kapanış ve donma kilitleri.
-- 0066 ile birlikte, yeni sunucu kodu yayınlanırken uygulanır.

-- ---------------------------------------------------------------------------
-- Kart durumu: raw = ham ondalıklı kart, overall = ekranda görünen, matches_played = karta sayılan maç.
-- Gün listeleri (Türkiye günü numarası): günlük sınır oynanma gününe, haftalık sınır kapanış gününe bakar.
-- confidence 0066'da silinir; o zamana kadar yazılmasa da olsun diye varsayılan alır.
-- ---------------------------------------------------------------------------
alter table public.user_ratings
  alter column raw type double precision,
  alter column confidence set default 0,
  add column played_days integer[] not null default '{}',
  add column closed_days integer[] not null default '{}';
alter table public.player_ratings
  alter column raw type double precision,
  alter column confidence set default 0,
  add column played_days integer[] not null default '{}',
  add column closed_days integer[] not null default '{}';

-- Maç karta işlemediyse nedeni (null: işledi)
alter table public.match_results
  add column skipped text check (skipped in ('roster', 'votes', 'day', 'week'));

-- Kapanış anı: kartlar kapanış sırasıyla işlenir
alter table public.matches add column closed_at timestamptz;
create index on public.matches (closed_at) where closed_at is not null;

-- ---------------------------------------------------------------------------
-- Oy pusulası: tüm puanlar ve MVP tek işlemde, bir kez. Gönderilen oy değişmez.
-- p_scores: {"<hedef group_players.id>": 1..10}
-- ---------------------------------------------------------------------------
create function public.submit_ballot(p_match uuid, p_scores jsonb, p_mvp uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid;
  v_given integer;
  v_possible integer;
  v_target uuid;
  r record;
begin
  if auth.uid() is null then raise exception 'Giriş yapmalısınız'; end if;
  v_me := public.my_player_id(public.match_group(p_match));
  if v_me is null then raise exception 'Bu maçta oy veremezsin'; end if;
  if jsonb_typeof(p_scores) is distinct from 'object' then raise exception 'Puanlar okunamadı'; end if;

  -- Kapanışla (close_match) sıraya girer; bağlı maçta iki maç birlikte
  perform 1 from matches
   where id = p_match or challenge_id = (select challenge_id from matches where id = p_match)
   order by id for share;
  -- Aynı oyuncunun aynı anda iki gönderimi
  perform pg_advisory_xact_lock(hashtext(p_match::text || v_me::text));
  if exists (select 1 from votes where match_id = p_match and voter_id = v_me) then
    raise exception 'Oyunu zaten gönderdin; oylar değiştirilemez';
  end if;

  select count(*) into v_given from jsonb_object_keys(p_scores);
  select count(distinct mp.player_id) into v_possible
    from match_players mp
    join matches m on m.id = mp.match_id
   where (m.id = p_match or m.challenge_id = (select challenge_id from matches where id = p_match))
     and mp.player_id <> v_me;
  if v_given = 0 or v_given < least(3, v_possible) then
    raise exception 'En az % oyuncuyu puanlamalısın', greatest(1, least(3, v_possible));
  end if;

  for r in select key, value from jsonb_each_text(p_scores) loop
    v_target := r.key::uuid;
    if v_target = v_me or not public.can_vote(p_match, v_me, v_target) then
      raise exception 'Oylama kapanmış veya bu oyuncuya oy veremezsin';
    end if;
    insert into votes (match_id, voter_id, target_id, score) values (p_match, v_me, v_target, r.value::smallint);
  end loop;

  if p_mvp is not null then
    if p_mvp = v_me or not public.can_vote(p_match, v_me, p_mvp) then
      raise exception 'Bu oyuncuya MVP oyu veremezsin';
    end if;
    insert into mvp_votes (match_id, voter_id, target_id) values (p_match, v_me, p_mvp);
  end if;
end;
$$;
revoke all on function public.submit_ballot(uuid, jsonb, uuid) from public, anon;
grant execute on function public.submit_ballot(uuid, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Kapanış: sunucu hesaplar, burada tek işlemde yazılır (yalnızca service role).
--  p_matches: kapanacak maç (bağlı maçta iki maç) · p_last_closed: hesap yapılırken görülen son kapanış
--  p_ballot_rows: hesapta kullanılan oy satırı sayısı · p_results: match_results satırları
--  p_cards: değişen kartlar; user_id (hesap) veya player_id (misafir) ve okunan maç sayısı (expected_matches, kartı yoksa null)
-- Dönüş: 'ok' kapandı · 'closed' zaten kapalı/oylamada değil · 'stale' veri değişti, yeniden hesapla
-- ---------------------------------------------------------------------------
create function public.close_match(
  p_matches uuid[], p_closed_at timestamptz, p_last_closed timestamptz, p_ballot_rows integer,
  p_results jsonb, p_cards jsonb
)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_last timestamptz;
  v_at timestamptz;
begin
  -- Kapanışlar ve kart aktarımı (claim_guest) sırayla
  perform pg_advisory_xact_lock(hashtext('rating'));
  perform 1 from matches where id = any(p_matches) order by id for update;
  if cardinality(p_matches) = 0
     or (select count(*) from matches where id = any(p_matches) and status = 'voting' and closed_at is null)
        <> cardinality(p_matches) then
    return 'closed';
  end if;
  -- Bağlı maçın oylamadaki eşi dışarıda kalamaz
  if exists (
    select 1 from matches m join matches o on o.challenge_id = m.challenge_id and o.id <> m.id
     where m.id = any(p_matches) and o.status = 'voting' and not (o.id = any(p_matches))
  ) then
    return 'stale';
  end if;
  select max(closed_at) into v_last from matches;
  if v_last is distinct from p_last_closed
     or (select count(*) from votes where match_id = any(p_matches)) <> p_ballot_rows then
    return 'stale';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_cards) as c(user_id uuid, player_id uuid, expected_matches integer)
      left join user_ratings u on u.user_id = c.user_id
      left join player_ratings p on p.player_id = c.player_id
     where coalesce(u.matches_played, p.matches_played) is distinct from c.expected_matches
        or (c.player_id is not null
            and not exists (select 1 from group_players g where g.id = c.player_id and g.user_id is null))
  ) then
    return 'stale';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_results) as r(match_id uuid) where not (r.match_id = any(p_matches))
  ) then
    raise exception 'Sonuç satırı kapanan maça ait değil';
  end if;

  insert into match_results (match_id, player_id, performance, match_score, votes_received, weight,
                             rating_before, rating_after, is_mvp, skipped)
  select r.match_id, r.player_id, r.performance, r.match_score, r.votes_received, r.weight,
         r.rating_before, r.rating_after, r.is_mvp, r.skipped
    from jsonb_to_recordset(p_results) as r(
      match_id uuid, player_id uuid, performance real, match_score real, votes_received smallint, weight real,
      rating_before smallint, rating_after smallint, is_mvp boolean, skipped text);

  insert into user_ratings (user_id, overall, raw, matches_played, played_days, closed_days, updated_at)
  select c.user_id, c.overall, c.raw, c.matches_played, c.played_days, c.closed_days, now()
    from jsonb_to_recordset(p_cards) as c(
      user_id uuid, overall smallint, raw double precision, matches_played integer,
      played_days integer[], closed_days integer[])
   where c.user_id is not null
  on conflict (user_id) do update
    set overall = excluded.overall, raw = excluded.raw, matches_played = excluded.matches_played,
        played_days = excluded.played_days, closed_days = excluded.closed_days, updated_at = excluded.updated_at;

  insert into player_ratings (player_id, overall, raw, matches_played, played_days, closed_days, updated_at)
  select c.player_id, c.overall, c.raw, c.matches_played, c.played_days, c.closed_days, now()
    from jsonb_to_recordset(p_cards) as c(
      player_id uuid, overall smallint, raw double precision, matches_played integer,
      played_days integer[], closed_days integer[])
   where c.player_id is not null
  on conflict (player_id) do update
    set overall = excluded.overall, raw = excluded.raw, matches_played = excluded.matches_played,
        played_days = excluded.played_days, closed_days = excluded.closed_days, updated_at = excluded.updated_at;

  -- Kapanış sırası sunucu saatleri kaysa da bozulmasın
  v_at := greatest(p_closed_at, v_last + interval '1 microsecond');
  update matches set status = 'closed', closed_at = v_at where id = any(p_matches);
  return 'ok';
end;
$$;
revoke all on function public.close_match(uuid[], timestamptz, timestamptz, integer, jsonb, jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.close_match(uuid[], timestamptz, timestamptz, integer, jsonb, jsonb) to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Donma kilitleri: yalnızca doğrudan API isteklerine (authenticated/anon). Tetikleyiciler bilerek "security definer"
-- DEĞİL: RPC, basamaklı silme ve service role'de current_user başka olur (0061 ile aynı yöntem).
-- ---------------------------------------------------------------------------
create function public.match_is_scored(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from matches where id = p_match and status in ('voting', 'closed'))
$$;

create function public.player_has_scored_match(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from match_players mp join matches m on m.id = mp.match_id
     where mp.player_id = p_player and m.status in ('voting', 'closed')
  )
$$;
revoke all on function public.match_is_scored(uuid) from public, anon;
revoke all on function public.player_has_scored_match(uuid) from public, anon;
grant execute on function public.match_is_scored(uuid) to authenticated;
grant execute on function public.player_has_scored_match(uuid) to authenticated;

create function public.guard_scored_match()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'DELETE' then
      if old.status in ('voting', 'closed') then
        raise exception 'Oylamaya açılmış veya kapanmış maç silinemez';
      end if;
    elsif tg_op = 'INSERT' then
      if new.status = 'closed' or new.closed_at is not null then
        raise exception 'Maç yalnızca oylama bitince kapanır';
      end if;
    else
      if new.closed_at is distinct from old.closed_at or (new.status = 'closed' and old.status <> 'closed') then
        raise exception 'Maç yalnızca oylama bitince kapanır';
      end if;
      if old.status in ('voting', 'closed')
         and (new.status, new.score_a, new.score_b, new.played_at, new.voting_deadline, new.kind, new.group_id,
              new.challenge_id, new.opponent_group_id)
             is distinct from
             (old.status, old.score_a, old.score_b, old.played_at, old.voting_deadline, old.kind, old.group_id,
              old.challenge_id, old.opponent_group_id) then
        raise exception 'Oylamaya açılmış maç değiştirilemez';
      end if;
    end if;
    -- Bağlı maç yalnızca iki takımın skoru eşleşince (settle_linked_match) oylamaya açılır; rakip bağlantısı da
    -- API'den kurulup koparılamaz (0061 yalnızca toplanan maçı koruyordu)
    if tg_op = 'INSERT' then
      if new.challenge_id is not null then
        raise exception 'Rakip bağlantısı yalnızca teklifle kurulur';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.challenge_id is distinct from old.challenge_id then
        raise exception 'Rakip bağlantısı yalnızca teklifle kurulur';
      end if;
      if old.challenge_id is not null and new.status = 'voting' and old.status <> 'voting' then
        raise exception 'Takımlar arası maçta oylama iki takımın skoru eşleşince açılır';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_scored_match() from public, anon, authenticated;
create trigger guard_scored_match before insert or update or delete on public.matches
  for each row execute function public.guard_scored_match();

create function public.guard_scored_roster()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if public.match_is_scored(new.match_id) then raise exception 'Oylamaya açılmış maçın kadrosu değişmez'; end if;
    elsif tg_op = 'DELETE' then
      if public.match_is_scored(old.match_id) then raise exception 'Oylamaya açılmış maçın kadrosu değişmez'; end if;
    elsif (new.match_id, new.player_id, new.team) is distinct from (old.match_id, old.player_id, old.team) then
      if public.match_is_scored(old.match_id) or public.match_is_scored(new.match_id) then
        raise exception 'Oylamaya açılmış maçın kadrosu değişmez';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_scored_roster() from public, anon, authenticated;
create trigger guard_scored_roster before insert or update or delete on public.match_players
  for each row execute function public.guard_scored_roster();

create function public.guard_scored_guest()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and old.user_id is null and public.player_has_scored_match(old.id) then
    raise exception 'Oynanmış maçı olan misafir silinemez';
  end if;
  return old;
end;
$$;
revoke all on function public.guard_scored_guest() from public, anon, authenticated;
create trigger guard_scored_guest before delete on public.group_players
  for each row execute function public.guard_scored_guest();

-- Arayüz misafiri bu fonksiyonla siler (tetikleyici RPC'yi kapsamaz): aynı kural burada da
create or replace function public.remove_member(p_player_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t group_players;
begin
  select * into v_t from group_players where id = p_player_id;
  if not found then raise exception 'Oyuncu bulunamadı'; end if;
  if not public.is_group_admin(v_t.group_id) then raise exception 'Bu işlem için yetkili olmalısınız'; end if;
  if v_t.user_id = auth.uid() then raise exception 'Kendini çıkaramazsın; "Ayrıl" düğmesini kullan'; end if;
  if v_t.role = 'captain' then raise exception 'Kaptan çıkarılamaz'; end if;
  if v_t.role = 'admin' and not (public.is_group_captain(v_t.group_id) or public.group_kind(v_t.group_id) = 'community') then
    raise exception 'Yetkilileri sadece kaptan çıkarabilir';
  end if;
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

-- ---------------------------------------------------------------------------
-- Misafir hesaba aktarılınca maçı çok olan kart kalır (eşitlikte hesabınki)
-- ---------------------------------------------------------------------------
create or replace function public.claim_guest(p_guest_id uuid, p_member_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_guest group_players;
  v_member group_players;
begin
  select * into v_guest from group_players where id = p_guest_id;
  select * into v_member from group_players where id = p_member_id;
  if v_guest is null or v_member is null or v_guest.group_id <> v_member.group_id then
    raise exception 'Oyuncular bulunamadı';
  end if;
  if not public.is_group_admin(v_guest.group_id) then
    raise exception 'Bu işlem için yönetici olmalısınız';
  end if;
  if v_guest.user_id is not null then
    raise exception 'Bu oyuncu misafir değil';
  end if;
  if exists (select 1 from match_players where player_id = p_member_id) then
    raise exception 'Üyenin zaten maç geçmişi var';
  end if;

  perform pg_advisory_xact_lock(hashtext('rating'));
  insert into user_ratings (user_id, overall, raw, matches_played, played_days, closed_days, updated_at)
  select v_member.user_id, p.overall, p.raw, p.matches_played, p.played_days, p.closed_days, now()
    from player_ratings p
   where p.player_id = p_guest_id and v_member.user_id is not null
     and p.matches_played > coalesce((select u.matches_played from user_ratings u where u.user_id = v_member.user_id), 0)
  on conflict (user_id) do update
    set overall = excluded.overall, raw = excluded.raw, matches_played = excluded.matches_played,
        played_days = excluded.played_days, closed_days = excluded.closed_days, updated_at = excluded.updated_at;
  delete from player_ratings where player_id = p_guest_id;

  delete from group_players where id = p_member_id;
  update group_players
     set user_id = v_member.user_id,
         display_name = v_member.display_name,
         role = v_member.role,
         position = coalesce(v_member.position, v_guest.position)
   where id = p_guest_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Oylaması süren veya skor bekleyen maç varken grup silinemez
-- ---------------------------------------------------------------------------
create or replace function public.delete_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_group_captain(p_group) then
    raise exception 'Grubu sadece kaptan (kurucu) silebilir';
  end if;
  if exists (
    select 1 from group_players
     where group_id = p_group and user_id is not null and not is_loan and left_at is null and user_id <> auth.uid()
  ) then
    raise exception 'Grupta başka üyeler var; önce kaptanlığı devredip ayrıl';
  end if;
  if exists (
    select 1 from matches
     where group_id = p_group
       and (status in ('voting', 'played') or (status = 'planned' and played_at < now()))
  ) then
    raise exception 'Oylaması süren veya skor bekleyen maç var; önce o bitmeli';
  end if;
  delete from groups where id = p_group;
end;
$$;
