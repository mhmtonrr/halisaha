/**
 * Halısaha puanlama motoru (docs/puanlama-tasarimi.md).
 *
 * Maç puanı o gecenin sonucu, kart uzun vadeli itibardır:
 * 1. Her oy, oy verenin kendi ölçeğine göre göreli puana (z) çevrilir ve ±1 ile sınırlanır.
 * 2. Oy verenin belirli bir oyuncuya geçmişte süren eğilimi (kayırma/gıcıklık) oydan düşülür.
 * 3. Takımlar arası maçta oy verenin "A takımı − B takımı" farkı sınırlanır.
 * 4. Rakip payı ve uç oy atma sonrası ortalama + galibiyet etkisi = performans → maç puanı (1-10).
 * 5. Kart, "maç seviyesi + maç puanı" hedefine adım adım yaklaşır.
 *
 * Kapanan maç donar: saklanan kart durumunun üstüne bir kez işlenir (`applyMatch`).
 * Tüm geçmiş yalnızca formül değişince veya maç iptal edilince baştan oynatılır (`replay`).
 */

export type Team = "A" | "B";

export interface MatchPlayer {
  playerId: string;
  team: Team;
  /** Oy verebilir mi? Misafirler (hesabı olmayanlar) oy veremez. Varsayılan: evet */
  canVote?: boolean;
}

export interface Vote {
  voterId: string;
  targetId: string;
  /** 1-10 arası tam sayı */
  score: number;
}

export interface MvpVote {
  voterId: string;
  targetId: string;
}

export interface MatchInput {
  id: string;
  /** ISO tarih (oynanma); günlük sınır Türkiye gününe göre buna uygulanır */
  playedAt: string;
  /** ISO kapanış anı; haftalık sınır buna uygulanır. Boşsa oynanma anı (geçici sonuç, simülasyon) */
  closedAt?: string;
  players: MatchPlayer[];
  scoreA: number;
  scoreB: number;
  votes: Vote[];
  mvpVotes?: MvpVote[];
  /** İki takım da uygulamada (bağlı maç, tek oylama havuzu): rakip payı ve takım farkı sınırı uygulanır */
  linked?: boolean;
  /** Maçın karta etki çarpanı (0-1, varsayılan 1): takım maçı tam, grup ve iç maç `CASUAL_IMPORTANCE` */
  importance?: number;
}

export interface PlayerMatchResult {
  playerId: string;
  /** Göreli performans (0 = maç ortalaması) */
  performance: number;
  /** Kullanıcıya gösterilen maç puanı, 1-10, tek ondalık */
  matchScore: number;
  /** Sayılan oy sayısı (geçersiz sayılan oy verenler dahil değil) */
  votesReceived: number;
  /** Alınan oylara göre maçın etki ağırlığı, 0-1 */
  weight: number;
  outcome: "win" | "draw" | "loss";
}

export interface MatchResult {
  matchId: string;
  players: PlayerMatchResult[];
  mvpId: string | null;
}

export interface CardState {
  /** Ham kart (ondalıklı, 40-99). Ekranda `displayOverall` ile gösterilir */
  card: number;
  /** Karta sayılan maç sayısı */
  matches: number;
  /** Karta sayılan maçların oynanma günleri (`matchDay`); günlük sınır */
  playedDays: number[];
  /** Karta sayılan maçların kapanış günleri; haftalık sınır */
  closedDays: number[];
}

/** Maçın karta işlememe nedeni */
export type SkipReason = "roster" | "votes" | "day" | "week";

export interface AppliedPlayer extends PlayerMatchResult {
  /** null: maç karta işledi. Doluysa `weight` 0'dır ve kart değişmez */
  skipped: SkipReason | null;
  /** Ham kart, maçtan önce ve sonra */
  before: number;
  after: number;
}

export interface AppliedMatch {
  matchId: string;
  players: AppliedPlayer[];
  mvpId: string | null;
  /** Maçtaki oyuncuların yeni kart durumu */
  cards: Map<string, CardState>;
}

/** "oyVeren>hedef" → daha önce kapanmış maçlarda diğer oy verenlerden farkı (maç başına bir değer) */
export type PairHistory = Map<string, number[]>;

