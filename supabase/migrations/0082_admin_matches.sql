-- Admin paneli 3b (Maçlar). Yalnızca service role'ün çağırdığı fonksiyonlar (admin paneli requireAdmin'den sonra):
-- 1) cancel_match_core: iptal kuralları tek yerde; cancel_match yetki kontrolünden sonra onu çağırır (davranış aynı).
-- 2) admin_set_match_score: oylamadaki/kapanmış maçta skor düzeltme; bağlı maçta iki taraf aynalanır. Bağlı maç skor
--    bekliyorsa (planlı/skor girildi, uyuşmuyor) iki tarafın skorunu yazıp oylamayı açar (settle_linked_match gibi).
-- 3) admin_reset_match: sonucu sıfırla ("baştan oynat"): skor, oylar ve sonuçlar silinir, maç (bağlı maçta iki maç)
--    planlıya döner. Yetenek oyları ve gelmeyen kayıtları kalır. Kapanmış maçta rating'leri uygulama yeniden hesaplar.
--    matches.results_reopened_at: sıfırlanan eski maç cron_no_result ile hemen "sonuçsuz"a düşmesin (2 gün yeniden sayılır).
-- 4) admin_search_matches: durum filtresi, takım/grup veya rakip adıyla arama.

alter table public.matches add column if not exists results_reopened_at timestamptz;

