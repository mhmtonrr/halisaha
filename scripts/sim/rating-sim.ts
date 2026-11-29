/**
 * Puanlama simülasyonu: gerçek seviyesi bilinen sahte oyuncular, kötü niyetli oy verme tipleri,
 * eski motor (src/lib/rating.ts) ile öneri (engine-v2.ts) karşılaştırması. Veritabanına dokunmaz.
 *
 *   npx vite-node scripts/sim/rating-sim.ts
 */
import { computeRatings, type MatchInput, type Vote } from "../../src/lib/rating";
import { replay } from "../../src/lib/rating-v2";
import { FINAL, V2, combined, computeV2, shown, type Opts } from "./engine-v2";

const SEEDS = 60;
/** Ayarı seçerken kullanılmayan dünyalarla doğrulamak için: SIM_OFFSET=1000 */
const OFFSET = Number(process.env.SIM_OFFSET ?? 0);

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

const score = (x: number) => Math.min(10, Math.max(1, Math.round(x)));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

type World = "grup" | "takim" | "dis";
type Kind = "all10" | "all1" | "random" | "hater" | "sharpHater" | "booster" | "clique" | "teamBias";

interface Scenario {
  name: string;
  world: World;
  /** Kötü niyetli oy verenler: oyuncu sırası → tip */
  trolls: Record<number, Kind>;
  /** Hedefler (gıcıklık/kayırma ölçülür) */
  victims?: number[];
  friends?: number[];
  participation?: number;
  /** Maç sayısı (varsayılan dünyaya göre) */
  total?: number;
  /** Takım başına kişi ("grup" ve "dis") */
  side?: number;
  /** Her maçta oynayan oyuncular */
  forced?: number[];
  /** Kötü niyetliler bu maçtan itibaren başlar */
  attackFrom?: number;
  /** Sahte maçlar: gerçek maçlardan sonra her gün bir tane; ilk oyuncu kayrılır */
  fake?: { ring: number; count: number };
  /** Maçların ortasında bu oyuncunun gerçek seviyesi artar (kartın tepki hızı ölçülür) */
  improve?: { player: number; by: number };
  /** İzlenen oyuncunun (improve.player) gerçek seviyesi sabitlenir */
  level?: number;
}

// Grup: 18 kişi, 24 maç, her maçta rastgele 14 kişi (7'ye 7). Takım: 6 takım × 9 kişi, 36 maç.
const SIZE = { grup: 18, takim: 54, dis: 12 };

function simulate(sc: Scenario, seed: number, withTrolls: boolean) {
  const world = rng(seed * 7919 + ({ grup: 1, takim: 2, dis: 4 })[sc.world]);
  const troll = rng(seed * 104729 + 3);
  const n = SIZE[sc.world];
  const teamBoost = sc.world === "takim" ? Array.from({ length: 6 }, () => world.normal() * 0.6) : [];
  const skill = Array.from({ length: n }, (_, i) => world.normal() * (sc.world === "takim" ? 0.8 : 1) + (teamBoost[Math.floor(i / 9)] ?? 0));
  if (sc.level !== undefined && sc.improve) skill[sc.improve.player] = sc.level;
  const style = Array.from({ length: n }, () => ({ base: 5 + world.next() * 3, spread: 0.8 + world.next() }));
  const matches: MatchInput[] = [];
  const total = sc.total ?? (sc.world === "takim" ? 36 : 24);
  const side = sc.side ?? 7;
  let schedule: number[][] = [];

  for (let m = 0; m < total; m++) {
    let a: number[], b: number[];
    if (sc.world !== "takim") {
      const forced = sc.forced ?? [];
      const rest = world.shuffle([...Array(n).keys()].filter((i) => !forced.includes(i)));
      // "dis": rakip uygulamada yok, yalnızca kendi takımımız var
      const pool = world.shuffle([...forced, ...rest].slice(0, sc.world === "dis" ? side : side * 2));
      a = pool.slice(0, side);
      b = pool.slice(side);
    } else {
      if (!schedule.length) {
        const t = world.shuffle([0, 1, 2, 3, 4, 5]);
        schedule = [[t[0], t[1]], [t[2], t[3]], [t[4], t[5]]];
      }
      const [x, y] = schedule.pop()!;
      // Zorunlu oyuncular takımlarının her maçında oynar
      const forced = (i: number) => (sc.forced?.includes(i) ? 0 : 1);
      const squad = (t: number) => world.shuffle([...Array(9).keys()].map((i) => t * 9 + i)).sort((p, q) => forced(p) - forced(q)).slice(0, 7);
      a = squad(x);
      b = squad(y);
    }
    const all = [...a, ...b];
    const gain = (i: number) => (withTrolls && sc.improve?.player === i && m >= total / 2 ? sc.improve.by : 0);
    const perf = new Map(all.map((i) => [i, skill[i] + gain(i) + world.normal() * 0.7]));
    const avg = mean([...perf.values()]);
    const diff = mean(a.map((i) => perf.get(i)!)) - (b.length ? mean(b.map((i) => perf.get(i)!)) : world.normal() * 0.5);
    const goals = (lambda: number) => {
      let k = 0;
      for (let p = world.next(); p > Math.exp(-lambda); p *= world.next()) k++;
      return k;
    };

    const votes: Vote[] = [];
    for (const v of all) {
      // Dünya akışı her koşuda aynı tüketilir; kötü niyetli oy yalnızca dürüst oyun yerine yazılır
      const votes_ = world.next() < (sc.participation ?? 0.7);
      const honest = all.map((t) => ({
        t,
        s: score(style[v].base + style[v].spread * (perf.get(t)! - avg) + world.normal()),
        seen: world.next() > 0.08,
      }));
      const kind = m >= (sc.attackFrom ?? 0) ? sc.trolls[v] : undefined;
      if (!votes_ && !sc.trolls[v]) continue;
      for (const h of honest) {
        if (h.t === v) continue;
        let s = h.s;
        let seen = h.seen;
        if (kind && withTrolls) {
          seen = true;
          const sameTeam = a.includes(v) === a.includes(h.t);
          if (kind === "all10") s = 10;
          else if (kind === "all1") s = 1;
          else if (kind === "random") s = 1 + Math.floor(troll.next() * 10);
          else if (kind === "hater" && sc.victims?.includes(h.t)) s = 1;
          else if (kind === "sharpHater") s = sc.victims?.includes(h.t) ? 1 : troll.next() < 0.5 ? 9 : 10;
          else if (kind === "booster" && sc.friends?.includes(h.t)) s = 10;
          else if (kind === "clique" && sc.friends?.includes(h.t)) s = 10;
          else if (kind === "teamBias") s = sameTeam ? (troll.next() < 0.5 ? 9 : 10) : troll.next() < 0.5 ? 1 : 2;
        }
        if (seen) votes.push({ voterId: `p${v}`, targetId: `p${h.t}`, score: s });
      }
    }

    matches.push({
      id: `m${m}`,
      // Haftalık fikstür: grupta haftada 1 maç, ligde haftada bir tur (3 maç, her takım 1)
      playedAt: new Date(Date.UTC(2026, 0, 1 + 7 * (sc.world === "takim" ? Math.floor(m / 3) : m), 0, m)).toISOString(),
      players: [...a.map((i) => ({ playerId: `p${i}`, team: "A" as const })), ...b.map((i) => ({ playerId: `p${i}`, team: "B" as const }))],
      scoreA: goals(5 * Math.exp(0.35 * diff)),
      scoreB: goals(5 * Math.exp(-0.35 * diff)),
      votes,
      rivalShare: sc.world === "takim" ? 0.6 : undefined,
      importance: sc.world === "grup" ? 0.5 : 1,
    });
  }
  if (sc.fake && withTrolls) {
    const ring = [...Array(sc.fake.ring).keys()];
    const half = Math.ceil(ring.length / 2);
    for (let k = 0; k < sc.fake.count; k++) {
      matches.push({
        id: `sahte${k}`,
        playedAt: new Date(Date.UTC(2026, 0, 1 + 7 * total + k)).toISOString(),
        players: ring.map((i) => ({ playerId: `p${i}`, team: i < half ? ("A" as const) : ("B" as const) })),
        scoreA: 9,
        scoreB: 3,
        // Kayrılana 10, diğerlerine 5-6 (herkese aynı puan "bilgisiz" sayılırdı)
        votes: ring.flatMap((v) =>
          ring
            .filter((t) => t !== v)
            .map((t) => ({ voterId: `p${v}`, targetId: `p${t}`, score: t === 0 ? 10 : troll.next() < 0.5 ? 5 : 6 })),
        ),
        importance: 0.5,
      });
    }
  }
  return { matches, skill };
}

