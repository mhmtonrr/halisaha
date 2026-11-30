// Sahte verinin "canlı" kısmı: yaklaşan/toplanan/oylamadaki maçlar, ilanlar, teklifler, istekler, sohbet, bildirimler.
// Zamana bağlıdır (birkaç günde eskir); tazelemek için demo:kur yeniden çalıştırılır.
import { admin, must } from "./lib";
import { defaultFormation } from "@/lib/formations";
import { text, type Content, type NotificationType } from "@/lib/notify-rules";
import type { Group, Member, Person, Tools } from "./kur";

/** `me` için kişisel senaryo. `teams[0]` kaptanı, `teams[1]` üyesi olduğu takım; `community[0]` organizatörü, `[1]` üyesi olduğu grup.
 *  İkinci gerçek hesap için `shared` (ilk çağrının dönüşü) verilir: ortak ilanlar/öneriler tekrar açılmaz. */
export async function seedLive({ me, reals, teams, community, free, tools, shared }: { me: Person; reals: Person[]; teams: Group[]; community: Group[]; free: Person[]; tools: Tools; shared?: { offerMatch: string } }) {
  const { insert, pick, mkMatch, lineup, rosterRows, ballots, size } = tools;
  const [kartal, trakya, babaeski, corlu, serhat, moda] = teams;
  const [sali, pazar] = community;
  const formation = defaultFormation(size).id;

  /** Bugünden `days` gün sonra (eksi: önce), Türkiye saatiyle 21:00 */
  const day = (days: number) => {
    const d = new Date(Date.now() + days * 864e5);
    d.setUTCHours(18, 0, 0, 0);
    return d;
  };
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  /** Türkiye saatiyle `hour`:00 olan, en az `minAgo` saat önceki son an (oynanmış maçlar düzgün saatte görünsün) */
  const lastAt = (hour: number, minAgo: number) => {
    const d = new Date();
    d.setUTCHours(hour - 3, 0, 0, 0);
    while (d.getTime() > Date.now() - minAgo * 3600e3) d.setTime(d.getTime() - 864e5);
    return d;
  };
  /** Uygulamadaki gibi: skor maçtan ~2 sa sonra girilir, oylama 24 sa açık (en az 3 sa kalsın) */
  const voteEnds = (at: Date) => new Date(Math.max(at.getTime() + 26 * 3600e3, Date.now() + 3 * 3600e3));
  const realIds = reals.map((r) => r.id);
  const mine = (g: Group) => g.members.find((m) => m.id === me.id)!;
  // Diğer gerçek hesap bu senaryonun maçlarına girmez (kendi senaryosu var; aynı saatte iki maç olmasın)
  const others = (g: Group) => g.members.filter((m) => !realIds.includes(m.id));
  const solo = (g: Group): Group => ({ ...g, members: g.members.filter((m) => m.id === me.id || !realIds.includes(m.id)) });

  /** Henüz oynanmamış maç */
  const upcoming = (g: Group, at: Date, status: "gathering" | "planned", fields: Record<string, unknown> = {}) =>
    mkMatch(g, at, {
      status, kind: g === sali || g === pazar ? "internal" : "external", voting_deadline: null, created_at: hoursAgo(30),
      confirmed_at: status === "planned" ? hoursAgo(20) : null, capacity: g === sali || g === pazar ? size * 2 : size,
      open_to_members: true, ...fields,
    });
  const join = (matchId: string, players: Member[], team: "A" | "B" = "A") =>
    insert("match_players", rosterRows(matchId, { team, players, goals: 0 }, 0).map((r) => ({ ...r, saves: 0 })));
  const entry = (matchId: string, user: Person, status: string, source: string, extra: Record<string, unknown> = {}) =>
    ({ match_id: matchId, user_id: user.id, status, source, position: user.pos, note: null, listing_id: null, ...extra });
  const listing = async (matchId: string, by: Group, positions: string[], note: string) =>
    must(await admin.from("match_listings").insert({ match_id: matchId, status: "active", positions, note, created_by: by.creator }).select("id").single()).id as string;
  const notes: { type: NotificationType; content: Content; group?: Group; hours: number }[] = [];
  const when = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  // 1) Üyesi olduğun takımda toplanan maç: sana davet var
  const t1At = day(3);
  const t1 = await upcoming(trakya, t1At, "gathering", { opponent_name: "Sanayi United", note: "Kramponları unutmayın." });
  await join(t1, others(trakya).slice(0, 4));
  await insert("match_entries", [
    entry(t1, me, "invited", "invite", { added_by: trakya.creator }),
    entry(t1, others(trakya)[5], "declined", "member"),
  ]);
  notes.push({ type: "match", group: trakya, hours: 3, content: text.matchGathering(trakya.name, trakya.id, t1, when(t1At), 4, size) });

  // 2) Kaptan olduğun takımda toplanan maç: davetliler, başvuran, ilan, gönderilmiş teklif
  const k1At = day(6);
  const k1 = await upcoming(kartal, k1At, "gathering", { created_by: me.id });
  await join(k1, [others(kartal)[0], mine(kartal), others(kartal)[2], others(kartal)[3]]);
  const k1Listing = await listing(k1, kartal, ["FWD", "GK"], "Forvet ve kaleci arıyoruz.");
  await insert("match_entries", [
    entry(k1, others(kartal)[5], "invited", "invite", { added_by: me.id }),
    entry(k1, others(kartal)[6], "invited", "invite", { added_by: me.id }),
    entry(k1, others(kartal)[7], "declined", "member", { note: "O akşam vardiyam var." }),
    entry(k1, free[0], "pending", "listing", { listing_id: k1Listing, note: "Kaleye geçebilirim." }),
    entry(k1, free[1], "pending", "listing", { listing_id: k1Listing }),
  ]);

  // 3) Kesinleşmiş, dizilişli rakip maçı (iki taraf da hazır; ikinci hesapta rakip başka takım)
  const dAt = day(2), venue = "Trakya Halı Saha";
  const rival3 = shared ? moda : serhat;
  const challenge = must(await admin.from("match_challenges").insert({
    from_group_id: kartal.id, to_group_id: rival3.id, created_by: me.id, responded_by: rival3.creator, status: "accepted",
    team_size: size, proposed_at: dAt.toISOString(), venue, responded_at: hoursAgo(26), created_at: hoursAgo(40),
  }).select("id").single()).id as string;
  for (const [g, rival, players] of [
    [kartal, rival3, lineup(solo(kartal), size, [me.id])],
    [rival3, kartal, lineup(rival3, size)],
  ] as const) {
    const id = await upcoming(g, dAt, "planned", { opponent_name: rival.name, opponent_group_id: rival.id, challenge_id: challenge, venue, formation_a: formation });
    await join(id, players);
  }

  // 4) Kendi aramızda: kesin maç (üyesin) ve toplanan maç (organizatörsün)
  const p1 = await upcoming(pazar, day(5), "planned", { formation_a: formation, formation_b: formation });
  const pool = [mine(pazar), ...others(pazar), ...pazar.guests].slice(0, size * 2);
  await join(p1, pool.filter((_, i) => i % 2 === 0), "A");
  await join(p1, pool.filter((_, i) => i % 2 === 1), "B");
  const s1 = await upcoming(sali, day(8), "gathering", { created_by: me.id });
  await join(s1, [mine(sali), ...others(sali).slice(0, 8)]);
  await insert("match_entries", [entry(s1, others(sali)[9], "invited", "invite", { added_by: me.id }), entry(s1, others(sali)[10], "declined", "member")]);

  // 5) Skor bekleyen maç (sen açtın, organizatörsün: skoru sen girersin; 2 gün girilmezse "sonuçsuz" olur)
  const s0At = lastAt(22, 3);
  const s0 = await upcoming(sali, s0At, "planned", {
    created_by: me.id, formation_a: formation, formation_b: formation,
    created_at: new Date(s0At.getTime() - 4 * 864e5).toISOString(), confirmed_at: new Date(s0At.getTime() - 2 * 864e5).toISOString(),
  });
  const played = [mine(sali), ...others(sali)].slice(0, size * 2);
  await join(s0, played.filter((_, i) => i % 2 === 0), "A");
  await join(s0, played.filter((_, i) => i % 2 === 1), "B");

  // 6) Oyunu bekleyen maçlar: bazıları oy verdi, sen vermedin
  for (const [g, kind] of [[kartal, "external"], [pazar, "internal"]] as const) {
    // Takım maçı akşam 20:00, Pazar Sabahı grubu sabah 10:00 (skor bekleyen 22:00 maçıyla çakışmaz)
    const at = g === pazar ? lastAt(10, 3) : lastAt(20, 3);
    const [a, b] = [pick([4, 5, 6]), pick([2, 3, 4])];
    const id = await mkMatch(g, at, {
      kind, score_a: a, score_b: b, formation_a: formation, formation_b: kind === "internal" ? formation : null,
      opponent_name: kind === "external" ? "Köprübaşı FK" : null, voting_deadline: voteEnds(at).toISOString(),
    });
    const players = kind === "external" ? lineup(solo(g), size + 1, [me.id]) : [mine(g), ...others(g)].slice(0, size * 2);
    const sides = kind === "external"
      ? [{ matchId: id, side: { team: "A" as const, players, goals: a }, won: Math.sign(a - b) }]
      : ([["A", a, b], ["B", b, a]] as const).map(([team, f, c], i) => ({ matchId: id, side: { team, players: players.filter((_, j) => j % 2 === i), goals: f }, won: Math.sign(f - c) }));
    for (const [i, s] of sides.entries()) await insert("match_players", rosterRows(id, s.side, kind === "external" || i === 0 ? b : a));
    // Yalnızca birkaç kişi oy vermiş olsun
    const early = new Set(players.filter((p) => p.id !== me.id).slice(0, 5).map((p) => p.gp));
    const { votes, mvps } = ballots(sides);
    await insert("votes", votes.filter((v) => early.has(v.voter_id)));
    await insert("mvp_votes", mvps.filter((v) => early.has(v.voter_id)));
    notes.push({ type: "vote", group: g, hours: Math.max(0.5, (Date.now() - at.getTime()) / 3600e3 - 2), content: text.voteOpened(g.id, id, kind === "external" ? "Köprübaşı FK" : null) });
  }

  // 7) Adam arayan diğer maçlar (bir kez açılır) + sana gelen teklif
  let offerMatch = shared?.offerMatch ?? "";
  const offerDays = 10;
  if (!shared) {
    const open: [Group, number, string[], string][] = [
      [babaeski, offerDays, ["DEF"], "Sağlam bir stoper arıyoruz."],
      [corlu, 4, ["GK"], "Kalecimiz sakatlandı."],
      [moda, 7, ["MID", "FWD"], "Seviye fark etmez, gelsin."],
    ];
    for (const [g, days, positions, note] of open) {
      const id = await upcoming(g, day(days), "gathering", { venue: pick(["Gençlik Parkı Sahası", "Arena Sport Tesisleri"]) });
      await join(id, g.members.slice(0, 5));
      await listing(id, g, positions, note);
      if (g === babaeski) offerMatch = id;
    }
  }
  must(await admin.from("match_challenges").insert({
    from_group_id: babaeski.id, to_group_id: kartal.id, created_by: babaeski.creator, from_match_id: offerMatch, team_size: size,
    proposed_at: day(offerDays).toISOString(), venue: "Arena Sport Tesisleri", message: "Rövanşa hazır mısınız?",
  }));
  notes.push({ type: "offer", group: kartal, hours: 1, content: text.challengeReceived(babaeski.name, kartal.id, when(day(offerDays))) });
  must(await admin.from("match_challenges").insert({
    from_group_id: kartal.id, to_group_id: corlu.id, created_by: me.id, from_match_id: k1, team_size: size,
    proposed_at: k1At.toISOString(), venue: "Lüleburgaz Yeşil Saha", message: "Bu hafta sizi ağırlayalım.",
  }));

  // 8) Katılma istekleri ve maç önerileri
  await insert("group_join_requests", [
    { group_id: kartal.id, user_id: free[2].id, message: "Stoper oynuyorum, düzenli gelebilirim." },
    { group_id: kartal.id, user_id: free[3].id, message: "Yeni taşındım, takım arıyorum." },
    { group_id: kartal.id, user_id: free[4].id, message: null },
  ]);
  notes.push({ type: "invite", group: kartal, hours: 5, content: text.joinRequested(free[2].name, kartal.name, kartal.id, "team") });
  const playOn = (n: number) => day(n).toISOString().slice(0, 10);
  if (!shared) await insert("match_proposals", [
    { group_id: sali.id, proposed_by: others(sali)[3].id, play_on: playOn(12), starts_at: day(12).toISOString(), venue: "Lüleburgaz Yeşil Saha", note: "Perşembe de oynayalım mı?" },
    { group_id: kartal.id, proposed_by: others(kartal)[4].id, play_on: playOn(13), starts_at: day(13).toISOString(), venue: null, note: "Hafta sonu maç yapalım." },
  ]);
  if (!shared) notes.push({ type: "match", group: sali, hours: 8, content: text.proposalReceived(others(sali)[3].name, sali.name, sali.id, when(day(12))) });

  // 9) Arkadaşlar, birebir sohbetler, takım daveti
  const pairKey = (other: string) => (me.id < other ? { user_a: me.id, user_b: other } : { user_a: other, user_b: me.id });
  const friends = [...others(kartal).slice(0, 4), ...others(trakya).slice(0, 3)];
  const askers = [others(babaeski)[2], others(corlu)[3], free[1]];
  await insert("friendships", [
    ...friends.map((f) => ({ ...pairKey(f.id), status: "accepted", requested_by: f.id, responded_at: hoursAgo(200) })),
    ...askers.map((f) => ({ ...pairKey(f.id), status: "pending", requested_by: f.id, responded_at: null })),
  ]);
  notes.push({ type: "friend", hours: 6, content: text.friendRequest(askers[0].name) });

  async function thread(other: Person, lines: [boolean, string][], startHours: number) {
    const id = must(await admin.from("dm_threads").insert({ ...pairKey(other.id), status: "accepted", requested_by: other.id }).select("id").single()).id as string;
    const rows = lines.map(([fromMe, body], i) => ({ thread_id: id, author_id: fromMe ? me.id : other.id, body, created_at: hoursAgo(startHours - i * 0.1) }));
    if (rows.length) await insert("dm_messages", rows);
    const last = rows.at(-1);
    if (last) must(await admin.from("dm_threads").update({ last_message_at: last.created_at, last_author_id: last.author_id, last_body: last.body }).eq("id", id));
    return id;
  }
  await thread(friends[0], [[false, "Pazartesi geliyor musun?"], [true, "Geliyorum, kramponu getiririm."], [false, "Süper, sahada görüşürüz 👊"]], 7);
  await thread(friends[4], [[true, "Çarşamba kaç kişiyiz?"], [false, "Şimdilik dört, bir davet de sana attım."]], 2);

  const captain = moda.members.find((m) => m.id === moda.creator)!;
  const inviteThread = await thread(captain, [], 4);
  const invite = must(await admin.from("group_invites").insert({ group_id: moda.id, inviter_id: captain.id, invitee_id: me.id, group_name: moda.name, group_kind: "team" }).select("id").single()).id as string;
  const body = `${moda.name} takımına davet`;
  must(await admin.from("dm_messages").insert({ thread_id: inviteThread, author_id: captain.id, kind: "invite", invite_id: invite, body }));
  must(await admin.from("dm_threads").update({ last_message_at: hoursAgo(0), last_author_id: captain.id, last_body: body }).eq("id", inviteThread));
  notes.push({ type: "invite", hours: 4, content: text.groupInvite(captain.name, moda.name, "team", inviteThread, invite) });

  await insert("notifications", notes.map((n) => ({
    user_id: me.id, type: n.type, title: n.content.title, body: n.content.body, url: n.content.url, tag: n.content.tag ?? null,
    group_id: n.group?.id ?? null, group_name: n.group?.name ?? null, created_at: hoursAgo(n.hours),
  })));
  return { offerMatch };
}

