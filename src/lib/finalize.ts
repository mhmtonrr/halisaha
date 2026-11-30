import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { later, notify } from "@/lib/notify";
import { text } from "@/lib/notify-rules";
import { matchAccountIds } from "@/lib/recipients";
import {
  applyMatch,
  computeMatch,
  CONFIG,
  displayOverall,
  normalizeVotes,
  recordPairs,
  replay,
  type AppliedMatch,
  type CardState,
  type MatchInput,
  type MatchPlayer,
  type PairHistory,
  type Team,
} from "@/lib/rating";

const PAGE = 1000;
/** `in (...)` listelerinin URL'yi şişirmemesi için parça boyutu */
const IN_CHUNK = 100;
/** Maç başına yüzlerce oy satırı olabildiğinden maç parçaları küçük tutulur */
const MATCH_CHUNK = 20;
/** Kapanış sırasında veri değişirse hesap en fazla bu kadar kez baştan yapılır */
const CLOSE_ATTEMPTS = 5;

/** Supabase tek seferde en fazla 1000 satır döndürür; hepsini sayfa sayfa çeker. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

function chunks<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

// ---------------------------------------------------------------------------
// Yükleme: oyuncu kimliği = hesap (user_id); misafirde group_players.id
// ---------------------------------------------------------------------------

type MatchRow = {
  id: string;
  group_id: string;
  played_at: string;
  closed_at: string | null;
  score_a: number | null;
  score_b: number | null;
  challenge_id: string | null;
  kind: "internal" | "external";
  groups: { kind: string } | { kind: string }[] | null;
};

const MATCH_COLS =
  "id, group_id, played_at, closed_at, score_a, score_b, challenge_id, kind, groups!matches_group_id_fkey(kind)";

interface Row {
  /** Oyuncunun kimlik anahtarı (hesap id'si veya misafir satır id'si) */
  key: string;
  /** Oyuncunun kendi maç satırı (bağlı maçta iki ayrı maç satırı var) */
  matchId: string;
  /** group_players.id */
  playerId: string;
  guest: boolean;
}

/** Tek oylama havuzu: bir maç veya takımlar arası (bağlı) iki maç */
interface Pool {
  input: MatchInput;
  matches: MatchRow[];
  rows: Row[];
  /** Okunan oy satırı sayısı; kapanışta değişmediği doğrulanır */
  voteRows: number;
}

