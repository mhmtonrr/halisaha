import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_OVERALL, ratedScore } from "@/lib/rating";
import { cardSkills } from "@/lib/skills";
import { loadUserCards } from "@/lib/user-cards";
import { computeAttributes, recentForm, totals, type Attribute, type MatchRecord, type PlayerTotals } from "@/lib/attributes";

export type Position = "GK" | "DEF" | "MID" | "FWD";
export const POSITIONS: Position[] = ["GK", "DEF", "MID", "FWD"];

/** Kart üzerindeki kısa etiket */
export const POSITION_LABEL: Record<Position, string> = {
  GK: "KL",
  DEF: "DEF",
  MID: "OS",
  FWD: "FV",
};

export const POSITION_NAME: Record<Position, string> = {
  GK: "Kaleci",
  DEF: "Defans",
  MID: "Orta saha",
  FWD: "Forvet",
};

export type Foot = "L" | "R" | "B";
/** Müsaitlik günleri: 0 = Pazartesi … 6 = Pazar (profiles.available_days) */
export const DAY_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export const FOOT_NAME: Record<Foot, string> = { L: "Sol", R: "Sağ", B: "İki ayak" };

export interface GroupPlayer {
  id: string;
  display_name: string;
  /** Kartta görünen ad (profildeki kopya); boşsa display_name kullanılır */
  card_name: string | null;
  /** Kart fotoğrafı (profildeki kopya); misafirde/yoksa null */
  photo_url: string | null;
  user_id: string | null;
  /** Ödünç oyuncu: hesabı var, bir maça başvuruyla alındı ama takımın asıl kadrosunda değil */
  is_loan: boolean;
  /** Gruptan/takımdan ayrılmış (kayıt geçmiş için kalır); aktif üye sayılmaz */
  left_at: string | null;
  role: "captain" | "admin" | "organizer" | "member";
  position: Position | null;
  overall: number;
  matches_played: number;
  // Profil (misafirlerde boş)
  secondary_positions: Position[];
  preferred_foot: Foot | null;
  shirt_number: number | null;
  bio: string | null;
  city: string | null;
  district: string | null;
  /** Profil Keşfet'e açık mı (dışarıdan bakan profiline gidebilir); misafirde false */
  discoverable: boolean;
  /** Oylamayla oluşan yetenek değerleri (anahtar → değer); oy yoksa boş */
  stored_skills: Record<string, number | null>;
}

type RatingRow = { overall: number; matches_played: number };
type ProfileRow = {
  secondary_positions: Position[] | null;
  preferred_foot: Foot | null;
  shirt_number: number | null;
  bio: string | null;
  city: string | null;
  district: string | null;
  discoverable: boolean | null;
};

/** Asıl kadro: hesabı olan ve ödünç olmayan oyuncular (davetle/kodla katılanlar) */
export const isSquadMember = (p: { user_id: string | null; is_loan?: boolean; left_at?: string | null }) => !!p.user_id && !p.is_loan && !p.left_at;
/** Misafirler sekmesi: hesapsız misafirler ve ödünç oyuncular */
export const isGuestLike = (p: { user_id: string | null; is_loan?: boolean; left_at?: string | null }) => !isSquadMember(p);

/** Supabase 1-1 ilişkileri bazen nesne bazen dizi döndürür. */
export function one<T>(x: T | T[] | null | undefined): T | null {
  if (Array.isArray(x)) return x[0] ?? null;
  return x ?? null;
}

/**
 * Grubun oyuncuları. Ayrılmış üyeler varsayılan olarak gelmez (listeler, kadro seçimi, sıralama); geçmiş maç ve
 * oyuncu sayfaları isimleri ve ratingleri göstermek için `includeLeft` ile ister.
 */
export async function getGroupPlayers(
  supabase: SupabaseClient,
  groupId: string,
  opts: { includeLeft?: boolean } = {},
): Promise<GroupPlayer[]> {
  let query = supabase
    .from("group_players")
    .select(
      "id, display_name, card_name, photo_url, user_id, is_loan, left_at, role, position, player_ratings(overall, matches_played), player_skills(skills), profiles(secondary_positions, preferred_foot, shirt_number, bio, city, district, discoverable)",
    )
    .eq("group_id", groupId);
  if (!opts.includeLeft) query = query.is("left_at", null);
  const { data, error } = await query;
  if (error) throw error;
  // Hesap sahiplerinin kartı user_ratings/user_skills'te (tek kaynak); misafirlerinki satıra bağlı tablolarda
  const cards = await loadUserCards(supabase, (data ?? []).map((p) => p.user_id));
  return (data ?? []).map((p) => {
    const card = p.user_id ? cards.get(p.user_id) : undefined;
    const r = card && !Number.isNaN(card.overall) ? card : one(p.player_ratings as RatingRow | RatingRow[] | null);
    const prof = one(p.profiles as ProfileRow | ProfileRow[] | null);
    const sk = card ? { skills: card.skills } : one(p.player_skills as { skills: Record<string, number | null> } | { skills: Record<string, number | null> }[] | null);
    return {
      id: p.id,
      display_name: p.display_name,
      card_name: (p.card_name as string | null) ?? null,
      photo_url: (p.photo_url as string | null) ?? null,
      user_id: p.user_id,
      is_loan: !!p.is_loan,
      left_at: (p.left_at as string | null) ?? null,
      role: p.role,
      position: p.position,
      overall: r?.overall ?? DEFAULT_OVERALL,
      matches_played: r?.matches_played ?? 0,
      secondary_positions: prof?.secondary_positions ?? [],
      preferred_foot: prof?.preferred_foot ?? null,
      shirt_number: prof?.shirt_number ?? null,
      bio: prof?.bio ?? null,
      city: prof?.city ?? null,
      district: prof?.district ?? null,
      discoverable: !!p.user_id && prof?.discoverable !== false,
      stored_skills: sk?.skills ?? {},
    };
  });
}

