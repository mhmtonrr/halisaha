// 0065 + 0066'nın dolu veritabanına uygulanması: neler silinir, neler kalır (0066 veri siler)
import { allMigrations, setupDb } from "./migrations.mjs";
const db = await setupDb({ upTo: "0064" });
const U = (n) => `0000000${n}-0000-0000-0000-000000000000`;
for (const n of [1, 2]) await db.exec(`insert into auth.users values ('${U(n)}','u${n}@x','{"full_name":"U${n}"}')`);
const ok = (l, c) => console.log((c ? "✓ " : "✗ HATA: ") + l);
const q = async (sql, args) => (await db.query(sql, args)).rows;
const one = async (sql, args) => (await q(sql, args))[0];
const count = async (table, where = "true", args) => (await one(`select count(*)::int c from ${table} where ${where}`, args)).c;

const team = async (name, n) => (await one(`insert into groups (name, created_by, kind, city) values ($1,$2,'team','İstanbul') returning id`, [`Takım ${name}`, U(n)])).id;
const [A, B] = [await team("A", 1), await team("B", 2)];
const p1 = (await one(`select id from group_players where group_id=$1 and user_id=$2`, [A, U(1)])).id;
const guest = (await one(`insert into group_players (group_id, display_name) values ($1,'Misafir') returning id`, [A])).id;

// PGlite saati milisaniyelik: ayrı işlemler aynı ana denk gelmesin (gerçek veritabanında mikrosaniye)
const tick = () => new Promise((r) => setTimeout(r, 5));
/** Teklif gerçek akıştaki gibi: önce gönderilir, sonra (istenirse) yanıtlanır; ikisi de sohbete mesaj düşürür */
const challenge = async (status, fromMatch = null) => {
  await tick();
  const id = (await one(`insert into match_challenges (from_group_id, to_group_id, created_by, proposed_at, status, from_match_id) values ($1,$2,$3, now() + interval '1 day', 'pending', $4) returning id`, [A, B, U(1), fromMatch])).id;
  await tick();
  if (status !== "pending") await db.query(`update match_challenges set status=$2, responded_at=now() where id=$1`, [id, status]);
  return id;
};
/** Teklifin sohbet mesajı sayısı (maça bağlı olmayan, gönderim veya yanıt anında yazılan) */
const offerMessages = async (id) => (await q(`select g.id from group_messages g join match_challenges c on g.group_id in (c.from_group_id, c.to_group_id) and g.created_at in (c.created_at, c.responded_at) where c.id=$1 and g.match_id is null`, [id])).map((r) => r.id);
const match = async (status, g = A, ch = null) => (await one(
  `insert into matches (group_id, played_at, created_by, kind, opponent_name, status, challenge_id) values ($1, now(), $2, 'external', 'Rakip', $3, $4) returning id`,
  [g, U(1), status, ch],
)).id;

const deleted = { played: await match("played"), voting: await match("voting"), closed: await match("closed") };
const kept = { planned: await match("planned"), gathering: await match("gathering"), cancelled: await match("cancelled") };
// Bir tarafı skor girmiş bağlı maç: eşi de gider. İki tarafı da planlı bağlı maç: kalır
const chScored = await challenge("accepted");
deleted.linkedPlayed = await match("played", A, chScored);
deleted.linkedPlanned = await match("planned", B, chScored);
const chPlanned = await challenge("accepted");
kept.linkedA = await match("planned", A, chPlanned);
kept.linkedB = await match("planned", B, chPlanned);
const chPending = await challenge("pending");
const chDeclined = await challenge("declined");
// Silinecek maçtan gönderilip kabul edilmiş, sonra iptal olmuş teklif: maçla birlikte gider, yanıt anı üzerine yazılmıştır
const chFromDeleted = await challenge("accepted", deleted.played);
await tick();
await db.query(`update match_challenges set status='cancelled', responded_at=now() where id=$1`, [chFromDeleted]);
const goneMessages = [...(await offerMessages(chScored)), ...(await offerMessages(chFromDeleted))];
const acceptGone = (await q(`select id from group_messages where body like '✅ %'`)).length;
const keptMessages = [...(await offerMessages(chPlanned)), ...(await offerMessages(chPending)), ...(await offerMessages(chDeclined))];

// (bağlı maçın ikinci tarafına kadro yazılmaz: aynı kişi iki rakip kadroda olamaz)
for (const m of [deleted.played, deleted.voting, deleted.closed, deleted.linkedPlayed, kept.planned]) await db.query(`insert into match_players (match_id, player_id, team) values ($1,$2,'A'),($1,$3,'B')`, [m, p1, guest]);
await db.query(`insert into votes (match_id, voter_id, target_id, score) values ($1,$2,$3,7)`, [deleted.closed, p1, guest]);
await db.query(`insert into mvp_votes (match_id, voter_id, target_id) values ($1,$2,$3)`, [deleted.closed, p1, guest]);
await db.query(`insert into match_results (match_id, player_id, performance, match_score, votes_received, weight, rating_before, rating_after) values ($1,$2,0.7,7,3,1,65,67)`, [deleted.closed, p1]);
await db.query(`insert into user_ratings (user_id, overall, raw, confidence, matches_played) values ($1,67,67,0.5,1)`, [U(1)]);
await db.query(`insert into player_ratings (player_id, overall, raw, confidence, matches_played) values ($1,63,63,0.5,1)`, [guest]);
await db.query(`insert into skill_ratings (voter_id, target_user, scores) values ($1,$2,'{"HIZ":7}')`, [U(2), U(1)]);