export const CONFIG = {
  /** Oy verenin dağılımı için alt sınır; çok dar aralıkta oy verenlerin farkları abartılmasın */
  MIN_VOTER_STD: 1.0,
  /** Bir oy verenin oylarının sayılması için en az kaç kişiyi puanlamış olması gerekir */
  MIN_VOTES_PER_VOTER: 3,
  /** Tek oyun göreli puan tavanı */
  Z_LIMIT: 1.0,
  /** Eğilim: aynı oy veren → hedef ikilisinde en az kaç geçmiş maç */
  BIAS_MIN_MATCHES: 3,
  /** Eğilim: bu ortalamanın altındaki fark normal kabul edilir */
  BIAS_THRESHOLD: 0.6,
  /** Eğilim: düzeltme n/(n+bu) ile çarpılır (az örnekte yumuşak) */
  BIAS_SHRINK: 1,
  /** Takım farkı: ılımlı takımın ortanca farkı için tavan */
  SIDE_CAP: 1.0,
  /** Takım farkı: kimse ılımlı farktan bundan fazla uzaklaşamaz */
  SIDE_LIMIT: 0.25,
  /** Takım farkı: bir takımdan bundan az kişi oy verdiyse herkesin farkı ±SIDE_LIMIT */
  SIDE_MIN_VOTERS: 2,
  /** Rakip payı: o oyuncuya oy veren her rakip için */
  RIVAL_SHARE_PER_VOTER: 0.15,
  /** Rakip payının üst sınırı */
  RIVAL_SHARE_MAX: 0.6,
  /** Bu sayı ve üstünde oy alan oyuncunun en yüksek ve en düşük oyu atılır */
  TRIM_THRESHOLD: 5,
  /** Galibiyet/mağlubiyet etkisi (göreli puan cinsinden) */
  RESULT_BONUS: 0.15,
  /** Maç puanı = SCORE_BASE + SCORE_SPREAD × performans, 1-10 */
  SCORE_BASE: 5,
  SCORE_SPREAD: 4,
  /** Oy verebilecek kişilerin en az bu oranı oy verdiyse katılım tam sayılır */
  FULL_WEIGHT_PARTICIPATION: 0.5,
  /** Bu kadar ve üstü oy alan oyuncunun maçı tam güvenle sayılır; altında orantılı azalır */
  FULL_TRUST_VOTES: 4,
  /** Bundan az oy alan oyuncunun maçı karta hiç sayılmaz */
  MIN_VOTES_RECEIVED: 2,
  /** Grup (topluluk) ve antrenman/iç maçlarının etkisi; takım maçı 1'dir */
  CASUAL_IMPORTANCE: 0.5,
  /** Herkesin başlangıç kartı; kart sınırları */
  OVR_BASE: 65,
  OVR_MIN: 40,
  OVR_MAX: 99,
  /** Hedef kart = maç seviyesi + OVR_PER_SCORE × (maç puanı − SCORE_BASE) */
  OVR_PER_SCORE: 6,
  /** Tam ağırlıklı maçta hedefe yaklaşma oranı; ilk maçlarda daha hızlı */
  STEP: 0.2,
  FIRST_STEPS: [1 / 3, 1 / 3, 1 / 4] as readonly number[],
  /** Sayılan EARLY_CAP_UNTIL. maçtan önce kart en fazla EARLY_CAP */
  EARLY_CAP: 79,
  EARLY_CAP_UNTIL: 8,
  /** İki taraflı maçta kadroda en az bu kadar kişi yoksa maç karta işlemez */
  MIN_ROSTER: 8,
  /**
   * WEEK_DAYS günde en fazla bu kadar maç karta işler (günde zaten yalnızca biri).
   * GEÇİCİ: sahte maça karşı; maç doğrulaması gelince (kitleye açılış) kaldırılacak.
   */
  MAX_PER_WEEK: 2,
  WEEK_DAYS: 7,
  /** Gösterimde OVR_BASE altındaki mesafe bununla çarpılır */
  LOW_DISPLAY_FACTOR: 0.6,
  /** Elle kapatma için oyu sayılan en az oy veren */
  MIN_CLOSE_VOTERS: 3,
  /** Geçici maç puanları için oyu sayılan en az oy veren */
  MIN_PROVISIONAL_VOTERS: 3,
  /** Bundan az maçı sayılmış kart henüz oturmamıştır (kalibrasyonda) */
  CALIBRATION_MATCHES: 5,
} as const;

