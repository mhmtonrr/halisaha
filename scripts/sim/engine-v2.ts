/**
 * Önerilen yeni puanlama motoru (DENEME): yalnızca simülasyonda kullanılır, canlı uygulama bunu çağırmaz.
 * Her katman `Opts` ile açılıp kapatılabilir; böylece hangisinin ne kazandırdığı ölçülür.
 */
import { CONFIG, shareWeights, toOverall, type MatchInput } from "../../src/lib/rating";

export interface Opts {
  /** Herkese aynı puanı verenin oyu hiç sayılmaz */
  dropFlat: boolean;
  /** Tek oyun göreli puan tavanı (0 = yok) */
  clip: number;
  /** Her uçtan atılan oy oranı (0 = eski kural: 5+ oyda birer tane) */
  trim: number;
  /** Oy veren güvenilirliği: en düşük ağırlık (1 = kapalı) */
  minReliability: number;
  /** Kişiye özel eğilim düzeltmesi (kapalıysa eski karşılıklı ikili tespiti de yok) */
  pairBias: boolean;
  /** Takımlar arası maçta iki tarafı ayrı dengele */
  perSide: boolean;
  /**
   * Taraf kayırma sınırı (0 = kapalı): oy verenin "A takımı − B takımı" farkı, daha ılımlı takımın ortanca
   * farkından en fazla bu kadar uzaklaşabilir. perSide'ın yumuşak hali.
   */
  sideLimit: number;
  /** Ilımlı ortancanın kendisi için mutlak tavan */
  sideCap: number;
  /** Ek korumalar (hepsi 0 = kapalı) */
  /** Maçın karta işlemesi için en az kaç kişi (bilgi taşıyan) oy vermiş olmalı */
  minVoters: number;
  /** Maçın karta işlemesi için kadroda en az kaç kişi olmalı */
  minRoster: number;
  /** Oyuncunun 7 günde karta sayılan en fazla maçı */
  perWeek: number;
  /** Oyuncunun aynı gün karta sayılan en fazla maçı */
  perDay: number;
  /** Bir maçın kartı en fazla kaç puan oynatabileceği */
  cap: number;
  /** Aynı çevre azalması: aynı kişiden aynı kişiye her önceki oy maçın ağırlığını 1/(1+k·n) yapar */
  circle: number;
  /** Çevre azalmasında yalnızca son bu kadar günün oyları sayılır (0 = tüm geçmiş) */
  circleDays: number;
  /** Eskime katsayısı (0 = canlıdaki 0,85); küçüldükçe kart yeni maçlara daha hızlı uyar */
  decay: number;
  /** Eğilim düzeltmesinin devreye girmesi için ikilinin en az maçı (0 = 3) */
  pairMin: number;
  /** Kalibrasyondaki (5 maçtan az) oyuncuya gelen oylar ortancadan en fazla bu kadar uzaklaşabilir (0 = kapalı) */
  earlyClip: number;
  /** Beklenti modeli: hedef = maç ortalaması + perScore × (maç puanı − 5); kart hedefe adım adım yaklaşır */
  card: null | CardRule;
  /** Rakip payı oy veren rakip sayısıyla büyür: kişi başı bu kadar, en fazla maçın rivalShare'i (0 = kapalı) */
  rivalPerVoter: number;
  /** İki takımdan da en az bu kadar kişi oy vermediyse takımlar kıyaslanmaz (her taraf kendi içinde dengelenir; 0 = kapalı) */
  soloMin: number;
  /** Bir taraftan 2den az oy veren varsa: oy veren takımın A-B farkı en fazla bu kadar sayılır (0 = kapalı) */
  soloCap: number;
  /** Galibiyet etkisi rakibin gücüne göre */
  strengthBonus: boolean;
  /** Eski maçlar yalnızca yeni maçın ağırlığı kadar zayıflar */
  weightedDecay: boolean;
  /**
   * Tasarımdaki sıra: eğilim yalnızca DAHA ÖNCE kapanmış maçlardan öğrenilip oydan düşülür,
   * takım farkı sınırı bundan sonra uygulanır
   */
  chrono?: boolean;
}

