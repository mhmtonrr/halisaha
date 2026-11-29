/**
 * Örnek soru: gerçek seviyeleri farklı 7 kişilik bir takım, herkes 65'ten başlayıp rakiplerle oynarsa
 * kartlar kaç maçta ve nasıl ayrışır?  npx vite-node scripts/sim/takim-ornegi.ts
 */
import type { MatchInput, Vote } from "../../src/lib/rating";
import { FINAL, computeV2, type Opts } from "./engine-v2";

const SEEDS = 200;
const NAMES = ["A", "B", "C", "D", "E", "F", "G"];
/** Soruyu soranın gözündeki seviyeler; simülasyonda 10 kart puanı = 1 birim gerçek seviye farkı */
const BELIEF = [65, 65, 72, 72, 80, 80, 85];
const skillOf = (card: number) => (card - 70) / 10;
const RIVAL_TEAMS = 5;
const MATCHES = 40;
const AT = [1, 2, 4, 8, 12, 24, 40];

const ENGINE: Opts = {
  ...FINAL,
  minRoster: 8,
  perDay: 1,
  perWeek: 3,
  circle: 0.15,
  circleDays: 60,
  clip: 1,
  card: { spread: 3.5, perScore: 6, step: 0.2, calibration: [1 / 3, 1 / 3, 1 / 4], capUntil: 8 },
};

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(next() || 1e-12)) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function season(seed: number, rivalLevels: number[], participation: number, count = MATCHES) {
  const r = rng(seed);
  const ids = [...NAMES, ...Array.from({ length: RIVAL_TEAMS * 7 }, (_, i) => `r${i}`)];
  const skill = new Map(ids.map((id, i) => [id, i < 7 ? skillOf(BELIEF[i]) : skillOf(rivalLevels[(i - 7) % 7]) + r.normal() * 0.3]));
  const style = new Map(ids.map((id) => [id, { base: 5 + r.next() * 3, spread: 0.8 + r.next() }]));
  const matches: MatchInput[] = [];
  for (let m = 0; m < count; m++) {
    const t = Math.floor(r.next() * RIVAL_TEAMS);
    const rival = ids.slice(7 + t * 7, 14 + t * 7);
    const all = [...NAMES, ...rival];
    const perf = new Map(all.map((id) => [id, skill.get(id)! + r.normal() * 0.7]));
    const avg = mean([...perf.values()]);
    const diff = mean(NAMES.map((id) => perf.get(id)!)) - mean(rival.map((id) => perf.get(id)!));
    const goals = (lambda: number) => {
      let k = 0;
      for (let p = r.next(); p > Math.exp(-lambda); p *= r.next()) k++;
      return k;
    };
    const votes: Vote[] = [];
    for (const v of all) {
      if (r.next() >= participation) continue;
      const s = style.get(v)!;
      for (const target of all) {
        if (target === v || r.next() < 0.08) continue;
        const score = Math.round(s.base + s.spread * (perf.get(target)! - avg) + r.normal());
        votes.push({ voterId: v, targetId: target, score: Math.min(10, Math.max(1, score)) });
      }
    }
    matches.push({
      id: `m${m}`,
      playedAt: new Date(Date.UTC(2026, 0, 1 + 7 * m)).toISOString(),
      players: [...NAMES.map((id) => ({ playerId: id, team: "A" as const })), ...rival.map((id) => ({ playerId: id, team: "B" as const }))],
      scoreA: goals(5 * Math.exp(0.35 * diff)),
      scoreB: goals(5 * Math.exp(-0.35 * diff)),
      votes,
      rivalShare: 0.6,
      importance: 1,
    });
  }
  return matches;
}

function run(title: string, rivalLevels: number[], participation: number, opts: Opts) {
  const history: Record<string, number[]>[] = [];
  const scores = new Map<string, number[]>(NAMES.map((n) => [n, []]));
  for (let seed = 1; seed <= SEEDS; seed++) {
    const h: Record<string, number[]> = Object.fromEntries(NAMES.map((n) => [n, []]));
    computeV2(season(seed, rivalLevels, participation), opts, (id, card, score) => {
      if (!h[id]) return;
      h[id].push(card);
      scores.get(id)!.push(score);
    });
    history.push(h);
  }
  const at = (h: Record<string, number[]>, id: string, n: number) => h[id][Math.min(n, h[id].length) - 1] ?? 65;
  console.log(`\n### ${title}\n`);
  console.log(`| Oyuncu (senin gözünde) | Ort. maç puanı | ${AT.map((n) => `${n}. maç`).join(" | ")} | 12. maçta olası aralık |`);
  console.log(`|---|---|${AT.map(() => "---").join("|")}|---|`);
  NAMES.forEach((id, i) => {
    const l = history.map((h) => at(h, id, 12)).sort((a, b) => a - b);
    console.log(
      `| ${id} (${BELIEF[i]}) | ${mean(scores.get(id)!).toFixed(1)} | ${AT.map((n) => mean(history.map((h) => at(h, id, n))).toFixed(0)).join(" | ")} | ${l[Math.floor(l.length * 0.1)].toFixed(0)}-${l[Math.floor(l.length * 0.9)].toFixed(0)} |`,
    );
  });
  // Farklı seviyedeki her ikili için: kart sırası gerçek sırayla aynı mı?
  const correct = AT.map((n) => {
    let ok = 0;
    let all = 0;
    for (const h of history) {
      NAMES.forEach((a, i) =>
        NAMES.forEach((b, j) => {
          if (BELIEF[i] >= BELIEF[j]) return;
          all++;
          if (at(h, a, n) < at(h, b, n)) ok++;
        }),
      );
    }
    return `%${Math.round((100 * ok) / all)}`;
  });
  console.log(`| Sırası doğru ikili oranı | | ${correct.join(" | ")} | |`);
}

