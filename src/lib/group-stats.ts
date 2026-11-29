// Grup (topluluk) istatistikleri: kendi aramızda maçların özeti ve oyuncu sıralaması.
// Saf fonksiyonlar (veritabanı yok).

export interface GroupMatchPlayer {
  playerId: string;
  team: "A" | "B";
  goals: number;
  assists: number;
  saves: number;
  mvp: boolean;
  /** Maç puanı; yeterli oy almadıysa null */
  score: number | null;
}

export interface GroupMatch {
  id: string;
  playedAt: string;
  venue: string | null;
  scoreA: number;
  scoreB: number;
  /** Misafirler dahil maçta oynayan herkes */
  players: GroupMatchPlayer[];
}

export const PERIODS = [
  { key: "tumu", label: "Tümü" },
  { key: "yil", label: "Bu yıl" },
  { key: "son10", label: "Son 10 maç" },
] as const;
export type Period = (typeof PERIODS)[number]["key"];

const yearOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul", year: "numeric" });

/** Dönemdeki maçlar, yeniden eskiye */
export function inPeriod<T extends { id: string; playedAt: string }>(matches: T[], period: Period, now = new Date()): T[] {
  const sorted = [...matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt) || b.id.localeCompare(a.id));
  if (period === "son10") return sorted.slice(0, 10);
  if (period === "yil") return sorted.filter((m) => yearOf(new Date(m.playedAt)) === yearOf(now));
  return sorted;
}

/** Skor farkı en fazla bu kadarsa maç "dengeli" sayılır */
export const BALANCED_DIFF = 2;

export function summaryOf(matches: GroupMatch[]) {
  const n = matches.length;
  const goals = matches.reduce((s, m) => s + m.scoreA + m.scoreB, 0);
  const attendance = matches.reduce((s, m) => s + m.players.length, 0);
  const balanced = matches.filter((m) => Math.abs(m.scoreA - m.scoreB) <= BALANCED_DIFF).length;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    matches: n,
    goals,
    goalsPerMatch: n ? round1(goals / n) : 0,
    avgPlayers: n ? round1(attendance / n) : 0,
    balanced,
    /** 0-100 */
    balancedRate: n ? Math.round((balanced / n) * 100) : 0,
  };
}

export interface Standing {
  playerId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** 3-1-0 */
  points: number;
  goals: number;
  assists: number;
  saves: number;
  mvps: number;
}

/** Sıralanabilir sütunlar (`?sirala=`) */
export const SORTS = {
  puan: "points",
  mac: "played",
  g: "won",
  b: "drawn",
  m: "lost",
  gol: "goals",
  asist: "assists",
  kurtaris: "saves",
  mvp: "mvps",
} as const satisfies Record<string, keyof Standing>;
export type Sort = keyof typeof SORTS;

const winRate = (s: Standing) => (s.played ? s.won / s.played : 0);

/** Varsayılan sıra: puan, galibiyet yüzdesi, gol, isim */
const byPoints = (a: Standing, b: Standing) =>
  b.points - a.points || winRate(b) - winRate(a) || b.goals - a.goals || a.name.localeCompare(b.name, "tr");

/** Verilen oyunculardan dönemde en az bir maç oynayanların tablosu; listede olmayanlar (misafir, ayrılan) girmez. */
export function standings(matches: GroupMatch[], players: { id: string; name: string }[], sort: Sort = "puan"): Standing[] {
  const rows = new Map<string, Standing>(
    players.map((p) => [p.id, { playerId: p.id, name: p.name, played: 0, won: 0, drawn: 0, lost: 0, points: 0, goals: 0, assists: 0, saves: 0, mvps: 0 }]),
  );
  for (const m of matches) {
    for (const p of m.players) {
      const r = rows.get(p.playerId);
      if (!r) continue;
      const diff = p.team === "A" ? m.scoreA - m.scoreB : m.scoreB - m.scoreA;
      r.played++;
      if (diff > 0) r.won++;
      else if (diff < 0) r.lost++;
      else r.drawn++;
      r.points += diff > 0 ? 3 : diff === 0 ? 1 : 0;
      r.goals += p.goals;
      r.assists += p.assists;
      r.saves += p.saves;
      if (p.mvp) r.mvps++;
    }
  }
  const key = SORTS[sort];
  return [...rows.values()].filter((r) => r.played > 0).sort((a, b) => b[key] - a[key] || byPoints(a, b));
}