export const V2: Opts = {
  dropFlat: true,
  clip: 1.5,
  trim: 0.2,
  minReliability: 0.3,
  pairBias: true,
  perSide: true,
  sideLimit: 0,
  sideCap: 1,
  minVoters: 0,
  minRoster: 0,
  perWeek: 0,
  perDay: 0,
  cap: 0,
  circle: 0,
  circleDays: 0,
  decay: 0,
  pairMin: 0,
  rivalPerVoter: 0,
  soloMin: 0,
  soloCap: 0,
  earlyClip: 0,
  card: null,
  strengthBonus: true,
  weightedDecay: true,
};

/** Ölçüm sonrası ayar: işe yaramayan katmanlar kapalı, tek oy tavanı 1,0, taraf farkı sınırlı */
export const FINAL: Opts = {
  ...V2,
  clip: 1,
  trim: 0,
  minReliability: 1,
  perSide: false,
  sideLimit: 0.25,
};

/** Tasarımın birleşik hali (docs/puanlama-tasarimi.md); seçilen yayılım 4, motorun kendisi src/lib/rating-v2.ts */
export const combined = (spread: number, extra: Partial<Opts> = {}): Opts => ({
  ...FINAL,
  chrono: true,
  strengthBonus: false,
  rivalPerVoter: 0.15,
  soloCap: 0.25,
  minRoster: 8,
  perDay: 1,
  perWeek: 2,
  card: { spread, perScore: 6, step: 0.2, calibration: [1 / 3, 1 / 3, 1 / 4], capUntil: 8 },
  ...extra,
});

/** Ekranda gösterilen kart: 65 altındaki mesafe küçültülür */
export const shown = (card: number) => (card < 65 ? 65 - (65 - card) * 0.6 : card);

const P = {
  /** Eğilim/güvenilirlik için en az maç */
  MIN_HISTORY: 3,
  /** Bu farkın altındaki eğilim normal kabul edilir */
  BIAS_THRESHOLD: 0.6,
  /** Az örnekte düzeltmeyi yumuşatır */
  BIAS_SHRINK: 1,
  /** Güvenilirlik: ortancadan her birim sapma ağırlığı bu kadar düşürür */
  RELIABILITY_SLOPE: 1.5,
};

export interface CardRule {
  /** Maç puanı = 5 + spread × performans (1-10) */
  spread: number;
  /** Maç puanının her 1 puanı kaç kart puanı */
  perScore: number;
  /** Tam ağırlıklı maçta hedefe yaklaşma oranı */
  step: number;
  /** İlk maçların adımları (kalibrasyon) */
  calibration: number[];
  /** Bu kadar maçtan önce kart en fazla 79 */
  capUntil: number;
  /** Alt tarafı yumuşatma denemeleri: düşüşte adım çarpanı ve ortalama altı puanın katsayısı */
  downStep?: number;
  downPer?: number;
}

/** Her kart güncellemesini izlemek için (dağılım ve hız ölçümü) */
export type Trace = (playerId: string, card: number, score: number, counted: number) => void;