function spearman(x: number[], y: number[]) {
  const rank = (v: number[]) => {
    const s = v.map((value, i) => ({ value, i })).sort((p, q) => p.value - q.value);
    const r = new Array<number>(v.length);
    for (let i = 0; i < s.length; ) {
      let j = i;
      while (j < s.length && s[j].value === s[i].value) j++;
      for (let k = i; k < j; k++) r[s[k].i] = (i + j - 1) / 2;
      i = j;
    }
    return r;
  };
  const a = rank(x);
  const b = rank(y);
  const ma = mean(a);
  const mb = mean(b);
  const cov = a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0);
  return cov / Math.sqrt(a.reduce((s, v) => s + (v - ma) ** 2, 0) * b.reduce((s, v) => s + (v - mb) ** 2, 0));
}

type Engine = (m: MatchInput[]) => Map<string, { raw: number; overall: number }>;
const OLD: Engine = (m) => computeRatings(m).ratings;
const v2 = (o: Opts = V2): Engine => (m) => computeV2(m, o);

/**
 * doğruluk: rating sırasının gerçek seviye sırasına uyumu (0-1) · hedef: hedefin rating'inin, kötü niyet
 * olmasaydı olacağından farkı (puan) · sapma: kötü niyetli olmayanların rating'indeki ortalama oynama (puan)
 */
function measure(sc: Scenario, engine: Engine) {
  const acc: number[] = [];
  const victim: number[] = [];
  const friend: number[] = [];
  const drift: number[] = [];
  const spread: number[] = [];
  for (let seed = OFFSET + 1; seed <= OFFSET + SEEDS; seed++) {
    const dirty = simulate(sc, seed, true);
    const clean = simulate(sc, seed, false);
    const r = engine(dirty.matches);
    const c = engine(clean.matches);
    const ids = dirty.skill.map((_, i) => i).filter((i) => r.has(`p${i}`));
    // Ham değerle sıralanır; tam sayıya yuvarlama beraberlik üretmesin
    acc.push(spearman(ids.map((i) => r.get(`p${i}`)!.raw), ids.map((i) => dirty.skill[i])));
    const delta = (i: number) => 12 * ((r.get(`p${i}`)?.raw ?? 0) - (c.get(`p${i}`)?.raw ?? 0));
    for (const i of sc.victims ?? []) victim.push(delta(i));
    for (const i of sc.friends ?? []) friend.push(delta(i));
    drift.push(mean(ids.filter((i) => !sc.trolls[i]).map((i) => Math.abs(delta(i)))));
    const o = ids.map((i) => r.get(`p${i}`)!.overall);
    spread.push(Math.max(...o) - Math.min(...o));
  }
  const avg = (l: number[]) => (l.length ? mean(l) : null);
  return { acc: mean(acc), victim: avg(victim), friend: avg(friend), drift: mean(drift), spread: mean(spread) };
}