// Bildirimler: biri adresle, biri etiketle silinen maça bağlı; ikisi kalmalı
const notify = (title, url, tag = null) => db.query(`insert into notifications (user_id, type, title, url, tag) values ($1,'match',$2,$3,$4)`, [U(1), title, url, tag]);
await notify("adres", `/g/${A}/m/${deleted.closed}`);
await notify("etiket", "/bildirimler", `vote:${deleted.voting}`);
await notify("kalan maç", `/g/${A}/m/${kept.planned}`, `vote:${kept.planned}`);
await notify("ilgisiz", `/g/${A}`);

// Sohbet kartları
for (const m of [deleted.closed, kept.planned, null]) await db.query(`insert into group_messages (group_id, kind, body, match_id) values ($1,'system','kart',$2)`, [A, m]);
const [lo, hi] = [U(1), U(2)];
const thread = (await one(`insert into dm_threads (user_a, user_b, requested_by, status) values ($1,$2,$1,'accepted') returning id`, [lo, hi])).id;
for (const m of [deleted.voting, kept.planned]) await db.query(`insert into dm_messages (thread_id, author_id, kind, body, match_id, card) values ($1,$2,'match','kart',$3,'{}')`, [thread, U(1), m]);
await db.query(`insert into dm_messages (thread_id, author_id, kind, body) values ($1,$2,'text','merhaba')`, [thread, U(1)]);
await tick();
await db.query(`insert into group_messages (group_id, kind, body) values ($1,'system','📣 başka duyuru')`, [A]);
const otherBefore = await count("group_messages", "match_id is null and body not like '%maç teklif%'");

const before = { groups: await count("groups"), players: await count("group_players"), users: await count("profiles") };
await db.exec(allMigrations((f) => f.slice(0, 4) > "0064"));

ok("skoru girilmiş, oylamadaki ve kapanmış maçlar (bağlı eşiyle) silinir", (await count("matches", "id = any($1::uuid[])", [Object.values(deleted)])) === 0);
ok("planlı, toplanan ve iptal maçlar kalır", (await count("matches", "id = any($1::uuid[])", [Object.values(kept)])) === Object.keys(kept).length);
ok("silinen maçın teklifi silinir, diğer teklifler kalır", (await count("match_challenges", "id=$1", [chScored])) === 0 && (await count("match_challenges", "id = any($1::uuid[])", [[chPlanned, chPending, chDeclined]])) === 3 && (await count("match_challenges", "id=$1", [chFromDeleted])) === 0);
ok("oy, MVP, sonuç ve silinen maçların kadroları gider", (await count("votes")) + (await count("mvp_votes")) + (await count("match_results")) + (await count("match_players", "match_id <> $1", [kept.planned])) === 0);
ok("kalan maçın kadrosu korunur", (await count("match_players", "match_id=$1", [kept.planned])) === 2);
ok("tüm kartlar sıfırlanır", (await count("user_ratings")) === 0 && (await count("player_ratings")) === 0);
const titles = (await q(`select title from notifications where title in ('adres','etiket','kalan maç','ilgisiz') order by title`)).map((r) => r.title);
ok(`yalnızca silinen maçların bildirimleri gider (kalan: ${titles.join(", ")})`, titles.length === 2 && titles.includes("ilgisiz") && titles.includes("kalan maç"));
ok("silinen maçın grup sohbet kartı gider, diğer mesajlar kalır", (await count("group_messages", "body='kart'")) === 2 && (await count("group_messages", "body='kart' and match_id=$1", [kept.planned])) === 1 && (await count("group_messages", "match_id is null and body not like '%maç teklif%'")) === otherBefore);
ok(`silinen tekliflerin sohbet mesajları gider (${goneMessages.length} mesaj)`, goneMessages.length === 3 && acceptGone === 3 && (await count("group_messages", "id = any($1::bigint[])", [goneMessages])) === 0 && (await count("group_messages", "body like '✅ %'")) === 1);
ok(`kalan tekliflerin mesajları durur (${keptMessages.length} mesaj)`, keptMessages.length === 5 && (await count("group_messages", "id = any($1::bigint[])", [keptMessages])) === 5 && (await count("group_messages", "match_id is null and body like '%maç teklif%'")) === 5);
ok("silinen maçın doğrudan sohbet kartı gider, diğer mesajlar kalır", (await count("dm_messages")) === 2 && (await count("dm_messages", "match_id=$1", [deleted.voting])) === 0);
ok("hesaplar, takımlar, oyuncular ve yetenek puanları kalır", (await count("groups")) === before.groups && (await count("group_players")) === before.players && (await count("profiles")) === before.users && (await count("skill_ratings")) === 1);
ok("confidence sütunu silinir", (await count("information_schema.columns", "column_name='confidence' and table_name in ('user_ratings','player_ratings')")) === 0);
ok("doğrudan oy yazma politikaları kalkar", (await count("pg_policies", "tablename in ('votes','mvp_votes') and cmd in ('INSERT','UPDATE','ALL')")) === 0);