/** Maçları (bağlı eşleri listede olmalı) motor girdisine çevirir. Havuzlar maçların verildiği sırayı korur. */
async function loadPools(admin: SupabaseClient, matches: MatchRow[]): Promise<Pool[]> {
  type MP = {
    match_id: string;
    player_id: string;
    team: Team;
    group_players: { user_id: string | null } | { user_id: string | null }[] | null;
  };
  type V = { match_id: string; voter_id: string; target_id: string; score: number };
  type MV = { match_id: string; voter_id: string; target_id: string };
  const rosterRows: MP[] = [];
  const voteRows: V[] = [];
  const mvpRows: MV[] = [];
  for (const part of chunks(matches.map((m) => m.id), MATCH_CHUNK)) {
    const [roster, votes, mvps] = await Promise.all([
      fetchAll<MP>((from, to) =>
        admin
          .from("match_players")
          .select("match_id, player_id, team, group_players(user_id)")
          .in("match_id", part)
          .order("match_id")
          .order("player_id")
          .range(from, to),
      ),
      fetchAll<V>((from, to) =>
        admin
          .from("votes")
          .select("match_id, voter_id, target_id, score")
          .in("match_id", part)
          .order("match_id")
          .order("voter_id")
          .order("target_id")
          .range(from, to),
      ),
      fetchAll<MV>((from, to) =>
        admin
          .from("mvp_votes")
          .select("match_id, voter_id, target_id")
          .in("match_id", part)
          .order("match_id")
          .order("voter_id")
          .range(from, to),
      ),
    ]);
    rosterRows.push(...roster);
    voteRows.push(...votes);
    mvpRows.push(...mvps);
  }
  const keyOf = new Map(rosterRows.map((r) => [r.player_id, one(r.group_players)?.user_id ?? r.player_id]));
  const key = (playerId: string) => keyOf.get(playerId) ?? playerId;

  // Bağlı iki maç tek oylama havuzu, diğerleri tek başına
  const groups = new Map<string, MatchRow[]>();
  for (const m of matches) {
    const gk = m.challenge_id ? `pair:${m.challenge_id}` : m.id;
    groups.set(gk, [...(groups.get(gk) ?? []), m]);
  }
  return [...groups].map(([inputId, ms]) => {
    const sorted = [...ms].sort((a, b) => a.id.localeCompare(b.id));
    const linked = sorted.length === 2;
    const first = sorted[0];
    const matchSet = new Set(sorted.map((m) => m.id));
    const players: MatchPlayer[] = [];
    const rows: Row[] = [];
    const seen = new Set<string>();
    for (const r of rosterRows) {
      if (!matchSet.has(r.match_id)) continue;
      const k = key(r.player_id);
      if (seen.has(k)) continue; // aynı kişi iki kez sayılmaz (veritabanı da engeller)
      seen.add(k);
      const account = !!one(r.group_players)?.user_id;
      // Bağlı maçta ilk maçın oyuncuları A, ikincinin B; tek maçta kayıtlı takım
      const team: Team = linked ? (r.match_id === first.id ? "A" : "B") : r.team;
      players.push({ playerId: k, team, canVote: account });
      rows.push({ key: k, matchId: r.match_id, playerId: r.player_id, guest: !account });
    }
    const votes = voteRows.filter((v) => matchSet.has(v.match_id));
    const input: MatchInput = {
      id: inputId,
      playedAt: first.played_at,
      closedAt: first.closed_at ?? undefined,
      // Bağlı maçta ilk maçın skoru: score_a = o takımın golü
      scoreA: first.score_a ?? 0,
      scoreB: first.score_b ?? 0,
      players,
      votes: votes.map((v) => ({ voterId: key(v.voter_id), targetId: key(v.target_id), score: v.score })),
      mvpVotes: mvpRows
        .filter((v) => matchSet.has(v.match_id))
        .map((v) => ({ voterId: key(v.voter_id), targetId: key(v.target_id) })),
      linked,
      // Takımın rakibe karşı maçı tam; grup maçı ve antrenman/iç maç yarım etki eder
      importance: sorted.every((m) => m.kind === "external" && one(m.groups)?.kind === "team")
        ? 1
        : CONFIG.CASUAL_IMPORTANCE,
    };
    return { input, matches: sorted, rows, voteRows: votes.length };
  });
}

/** Maçın (bağlı maçta iki maçın) oylamadaki havuzu; oylamada değilse null */
async function loadOpenPool(admin: SupabaseClient, matchId: string): Promise<Pool | null> {
  const { data: row, error } = await admin.from("matches").select("id, challenge_id").eq("id", matchId).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const q = admin.from("matches").select(MATCH_COLS).eq("status", "voting");
  const { data, error: poolError } = await (row.challenge_id
    ? q.eq("challenge_id", row.challenge_id)
    : q.eq("id", matchId));
  if (poolError) throw poolError;
  if (!data?.length) return null;
  const [pool] = await loadPools(admin, data as MatchRow[]);
  return pool;
}

/** Eğilim geçmişi: bu maçta oy verebilecek hesapların oynadığı, daha önce kapanmış maçların oyları */
async function loadHistory(admin: SupabaseClient, pool: Pool): Promise<PairHistory> {
  const userIds = pool.rows.filter((r) => !r.guest).map((r) => r.key);
  const rowIds: string[] = [];
  for (const part of chunks(userIds, IN_CHUNK)) {
    const rows = await fetchAll<{ id: string }>((from, to) =>
      admin.from("group_players").select("id").in("user_id", part).order("id").range(from, to),
    );
    rowIds.push(...rows.map((r) => r.id));
  }
  const matchIds = new Set<string>();
  for (const part of chunks(rowIds, IN_CHUNK)) {
    const rows = await fetchAll<{ match_id: string }>((from, to) =>
      admin
        .from("match_players")
        .select("match_id, matches!inner(status)")
        .in("player_id", part)
        .eq("matches.status", "closed")
        .order("match_id")
        .order("player_id")
        .range(from, to),
    );
    for (const r of rows) matchIds.add(r.match_id);
  }
  const matches = new Map<string, MatchRow>();
  for (const part of chunks([...matchIds], IN_CHUNK)) {
    const { data, error } = await admin.from("matches").select(MATCH_COLS).in("id", part).eq("status", "closed");
    if (error) throw error;
    for (const m of (data ?? []) as MatchRow[]) matches.set(m.id, m);
  }
  const challengeIds = [...new Set([...matches.values()].map((m) => m.challenge_id).filter((c): c is string => !!c))];
  for (const part of chunks(challengeIds, IN_CHUNK)) {
    const { data, error } = await admin.from("matches").select(MATCH_COLS).in("challenge_id", part).eq("status", "closed");
    if (error) throw error;
    for (const m of (data ?? []) as MatchRow[]) matches.set(m.id, m);
  }
  const history: PairHistory = new Map();
  for (const p of await loadPools(admin, [...matches.values()])) recordPairs(history, p.input);
  return history;
}