// ---------------------------------------------------------------------------
// Rekorlar
// ---------------------------------------------------------------------------

export interface PlayerRecord {
  value: number;
  /** Rekoru paylaşanlar, yeniden eskiye; seride maç bağlantısı yoktur */
  holders: { playerId: string; name: string; matchId: string | null; playedAt: string }[];
}

/** En yüksek değer ve ona ulaşanların hepsi; en az `min` değilse rekor yok */
function best(entries: (PlayerRecord["holders"][number] & { value: number })[], min: number): PlayerRecord | null {
  const value = Math.max(0, ...entries.map((e) => e.value));
  if (value < min) return null;
  const holders = entries
    .filter((e) => e.value === value)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt) || a.name.localeCompare(b.name, "tr"));
  return { value, holders };
}

/** Oyuncu rekorları sadece verilen oyunculardan; en farklı skor tüm maçlardan. */
export function recordsOf(matches: GroupMatch[], players: { id: string; name: string }[]) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const oldest = [...matches].sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.id.localeCompare(b.id));

  const goals: Parameters<typeof best>[0] = [];
  const assists: Parameters<typeof best>[0] = [];
  const ratings: Parameters<typeof best>[0] = [];
  /** Oyuncunun süren galibiyet serisi ve en uzunu (oynamadığı maçlar seriyi bozmaz) */
  const streaks = new Map<string, { current: number; longest: number; endedAt: string }>();

  for (const m of oldest) {
    for (const p of m.players) {
      const name = names.get(p.playerId);
      if (name === undefined) continue;
      const entry = { playerId: p.playerId, name, matchId: m.id, playedAt: m.playedAt };
      goals.push({ ...entry, value: p.goals });
      assists.push({ ...entry, value: p.assists });
      // Ekranda tek ondalık görünür; eşitlik de ona göre
      if (p.score !== null) ratings.push({ ...entry, value: Math.round(p.score * 10) / 10 });
      const s = streaks.get(p.playerId) ?? { current: 0, longest: 0, endedAt: m.playedAt };
      const won = p.team === "A" ? m.scoreA > m.scoreB : m.scoreB > m.scoreA;
      s.current = won ? s.current + 1 : 0;
      if (won && s.current >= s.longest) {
        s.longest = s.current;
        s.endedAt = m.playedAt;
      }
      streaks.set(p.playerId, s);
    }
  }

  const diff = (m: GroupMatch) => Math.abs(m.scoreA - m.scoreB);
  const margin = Math.max(0, ...matches.map(diff));

  return {
    goals: best(goals, 1),
    assists: best(assists, 1),
    rating: best(ratings, 0.1),
    winStreak: best(
      [...streaks].map(([playerId, s]) => ({ playerId, name: names.get(playerId)!, matchId: null, playedAt: s.endedAt, value: s.longest })),
      2,
    ),
    margin: margin > 0 ? { value: margin, matches: [...oldest].reverse().filter((m) => diff(m) === margin) } : null,
  };
}

// ---------------------------------------------------------------------------
// İkililer
// ---------------------------------------------------------------------------

/** Aynı takımda oynayan iki oyuncu */
export interface Duo {
  a: { playerId: string; name: string };
  b: { playerId: string; name: string };
  played: number;
  won: number;
}

/** Karşı takımlarda oynayan iki oyuncu; `a` daha çok yenen taraf */
export interface Rivalry {
  a: { playerId: string; name: string };
  b: { playerId: string; name: string };
  played: number;
  aWon: number;
  bWon: number;
  lastPlayedAt: string;
}

/** Benim açımdan bir ortak ya da rakip */
export interface PairRow {
  playerId: string;
  name: string;
  played: number;
  /** Ortakta birlikte kazandığımız, rakipte onun beni yendiği maç */
  wins: number;
}

/**
 * İkililer: sadece verilen oyuncular. Maç eşiği yok, sayıyla sıralanır;
 * eşitlikte daha az maçta kazanan/yenen, karşılaşmada en yeni.
 */