export interface NormalizedVote {
  voterId: string;
  targetId: string;
  z: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const std = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const list = out.get(key(item));
    if (list) list.push(item);
    else out.set(key(item), [item]);
  }
  return out;
}

const pairKey = (voterId: string, targetId: string) => `${voterId}>${targetId}`;

/** Geçersiz oyları (kendine oy, maçta olmayan oyuncu, misafirin oyu, aralık dışı puan, tekrar) ayıklar. */
export function validVotes(match: MatchInput): Vote[] {
  const players = new Map(match.players.map((p) => [p.playerId, p]));
  const seen = new Set<string>();
  return match.votes.filter((v) => {
    const key = pairKey(v.voterId, v.targetId);
    if (seen.has(key)) return false;
    seen.add(key);
    const voter = players.get(v.voterId);
    return (
      v.voterId !== v.targetId &&
      !!voter &&
      voter.canVote !== false &&
      players.has(v.targetId) &&
      Number.isInteger(v.score) &&
      v.score >= 1 &&
      v.score <= 10
    );
  });
}

/**
 * 1. adım: her oyu, oy verenin kendi ölçeğine göre göreli puana çevirir.
 * 3'ten az kişi puanlayanın ve herkese aynı puanı verenin oyları hiç sayılmaz.
 */
export function normalizeVotes(match: MatchInput): NormalizedVote[] {
  const result: NormalizedVote[] = [];
  for (const [voterId, votes] of groupBy(validVotes(match), (v) => v.voterId)) {
    if (votes.length < CONFIG.MIN_VOTES_PER_VOTER) continue;
    const scores = votes.map((v) => v.score);
    const s = std(scores);
    if (s === 0) continue;
    const m = mean(scores);
    for (const v of votes) {
      const z = (v.score - m) / Math.max(s, CONFIG.MIN_VOTER_STD);
      result.push({ voterId, targetId: v.targetId, z: clamp(z, -CONFIG.Z_LIMIT, CONFIG.Z_LIMIT) });
    }
  }
  return result;
}

/**
 * Kapanan maçı eğilim geçmişine ekler: her oyun, aynı hedefe diğerlerinin verdiğinin ORTANCASINDAN farkı
 * (başka bir kötü niyetli oy ölçüyü kaydırmasın). Yalnızca en az 3 oy alan hedefler sayılır.
 */
export function recordPairs(history: PairHistory, match: MatchInput): void {
  for (const received of groupBy(normalizeVotes(match), (v) => v.targetId).values()) {
    if (received.length < 3) continue;
    const sorted = received.map((v) => v.z).sort((a, b) => a - b);
    for (const v of received) {
      const others = [...sorted];
      others.splice(others.indexOf(v.z), 1);
      const key = pairKey(v.voterId, v.targetId);
      const list = history.get(key);
      if (list) list.push(v.z - median(others));
      else history.set(key, [v.z - median(others)]);
    }
  }
}

/** 2. adım: süregelen eğilimi (kayırma veya gıcıklık) oydan düşer. */
export function correctBias(votes: NormalizedVote[], history: PairHistory): NormalizedVote[] {
  return votes.map((v) => {
    const diffs = history.get(pairKey(v.voterId, v.targetId));
    if (!diffs || diffs.length < CONFIG.BIAS_MIN_MATCHES) return v;
    const bias = mean(diffs);
    if (Math.abs(bias) < CONFIG.BIAS_THRESHOLD) return v;
    return { ...v, z: v.z - (bias * diffs.length) / (diffs.length + CONFIG.BIAS_SHRINK) };
  });
}

/**
 * 3. adım: oy verenin farkı (A takımına ortalama − B takımına ortalama), daha ılımlı takımın ortanca farkından
 * en fazla SIDE_LIMIT uzaklaşabilir. Bir takımdan yeterli oy veren yoksa herkesin farkı ±SIDE_LIMIT.
 * Kırpılan miktar iki takımın oylarına yarı yarıya dağıtılır (takım içi sıra değişmez).
 */