-- ---------------------------------------------------------------------------
-- 1) İptal çekirdeği (0062'deki kurallar)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_match_core(p_match uuid, p_reason text, p_by uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_m matches;
  v_challenge uuid;
begin
  select challenge_id into v_challenge from matches where id = p_match;
  if v_challenge is not null then
    perform 1 from match_challenges where id = v_challenge for update;
  end if;
  select * into v_m from matches where id = p_match for update;
  if v_m.id is null then raise exception 'Maç bulunamadı'; end if;
  if v_m.status::text not in ('gathering', 'planned') then raise exception 'Bu maç artık iptal edilemez'; end if;

  -- Bu maçtan gidip yanıt bekleyen teklifler geri çekilir
  update match_challenges set status = 'cancelled', responded_at = now(), awaiting_group_id = null
   where from_match_id = p_match and status = 'pending';

  if v_m.challenge_id is not null and v_m.status::text = 'gathering' then
    -- Yalnızca kendi maçımız iptal olur; rakibin maçı rakipsiz toplanmaya döner
    update matches
       set status = 'cancelled', cancelled_at = now(), cancelled_by = p_by, cancel_reason = nullif(left(btrim(p_reason), 200), ''),
           challenge_id = null, confirmed_at = null
     where id = p_match;
    perform public.unlink_rival(v_m.challenge_id);
    return;
  end if;

  update matches
     set status = 'cancelled', cancelled_at = now(), cancelled_by = p_by, cancel_reason = nullif(left(btrim(p_reason), 200), '')
   where (id = p_match or (v_m.challenge_id is not null and challenge_id = v_m.challenge_id))
     and status::text in ('gathering', 'planned');
  if v_m.challenge_id is not null then
    update match_challenges set status = 'cancelled' where id = v_m.challenge_id;
  end if;
end;
$$;
revoke all on function public.cancel_match_core(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.cancel_match_core(uuid, text, uuid) to service_role;

create or replace function public.cancel_match(p_match uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from matches where id = p_match) then raise exception 'Maç bulunamadı'; end if;
  if not public.can_manage_match(p_match) then raise exception 'Maçı sadece kuran kişi veya yetkililer iptal eder'; end if;
  perform public.cancel_match_core(p_match, p_reason, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- 2) Skor düzeltme. Dönüş: 'voting' / 'closed' (yalnızca skor değişti; kapanmışta rating yeniden hesaplanmalı)
--    veya 'opened' (bağlı maçın oylaması açıldı)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_match_score(p_match uuid, p_a integer, p_b integer)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_m matches;
  v_o matches;
begin
  if p_a is null or p_b is null or p_a not between 0 and 99 or p_b not between 0 and 99 then
    raise exception 'Geçersiz skor';
  end if;
  -- Kapanışlarla (close_match) sırayla
  perform pg_advisory_xact_lock(hashtext('rating'));
  select * into v_m from matches where id = p_match for update;
  if not found then raise exception 'Maç bulunamadı'; end if;

  if v_m.challenge_id is null then
    if v_m.status::text not in ('voting', 'closed') then
      raise exception 'Skor yalnızca oylamadaki veya kapanmış maçta düzeltilir';
    end if;
    update matches set score_a = p_a, score_b = p_b where id = p_match;
    return v_m.status::text;
  end if;

  select * into v_o from matches where challenge_id = v_m.challenge_id and id <> v_m.id for update;
  if v_o.id is null then raise exception 'Rakibin maçı bulunamadı'; end if;

  if v_m.status::text in ('voting', 'closed') or v_o.status::text in ('voting', 'closed') then
    if v_m.status is distinct from v_o.status then
      raise exception 'İki takımın maçı farklı durumda; skor düzeltilemez';
    end if;
    update matches set score_a = p_a, score_b = p_b where id = v_m.id;
    update matches set score_a = p_b, score_b = p_a where id = v_o.id;
    return v_m.status::text;
  end if;

  if v_m.status::text not in ('planned', 'played') or v_o.status::text not in ('planned', 'played') then
    raise exception 'Bu maçın skoru girilemez';
  end if;
  if v_m.played_at > now() then raise exception 'Maç saati gelmeden skor girilemez'; end if;
  update matches set score_a = p_a, score_b = p_b, status = 'voting', voting_deadline = now() + interval '24 hours'
   where id = v_m.id;
  update matches set score_a = p_b, score_b = p_a, status = 'voting', voting_deadline = now() + interval '24 hours'
   where id = v_o.id;
  return 'opened';
end;
$$;
revoke all on function public.admin_set_match_score(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_set_match_score(uuid, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 3) Sonucu sıfırla. Dönüş: sıfırlananlardan biri kapanmış mıydı (rating yeniden hesaplanmalı)
-- ---------------------------------------------------------------------------
create or replace function public.admin_reset_match(p_match uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_m matches;
  v_ids uuid[];
  v_closed boolean;
begin
  perform pg_advisory_xact_lock(hashtext('rating'));
  select * into v_m from matches where id = p_match;
  if not found then raise exception 'Maç bulunamadı'; end if;
  select array_agg(id order by id) into v_ids from matches
   where id = p_match or (v_m.challenge_id is not null and challenge_id = v_m.challenge_id);
  perform 1 from matches where id = any(v_ids) order by id for update;

  if exists (select 1 from matches where id = any(v_ids) and status::text not in ('planned', 'played', 'voting', 'closed', 'no_result')) then
    raise exception 'Toplanan veya iptal edilmiş maç sıfırlanamaz';
  end if;
  if not exists (select 1 from matches where id = any(v_ids) and status::text in ('played', 'voting', 'closed', 'no_result')) then
    raise exception 'Maçın sıfırlanacak sonucu yok';
  end if;
  v_closed := exists (select 1 from matches where id = any(v_ids) and status = 'closed');

  delete from votes where match_id = any(v_ids);
  delete from mvp_votes where match_id = any(v_ids);
  delete from match_results where match_id = any(v_ids);
  update matches
     set status = 'planned', score_a = null, score_b = null, voting_deadline = null, closed_at = null,
         results_reopened_at = now()
   where id = any(v_ids);
  return v_closed;
end;
$$;
revoke all on function public.admin_reset_match(uuid) from public, anon, authenticated;
grant execute on function public.admin_reset_match(uuid) to service_role;

-- Sıfırlanan maça skor için yeniden 2 gün
create or replace function public.cron_no_result()
returns table (match_id uuid, group_id uuid)
language sql security definer set search_path = public as $$
  update matches m set status = 'no_result'
   where m.status in ('planned', 'played')
     and greatest(m.played_at, coalesce(m.results_reopened_at, m.played_at)) < now() - interval '2 days'
  returning m.id, m.group_id
$$;

-- ---------------------------------------------------------------------------
-- 4) Admin maç araması (yeniden eskiye, maç tarihine göre)
-- ---------------------------------------------------------------------------
create or replace function public.admin_search_matches(p_q text, p_status text default 'all', p_limit int default 50)
returns table (
  id uuid,
  group_id uuid,
  group_name text,
  group_kind text,
  kind text,
  status text,
  played_at timestamptz,
  time_tbd boolean,
  score_a smallint,
  score_b smallint,
  opponent_name text,
  linked boolean,
  roster_count smallint
) language sql stable security definer set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           coalesce(trim(p_q), '') = '' as empty
  )
  select m.id, m.group_id, g.name, g.kind, m.kind, m.status::text, m.played_at, m.time_tbd, m.score_a, m.score_b,
         m.opponent_name, m.challenge_id is not null, m.roster_count
    from matches m
    join groups g on g.id = m.group_id
    cross join q
   where (q.empty or g.name ilike q.pat or m.opponent_name ilike q.pat)
     and (coalesce(p_status, 'all') = 'all' or m.status::text = p_status)
   order by m.played_at desc nulls last, m.id
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.admin_search_matches(text, text, int) from public, anon, authenticated;
grant execute on function public.admin_search_matches(text, text, int) to service_role;
