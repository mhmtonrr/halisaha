/**
 * Takımlar arası maçta rakip oyları: rakip oy vermezse / az kişi verirse / bir takım taraflıysa ne olur,
 * rakibin oyunun payı ne olmalı?  npx vite-node scripts/sim/rakip-sim.ts
 */
import type { MatchInput, Vote } from "../../src/lib/rating";
import { FINAL, combined, computeV2, type Opts } from "./engine-v2";

const SEEDS = 100;
const TEAMS = 6;
const SQUAD = 9;
const MATCHES = 36;
/** Rakip oyunun üst payı (ikinci tabloda değiştirilir) */
let computeShare = 0.6;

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
const NEW: Opts = { ...ENGINE, rivalPerVoter: 0.15, soloMin: 2 };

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
  const shuffle = <T>(xs: T[]) => {
    const l = [...xs];
    for (let i = l.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [l[i], l[j]] = [l[j], l[i]];
    }
    return l;
  };
  return { next, normal, shuffle };
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface Scenario {
  name: string;
  /** Her maçta rastgele bir takımın oy veren sayısı bununla sınırlanır */
  weakSide?: number;
  /** 0 numaralı takım hiç oy vermez */
  silentTeam?: boolean;
  /** 0 numaralı takım taraflı oy verir (kendine 9-10, rakibe 1-2) */
  biased?: boolean;
  /** ... ve karşısındaki takım hiç oy vermez */
  rivalSilent?: boolean;
  /** 0'ın rakibinden yalnızca bir kişi oy verir ve 0 takımındaki hedefe 1 basar */
  loneHater?: boolean;
  /** Ölçülen fark: 0 takımı oyuncuları veya tek hedef */
  measure?: "team" | "victim";
}

const SCENARIOS: Scenario[] = [
  { name: "İki takım da oy veriyor" },
  { name: "Her maçta bir takım hiç vermiyor", weakSide: 0 },
  { name: "Her maçta bir takımdan 1 kişi", weakSide: 1 },
  { name: "Her maçta bir takımdan 2 kişi", weakSide: 2 },
  { name: "Bir takım hiç oy vermiyor (onun kartı)", silentTeam: true, measure: "team" },
  { name: "Taraflı takım, rakip de veriyor", biased: true, measure: "team" },
  { name: "Taraflı takım, rakip vermiyor", biased: true, rivalSilent: true, measure: "team" },
  { name: "Tek rakip oy veriyor, 1 kişiye 1", loneHater: true, measure: "victim" },
];

function season(sc: Scenario, seed: number, dirty: boolean) {
  const r = rng(seed * 7919);
  const troll = rng(seed * 104729);
  const n = TEAMS * SQUAD;
  const boost = Array.from({ length: TEAMS }, () => r.normal() * 0.6);
  const skill = Array.from({ length: n }, (_, i) => r.normal() * 0.8 + boost[Math.floor(i / SQUAD)]);
  const style = Array.from({ length: n }, () => ({ base: 5 + r.next() * 3, spread: 0.8 + r.next() }));
  const matches: MatchInput[] = [];
  let schedule: number[][] = [];
  const VICTIM = 0;
  for (let m = 0; m < MATCHES; m++) {
    if (!schedule.length) {
      const t = r.shuffle([...Array(TEAMS).keys()]);
      schedule = [[t[0], t[1]], [t[2], t[3]], [t[4], t[5]]];
    }
    const teams = schedule.pop()!;
    const squads = teams.map((t) => {
      const l = r.shuffle([...Array(SQUAD).keys()].map((i) => t * SQUAD + i));
      // Hedef oyuncu takımının her maçında oynar
      return (t === 0 ? [VICTIM, ...l.filter((i) => i !== VICTIM)] : l).slice(0, 7);
    });
    const all = squads.flat();
    const perf = new Map(all.map((i) => [i, skill[i] + r.normal() * 0.7]));
    const avg = mean([...perf.values()]);
    const diff = mean(squads[0].map((i) => perf.get(i)!)) - mean(squads[1].map((i) => perf.get(i)!));
    const goals = (lambda: number) => {
      let k = 0;
      for (let p = r.next(); p > Math.exp(-lambda); p *= r.next()) k++;
      return k;
    };
    const weakIndex = r.next() < 0.5 ? 0 : 1;
    const zero = teams.indexOf(0);
    const votes: Vote[] = [];
    squads.forEach((squad, side) => {
      // Her takımda oy verecekler (katılım %70); senaryoya göre kısılır
      let voters = r.shuffle(squad).filter(() => r.next() < 0.7);
      if (sc.weakSide !== undefined && side === weakIndex) {
        voters = r.shuffle(squad).slice(0, sc.weakSide);
      }
      if (sc.silentTeam && teams[side] === 0) voters = [];
      const against = zero >= 0 && side !== zero;
      if (sc.rivalSilent && against) voters = [];
      if (sc.loneHater && against) voters = [squad[0]];
      // Taraflı takım ve gıcık her zaman oy verir
      if (sc.biased && teams[side] === 0 && voters.length < 5) voters = squad.slice(0, 5);
      for (const v of squad) {
        for (const t of all) {
          const noise = r.normal();
          const seen = r.next() > 0.08;
          if (t === v || !voters.includes(v)) continue;
          let s = Math.round(style[v].base + style[v].spread * (perf.get(t)! - avg) + noise);
          let sees = seen;
          if (dirty && sc.biased && teams[side] === 0) {
            s = squad.includes(t) ? (troll.next() < 0.5 ? 9 : 10) : troll.next() < 0.5 ? 1 : 2;
            sees = true;
          }
          if (dirty && sc.loneHater && against && t === VICTIM) {
            s = 1;
            sees = true;
          }
          if (sees) votes.push({ voterId: `p${v}`, targetId: `p${t}`, score: Math.min(10, Math.max(1, s)) });
        }
      }
    });
    matches.push({
      id: `m${m}`,
      playedAt: new Date(Date.UTC(2026, 0, 1 + 7 * Math.floor(m / 3), 0, m)).toISOString(),
      players: squads.flatMap((l, side) => l.map((i) => ({ playerId: `p${i}`, team: side ? ("B" as const) : ("A" as const) }))),
      scoreA: goals(5 * Math.exp(0.35 * diff)),
      scoreB: goals(5 * Math.exp(-0.35 * diff)),
      votes,
      rivalShare: computeShare,
      importance: 1,
    });
  }
  return { matches, skill };
}