interface Z {
  voterId: string;
  targetId: string;
  z: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const std = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const push = <K, V>(map: Map<K, V[]>, k: K, v: V) => {
  const l = map.get(k);
  if (l) l.push(v);
  else map.set(k, [v]);
};

/** 1-2. katman: oy verene göre dengeleme (düz oylar atılır, tavan uygulanır, istenirse taraf bazında) */
function normalize(match: MatchInput, o: Opts): Z[] {
  const teamOf = new Map(match.players.map((p) => [p.playerId, p.team]));
  const byVoter = new Map<string, MatchInput["votes"]>();
  for (const v of match.votes) if (v.voterId !== v.targetId) push(byVoter, v.voterId, v);

  // İki takımlı oylamada bir taraftan yeterli oy veren yoksa takımlar arası fark oylardan çıkarılmaz
  const votersOf = (t: "A" | "B") => [...byVoter.keys()].filter((id) => teamOf.get(id) === t).length;
  const solo = !!o.soloMin && match.rivalShare !== undefined && Math.min(votersOf("A"), votersOf("B")) < o.soloMin;

  let out: Z[] = [];
  for (const [voterId, votes] of byVoter) {
    if (votes.length < CONFIG.MIN_VOTES_PER_VOTER) continue;
    if (o.dropFlat && std(votes.map((v) => v.score)) === 0) continue;
    let parts = [votes];
    if ((o.perSide || solo) && match.rivalShare !== undefined) {
      const own = votes.filter((v) => teamOf.get(v.targetId) === teamOf.get(voterId));
      const rival = votes.filter((v) => teamOf.get(v.targetId) !== teamOf.get(voterId));
      // Bir tarafta 3'ten az oy varsa o taraf tek başına dengelenemez: birlikte dengelenir
      if (own.length >= 3 && rival.length >= 3) parts = [own, rival];
    }
    for (const part of parts) {
      const scores = part.map((v) => v.score);
      const m = mean(scores);
      const s = Math.max(std(scores), CONFIG.MIN_VOTER_STD);
      for (const v of part) {
        const z = (v.score - m) / s;
        out.push({ voterId, targetId: v.targetId, z: o.clip ? clamp(z, -o.clip, o.clip) : z });
      }
    }
  }
  if (!o.chrono && o.sideLimit && !solo && match.rivalShare !== undefined) out = limitSides(out, teamOf, o);
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function limitSides(votes: Z[], teamOf: Map<string, "A" | "B">, o: Opts): Z[] {
  const byVoter = new Map<string, Z[]>();
  for (const v of votes) push(byVoter, v.voterId, v);
  const gaps = new Map<string, number>();
  for (const [voter, l] of byVoter) {
    const a = l.filter((v) => teamOf.get(v.targetId) === "A").map((v) => v.z);
    const b = l.filter((v) => teamOf.get(v.targetId) === "B").map((v) => v.z);
    if (a.length && b.length) gaps.set(voter, mean(a) - mean(b));
  }
  const lists = (["A", "B"] as const).map((t) => [...gaps].filter(([v]) => teamOf.get(v) === t).map(([, g]) => g));
  const solo = !!o.soloCap && Math.min(lists[0].length, lists[1].length) < 2;
  // Tek taraflı oylamada ölçü, kalabalık tarafın ortancasıdır
  const sides = (solo ? [lists[0].length >= lists[1].length ? lists[0] : lists[1]] : lists).filter((l) => l.length).map(median);
  if (!sides.length) return votes;
  const cap = solo ? o.soloCap : o.sideCap;
  const moderate = clamp(sides.sort((x, y) => Math.abs(x) - Math.abs(y))[0], -cap, cap);
  return votes.map((v) => {
    const g = gaps.get(v.voterId);
    if (g === undefined) return v;
    // Tek taraflı oylamada kimse tavanı aşamaz
    const shift = (solo ? clamp(g, -cap, cap) : clamp(g, moderate - o.sideLimit, moderate + o.sideLimit)) - g;
    const z = v.z + (teamOf.get(v.targetId) === "A" ? shift / 2 : -shift / 2);
    return { ...v, z: o.clip ? clamp(z, -o.clip, o.clip) : z };
  });
}

/** Bir maçta her oyun, aynı hedefe diğerlerinin verdiğinden farkı */
function deviations(votes: Z[], match: number) {
  const devs: { voterId: string; targetId: string; match: number; d: number }[] = [];
  const byTarget = new Map<string, Z[]>();
  for (const v of votes) push(byTarget, v.targetId, v);
  for (const received of byTarget.values()) {
    if (received.length < 3) continue;
    const sorted = received.map((r) => r.z).sort((a, b) => a - b);
    for (const v of received) {
      // Diğerlerinin ORTANCASI: başka bir kötü niyetli oy ölçüyü kaydırmasın
      const others = [...sorted];
      others.splice(others.indexOf(v.z), 1);
      devs.push({ voterId: v.voterId, targetId: v.targetId, match, d: v.z - median(others) });
    }
  }
  return devs;
}

/** 4-5. katman: geçmişten kişiye özel eğilim ve oy veren güvenilirliği */
function learn(all: Z[][], o: Opts) {
  const devs = all.flatMap(deviations);

  const bias = new Map<string, number>();
  if (o.pairBias) {
    const pairs = new Map<string, number[]>();
    for (const x of devs) push(pairs, `${x.voterId}>${x.targetId}`, x.d);
    for (const [key, d] of pairs) {
      if (d.length < (o.pairMin || P.MIN_HISTORY)) continue;
      const m = mean(d);
      if (Math.abs(m) >= P.BIAS_THRESHOLD) bias.set(key, (m * d.length) / (d.length + P.BIAS_SHRINK));
    }
  }

  const reliability = new Map<string, number>();
  if (o.minReliability < 1) {
    const byVoter = new Map<string, { d: number; match: number }[]>();
    for (const x of devs) {
      push(byVoter, x.voterId, { d: Math.abs(x.d - (bias.get(`${x.voterId}>${x.targetId}`) ?? 0)), match: x.match });
    }
    const score = new Map<string, number>();
    for (const [voter, l] of byVoter) {
      if (new Set(l.map((x) => x.match)).size >= P.MIN_HISTORY) score.set(voter, mean(l.map((x) => x.d)));
    }
    const sorted = [...score.values()].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1] ?? 0;
    for (const [voter, s] of score) {
      reliability.set(voter, clamp(1 - P.RELIABILITY_SLOPE * (s - median), o.minReliability, 1));
    }
  }
  return { bias, reliability };
}

/** 3. katman: iki uçtan oranlı atma */
function trimmedMean(items: { z: number; w: number }[], trim: number): number {
  const sorted = [...items].sort((a, b) => a.z - b.z);
  const n = sorted.length;
  const k = trim ? (n >= 4 ? Math.max(1, Math.round(n * trim)) : 0) : n >= CONFIG.TRIM_THRESHOLD ? 1 : 0;
  const kept = sorted.slice(k, n - k);
  const total = kept.reduce((a, b) => a + b.w, 0);
  return total ? kept.reduce((a, b) => a + b.z * b.w, 0) / total : 0;
}

export function computeV2(matches: MatchInput[], o: Opts = V2, trace?: Trace) {
  const ordered = [...matches].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const normalized = ordered.map((m) => normalize(m, o));
  const learned = o.chrono ? null : learn(normalized, o);
  const reliability = learned?.reliability ?? new Map<string, number>();
  /** chrono: o ana kadar kapanmış maçlardaki ikili sapmaları */
  const history = new Map<string, number[]>();

  const state = new Map<string, { w: number; wp: number }>();
  const raw = (id: string) => {
    const s = state.get(id);
    return s ? s.wp / (CONFIG.PRIOR_WEIGHT + s.w) : 0;
  };

  const counted = new Map<string, number[]>();
  const cards = new Map<string, { card: number; n: number }>();
  const cardOf = (id: string) => cards.get(id) ?? { card: CONFIG.OVR_BASE, n: 0 };
  const seenPairs = new Map<string, number[]>();

  ordered.forEach((match, i) => {
    const day = Math.floor(Date.parse(match.playedAt) / 86_400_000);
    const matchCounts =
      new Set(normalized[i].map((v) => v.voterId)).size >= o.minVoters && // Asgari kadro yalnızca iki taraflı maçta: rakibi uygulamada olmayan maçta tek taraf vardır
      (match.players.length >= o.minRoster || !match.players.some((p) => p.team === "B"));
    const teamOf = new Map(match.players.map((p) => [p.playerId, p.team]));
    const strength = (t: "A" | "B") => {
      const l = match.players.filter((p) => p.team === t).map((p) => raw(p.playerId));
      return l.length ? mean(l) : 0;
    };
    const expectedA = 1 / (1 + 10 ** (-(strength("A") - strength("B"))));
    const actualA = match.scoreA === match.scoreB ? 0.5 : match.scoreA > match.scoreB ? 1 : 0;
    const bonusA = o.strengthBonus
      ? 2 * CONFIG.RESULT_BONUS * (actualA - expectedA)
      : 2 * CONFIG.RESULT_BONUS * (actualA - 0.5);
    const voters = match.players.filter((p) => p.canVote !== false).map((p) => p.playerId);

    let votes = normalized[i];
    let bias = learned?.bias ?? new Map<string, number>();
    if (o.chrono) {
      if (o.pairBias) {
        votes = votes.map((v) => {
          const d = history.get(`${v.voterId}>${v.targetId}`);
          if (!d || d.length < (o.pairMin || P.MIN_HISTORY)) return v;
          const m = mean(d);
          return Math.abs(m) >= P.BIAS_THRESHOLD ? { ...v, z: v.z - (m * d.length) / (d.length + P.BIAS_SHRINK) } : v;
        });
        for (const x of deviations(normalized[i], i)) push(history, `${x.voterId}>${x.targetId}`, x.d);
      }
      if (o.sideLimit && match.rivalShare !== undefined) votes = limitSides(votes, teamOf, o);
      bias = new Map();
    }

    const results = match.players.map((p) => {
      const received = shareWeights(
        votes
          .filter((v) => v.targetId === p.playerId)
          .map((v) => ({
            z: v.z - (bias.get(`${v.voterId}>${v.targetId}`) ?? 0),
            w: reliability.get(v.voterId) ?? 1,
            rival: teamOf.get(v.voterId) !== p.team,
          })),
        o.rivalPerVoter && match.rivalShare !== undefined
          ? Math.min(
              match.rivalShare,
              o.rivalPerVoter * normalized[i].filter((v) => v.targetId === p.playerId && teamOf.get(v.voterId) !== p.team).length,
            )
          : match.rivalShare,
      );
      const bonus = p.team === "A" ? bonusA : -bonusA;
      if (o.earlyClip && received.length >= 3 && cardOf(p.playerId).n < 5) {
        const mid = median(received.map((r) => r.z));
        for (const r of received) r.z = clamp(r.z, mid - o.earlyClip, mid + o.earlyClip);
      }
      const performance = received.length ? trimmedMean(received, o.trim) + bonus : bonus;
      const possible = voters.filter((id) => id !== p.playerId).length;
      let weight =
        !matchCounts || received.length < CONFIG.MIN_VOTES_RECEIVED
          ? 0
          : Math.min(1, received.length / possible / CONFIG.FULL_WEIGHT_PARTICIPATION) *
            Math.min(1, received.length / CONFIG.FULL_TRUST_VOTES) *
            (match.importance ?? 1);
      if (o.circle && weight > 0) {
        const keys = normalized[i].filter((v) => v.targetId === p.playerId).map((v) => `${v.voterId}>${p.playerId}`);
        const recent = (k: string) => (seenPairs.get(k) ?? []).filter((d) => !o.circleDays || day - d <= o.circleDays);
        weight *= mean(keys.map((k) => 1 / (1 + o.circle * recent(k).length)));
        for (const k of keys) seenPairs.set(k, [...recent(k), day]);
      }
      if (weight > 0 && (o.perDay || o.perWeek)) {
        const days = counted.get(p.playerId) ?? [];
        const over =
          (o.perDay && days.filter((d) => d === day).length >= o.perDay) ||
          (o.perWeek && days.filter((d) => day - d < 7).length >= o.perWeek);
        if (over) weight = 0;
        else counted.set(p.playerId, [...days, day]);
      }
      return { id: p.playerId, performance, weight };
    });

    if (o.card) {
      const rule = o.card;
      // Maç ortalaması: oynayanların maç ÖNCESİ kartları
      const level = mean(match.players.map((p) => cardOf(p.playerId).card));
      const next = results.map((r) => {
        const s = cardOf(r.id);
        if (!r.weight) return { id: r.id, ...s };
        const score = clamp(5 + rule.spread * r.performance, 1, 10);
        const target = clamp(level + (score < 5 ? (rule.downPer ?? rule.perScore) : rule.perScore) * (score - 5), 40, 99);
        const step = (rule.calibration[s.n] ?? rule.step) * r.weight * (target < s.card ? (rule.downStep ?? 1) : 1);
        let card = s.card + step * (target - s.card);
        if (s.n + 1 < rule.capUntil) card = Math.min(card, 79);
        trace?.(r.id, card, score, s.n + 1);
        return { id: r.id, card, n: s.n + 1 };
      });
      for (const x of next) cards.set(x.id, { card: x.card, n: x.n });
      return;
    }

    for (const r of results) {
      const s = state.get(r.id) ?? { w: 0, wp: 0 };
      const decay = (o.decay || CONFIG.RECENCY_DECAY) ** (o.weightedDecay ? r.weight : 1);
      const next = { w: s.w * decay + r.weight, wp: s.wp * decay + r.weight * r.performance };
      if (o.cap) {
        const before = s.wp / (CONFIG.PRIOR_WEIGHT + s.w);
        const total = CONFIG.PRIOR_WEIGHT + next.w;
        const step = o.cap / CONFIG.OVR_SCALE;
        next.wp = clamp(next.wp / total, before - step, before + step) * total;
      }
      state.set(r.id, next);
    }
  });

  if (o.card) {
    // raw, ölçüm kodu 12 ile çarpınca kart puanı farkı çıkacak biçimde verilir
    return new Map(
      [...cards].map(([id, s]) => [id, { raw: (s.card - CONFIG.OVR_BASE) / CONFIG.OVR_SCALE, overall: Math.round(s.card) }]),
    );
  }
  return new Map([...state.keys()].map((id) => [id, { raw: raw(id), overall: toOverall(raw(id)) }]));
}
