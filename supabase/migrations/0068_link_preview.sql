-- Paylaşım önizlemesi (inceleme 3.5): WhatsApp/Telegram botları oturumsuz gelir.
-- Davet kodunu bilen (bağlantıyı alan) herkes zaten girip görebileceği için yalnızca kart başlığına yetecek
-- en az bilgi döner: takım/grup adı ve türü; maçta ek olarak zaman ve saha. Kadro, not, ücret, üyeler dönmez.
create function public.link_preview(p_kind text, p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_m matches;
  v_g groups;
begin
  if p_kind = 'group' then
    select * into v_g from groups where upper(invite_code) = public.norm_invite(p_code);
    if v_g.id is null then return null; end if;
    return jsonb_build_object('name', v_g.name, 'kind', v_g.kind);
  elsif p_kind = 'match' then
    select m.* into v_m from match_codes c join matches m on m.id = c.match_id where c.code = public.norm_invite(p_code);
    -- Kapanmış/oynanmış maçın ayrıntısı önizlemede gösterilmez
    if v_m.id is null or v_m.status::text not in ('gathering', 'planned') then return null; end if;
    select * into v_g from groups where id = v_m.group_id;
    return jsonb_build_object('name', v_g.name, 'kind', v_g.kind, 'played_at', v_m.played_at, 'time_tbd', v_m.time_tbd,
                              'venue', v_m.venue, 'team_size', v_m.team_size);
  end if;
  return null;
end;
$$;
revoke all on function public.link_preview(text, text) from public;
grant execute on function public.link_preview(text, text) to anon, authenticated;