/**
 * API tek istekte en fazla 1000 satır döndürür (daha yüksek `.limit` işlemez); hepsini sayfa sayfa okur.
 * Sayfalar kaymasın diye sorgu benzersiz bir sırayla gelmeli.
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const SIZE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += SIZE) {
    const { data, error } = await page(from, from + SIZE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < SIZE) return out;
  }
}

/** Kapanmış maçlardan oyuncu başına maç kayıtları (yeniden eskiye). */
export async function getGroupHistory(
  supabase: SupabaseClient,
  groupId: string,
): Promise<Map<string, MatchRecord[]>> {
  type P = { player_id: string; team: string; goals: number; assists: number; saves: number; position: Position | null };
  type R = { player_id: string; match_score: number; votes_received: number; is_mvp: boolean };
  type M = {
    id: string;
    played_at: string;
    score_a: number | null;
    score_b: number | null;
    kind: "internal" | "external";
    opponent_name: string | null;
    match_players: P[];
    match_results: R[];
  };
  // Hız (2026-11-30): maçlardan başlanır, kadro ve sonuçlar maça gömülü gelir. Eskiden match_players/match_results'tan
  // `matches!inner` filtresiyle okunuyordu; RLS tüm tabloyu satır satır denetlediği için boş grupta bile ~1 sn sürüyordu.
  const matches = await fetchAll<M>((from, to) =>
    supabase
      .from("matches")
      .select(
        "id, played_at, score_a, score_b, kind, opponent_name, match_players(player_id, team, goals, assists, saves, position), match_results(player_id, match_score, votes_received, is_mvp)",
      )
      .eq("group_id", groupId)
      .eq("status", "closed")
      .order("id")
      .range(from, to),
  );

  const history = new Map<string, MatchRecord[]>();
  for (const m of matches) {
    const res = new Map((m.match_results ?? []).map((x) => [x.player_id, x]));
    for (const r of m.match_players ?? []) {
      const us = r.team === "A" ? (m.score_a ?? 0) : (m.score_b ?? 0);
      const them = r.team === "A" ? (m.score_b ?? 0) : (m.score_a ?? 0);
      const result = res.get(r.player_id);
      const list = history.get(r.player_id) ?? [];
      list.push({
        matchId: m.id,
        playedAt: m.played_at,
        goals: r.goals,
        assists: r.assists,
        saves: r.saves,
        outcome: us > them ? "win" : us < them ? "loss" : "draw",
        matchScore: ratedScore(result),
        mvp: result?.is_mvp ?? false,
        kind: m.kind ?? "internal",
        opponentName: m.opponent_name,
        position: r.position,
      });
      history.set(r.player_id, list);
    }
  }
  for (const list of history.values()) list.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  return history;
}

export interface PlayerSummary extends GroupPlayer {
  totals: PlayerTotals;
  attributes: Attribute[];
  /** Kartın 6 yeteneği (oylamadan; yoksa value null) */
  skills: { key: string; value: number | null }[];
  form: number | null;
  history: MatchRecord[];
}

/** Oyuncular + istatistikler + kart özellikleri, tek seferde. */
export async function getGroupSummaries(
  supabase: SupabaseClient,
  groupId: string,
  opts: { includeLeft?: boolean } = {},
): Promise<PlayerSummary[]> {
  const [players, history] = await Promise.all([
    getGroupPlayers(supabase, groupId, opts),
    getGroupHistory(supabase, groupId),
  ]);
  return players.map((p) => {
    const h = history.get(p.id) ?? [];
    return {
      ...p,
      history: h,
      totals: totals(h),
      attributes: computeAttributes(h, p.position === "GK"),
      skills: cardSkills(p.stored_skills, p.position === "GK"),
      form: recentForm(h),
    };
  });
}

/** Sıralama: önce maçı olanlar, sonra rating, sonra isim */
export function byRanking(a: GroupPlayer, b: GroupPlayer) {
  return (
    Number(b.matches_played > 0) - Number(a.matches_played > 0) ||
    b.overall - a.overall ||
    a.display_name.localeCompare(b.display_name, "tr")
  );
}

const TZ = "Europe/Istanbul";

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** <input type="datetime-local"> değerini Türkiye saatiyle yorumlar (UTC+3, yaz saati yok). */
export function parseLocalDateTime(value: string) {
  return new Date(`${value}:00+03:00`).toISOString();
}

/** Uygulamayı kullanmak için en küçük yaş (aydınlatma metninde de yazıyor: /privacy) */
export const MIN_AGE = 13;
export const MIN_BIRTH = "1940-01-01";

/** Bugün (Türkiye saati) tam MIN_AGE yaşını dolduranın doğum tarihi: bundan sonra doğan seçilemez */
export function maxBirthDate(now = new Date()) {
  const today = new Date(now.getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const md = today.slice(5) === "02-29" ? "02-28" : today.slice(5);
  return `${Number(today.slice(0, 4)) - MIN_AGE}-${md}`;
}

/** Doğum tarihi zorunlu: gerçek bir tarih, 1940'tan sonra ve en az MIN_AGE yaşında */
export function validBirthDate(birth: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return false;
  const d = new Date(`${birth}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== birth) return false;
  return birth >= MIN_BIRTH && birth <= maxBirthDate(now);
}

/** ISO zamanı Türkiye saatiyle datetime-local biçimine çevirir */
export function toLocalInput(iso: string) {
  return new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 16);
}