function pearson(a: number[], b: number[]) {
  const ma = mean(a);
  const mb = mean(b);
  const cov = a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0);
  return cov / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
}
const ranks = (v: number[]) => {
  const s = v.map((value, i) => ({ value, i })).sort((p, q) => p.value - q.value);
  const out = new Array<number>(v.length);
  s.forEach((x, k) => (out[x.i] = k));
  return out;
};

/** acc: oyuncu sırası doğruluğu · team: takım ortalaması sırasının doğruluğu · delta: hedefin kart farkı */
function measure(sc: Scenario, o: Opts) {
  const acc: number[] = [];
  const team: number[] = [];
  const delta: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const w = season(sc, seed, true);
    const r = computeV2(w.matches, o);
    const raw = w.skill.map((_, i) => r.get(`p${i}`)?.raw ?? 0);
    acc.push(pearson(ranks(raw), ranks(w.skill)));
    const byTeam = (xs: number[]) => Array.from({ length: TEAMS }, (_, t) => mean(xs.slice(t * SQUAD, (t + 1) * SQUAD)));
    team.push(pearson(byTeam(raw), byTeam(w.skill)));
    if (sc.measure) {
      // Karşılaştırma: aynı dünya, herkes dürüst (sessiz takım senaryosunda: o takım da oy veriyor)
      const base = season(sc.silentTeam ? SCENARIOS[0] : sc, seed, false);
      const c = computeV2(base.matches, o);
      const ids = sc.measure === "victim" ? [0] : [...Array(SQUAD).keys()];
      delta.push(mean(ids.map((i) => 12 * ((r.get(`p${i}`)?.raw ?? 0) - (c.get(`p${i}`)?.raw ?? 0)))));
    }
  }
  return { acc: mean(acc), team: mean(team), delta: delta.length ? mean(delta) : null };
}

const table = (title: string, head: string[], rows: string[][]) => {
  console.log(`\n${title}\n\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
  for (const r of rows) console.log(`| ${r.join(" | ")} |`);
};
const cell = (sc: Scenario, o: Opts) => {
  const r = measure(sc, o);
  const d = r.delta === null ? "" : ` · ${r.delta > 0 ? "+" : ""}${r.delta.toFixed(1)}`;
  return `${r.acc.toFixed(3)} / ${r.team.toFixed(2)}${d}`;
};

const RULES: [string, Opts][] = [
  ["Mevcut taslak", ENGINE],
  ["Pay oy verenle büyür", { ...ENGINE, rivalPerVoter: 0.15 }],
  ["Tek takımsa kıyas yok (<1)", { ...ENGINE, soloMin: 1 }],
  ["Tek takımsa kıyas yok (<2)", { ...ENGINE, soloMin: 2 }],
  ["Tek takımsa kıyas yok (<3)", { ...ENGINE, soloMin: 3 }],
  ["İKİ KURAL (pay + <2)", NEW],
  ["İki kural (pay + <3)", { ...ENGINE, rivalPerVoter: 0.15, soloMin: 3 }],
  ...[0.1, 0.25, 0.5, 0.75].map((c): [string, Opts] => [`pay + yumuşak sınır ${c}`, { ...ENGINE, rivalPerVoter: 0.15, soloCap: c }]),
];
if (process.argv.includes("son")) {
  table(
    "Birleşik tasarım. Hücre: oyuncu doğruluğu / takım doğruluğu · hedefin kart farkı",
    ["Senaryo", "Yayılım 3,5", "Yayılım 4", "Yayılım 4,35"],
    SCENARIOS.map((s) => [s.name, ...[3.5, 4, 4.35].map((x) => cell(s, combined(x)))]),
  );
  process.exit(0);
}

table(
  "1) İki yeni kural. Hücre: oyuncu doğruluğu / takım doğruluğu · hedefin kart farkı",
  ["Kural", ...SCENARIOS.map((s) => s.name)],
  RULES.map(([l, o]) => [l, ...SCENARIOS.map((s) => cell(s, o))]),
);

const SHARES = [0, 0.25, 0.4, 0.5, 0.6, 0.75, 1];
const picked = [0, 3, 5, 6, 7].map((i) => SCENARIOS[i]);
table(
  "2) Rakip oyunun payı (iki yeni kural açık; pay üst sınırı değişiyor, kişi başı payın dörtte biri)",
  ["Rakip payı", ...picked.map((s) => s.name)],
  SHARES.map((share) => [
    `%${share * 100}`,
    ...picked.map((s) => {
      const o: Opts = { ...NEW, rivalPerVoter: share / 4 || 1e-9 };
      // Maç girdisindeki pay üst sınırdır
      const original = computeShare;
      computeShare = share;
      const out = cell(s, o);
      computeShare = original;
      return out;
    }),
  ]),
);