export function limitTeamGap(votes: NormalizedVote[], teamOf: Map<string, Team>): NormalizedVote[] {
  const gaps = new Map<string, number>();
  for (const [voterId, list] of groupBy(votes, (v) => v.voterId)) {
    const a = list.filter((v) => teamOf.get(v.targetId) === "A").map((v) => v.z);
    const b = list.filter((v) => teamOf.get(v.targetId) === "B").map((v) => v.z);
    if (a.length && b.length) gaps.set(voterId, mean(a) - mean(b));
  }
  const [a, b] = (["A", "B"] as const).map((team) =>
    [...gaps].filter(([voterId]) => teamOf.get(voterId) === team).map(([, gap]) => gap),
  );

  let center = 0;
  if (a.length >= CONFIG.SIDE_MIN_VOTERS && b.length >= CONFIG.SIDE_MIN_VOTERS) {
    const [ma, mb] = [median(a), median(b)];
    center = clamp(Math.abs(ma) <= Math.abs(mb) ? ma : mb, -CONFIG.SIDE_CAP, CONFIG.SIDE_CAP);
  }

  return votes.map((v) => {
    const gap = gaps.get(v.voterId);
    if (gap === undefined) return v;
    const shift = clamp(gap, center - CONFIG.SIDE_LIMIT, center + CONFIG.SIDE_LIMIT) - gap;
    const z = v.z + (teamOf.get(v.targetId) === "A" ? shift / 2 : -shift / 2);
    return { ...v, z: clamp(z, -CONFIG.Z_LIMIT, CONFIG.Z_LIMIT) };
  });
}

/**
 * Kendi takım / rakip takım oylarına sabit pay verir: rakip toplam ağırlığın `rivalShare`'ı,
 * kendi takım geri kalanı olur. Bir taraf boşsa diğer taraf tamamını alır.
 */
export function shareWeights(
  items: { z: number; w: number; rival: boolean }[],
  rivalShare: number | undefined,
): { z: number; w: number }[] {
  if (rivalShare === undefined) return items.map(({ z, w }) => ({ z, w }));
  const rivalSum = items.filter((i) => i.rival).reduce((a, i) => a + i.w, 0);
  const ownSum = items.filter((i) => !i.rival).reduce((a, i) => a + i.w, 0);
  const rivalTarget = ownSum === 0 ? 1 : rivalSum === 0 ? 0 : rivalShare;
  const ownTarget = 1 - rivalTarget;
  return items.map(({ z, w, rival }) => ({
    z,
    w: w * (rival ? (rivalSum ? rivalTarget / rivalSum : 0) : ownSum ? ownTarget / ownSum : 0),
  }));
}

/** Uç değerleri atarak ağırlıklı ortalama alır. */
function trimmedWeightedMean(items: { z: number; w: number }[]): number {
  const sorted = [...items].sort((a, b) => a.z - b.z);
  const kept = sorted.length >= CONFIG.TRIM_THRESHOLD ? sorted.slice(1, -1) : sorted;
  const totalW = kept.reduce((a, b) => a + b.w, 0);
  if (totalW === 0) return 0;
  return kept.reduce((a, b) => a + b.z * b.w, 0) / totalW;
}

function outcomeFor(team: Team, scoreA: number, scoreB: number) {
  if (scoreA === scoreB) return "draw" as const;
  const won = team === "A" ? scoreA > scoreB : scoreB > scoreA;
  return won ? ("win" as const) : ("loss" as const);
}

/** Performanstan maç puanı (1-10, yuvarlanmamış). */
export function scoreOf(performance: number): number {
  return clamp(CONFIG.SCORE_BASE + CONFIG.SCORE_SPREAD * performance, 1, 10);
}