if (process.argv.includes("alt")) {
  softening();
  fakeNoRival();
} else {
run("Dengi rakipler, katılım %70", BELIEF, 0.7, ENGINE);
run("Zayıf rakipler (ortalama 65 seviyesi), katılım %70", [58, 60, 63, 65, 67, 70, 72], 0.7, ENGINE);
run("Güçlü rakipler (ortalama 80 seviyesi), katılım %70", [72, 75, 78, 80, 82, 85, 88], 0.7, ENGINE);
run("Dengi rakipler, katılım %40", BELIEF, 0.4, ENGINE);
}

/** Alt tarafı yumuşatma seçenekleri: kart değerleri ve uzun dönemde şişme */
function softening() {
  const rule = ENGINE.card!;
  const same = (x: number) => x;
  /** Yalnızca gösterim: 65 altındaki mesafe küçültülür; hesap değişmez */
  const shrink = (k: number) => (x: number) => (x < 65 ? 65 - (65 - x) * k : x);
  const options: [string, Opts, (x: number) => number][] = [
    ["Yumuşatma yok", ENGINE, same],
    ["Düşüş yarı hızda", { ...ENGINE, card: { ...rule, downStep: 0.5 } }, same],
    ["Ortalama altı katsayı 3,5", { ...ENGINE, card: { ...rule, downPer: 3.5 } }, same],
    ["Gösterimde 65 altı × 0,6", ENGINE, shrink(0.6)],
    ["Gösterimde 65 altı × 0,5", ENGINE, shrink(0.5)],
  ];
  const worlds: [string, number[]][] = [["dengi", BELIEF], ["güçlü", [72, 75, 78, 80, 82, 85, 88]]];
  console.log("\n| Seçenek | Rakip | A | C | E | G | Sıra (12. maç) | Herkesin ortalaması: 24 → 150 → 400 maç |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const [label, o, show] of options) {
    for (const [world, levels] of worlds) {
      const sums = [0, 0, 0, 0];
      let ok = 0, all = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const h: Record<string, number[]> = {};
        computeV2(season(seed, levels, 0.7, 24), o, (id, card) => void (h[id] ??= []).push(show(card)));
        ["A", "C", "E", "G"].forEach((id, i) => (sums[i] += h[id].at(-1)!));
        NAMES.forEach((a, i) => NAMES.forEach((b, j) => {
          if (BELIEF[i] >= BELIEF[j]) return;
          all++;
          if (h[a][Math.min(12, h[a].length) - 1] < h[b][Math.min(12, h[b].length) - 1]) ok++;
        }));
      }
      const drift = [24, 150, 400].map((n) => {
        const l: number[] = [];
        for (let seed = 1; seed <= 25; seed++) {
          const last = new Map<string, number>();
          computeV2(season(seed, levels, 0.7, n), o, (id, card) => void last.set(id, show(card)));
          l.push(...last.values());
        }
        return mean(l).toFixed(1);
      });
      console.log(`| ${label} | ${world} | ${sums.map((x) => (x / SEEDS).toFixed(0)).join(" | ")} | %${Math.round((100 * ok) / all)} | ${drift.join(" → ")} |`);
    }
  }
}

/** Rakibi uygulamada olmayan sahte takım maçları: bir oyuncuya 10, diğerlerine 5-6 */
function fakeNoRival() {
  console.log("\n| Sahte maç (rakip uygulamada yok, 12 gün üst üste) | Etki ağırlığı 1 | 0,5 | 0,25 |\n|---|---|---|---|");
  for (const size of [5, 7]) {
    const cells = [1, 0.5, 0.25].map((importance) => {
      const gains: number[] = [];
      for (let seed = 1; seed <= SEEDS; seed++) {
        const r = rng(seed);
        const ids = NAMES.slice(0, size);
        const matches: MatchInput[] = Array.from({ length: 12 }, (_, k) => ({
          id: `s${k}`,
          playedAt: new Date(Date.UTC(2026, 0, 1 + k)).toISOString(),
          players: ids.map((id) => ({ playerId: id, team: "A" as const })),
          scoreA: 9,
          scoreB: 1,
          votes: ids.flatMap((v) => ids.filter((t) => t !== v).map((t) => ({ voterId: v, targetId: t, score: t === "A" ? 10 : r.next() < 0.5 ? 5 : 6 }))),
          importance,
        }));
        gains.push(computeV2(matches, ENGINE).get("A")!.overall - 65);
      }
      return `+${mean(gains).toFixed(1)}`;
    });
    console.log(`| ${size} hesap | ${cells.join(" | ")} |`);
  }
}
