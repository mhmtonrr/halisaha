// Grup (topluluk) istatistikleri: kendi aramızda maçların özeti ve oyuncu sıralaması.
// Saf fonksiyonlar (veritabanı yok).

export interface GroupMatchPlayer {
  playerId: string;
  team: "A" | "B";
  goals: number;
  assists: number;
  saves: number;
  mvp: boolean;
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
export function inPeriod(matches: GroupMatch[], period: Period, now = new Date()): GroupMatch[] {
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
