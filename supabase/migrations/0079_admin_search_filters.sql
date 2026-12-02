-- Admin kullanıcı araması: rating/maç sayısı, filtre (askıda / 30+ gündür girmeyen) ve sıralama (yeni / son giriş / rating).
-- Aramadaki % ve _ artık joker değil, düz karakter. Dönüş türü değiştiği için fonksiyon yeniden oluşturulur;
-- eski çağrı (p_q, p_limit) yeni varsayılanlarla aynı sonucu verir.
drop function public.admin_search_users(text, int);

create function public.admin_search_users(
  p_q text,
  p_limit int default 50,
  p_filter text default 'all',
  p_sort text default 'new'
)
returns table (
  id uuid,
  display_name text,
  card_name text,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  banned_until timestamptz,
  overall smallint,
  matches_played integer
) language sql stable security definer set search_path = public as $$
  with q as (
    select '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           coalesce(trim(p_q), '') = '' as empty
  )
  select p.id, p.display_name, p.card_name, u.email::text, p.created_at, u.last_sign_in_at, u.banned_until,
         r.overall, r.matches_played
    from profiles p
    join auth.users u on u.id = p.id
    left join user_ratings r on r.user_id = p.id
    cross join q
   where (q.empty or p.display_name ilike q.pat or p.card_name ilike q.pat or u.email ilike q.pat)
     and case p_filter
           when 'askida' then u.banned_until > now()
           when 'pasif' then coalesce(u.last_sign_in_at, p.created_at) < now() - interval '30 days'
           else true
         end
   order by
     case when p_sort = 'giris' then u.last_sign_in_at end desc nulls last,
     case when p_sort = 'rating' then r.overall end desc nulls last,
     p.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.admin_search_users(text, int, text, text) from public, anon, authenticated;
grant execute on function public.admin_search_users(text, int, text, text) to service_role;