/** MVP: en çok oyu alan; eşitlikte maç performansı yüksek olan. */
function pickMvp(match: MatchInput, players: PlayerMatchResult[]): string | null {
  const inMatch = new Set(match.players.map((p) => p.playerId));
  const seenVoters = new Set<string>();
  const counts = new Map<string, number>();
  for (const v of match.mvpVotes ?? []) {
    if (seenVoters.has(v.voterId)) continue;
    if (v.voterId === v.targetId) continue;
    if (!inMatch.has(v.voterId) || !inMatch.has(v.targetId)) continue;
    seenVoters.add(v.voterId);
    counts.set(v.targetId, (counts.get(v.targetId) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const perf = new Map(players.map((p) => [p.playerId, p.performance]));
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || (perf.get(b[0]) ?? 0) - (perf.get(a[0]) ?? 0),
  )[0][0];
}

/**
 * Tek maçın oyuncu bazında sonuçları (geçici sonuç da budur; kartlara dokunmaz).
 * `history`: yalnızca DAHA ÖNCE kapanmış maçlardan öğrenilen eğilimler.
 */
export function computeMatch(match: MatchInput, history: PairHistory = new Map()): MatchResult {
  const teamOf = new Map(match.players.map((p) => [p.playerId, p.team]));
  let votes = correctBias(normalizeVotes(match), history);
  if (match.linked) votes = limitTeamGap(votes, teamOf);
  const byTarget = groupBy(votes, (v) => v.targetId);
  const voters = match.players.filter((p) => p.canVote !== false).map((p) => p.playerId);

  const players: PlayerMatchResult[] = match.players.map((p) => {
    const items = (byTarget.get(p.playerId) ?? []).map((v) => ({
      z: v.z,
      w: 1,
      rival: teamOf.get(v.voterId) !== p.team,
    }));
    const rivals = items.filter((i) => i.rival).length;
    const received = shareWeights(
      items,
      match.linked ? Math.min(CONFIG.RIVAL_SHARE_MAX, CONFIG.RIVAL_SHARE_PER_VOTER * rivals) : undefined,
    );

    const outcome = outcomeFor(p.team, match.scoreA, match.scoreB);
    const bonus = outcome === "win" ? CONFIG.RESULT_BONUS : outcome === "loss" ? -CONFIG.RESULT_BONUS : 0;
    const performance = trimmedWeightedMean(received) + bonus;

    // Bu oyuncuya oy verebilecek kişi sayısı: oy hakkı olanlar, kendisi hariç.
    // Sabit bir eşik yok; yoksa misafirli küçük maçlarda hesabı olanlar hiç yeterli oya ulaşamaz.
    const possible = voters.filter((id) => id !== p.playerId).length;
    const weight =
      received.length < CONFIG.MIN_VOTES_RECEIVED
        ? 0
        : Math.min(1, received.length / possible / CONFIG.FULL_WEIGHT_PARTICIPATION) *
          Math.min(1, received.length / CONFIG.FULL_TRUST_VOTES) *
          (match.importance ?? 1);

    return {
      playerId: p.playerId,
      performance,
      matchScore: Math.round(scoreOf(performance) * 10) / 10,
      votesReceived: received.length,
      weight,
      outcome,
    };
  });

  return { matchId: match.id, players, mvpId: pickMvp(match, players) };
}

/** Türkiye saatine (+03:00, yaz saati yok) göre gün numarası */
export function matchDay(playedAt: string): number {
  return Math.floor((Date.parse(playedAt) + 3 * 3_600_000) / 86_400_000);
}

/**
 * Günlük sınır oynanma gününe, haftalık sınır kapanış gününe bakar: maç tarihi elle yazıldığından geriye tarih
 * atarak haftalık sınır aşılamaz. Maçlar kapanış sırasıyla işlendiği için pencere geriye doğrudur.
 */
function limitFor(state: CardState, playedDay: number, closedDay: number): SkipReason | null {
  if (state.playedDays.includes(playedDay)) return "day";
  const recent = state.closedDays.filter((d) => d > closedDay - CONFIG.WEEK_DAYS).length;
  return recent >= CONFIG.MAX_PER_WEEK ? "week" : null;
}

export const newCard = (): CardState => ({ card: CONFIG.OVR_BASE, matches: 0, playedDays: [], closedDays: [] });

/**
 * Kapanan maçı kartların üstüne işler. `states`: oyuncuların maç ÖNCESİ durumu (kaydı olmayan yeni kart sayılır).
 * Girdileri değiştirmez; çağıran `cards`'ı saklar ve maçı `recordPairs` ile eğilim geçmişine ekler.
 */
export function applyMatch(
  match: MatchInput,
  states: ReadonlyMap<string, CardState>,
  history: PairHistory = new Map(),
): AppliedMatch {
  const result = computeMatch(match, history);
  const stateOf = (id: string) => states.get(id) ?? newCard();
  // Maç seviyesi: oynayan herkesin (iki takım, misafirler dahil) maç öncesi kart ortalaması
  const level = mean(match.players.map((p) => stateOf(p.playerId).card));
  // Rakibi uygulamada olmayan maçta tek takım vardır; asgari kadro ondan istenmez
  const twoSided = new Set(match.players.map((p) => p.team)).size === 2;
  const shortRoster = twoSided && match.players.length < CONFIG.MIN_ROSTER;
  const playedDay = matchDay(match.playedAt);
  const closedDay = matchDay(match.closedAt ?? match.playedAt);

  const cards = new Map<string, CardState>();
  const players: AppliedPlayer[] = result.players.map((r) => {
    const state = stateOf(r.playerId);
    const skipped: SkipReason | null = shortRoster
      ? "roster"
      : r.weight === 0
        ? "votes"
        : limitFor(state, playedDay, closedDay);
    if (skipped) {
      cards.set(r.playerId, state);
      return { ...r, weight: 0, skipped, before: state.card, after: state.card };
    }
    const target = clamp(
      level + CONFIG.OVR_PER_SCORE * (scoreOf(r.performance) - CONFIG.SCORE_BASE),
      CONFIG.OVR_MIN,
      CONFIG.OVR_MAX,
    );
    const step = (CONFIG.FIRST_STEPS[state.matches] ?? CONFIG.STEP) * r.weight;
    const matches = state.matches + 1;
    let card = state.card + step * (target - state.card);
    if (matches < CONFIG.EARLY_CAP_UNTIL) card = Math.min(card, CONFIG.EARLY_CAP);
    cards.set(r.playerId, {
      card,
      matches,
      playedDays: [...state.playedDays, playedDay],
      closedDays: [...state.closedDays, closedDay],
    });
    return { ...r, skipped, before: state.card, after: card };
  });

  return { matchId: match.id, players, mvpId: result.mvpId, cards };
}

/** Tüm kapanmış maçları KAPANIŞ SIRASIYLA (verilen sıra) baştan oynatır. */
export function replay(matches: MatchInput[]): { cards: Map<string, CardState>; matchResults: AppliedMatch[] } {
  const cards = new Map<string, CardState>();
  const history: PairHistory = new Map();
  const matchResults = matches.map((match) => {
    const applied = applyMatch(match, cards, history);
    for (const [id, state] of applied.cards) cards.set(id, state);
    recordPairs(history, match);
    return applied;
  });
  return { cards, matchResults };
}

/**
 * Ham karttan ekranda görünen tam sayı. 65 altındaki mesafe küçültülür (en düşük görünen 50).
 * Sıralama, fark okları ve kart bunu; maç seviyesi ve hesap ham değeri kullanır.
 */
export function displayOverall(card: number): number {
  const shown =
    card < CONFIG.OVR_BASE ? CONFIG.OVR_BASE - (CONFIG.OVR_BASE - card) * CONFIG.LOW_DISPLAY_FACTOR : card;
  return Math.round(shown);
}

/**
 * Ekranda gösterilen ve ortalamalara giren maç puanı; yeterli oy alınmadıysa null.
 * Maçın karta işlememesi (kadro, gün ve hafta sınırı) puanı gizlemez.
 */
export const ratedScore = (r: { match_score: number; votes_received: number } | null | undefined) =>
  r && r.votes_received >= CONFIG.MIN_VOTES_RECEIVED ? r.match_score : null;

/** Kartı olan ama henüz oturmamış oyuncu */
export const isCalibrating = (matches: number) => matches > 0 && matches < CONFIG.CALIBRATION_MATCHES;

/** Hiç maçı olmayan oyuncunun kartı */
export const DEFAULT_OVERALL = CONFIG.OVR_BASE;