/** Grup/takım sohbetleri: tüm maçlar kurulduktan sonra bir kez (maç kurulunca düşen sistem kartları mesajlardan önceye alınır) */
export async function seedChats(teams: Group[], community: Group[], realIds: string[]) {
  const [kartal, trakya] = teams;
  const [sali, pazar] = community;
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  const others = (g: Group) => g.members.filter((m) => !realIds.includes(m.id));
  must(await admin.from("group_messages").update({ created_at: hoursAgo(30) }).in("group_id", [...teams, ...community].map((g) => g.id)));
  const CHATS: [Group, string[]][] = [
    [kartal, ["Bu hafta Serhat maçı var, geç kalan yedek başlar 😄", "Formalar kimde?", "Bende, yıkandı hazır.", "Forvet eksiğimiz var, tanıdığı olan?", "İlana başvuranlar var, bir bakın."]],
    [trakya, ["Çarşamba sahayı ayırttım.", "Eline sağlık.", "Ücret kişi başı 175.", "Ben biraz geç gelebilirim."]],
    [sali, ["Dünkü maç efsaneydi 🔥", "Skoru girmeyi unutmayın.", "Haftaya yine aynı saat mi?", "Aynen, 21:00."]],
    [pazar, ["Pazar sabahı erken kalkan oynar ☀️", "Oylamayı doldurun arkadaşlar.", "Misafir getirebilir miyim?"]],
  ];
  for (const [g, lines] of CHATS) {
    const authors = others(g);
    must(await admin.from("group_messages").insert(lines.map((body, i) => ({ group_id: g.id, author_id: authors[(i * 3) % authors.length].gp, kind: "text", body, created_at: hoursAgo(10 - i * 0.7) }))));
  }
}