/**
 * Geçici sonuç oylama süresince sık hesaplanır (sayfa 15 sn'de bir yenilenir); eğilim geçmişi sunucu örneğinde
 * saklanır. Anahtar son kapanış anını içerir: kapanan maç donduğundan geçmiş yalnızca yeni kapanışta değişir.
 * Kapanış (`finalizeMatch`) önbellek kullanmaz.
 */
const historyCache = new Map<string, Promise<PairHistory>>();
const HISTORY_CACHE_SIZE = 50;

async function cachedHistory(admin: SupabaseClient, pool: Pool): Promise<PairHistory> {
  const accounts = pool.rows.filter((r) => !r.guest).map((r) => r.key).sort();
  const key = `${await lastClosedAt(admin)}|${accounts.join(",")}`;
  let history = historyCache.get(key);
  if (!history) {
    history = loadHistory(admin, pool);
    historyCache.set(key, history);
    history.catch(() => historyCache.delete(key));
    // En eski kayıt atılır
    if (historyCache.size > HISTORY_CACHE_SIZE) historyCache.delete(historyCache.keys().next().value!);
  }
  return history;
}

type RatingRow = {
  raw: number;
  matches_played: number;
  played_days: number[];
  closed_days: number[];
};
const RATING_COLS = "raw, matches_played, played_days, closed_days";

const toState = (r: RatingRow): CardState => ({
  card: r.raw,
  matches: r.matches_played,
  playedDays: r.played_days,
  closedDays: r.closed_days,
});

/** Oyuncuların saklanan kartları (anahtar → durum); kartı olmayan haritada yer almaz */
async function loadCards(admin: SupabaseClient, rows: Row[]): Promise<Map<string, CardState>> {
  const out = new Map<string, CardState>();
  for (const [table, column, guest] of [
    ["user_ratings", "user_id", false],
    ["player_ratings", "player_id", true],
  ] as const) {
    for (const part of chunks(rows.filter((r) => r.guest === guest).map((r) => r.key), IN_CHUNK)) {
      const { data, error } = await admin.from(table).select(`${column}, ${RATING_COLS}`).in(column, part);
      if (error) throw error;
      for (const r of (data ?? []) as unknown as (RatingRow & Record<string, string>)[]) out.set(r[column], toState(r));
    }
  }
  return out;
}

