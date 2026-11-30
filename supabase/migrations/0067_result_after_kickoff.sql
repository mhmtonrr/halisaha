-- Skor maç başlamadan girilemesin (inceleme 1.1): kesin maç (planned) oylamaya/skor onayına ancak maç saati
-- gelince geçer; saat belli değilse maç günü (Türkiye saati). Arayüz ve submitResult aynı kuralı uygular
-- (matchStarted, src/lib/match-rules.ts); bu tetikleyici API'den doğrudan güncellemeyi kapatır.
-- 0061 gibi bilerek "security definer" DEĞİL ve yalnızca 'authenticated' için: servis anahtarı, zamanlanmış
-- işler ve güvenli fonksiyonlar (current_user = sahibi) etkilenmez.
create function public.guard_result_after_kickoff()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated'
     -- (IF koşulunda "case ... then" kullanılamaz: PL/pgSQL koşulu ilk then'de keser)
     and ((new.time_tbd and (new.played_at at time zone 'Europe/Istanbul')::date > (now() at time zone 'Europe/Istanbul')::date)
          or (not new.time_tbd and new.played_at > now())) then
    raise exception 'Sonuç maç saatinden sonra girilir';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_result_after_kickoff() from public, anon, authenticated;

create trigger guard_result_after_kickoff before update on public.matches
  for each row when (old.status = 'planned' and new.status in ('voting', 'played'))
  execute function public.guard_result_after_kickoff();
