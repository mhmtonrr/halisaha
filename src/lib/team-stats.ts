// Takım istatistikleri: rakibe karşı karne, form, seri, rakip bazlı geçmiş, puan tablosu.
// Saf fonksiyonlar (veritabanı yok) — src/lib/team-stats.test.ts ile test edilir.

export interface StatMatch {
  id: string;
  playedAt: string;
  /** Rakibe karşı maç (kendi içinde maçlar karneye girmez) */
  external: boolean;
  /** Skor açıklanmış mı (oylama veya kapanmış) */
  finished: boolean;
  /** score_a: bizim golümüz, score_b: rakibin */
  scoreFor: number;
  scoreAgainst: number;
  opponentGroupId: string | null;
  opponentName: string | null;
}

export type Outcome = "W" | "D" | "L";

export interface TeamRecord {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  /** 0-100 */
  winRate: number;
  /** 3-1-0 sistemi */
  points: number;
}

export const outcomeOf = (m: Pick<StatMatch, "scoreFor" | "scoreAgainst">): Outcome =>
  m.scoreFor > m.scoreAgainst ? "W" : m.scoreFor < m.scoreAgainst ? "L" : "D";

const emptyRecord = (): TeamRecord => ({
  played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0, winRate: 0, points: 0,
});

export function recordOf(matches: StatMatch[]): TeamRecord {
  const r = emptyRecord();
  for (const m of matches) {
    r.played++;
    r.goalsFor += m.scoreFor;
    r.goalsAgainst += m.scoreAgainst;
    if (m.scoreAgainst === 0) r.cleanSheets++;
    const o = outcomeOf(m);
    if (o === "W") r.won++;
    else if (o === "D") r.drawn++;
    else r.lost++;
  }
  r.winRate = r.played ? Math.round((r.won / r.played) * 100) : 0;
  r.points = r.won * 3 + r.drawn;
  return r;
}

/** Bitmiş rakip maçları, eskiden yeniye */
export function competitive<T extends StatMatch>(matches: T[]): T[] {
  return matches
    .filter((m) => m.external && m.finished)
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.id.localeCompare(b.id));
}

/** Son n maçın sonucu, en yeni solda */
export function form(matches: StatMatch[], n = 5): Outcome[] {
  return competitive(matches).slice(-n).reverse().map(outcomeOf);
}

/** Güncel seri: son maçlardan geriye doğru aynı sonuç kaç kez (ör. 3 galibiyet) */
export function streak(matches: StatMatch[]): { outcome: Outcome; length: number } | null {
  const results = form(matches, Infinity);
  if (!results.length) return null;
  const outcome = results[0];
  let length = 0;
  for (const r of results) {
    if (r !== outcome) break;
    length++;
  }
  return { outcome, length };
}

export interface MatchRecordList<T> {
  value: number;
  /** Rekoru paylaşan maçlar, yeniden eskiye */
  matches: T[];
}

export interface StreakRecord<T> {
  value: number;
  /** Aynı uzunluktaki seriler, yeniden eskiye */
  runs: { first: T; last: T }[];
}

/** En yüksek değere ulaşan maçlar; değer 0'sa rekor yok */
function topMatches<T extends StatMatch>(list: T[], value: (m: T) => number): MatchRecordList<T> | null {
  const top = Math.max(0, ...list.map(value));
  return top > 0 ? { value: top, matches: list.filter((m) => value(m) === top).reverse() } : null;
}

/** Koşulu sağlayan en uzun ardışık maç serisi (en az 2) */
function longestRun<T extends StatMatch>(list: T[], keep: (o: Outcome) => boolean): StreakRecord<T> | null {
  const runs: T[][] = [];
  let current: T[] = [];
  for (const m of list) {
    if (!keep(outcomeOf(m))) current = [];
    else {
      if (!current.length) runs.push(current);
      current.push(m);
    }
  }
  const value = Math.max(0, ...runs.map((r) => r.length));
  if (value < 2) return null;
  return {
    value,
    runs: runs
      .filter((r) => r.length === value)
      .map((r) => ({ first: r[0], last: r[r.length - 1] }))
      .reverse(),
  };
}