/** Son kapanış anı (veritabanındaki hassasiyetiyle); hiç kapanmış maç yoksa null */
async function lastClosedAt(admin: SupabaseClient): Promise<string | null> {
  const { data, error } = await admin
    .from("matches")
    .select("closed_at")
    .not("closed_at", "is", null)
    .order("closed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.closed_at as string | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Yazılacak satırlar
// ---------------------------------------------------------------------------

/** match_results satırları; `rating_before` / `rating_after` ekranda görünen kart değeridir */
function resultRows(pool: Pool, applied: AppliedMatch) {
  const byKey = new Map(applied.players.map((p) => [p.playerId, p]));
  return pool.rows.flatMap((r) => {
    const p = byKey.get(r.key);
    if (!p) return [];
    return [
      {
        match_id: r.matchId,
        player_id: r.playerId,
        performance: p.performance,
        match_score: p.matchScore,
        votes_received: p.votesReceived,
        weight: p.weight,
        rating_before: displayOverall(p.before),
        rating_after: displayOverall(p.after),
        is_mvp: r.key === applied.mvpId,
        skipped: p.skipped,
      },
    ];
  });
}

const cardColumns = (state: CardState) => ({
  overall: displayOverall(state.card),
  raw: state.card,
  matches_played: state.matches,
  played_days: state.playedDays,
  closed_days: state.closedDays,
});

// ---------------------------------------------------------------------------
// Kapanış
// ---------------------------------------------------------------------------

/**
 * Oylamayı kapatır: maç, saklanan kartların üstüne BİR KEZ işlenir; sonuçlar, kartlar ve kapanış tek işlemde yazılır
 * (`close_match`). Takımlar arası (bağlı) maçta iki maç birlikte kapanır, oylar tek havuzda hesaplanır.
 * Hesap sırasında oy, kart veya başka bir kapanış değişirse baştan hesaplanır. true: bu çağrı kapattı.
 */
export async function finalizeMatch(matchId: string): Promise<boolean> {
  const admin = createAdminClient();

  for (let attempt = 0; attempt < CLOSE_ATTEMPTS; attempt++) {
    const pool = await loadOpenPool(admin, matchId);
    if (!pool) return false;
    // Son kapanış, kartlardan ve geçmişten ÖNCE okunur: arada kapanan maç 'stale' döndürür
    const lastClosed = await lastClosedAt(admin);
    const [cards, history] = await Promise.all([loadCards(admin, pool.rows), loadHistory(admin, pool)]);

    const closedAt = new Date().toISOString();
    const applied = applyMatch({ ...pool.input, closedAt }, cards, history);
    // Yalnızca değişen kartlar yazılır; expected_matches okunan durumun hâlâ geçerli olduğunu doğrular
    const changed = new Set(applied.players.filter((p) => !p.skipped).map((p) => p.playerId));
    const cardRows = pool.rows
      .filter((r) => changed.has(r.key))
      .map((r) => ({
        ...(r.guest ? { player_id: r.key } : { user_id: r.key }),
        ...cardColumns(applied.cards.get(r.key)!),
        expected_matches: cards.get(r.key)?.matches ?? null,
      }));

    const { data: state, error } = await admin.rpc("close_match", {
      p_matches: pool.matches.map((m) => m.id),
      p_closed_at: closedAt,
      p_last_closed: lastClosed,
      p_ballot_rows: pool.voteRows,
      p_results: resultRows(pool, applied),
      p_cards: cardRows,
    });
    if (error) throw error;
    if (state === "closed") return false;
    if (state === "ok") {
      await announceResults(admin, pool.matches);
      return true;
    }
  }
  // Maç oylamada kalır; sonraki sayfa açılışı veya cron yeniden dener
  console.warn(`Oylama kapatılamadı, veri sürekli değişiyor: ${matchId}`);
  return false;
}

/** Oylaması süren maçta oyu sayılan kişi sayısı (3'ten az kişiyi veya herkese aynı puanı veren sayılmaz) */
export async function countedVoters(matchId: string): Promise<number> {
  const pool = await loadOpenPool(createAdminClient(), matchId);
  return pool ? new Set(normalizeVotes(pool.input).map((v) => v.voterId)).size : 0;
}

export interface ProvisionalScore {
  matchId: string;
  /** group_players.id */
  playerId: string;
  matchScore: number;
  votesReceived: number;
}

/**
 * Oylama sürerken geçici maç puanları (saklanmaz, kartlara dokunmaz). Yalnızca oyunu göndermiş hesaba ve oyu
 * sayılan yeterli kişi olunca döner; aksi halde null. `userId` oturumdan gelmeli (yetki burada kontrol edilir).
 */
export async function provisionalScores(matchId: string, userId: string): Promise<ProvisionalScore[] | null> {
  const admin = createAdminClient();
  const pool = await loadOpenPool(admin, matchId);
  if (!pool || !pool.input.votes.some((v) => v.voterId === userId)) return null;
  if (new Set(normalizeVotes(pool.input).map((v) => v.voterId)).size < CONFIG.MIN_PROVISIONAL_VOTERS) return null;
  const result = computeMatch(pool.input, await cachedHistory(admin, pool));
  const byKey = new Map(result.players.map((p) => [p.playerId, p]));
  return pool.rows.flatMap((r) => {
    const p = byKey.get(r.key);
    return p ? [{ matchId: r.matchId, playerId: r.playerId, matchScore: p.matchScore, votesReceived: p.votesReceived }] : [];
  });
}

/**
 * Süresi dolmuş oylamaları kapatır. Grup sayfaları açılınca o grup için; günlük cron grupsuz (hepsi, en fazla 50 maç)
 * çağırır ki kimse sayfa açmasa da sonuçlar açıklansın. Kaç maç kapattığını döndürür.
 */
export async function finalizeExpired(groupId?: string | string[]): Promise<number> {
  // Boş liste: kontrol edilecek grup yok (tüm grupları taramaz)
  if (Array.isArray(groupId) && !groupId.length) return 0;
  const admin = createAdminClient();
  let q = admin.from("matches").select("id").eq("status", "voting").lt("voting_deadline", new Date().toISOString());
  // Birden çok grup tek sorguda (ana sayfa: grup başına ayrı istek yerine)
  if (Array.isArray(groupId)) q = q.in("group_id", groupId);
  else if (groupId) q = q.eq("group_id", groupId);
  const { data } = await q.order("voting_deadline").limit(50);
  let closed = 0;
  for (const m of data ?? []) if (await finalizeMatch(m.id)) closed++;
  return closed;
}

// ---------------------------------------------------------------------------
// Baştan oynatma: yalnızca formül değişince veya maç iptal edilince (scripts/recompute-all.ts)
// ---------------------------------------------------------------------------

/**
 * Tüm kapanmış maçları kapanış sırasıyla baştan oynatır, maç sonuçlarını ve kartları yeniden yazar.
 * Silinmiş maçlar hesaba girmez; kapanmış maçı kalmayan kart silinir. Tek işlem değildir: çalışırken maç kapanırsa
 * hata verir, yeniden çalıştırılır.
 */
export async function recomputeAll() {
  const admin = createAdminClient();
  const lastBefore = await lastClosedAt(admin);
  const matches = await fetchAll<MatchRow>((from, to) =>
    admin
      .from("matches")
      .select(MATCH_COLS)
      .eq("status", "closed")
      .order("closed_at", { nullsFirst: true })
      .order("id")
      .range(from, to),
  );
  const pools = await loadPools(admin, matches);
  const { cards, matchResults } = replay(pools.map((p) => p.input));
  if ((await lastClosedAt(admin)) !== lastBefore) throw new Error("Hesap sırasında maç kapandı; yeniden çalıştır");

  for (const part of chunks(pools.flatMap((p, i) => resultRows(p, matchResults[i])), 500)) {
    const { error } = await admin.from("match_results").upsert(part);
    if (error) throw error;
  }

  const guests = new Set(pools.flatMap((p) => p.rows.filter((r) => r.guest).map((r) => r.key)));
  const updatedAt = new Date().toISOString();
  for (const [table, column, guest] of [
    ["user_ratings", "user_id", false],
    ["player_ratings", "player_id", true],
  ] as const) {
    // Hiç sayılan maçı olmayanın kart satırı olmaz
    const keep = [...cards].filter(([k, s]) => guests.has(k) === guest && s.matches > 0);
    const rows = keep.map(([k, s]) => ({ [column]: k, ...cardColumns(s), updated_at: updatedAt }));
    for (const part of chunks(rows, 500)) {
      const { error } = await admin.from(table).upsert(part);
      if (error) throw error;
    }
    const kept = new Set(keep.map(([k]) => k));
    const existing = await fetchAll<Record<string, string>>((from, to) =>
      admin.from(table).select(column).order(column).range(from, to),
    );
    for (const part of chunks(existing.map((r) => r[column]).filter((k) => !kept.has(k)), IN_CHUNK)) {
      const { error } = await admin.from(table).delete().in(column, part);
      if (error) throw error;
    }
  }
}

/** Sohbete "sonuçlar açıklandı" kartı: maçın adamıyla birlikte (bağlı maçta rakip takımınsa takım adıyla) */
async function announceResults(admin: SupabaseClient, claimed: { id: string; group_id: string }[]) {
  const { data: mvp } = await admin
    .from("match_results")
    .select("group_players(display_name, group_id, groups(name))")
    .in("match_id", claimed.map((m) => m.id))
    .eq("is_mvp", true)
    .limit(1)
    .maybeSingle();
  type GPm = { display_name: string; group_id: string; groups: { name: string } | { name: string }[] | null };
  const gp = one(mvp?.group_players as GPm | GPm[] | null | undefined);
  const mvpName = gp?.display_name ?? null;
  for (const m of claimed) {
    const teamName = gp && gp.group_id !== m.group_id ? one(gp.groups)?.name : null;
    const who = gp ? `${gp.display_name}${teamName ? ` (${teamName})` : ""}` : null;
    await admin.from("group_messages").insert({
      group_id: m.group_id,
      kind: "system",
      body: who ? `🏆 Sonuçlar açıklandı! Maçın adamı: ${who} ⭐` : "🏆 Maç sonuçları açıklandı!",
      match_id: m.id,
    });
  }
  // Kadroya bildirim (yanıtı/sayfayı bekletmesin)
  later(async () => {
    for (const m of claimed) {
      await notify(await matchAccountIds(admin, [m.id]), "vote", text.resultsOut(m.group_id, m.id, mvpName));
    }
  });
}