export function pairsOf(matches: GroupMatch[], players: { id: string; name: string }[], myId: string) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const person = (id: string) => ({ playerId: id, name: names.get(id)! });
  const duos = new Map<string, Duo>();
  const rivalries = new Map<string, Rivalry>();

  for (const m of matches) {
    const list = m.players.filter((p) => names.has(p.playerId)).sort((a, b) => a.playerId.localeCompare(b.playerId));
    const winner = m.scoreA > m.scoreB ? "A" : m.scoreB > m.scoreA ? "B" : null;
    list.forEach((x, i) => {
      for (const y of list.slice(i + 1)) {
        const key = `${x.playerId}:${y.playerId}`;
        if (x.team === y.team) {
          const d = duos.get(key) ?? { a: person(x.playerId), b: person(y.playerId), played: 0, won: 0 };
          d.played++;
          if (winner === x.team) d.won++;
          duos.set(key, d);
        } else {
          const r = rivalries.get(key) ?? { a: person(x.playerId), b: person(y.playerId), played: 0, aWon: 0, bWon: 0, lastPlayedAt: m.playedAt };
          r.played++;
          if (winner === x.team) r.aWon++;
          else if (winner === y.team) r.bWon++;
          if (m.playedAt > r.lastPlayedAt) r.lastPlayedAt = m.playedAt;
          rivalries.set(key, r);
        }
      }
    });
  }

  const label = (p: { a: { name: string }; b: { name: string } }) => `${p.a.name} ${p.b.name}`;
  const byWins = (a: PairRow, b: PairRow) => b.wins - a.wins || a.played - b.played || a.name.localeCompare(b.name, "tr");

  const partners: PairRow[] = [];
  for (const d of duos.values()) {
    const other = d.a.playerId === myId ? d.b : d.b.playerId === myId ? d.a : null;
    if (other && d.won > 0) partners.push({ ...other, played: d.played, wins: d.won });
  }
  const rivals: PairRow[] = [];
  for (const r of rivalries.values()) {
    if (r.a.playerId === myId && r.bWon > 0) rivals.push({ ...r.b, played: r.played, wins: r.bWon });
    else if (r.b.playerId === myId && r.aWon > 0) rivals.push({ ...r.a, played: r.played, wins: r.aWon });
  }

  return {
    duos: [...duos.values()].filter((d) => d.won > 0).sort((a, b) => b.won - a.won || a.played - b.played || label(a).localeCompare(label(b), "tr")),
    rivalries: [...rivalries.values()]
      .map((r) => (r.bWon > r.aWon ? { ...r, a: r.b, b: r.a, aWon: r.bWon, bWon: r.aWon } : r))
      .sort((a, b) => b.played - a.played || b.lastPlayedAt.localeCompare(a.lastPlayedAt) || label(a).localeCompare(label(b), "tr")),
    partners: partners.sort(byWins),
    rivals: rivals.sort(byWins),
  };
}

// ---------------------------------------------------------------------------
// Katılım
// ---------------------------------------------------------------------------

export interface Attendance {
  playerId: string;
  name: string;
  played: number;
  /** Oyuncunun katılabileceği maç sayısı */
  eligible: number;
  /** 0-100 */
  rate: number;
  /** Son maçtan geriye üst üste katıldığı maç */
  streak: number;
  longest: number;
}

/**
 * Katılım: oyuncunun gruba girişinden (daha erken maçı varsa ilk maçından) sonraki maçlar sayılır.
 * `all` ilk maçı bulmak için tüm geçmiş, `matches` seçili dönem.
 */
export function attendanceOf(matches: GroupMatch[], all: GroupMatch[], players: { id: string; name: string; joinedAt: string }[]): Attendance[] {
  const time = (iso: string) => new Date(iso).getTime();
  const oldest = [...matches].sort((a, b) => time(a.playedAt) - time(b.playedAt) || a.id.localeCompare(b.id));
  const first = new Map<string, number>();
  for (const m of all) {
    for (const p of m.players) first.set(p.playerId, Math.min(first.get(p.playerId) ?? Infinity, time(m.playedAt)));
  }

  return players
    .map(({ id, name, joinedAt }) => {
      const from = Math.min(time(joinedAt), first.get(id) ?? Infinity);
      const row: Attendance = { playerId: id, name, played: 0, eligible: 0, rate: 0, streak: 0, longest: 0 };
      for (const m of oldest) {
        if (time(m.playedAt) < from) continue;
        row.eligible++;
        const came = m.players.some((p) => p.playerId === id);
        if (came) row.played++;
        row.streak = came ? row.streak + 1 : 0;
        row.longest = Math.max(row.longest, row.streak);
      }
      row.rate = row.eligible ? Math.round((row.played / row.eligible) * 100) : 0;
      return row;
    })
    .filter((r) => r.eligible > 0)
    .sort((a, b) => b.rate - a.rate || b.played - a.played || a.name.localeCompare(b.name, "tr"));
}