/** Takım rekorları: en farklı galibiyet/mağlubiyet, en gollü maç, galibiyet ve yenilmezlik serisi */
export function teamRecords<T extends StatMatch>(matches: T[]) {
  const list = competitive(matches);
  return {
    biggestWin: topMatches(list, (m) => m.scoreFor - m.scoreAgainst),
    biggestLoss: topMatches(list, (m) => m.scoreAgainst - m.scoreFor),
    mostGoals: topMatches(list, (m) => m.scoreFor + m.scoreAgainst),
    winStreak: longestRun(list, (o) => o === "W"),
    unbeaten: longestRun(list, (o) => o !== "L"),
  };
}

export interface HeadToHead<T extends StatMatch = StatMatch> extends TeamRecord {
  /** Takım hesabı varsa id'si; yoksa (elle yazılmış rakip) null */
  opponentGroupId: string | null;
  opponentName: string;
  lastPlayedAt: string;
  /** Bu rakiple maçlar, yeniden eskiye */
  matches: T[];
}

/** Rakip bazında karne; çok oynanan önce. Takımı olan rakipler id'ye, olmayanlar ada göre birleşir. */
export function headToHead<T extends StatMatch>(matches: T[]): HeadToHead<T>[] {
  const groups = new Map<string, T[]>();
  for (const m of competitive(matches)) {
    const key = m.opponentGroupId ?? `ad:${(m.opponentName ?? "Rakip").trim().toLocaleLowerCase("tr")}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups.values()]
    .map((ms) => {
      const last = ms[ms.length - 1];
      return {
        ...recordOf(ms),
        opponentGroupId: last.opponentGroupId,
        opponentName: (last.opponentName ?? "").trim() || "Rakip",
        lastPlayedAt: last.playedAt,
        matches: [...ms].reverse(),
      };
    })
    .sort((a, b) => b.played - a.played || b.lastPlayedAt.localeCompare(a.lastPlayedAt));
}

// ---------------------------------------------------------------------------
// Oyuncu satırları
// ---------------------------------------------------------------------------

export interface PlayerStatRow {
  playerId: string;
  name: string;
  played: number;
  goals: number;
  assists: number;
  saves: number;
  mvps: number;
  overall: number;
}

/** Oyuncu başına maç başı ortalama (gol/asist verimi) */
export const perMatch = (value: number, played: number) => (played ? Math.round((value / played) * 100) / 100 : 0);

// ---------------------------------------------------------------------------
// Puan tablosu
// ---------------------------------------------------------------------------

export interface TableRow extends PlayerStatRow {
  /** Takımın son maçındaki katkısı; o maçta oynamadıysa null */
  last: { goals: number; assists: number; ratingDelta: number } | null;
}

export interface TableRank extends TableRow {
  rank: number;
  /** Son maça göre sıra değişimi (artı: yükseldi); tabloya yeni girdiyse null */
  move: number | null;
}

const byTable = (a: PlayerStatRow, b: PlayerStatRow) =>
  b.overall - a.overall ||
  b.played - a.played ||
  b.goals - a.goals ||
  b.assists - a.assists ||
  a.name.localeCompare(b.name, "tr");

/** Oynamış oyuncular rating sırasında; önceki sıra, son maçın katkısı geri alınarak bulunur. */
export function leagueTable<T extends TableRow>(rows: T[]): (T & TableRank)[] {
  const before = rows
    .map((r) =>
      r.last
        ? {
            ...r,
            played: r.played - 1,
            goals: r.goals - r.last.goals,
            assists: r.assists - r.last.assists,
            overall: r.overall - r.last.ratingDelta,
          }
        : r,
    )
    .filter((r) => r.played > 0)
    .sort(byTable);
  const prev = new Map(before.map((r, i) => [r.playerId, i + 1]));
  return rows
    .filter((r) => r.played > 0)
    .sort(byTable)
    .map((r, i) => {
      const old = prev.get(r.playerId);
      return { ...r, rank: i + 1, move: old === undefined ? null : old - (i + 1) };
    });
}
