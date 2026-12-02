-- Sohbet silme (WhatsApp mantığı): kişi kendi listesinden bir sohbeti siler; geçmiş sadece onun için temizlenir.
--  * cleared_id: bu id'ye kadar olan mesajlar o kişiye gösterilmez. cleared_at: silme anı (listede gizleme için).
--  * Yeni mesaj gelince sohbet listeye geri döner, sadece yeni mesajlarla. Karşı taraf/diğer üyeler etkilenmez.
--  * Sadece ekleme: eski kod yeni sütunları okumaz, bozulmaz.

alter table public.chat_reads add column cleared_id bigint not null default 0;
alter table public.chat_reads add column cleared_at timestamptz;
alter table public.dm_reads add column cleared_id bigint not null default 0;
alter table public.dm_reads add column cleared_at timestamptz;

-- Takım/grup sohbetini benim için sil (ayrıca okundu sayılır)
create function public.clear_group_chat(p_group_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := public.my_player_id(p_group_id);
  v_last bigint;
begin
  if v_me is null then raise exception 'Bu sohbetin üyesi değilsin'; end if;
  select coalesce(max(id), 0) into v_last from group_messages where group_id = p_group_id;
  insert into chat_reads (player_id, last_read_id, cleared_id, cleared_at) values (v_me, v_last, v_last, now())
  on conflict (player_id) do update
    set last_read_id = greatest(chat_reads.last_read_id, excluded.last_read_id),
        cleared_id = excluded.cleared_id, cleared_at = now(), updated_at = now();
end;
$$;

-- Birebir sohbeti (gelen istek dahil) benim için sil
create function public.clear_dm(p_thread_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_last bigint;
begin
  if not public.dm_participant(p_thread_id) then raise exception 'Bu sohbete erişimin yok'; end if;
  select coalesce(max(id), 0) into v_last from dm_messages where thread_id = p_thread_id;
  insert into dm_reads (thread_id, user_id, last_read_id, cleared_id, cleared_at) values (p_thread_id, auth.uid(), v_last, v_last, now())
  on conflict (thread_id, user_id) do update
    set last_read_id = greatest(dm_reads.last_read_id, excluded.last_read_id),
        cleared_id = excluded.cleared_id, cleared_at = now(), updated_at = now();
end;
$$;

revoke all on function public.clear_group_chat(uuid), public.clear_dm(uuid) from public, anon;
grant execute on function public.clear_group_chat(uuid), public.clear_dm(uuid) to authenticated;