const many = (from: number, count: number, kind: Kind) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [from + i, kind])) as Record<number, Kind>;

const SCENARIOS: Scenario[] = [
  { name: "Grup · temiz", world: "grup", trolls: {} },
  { name: "Grup · temiz, az katılım (%40)", world: "grup", trolls: {}, participation: 0.4 },
  { name: "Grup · 4 kişi hep 10", world: "grup", trolls: many(0, 4, "all10") },
  { name: "Grup · 4 kişi hep 1", world: "grup", trolls: many(0, 4, "all1") },
  { name: "Grup · 4 kişi rastgele", world: "grup", trolls: many(0, 4, "random") },
  { name: "Grup · 2 gıcık → 1 kişi", world: "grup", trolls: many(0, 2, "hater"), victims: [10] },
  { name: "Grup · 2 sinsi gıcık (herkese 9-10, ona 1)", world: "grup", trolls: many(0, 2, "sharpHater"), victims: [10] },
  { name: "Grup · 4 gıcık → 1 kişi", world: "grup", trolls: many(0, 4, "hater"), victims: [10] },
  { name: "Grup · 2 kişi bir arkadaşı kayırıyor", world: "grup", trolls: many(0, 2, "booster"), friends: [10] },
  { name: "Grup · 4 kişilik çete birbirine 10", world: "grup", trolls: many(0, 4, "clique"), friends: [0, 1, 2, 3] },
  { name: "Grup · karışık (10'cu, rastgele, 2 gıcık)", world: "grup", trolls: { 0: "all10", 1: "random", 2: "hater", 3: "hater" }, victims: [10] },
  { name: "Grup · ÇOĞUNLUK 10 kişi → 1 kişi", world: "grup", trolls: many(0, 10, "hater"), victims: [12] },
  { name: "Takım · temiz", world: "takim", trolls: {} },
  { name: "Takım · bir takımda 4 taraflı oy", world: "takim", trolls: many(0, 4, "teamBias"), friends: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
  { name: "Takım · tüm takım taraflı", world: "takim", trolls: many(0, 9, "teamBias"), friends: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
];

const f = (x: number | null, d = 1) => (x === null ? "–" : `${x > 0 && d === 1 ? "+" : ""}${x.toFixed(d)}`);
const only = process.argv[2];

if (!only || only === "senaryo") {
  console.log(`\n${SEEDS} tekrar ortalaması. Her hücre: eski → son ayar\n`);
  console.log("| Senaryo | Doğruluk | Mağdur (puan) | Kayrılan (puan) | Diğerlerinde oynama | Kart aralığı |");
  console.log("|---|---|---|---|---|---|");
  for (const sc of SCENARIOS) {
    const a = measure(sc, OLD);
    const b = measure(sc, v2(FINAL));
    const pair = (x: number | null, y: number | null, d = 1) => (x === null ? "–" : `${f(x, d)} → ${f(y, d)}`);
    console.log(
      `| ${sc.name} | ${a.acc.toFixed(3)} → ${b.acc.toFixed(3)} | ${pair(a.victim, b.victim)} | ${pair(a.friend, b.friend)} | ${a.drift.toFixed(2)} → ${b.drift.toFixed(2)} | ${a.spread.toFixed(0)} → ${b.spread.toFixed(0)} |`,
    );
  }
}

// Katman katkısı: yeni motordan bir katman çıkarılınca (veya değeri değişince) ne oluyor?
const VARIANTS: [string, Opts][] = [
  ["SON AYAR", FINAL],
  ["SON AYAR − rakip gücü", { ...FINAL, strengthBonus: false }],
  ["Hepsi açık (ilk öneri)", V2],
  ["− düz oyu atma", { ...V2, dropFlat: false }],
  ["− tavan", { ...V2, clip: 0 }],
  ["tavan 1.0", { ...V2, clip: 1 }],
  ["tavan 2.0", { ...V2, clip: 2 }],
  ["− oranlı atma (eski kural)", { ...V2, trim: 0 }],
  ["atma %30", { ...V2, trim: 0.3 }],
  ["− güvenilirlik", { ...V2, minReliability: 1 }],
  ["güvenilirlik taban 0.1", { ...V2, minReliability: 0.1 }],
  ["− eğilim düzeltmesi", { ...V2, pairBias: false }],
  ["− taraf dengeleme", { ...V2, perSide: false }],
  ["taraf: kapalı", { ...V2, perSide: false }],
  ["taraf: sınır 0.25", { ...V2, perSide: false, sideLimit: 0.25 }],
  ["taraf: sınır 0.5", { ...V2, perSide: false, sideLimit: 0.5 }],
  ["taraf: sınır 1.0", { ...V2, perSide: false, sideLimit: 1 }],
  ["taraf: sınır 0.5, tavan 0.5", { ...V2, perSide: false, sideLimit: 0.5, sideCap: 0.5 }],
  ["taraf: sınır 0.5, tavan 2", { ...V2, perSide: false, sideLimit: 0.5, sideCap: 2 }],
  ["− rakip gücü bonusu", { ...V2, strengthBonus: false }],
  ["− ağırlıklı eskime", { ...V2, weightedDecay: false }],
];

if (!only || only === "katman") {
  const pick = (name: string) => SCENARIOS.find((s) => s.name.startsWith(name))!;
  const cases = [pick("Grup · temiz"), pick("Grup · 4 kişi hep 10"), pick("Grup · 2 sinsi"), pick("Grup · karışık"), pick("Grup · 4 kişi rastgele"), pick("Grup · 4 gıcık"), pick("Grup · 4 kişilik çete"), pick("Takım · temiz"), pick("Takım · bir takımda"), pick("Takım · tüm takım")];
  console.log("\nKatman katkısı (doğruluk · hedefteki kayma)\n");
  console.log(`| Ayar | ${cases.map((c) => c.name).join(" | ")} |`);
  console.log(`|---|${cases.map(() => "---").join("|")}|`);
  for (const [label, o] of VARIANTS) {
    const cells = cases.map((sc) => {
      const r = measure(sc, v2(o));
      const t = r.victim ?? r.friend;
      return `${r.acc.toFixed(3)}${t === null ? ` · ±${r.drift.toFixed(2)}` : ` · ${f(t)}`}`;
    });
    console.log(`| ${label} | ${cells.join(" | ")} |`);
  }
}

// Ek korumalar: her biri son ayarın üstüne tek tek eklenir
if (only === "koruma") {
  const add = (o: Partial<Opts>): Opts => ({ ...FINAL, ...o });
  const PROTECTIONS: [string, Opts][] = [
    ["Son ayar", FINAL],
    ["asgari 3 oy veren", add({ minVoters: 3 })],
    ["asgari 4 oy veren", add({ minVoters: 4 })],
    ["asgari 6 oy veren", add({ minVoters: 6 })],
    ["asgari kadro 8", add({ minRoster: 8 })],
    ["asgari kadro 10", add({ minRoster: 10 })],
    ["günde 1 · haftada 3", add({ perDay: 1, perWeek: 3 })],
    ["günde 1 · haftada 2", add({ perDay: 1, perWeek: 2 })],
    ["maç tavanı ±1", add({ cap: 1 })],
    ["maç tavanı ±2", add({ cap: 2 })],
    ["çevre azalması 0,1", add({ circle: 0.1 })],
    ["çevre azalması 0,3", add({ circle: 0.3 })],
    ["PAKET: kadro 10 · 3 oy · haftada 2 · ±2", add({ minRoster: 10, minVoters: 3, perDay: 1, perWeek: 2, cap: 2 })],
  ];
  const find = (name: string) => SCENARIOS.find((x) => x.name.startsWith(name))!;
  const attack = (name: string, extra: Partial<Scenario>): Scenario => ({
    name,
    world: "grup",
    trolls: many(0, 4, "hater"),
    victims: [10],
    forced: [10],
    ...extra,
  });
  const fake = (ring: number, count: number): Scenario => ({
    name: `Sahte: ${ring} kişi × ${count} maç`,
    world: "grup",
    trolls: {},
    friends: [0],
    fake: { ring, count },
  });
  const cases: Scenario[] = [
    find("Grup · temiz"),
    find("Takım · temiz"),
    { name: "Rakip yok 6 kişi, %50 katılım", world: "dis", trolls: {}, side: 6, participation: 0.5 },
    fake(4, 6),
    fake(6, 12),
    fake(10, 12),
    attack("Yeni oyuncu, ilk 2 maç, 4 gıcık", { total: 2 }),
    attack("Tek gecelik linç (4 gıcık)", { attackFrom: 23 }),
    attack("Tek gecelik linç (10 kişi)", { attackFrom: 23, trolls: many(0, 10, "hater") }),
    find("Grup · ÇOĞUNLUK"),
    find("Grup · 4 kişilik çete"),
  ];
  console.log("\nTemiz senaryoda doğruluk, saldırıda hedefin puan farkı\n");
  console.log(`| Koruma | ${cases.map((c) => c.name).join(" | ")} |`);
  console.log(`|---|${cases.map(() => "---").join("|")}|`);
  for (const [label, o] of PROTECTIONS) {
    const cells = cases.map((sc) => {
      const r = measure(sc, v2(o));
      const t = r.victim ?? r.friend;
      return t === null ? r.acc.toFixed(3) : f(t);
    });
    console.log(`| ${label} | ${cells.join(" | ")} |`);
  }

  // Gerçek maçların yüzde kaçı karta işliyor? (asgari oy veren sınırının bedeli)
  console.log("\nKarta işleyen gerçek maç oranı\n");
  console.log("| Maç tipi · katılım | 2 oy veren | 3 | 4 | 6 |\n|---|---|---|---|---|");
  for (const world of ["dis", "grup"] as const) {
    for (const side of [6, 7, 8]) {
      for (const participation of [0.3, 0.5, 0.7]) {
        const sc: Scenario = { name: "", world, trolls: {}, side, participation };
        const voters: number[] = [];
        for (let seed = 1; seed <= SEEDS; seed++) {
          for (const m of simulate(sc, seed, false).matches) voters.push(new Set(m.votes.map((v) => v.voterId)).size);
        }
        const share = (k: number) => `%${Math.round((100 * voters.filter((v) => v >= k).length) / voters.length)}`;
        const label = world === "dis" ? `${side} kişi, rakip uygulamada yok` : `${side}'ya ${side}`;
        console.log(`| ${label} · %${participation * 100} | ${[2, 3, 4, 6].map(share).join(" | ")} |`);
      }
    }
  }
}

// Seçilen paket ve uzun dönem bedeli
if (only === "paket") {
  const add = (o: Partial<Opts>): Opts => ({ ...FINAL, ...o });
  const base: Partial<Opts> = { minRoster: 8, minVoters: 3, perDay: 1, perWeek: 3 };
  const OPTIONS: [string, Opts][] = [
    ["Son ayar (korumasız)", FINAL],
    ["kadro 8 · 3 oy · haftada 3", add(base)],
    ["+ çevre 0,3 (tüm geçmiş)", add({ ...base, circle: 0.3 })],
    ["+ çevre 0,3 (son 60 gün)", add({ ...base, circle: 0.3, circleDays: 60 })],
    ["+ çevre 0,3 (son 30 gün)", add({ ...base, circle: 0.3, circleDays: 30 })],
    ["+ çevre 0,15 (son 60 gün)", add({ ...base, circle: 0.15, circleDays: 60 })],
    ["+ çevre 0,15 (son 30 gün)", add({ ...base, circle: 0.15, circleDays: 30 })],
  ];
  const find = (name: string) => SCENARIOS.find((x) => x.name.startsWith(name))!;
  const fake = (ring: number): Scenario => ({ name: `Sahte ${ring} kişi × 12`, world: "grup", trolls: {}, friends: [0], fake: { ring, count: 12 } });
  const long: Scenario = { name: "100 maç temiz", world: "grup", trolls: {}, total: 100 };
  const rise: Scenario = { name: "Gelişen oyuncu (100 maç)", world: "grup", trolls: {}, total: 100, forced: [10], friends: [10], improve: { player: 10, by: 1.5 } };
  const cases: Scenario[] = [
    find("Grup · temiz"),
    long,
    rise,
    find("Takım · temiz"),
    { name: "Rakip yok 6 kişi %50", world: "dis", trolls: {}, side: 6, participation: 0.5 },
    fake(4),
    fake(6),
    fake(10),
    find("Grup · 2 sinsi"),
    find("Grup · 4 gıcık"),
    find("Grup · 4 kişilik çete"),
    find("Grup · ÇOĞUNLUK"),
    find("Takım · tüm takım"),
  ];
  console.log("\nTemiz: doğruluk · kart aralığı. Saldırı ve gelişen oyuncu: puan farkı\n");
  console.log(`| Ayar | ${cases.map((c) => c.name).join(" | ")} |`);
  console.log(`|---|${cases.map(() => "---").join("|")}|`);
  for (const [label, o] of OPTIONS) {
    const cells = cases.map((sc) => {
      const r = measure(sc, v2(o));
      const t = r.victim ?? r.friend;
      return t === null ? `${r.acc.toFixed(3)} · ${r.spread.toFixed(0)}` : f(t);
    });
    console.log(`| ${label} | ${cells.join(" | ")} |`);
  }
}

// Kartın tepki hızı: 50. maçtan sonra seviyesi artan (her maçta oynayan) oyuncunun kartı kaç maçta ne kadar yükseliyor?
if (only === "hiz") {
  const pack: Partial<Opts> = { minRoster: 8, perDay: 1, perWeek: 3, circle: 0.3, circleDays: 60 };
  const add = (o: Partial<Opts>): Opts => ({ ...FINAL, ...o });
  const OPTIONS: [string, Opts][] = [
    ["korumasız", FINAL],
    ["paket", add(pack)],
    ["paket · çevre 0,15", add({ ...pack, circle: 0.15 })],
    ["paket · eskime 0,75", add({ ...pack, decay: 0.75 })],
    ["paket · eskime 0,65", add({ ...pack, decay: 0.65 })],
    ["paket · çevre 0,15 · eskime 0,75", add({ ...pack, circle: 0.15, decay: 0.75 })],
    ["paket · çevresiz", add({ ...pack, circle: 0 })],
    ["paket · çevresiz · eskime 0,75", add({ ...pack, circle: 0, decay: 0.75 })],
  ];
  const rise: Scenario = { name: "", world: "grup", trolls: {}, total: 100, forced: [10], improve: { player: 10, by: 1.5 } };
  const fake: Scenario = { name: "", world: "grup", trolls: {}, friends: [0], fake: { ring: 10, count: 12 } };
  const clean = SCENARIOS[0];
  const steps = [3, 5, 10, 20, 50];
  const worlds = Array.from({ length: SEEDS }, (_, k) => [simulate(rise, OFFSET + k + 1, true), simulate(rise, OFFSET + k + 1, false)]);
  console.log(`\n| Ayar | ${steps.map((x) => `${x} maç sonra`).join(" | ")} | Doğruluk | Sahte 10×12 | Gıcık 4 |`);
  console.log(`|---|${steps.map(() => "---").join("|")}|---|---|---|`);
  for (const [label, o] of OPTIONS) {
    const gains = steps.map((k) =>
      mean(
        worlds.map(([up, flat]) => {
          const at = (w: typeof up) => computeV2(w.matches.slice(0, 50 + k), o).get("p10")!.raw;
          return 12 * (at(up) - at(flat));
        }),
      ),
    );
    const c = measure(clean, v2(o));
    const g = measure(SCENARIOS.find((x) => x.name.startsWith("Grup · 4 gıcık"))!, v2(o));
    console.log(`| ${label} | ${gains.map((x) => f(x)).join(" | ")} | ${c.acc.toFixed(3)} | ${f(measure(fake, v2(o)).friend)} | ${f(g.victim)} |`);
  }
}

// Beklenti modeli: 5 = ortalama, hedef = maç ortalaması + 6 × (puan − 5), kalibrasyonlu adım
if (only === "kart") {
  const rule = { spread: 3, perScore: 6, step: 0.2, calibration: [1 / 3, 1 / 3, 1 / 4], capUntil: 8 };
  const pack: Partial<Opts> = { minRoster: 8, perDay: 1, perWeek: 3, circle: 0.15, circleDays: 60 };
  const card = (o: Partial<Opts> = {}, r: Partial<typeof rule> = {}): Opts => ({ ...FINAL, ...pack, clip: 1.5, ...o, card: { ...rule, ...r } });
  const OPTIONS: [string, Opts][] = [
    ["A · taslak (tavan 1,5, yayılım 3)", card()],
    ["B · tavan 1,0, yayılım 3,5", card({ clip: 1 }, { spread: 3.5 })],
    ["C · B + çevre azalmasız", card({ clip: 1, circle: 0 }, { spread: 3.5 })],
    ["D · B + eğilim 2 maçta", card({ clip: 1, pairMin: 2 }, { spread: 3.5 })],
    ["E · B + eğilim 1 maçta", card({ clip: 1, pairMin: 1 }, { spread: 3.5 })],
    ["F · B + ilk 5 maç ortanca sınırı 1,0", card({ clip: 1, earlyClip: 1 }, { spread: 3.5 })],
    ["G · B + ilk 5 maç ortanca sınırı 0,5", card({ clip: 1, earlyClip: 0.5 }, { spread: 3.5 })],
    ["H · D + F", card({ clip: 1, pairMin: 2, earlyClip: 1 }, { spread: 3.5 })],
    ["I · H + çevre azalmasız", card({ clip: 1, pairMin: 2, earlyClip: 1, circle: 0 }, { spread: 3.5 })],
    ["J · H, kalibrasyonsuz", card({ clip: 1, pairMin: 2, earlyClip: 1 }, { spread: 3.5, calibration: [] })],
  ];
  const find = (name: string) => SCENARIOS.find((x) => x.name.startsWith(name))!;
  const hate = (name: string, extra: Partial<Scenario>): Scenario => ({ name, world: "grup", trolls: many(0, 4, "hater"), victims: [10], forced: [10], ...extra });
  const fake = (ring: number): Scenario => ({ name: `Sahte ${ring}×12`, world: "grup", trolls: {}, friends: [0], fake: { ring, count: 12 } });
  const cases: Scenario[] = [
    find("Grup · temiz"),
    find("Takım · temiz"),
    hate("Yeni oyuncu 2 maç, 4 gıcık", { total: 2 }),
    hate("Yeni oyuncu 5 maç, 4 gıcık", { total: 5 }),
    find("Grup · 2 sinsi"),
    find("Grup · 4 gıcık"),
    find("Grup · 4 kişilik çete"),
    find("Grup · ÇOĞUNLUK"),
    find("Takım · tüm takım"),
    fake(6),
    fake(10),
  ];
  const table = (title: string, head: string[], rows: string[][]) => {
    console.log(`\n${title}\n\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
    for (const r of rows) console.log(`| ${r.join(" | ")} |`);
  };

  // 1) Doğruluk ve saldırılar
  const cell = (engine: Engine, sc: Scenario) => {
    const r = measure(sc, engine);
    const t = r.victim ?? r.friend;
    return t === null ? r.acc.toFixed(3) : f(t);
  };
  table(
    "1) Temizde doğruluk, saldırıda hedefin kart farkı",
    ["Ayar", ...cases.map((c) => c.name)],
    [["Bugünkü canlı", ...cases.map((c) => cell(OLD, c))], ...OPTIONS.map(([l, o]) => [l, ...cases.map((c) => cell(v2(o), c))])],
  );

  // 2) Hız: her maçta oynayan, gerçek seviyesi yüksek yeni oyuncu
  const speedRows: string[][] = [];
  const SKILLS = [1, 1.5, 2];
  for (const [label, o] of OPTIONS) {
    const row = [label];
    for (const world of ["takim-benzeri", "grup"] as const) {
      for (const level of SKILLS) {
        const at: number[][] = [[], [], [], []];
        const first80: number[] = [];
        const scores: number[] = [];
        for (let k = 1; k <= SEEDS; k++) {
          const w = simulate(
            { name: "", world: "grup", trolls: {}, total: 40, forced: [10], participation: 0.7, improve: { player: 10, by: 0 }, level },
            OFFSET + k,
            true,
          );
          // Takım benzeri: aynı oyunlar tam ağırlıkla
          const ms = world === "grup" ? w.matches : w.matches.map((m) => ({ ...m, importance: 1 }));
          let reached = 0;
          const history: number[] = [];
          computeV2(ms, o, (id, c, score, n) => {
            if (id !== "p10") return;
            history.push(c);
            scores.push(score);
            if (!reached && c >= 79.5) reached = n;
          });
          [4, 8, 12, 24].forEach((n, i) => at[i].push(history[Math.min(n, history.length) - 1] ?? 65));
          first80.push(reached || 99);
        }
        first80.sort((a, b) => a - b);
        const med = first80[first80.length >> 1];
        row.push(`${mean(scores).toFixed(1)}: ${at.map((x) => mean(x).toFixed(0)).join("/")} · ${med === 99 ? "–" : med}`);
      }
    }
    speedRows.push(row);
  }
  table(
    "2) Yeni ve iyi oyuncu: ortalama maç puanı: 4/8/12/24. maçtaki kart · 80'e ulaştığı maç (ortanca)",
    ["Ayar", ...["Takım", "Grup"].flatMap((w) => SKILLS.map((s) => `${w} seviye +${s}`))],
    speedRows,
  );

  // 3) Dağılım ve şişme: uzun sezon
  const distRows: string[][] = [];
  for (const [label, o] of OPTIONS.filter(([l]) => /^[ABCHI] /.test(l))) {
    for (const world of ["grup", "takim"] as const) {
      const cardsAt = (total: number) => {
        const all: number[] = [];
        const scores: number[] = [];
        for (let k = 1; k <= SEEDS; k++) {
          const w = simulate({ name: "", world, trolls: {}, total }, OFFSET + k, false);
          const r = computeV2(w.matches, o, (_, __, score) => scores.push(score));
          all.push(...[...r.values()].map((x) => x.overall));
        }
        return { all: all.sort((a, b) => a - b), scores };
      };
      const short = cardsAt(world === "grup" ? 24 : 36);
      const long = cardsAt(world === "grup" ? 150 : 225);
      const q = (l: number[], p: number) => l[Math.min(l.length - 1, Math.floor(p * l.length))];
      const share = (l: number[], k: number) => `%${((100 * l.filter((v) => v >= k).length) / l.length).toFixed(1)}`;
      distRows.push([
        `${label} · ${world === "grup" ? "grup" : "takım"}`,
        `${mean(short.all).toFixed(1)} → ${mean(long.all).toFixed(1)}`,
        `${q(long.all, 0)} / ${q(long.all, 0.1)} / ${q(long.all, 0.5)} / ${q(long.all, 0.9)} / ${q(long.all, 1)}`,
        share(long.all, 75),
        share(long.all, 80),
        share(long.all, 85),
        [6, 7, 8, 9].map((k) => share(long.scores, k)).join(" / "),
      ]);
    }
  }
  table(
    "3) Dağılım (uzun sezon) ve şişme",
    ["Ayar", "Ortalama kart (kısa → uzun)", "En düşük / %10 / orta / %90 / en yüksek", "75+", "80+", "85+", "Maç puanı 6+ / 7+ / 8+ / 9+"],
    distRows,
  );
}

// Birleşik son doğrulama: tasarımın tamamı, yalnızca yayılım değişiyor
if (only === "son") {
  const OPTIONS: [string, Opts][] = [
    ["Yayılım 3,5", combined(3.5)],
    ["Yayılım 4", combined(4)],
    ["Yayılım 4,35", combined(4.35)],
    ["4,35 · eğilim düzeltmesiz (kontrol)", combined(4.35, { pairBias: false })],
  ];
  const table = (title: string, head: string[], rows: string[][]) => {
    console.log(`\n${title}\n\n| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|`);
    for (const r of rows) console.log(`| ${r.join(" | ")} |`);
  };
  const find = (name: string) => SCENARIOS.find((x) => x.name.startsWith(name))!;
  const hate = (name: string, extra: Partial<Scenario>): Scenario => ({ name, world: "grup", trolls: many(0, 4, "hater"), victims: [10], forced: [10], ...extra });
  const fake = (ring: number): Scenario => ({ name: `Sahte ${ring} kişi × 12`, world: "grup", trolls: {}, friends: [0], fake: { ring, count: 12 } });
  const cases: Scenario[] = [
    find("Grup · temiz"),
    find("Takım · temiz"),
    find("Grup · 4 kişi hep 10"),
    find("Grup · 4 kişi rastgele"),
    hate("Yeni oyuncu 2 maç, 4 gıcık", { total: 2 }),
    find("Grup · 2 sinsi"),
    find("Grup · 4 gıcık"),
    find("Grup · 2 kişi bir"),
    find("Grup · 4 kişilik çete"),
    find("Grup · ÇOĞUNLUK"),
    find("Takım · bir takımda"),
    find("Takım · tüm takım"),
    fake(6),
    fake(8),
    fake(10),
  ];
  const cell = (engine: Engine, sc: Scenario) => {
    const r = measure(sc, engine);
    const t = r.victim ?? r.friend;
    return t === null ? r.acc.toFixed(3) : f(t);
  };
  const engines: [string, Engine][] = [["Bugünkü canlı", OLD], ...OPTIONS.map(([l, o]): [string, Engine] => [l, v2(o)])];
  table(
    "1) Temizde doğruluk, saldırıda hedefin kart farkı",
    ["Senaryo", ...engines.map(([l]) => l)],
    cases.map((sc) => [sc.name, ...engines.map(([, e]) => cell(e, sc))]),
  );

  const speed: string[][] = [];
  for (const world of ["takim", "grup"] as const) {
    for (const level of [0.5, 1, 1.5, 2, 2.5]) {
      const row = [`${world === "takim" ? "Takım" : "Grup"} +${level}`];
      for (const [, o] of OPTIONS.slice(0, 3)) {
        const at: number[][] = [[], [], [], [], []];
        const first80: number[] = [];
        const scores: number[] = [];
        for (let k = 1; k <= SEEDS; k++) {
          // Haftada 1 maç: takımda 40 hafta = 120 maçlık lig
          const w = simulate({ name: "", world, trolls: {}, total: world === "takim" ? 120 : 40, forced: [0], improve: { player: 0, by: 0 }, level }, OFFSET + k, true);
          let reached = 0;
          const history: number[] = [];
          computeV2(w.matches, o, (id, c, s, n) => {
            if (id !== "p0") return;
            history.push(c);
            scores.push(s);
            if (!reached && c >= 79.5) reached = n;
          });
          [4, 8, 12, 24, 40].forEach((n, i) => at[i].push(shown(history[Math.min(n, history.length) - 1] ?? 65)));
          first80.push(reached || 99);
        }
        first80.sort((a, b) => a - b);
        const q = (p: number) => {
          const v = first80[Math.floor(p * (first80.length - 1))];
          return v === 99 ? "–" : String(v);
        };
        const ten = (100 * scores.filter((s) => s >= 9.5).length) / scores.length;
        row.push(`${mean(scores).toFixed(1)} (%${ten.toFixed(1)}): ${at.map((x) => mean(x).toFixed(0)).join("/")} · ${q(0.1)}/${q(0.5)}/${q(0.9)}`);
      }
      speed.push(row);
    }
  }
  table(
    "2) Her hafta oynayan iyi oyuncu. Ort. maç puanı (9,5+ oranı): 4/8/12/24/40. maçta kart · 80'e ulaştığı maç (%10 / ortanca / %90)",
    ["Oyuncu", ...OPTIONS.slice(0, 3).map(([l]) => l)],
    speed,
  );

  const dist: string[][] = [];
  for (const [label, o] of OPTIONS.slice(0, 3)) {
    for (const world of ["grup", "takim"] as const) {
      const cards: number[] = [];
      const scores: number[] = [];
      for (let k = 1; k <= SEEDS; k++) {
        const w = simulate({ name: "", world, trolls: {}, total: world === "grup" ? 150 : 225 }, OFFSET + k, false);
        cards.push(...[...computeV2(w.matches, o, (_, __, s) => scores.push(s)).values()].map((x) => shown(x.overall)));
      }
      cards.sort((a, b) => a - b);
      const q = (p: number) => cards[Math.min(cards.length - 1, Math.floor(p * cards.length))].toFixed(0);
      const share = (l: number[], k: number) => `%${((100 * l.filter((v) => v >= k).length) / l.length).toFixed(1)}`;
      dist.push([
        `${label} · ${world}`,
        mean(cards).toFixed(1),
        [0, 0.1, 0.5, 0.9, 1].map(q).join(" / "),
        [75, 80, 85, 90].map((k) => share(cards, k)).join(" / "),
        [7, 8, 9, 9.5].map((k) => share(scores, k)).join(" / "),
        `%${((100 * scores.filter((v) => v <= 1.5).length) / scores.length).toFixed(1)}`,
      ]);
    }
  }
  table("3) Uzun sezon dağılımı (gösterilen kart)", ["Ayar", "Ortalama", "En düşük / %10 / orta / %90 / en yüksek", "75+ / 80+ / 85+ / 90+", "Maç puanı 7+ / 8+ / 9+ / 9,5+", "Maç puanı ≤1,5"], dist);
}

// Haftalık sınır seçimi (yayılım 4): sahte maçın etkisi ve sık oynayanın hızı
if (only === "hafta") {
  const limits = [0, 2, 3];
  const fake = (ring: number, count: number): Scenario => ({ name: "", world: "grup", trolls: {}, friends: [0], fake: { ring, count } });
  console.log("| Haftada en fazla | Sahte 8×12 (12 gün) | Sahte 10×12 | Sahte 10×30 (30 gün) | Haftada 4 maç oynayan +1,5: 80'e ulaştığı gün (ortanca / en hızlı %10) | Grup temiz |");
  console.log("|---|---|---|---|---|---|");
  for (const perWeek of limits) {
    const o = combined(4, { perWeek });
    const days: number[] = [];
    for (let k = 1; k <= SEEDS; k++) {
      const w = simulate({ name: "", world: "takim", trolls: {}, total: 120, forced: [0], improve: { player: 0, by: 0 }, level: 1.5 }, OFFSET + k, true);
      // Her takım haftada 4 maç: maç sırası korunup tarihler sıkıştırılır (günde 3 maçlık tur, 7 günde 4 tur)
      const ms = w.matches.map((m, i) => ({ ...m, playedAt: new Date(Date.UTC(2026, 0, 1 + Math.floor((Math.floor(i / 3) * 7) / 4), 0, i)).toISOString() }));
      let reached = 999;
      let index = -1;
      const own = ms.filter((m) => m.players.some((p) => p.playerId === "p0"));
      computeV2(ms, o, (id, c) => {
        if (id !== "p0") return;
        index++;
        if (reached === 999 && c >= 79.5) {
          // Sayılan maç sırası → gün: sınır yüzünden atlanan maçlar da hesaba katılır
          const counted: number[] = [];
          for (const m of own) {
            const d = Math.floor((Date.parse(m.playedAt) - Date.UTC(2026, 0, 1)) / 86_400_000);
            if (counted.includes(d) || (perWeek && counted.filter((x) => d - x < 7).length >= perWeek)) continue;
            counted.push(d);
          }
          reached = counted[index] ?? 999;
        }
      });
      days.push(reached);
    }
    days.sort((a, b) => a - b);
    const q = (p: number) => days[Math.floor(p * (days.length - 1))];
    console.log(`| ${perWeek || "sınırsız"} | ${f(measure(fake(8, 12), v2(o)).friend)} | ${f(measure(fake(10, 12), v2(o)).friend)} | ${f(measure(fake(10, 30), v2(o)).friend)} | ${q(0.5)} / ${q(0.1)} | ${measure(SCENARIOS[0], v2(o)).acc.toFixed(3)} |`);
  }
}

// Gerçek motor (src/lib/rating-v2.ts) ölçülen deneme motoruyla aynı kartı üretiyor mu?
if (only === "esdeger") {
  const cases: Scenario[] = [
    ...SCENARIOS,
    { name: "Sahte 10×30", world: "grup", trolls: {}, friends: [0], fake: { ring: 10, count: 30 } },
    { name: "Küçük kadro, rakip yok", world: "dis", trolls: {}, side: 6, participation: 0.5 },
    { name: "Küçük kadro, iki taraflı", world: "grup", trolls: {}, side: 3 },
  ];
  let worst = 0;
  let compared = 0;
  for (const sc of cases) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { matches } = simulate(sc, seed, true);
      const measured = computeV2(matches, combined(4));
      const { cards } = replay(matches.map((m) => ({ ...m, linked: m.rivalShare !== undefined })));
      for (const [id, state] of cards) {
        worst = Math.max(worst, Math.abs(state.card - (65 + 12 * (measured.get(id)?.raw ?? 0))));
        compared++;
      }
    }
  }
  console.log(`${compared} kart karşılaştırıldı, en büyük fark: ${worst.toExponential(2)}`);
}
