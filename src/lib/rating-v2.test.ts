import { describe, expect, it } from "vitest";
import {
  applyMatch,
  CONFIG,
  computeMatch,
  correctBias,
  displayOverall,
  limitTeamGap,
  matchDay,
  newCard,
  normalizeVotes,
  recordPairs,
  replay,
  type CardState,
  type MatchInput,
  type PairHistory,
  type Team,
  type Vote,
} from "./rating-v2";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const at = (day: number) => `2026-01-${String(day).padStart(2, "0")}T18:00:00Z`;

/** İlk yarı A, ikinci yarı B; herkes kendi dışındaki herkese `score(voter, target)` verir */
function makeMatch(players: string[], score: (voter: string, target: string) => number, extra: Partial<MatchInput> = {}): MatchInput {
  const half = Math.ceil(players.length / 2);
  return {
    id: "m",
    playedAt: at(1),
    players: players.map((p, i) => ({ playerId: p, team: i < half ? ("A" as const) : ("B" as const) })),
    scoreA: 5,
    scoreB: 5,
    votes: players.flatMap((v) =>
      players.filter((t) => t !== v).map((t) => ({ voterId: v, targetId: t, score: score(v, t) })),
    ),
    ...extra,
  };
}

/** p1 en zayıf; numara büyüdükçe daha iyi (1-10 ölçeği) */
const bySkill = (_: string, target: string) => 3 + (Number(target.slice(1)) % 7);

const player = <T extends { playerId: string }>(list: T[], id: string) => list.find((p) => p.playerId === id)!;

describe("oy verene göre dengeleme", () => {
  const five = ids(5).map((p) => ({ playerId: p, team: "A" as Team }));
  const match = (votes: Vote[]): MatchInput => ({ id: "m", playedAt: at(1), players: five, scoreA: 0, scoreB: 0, votes });
  const from = (voterId: string, scores: Record<string, number>) =>
    Object.entries(scores).map(([targetId, score]) => ({ voterId, targetId, score }));

  it("cömert ve sert oy veren aynı göreli puanı üretir", () => {
    const z = normalizeVotes(
      match([...from("p1", { p2: 7, p3: 8, p4: 9, p5: 10 }), ...from("p2", { p1: 2, p3: 3, p4: 4, p5: 5 })]),
    );
    const of = (voter: string) => z.filter((v) => v.voterId === voter).map((v) => v.z);
    expect(of("p1")).toEqual(of("p2"));
  });

  it("tek oy ±1'i aşamaz", () => {
    const z = normalizeVotes(match(from("p1", { p2: 10, p3: 5, p4: 5, p5: 5 })));
    expect(z.find((v) => v.targetId === "p2")!.z).toBe(CONFIG.Z_LIMIT);
  });

  it("herkese aynı puanı veren ve 3'ten az kişi puanlayan sayılmaz", () => {
    expect(normalizeVotes(match(from("p1", { p2: 9, p3: 9, p4: 9, p5: 9 })))).toHaveLength(0);
    expect(normalizeVotes(match(from("p1", { p2: 2, p3: 9 })))).toHaveLength(0);
  });

  it("kendine oy, maç dışı oyuncu, aralık dışı puan ve misafirin oyu sayılmaz", () => {
    const m = match(from("p1", { p1: 10, x9: 10, p2: 11, p3: 0 }));
    expect(normalizeVotes(m)).toHaveLength(0);
    const guest = match(from("p5", { p1: 3, p2: 6, p3: 9 }));
    guest.players = five.map((p) => ({ ...p, canVote: p.playerId !== "p5" }));
    expect(normalizeVotes(guest)).toHaveLength(0);
  });
});

describe("eğilim düzeltmesi", () => {
  const players = ids(8);
  /** p1 her maçta p2'ye diğerlerinden belirgin yüksek verir */
  const biased = makeMatch(players, (v, t) => (v === "p1" && t === "p2" ? 10 : bySkill(v, t)));
  const historyOf = (n: number) => {
    const history: PairHistory = new Map();
    for (let i = 0; i < n; i++) recordPairs(history, biased);
    return history;
  };
  const vote = (history: PairHistory) =>
    correctBias(normalizeVotes(biased), history).find((v) => v.voterId === "p1" && v.targetId === "p2")!.z;

  it("3 geçmiş maçtan önce oya dokunulmaz, sonrasında düşülür", () => {
    const untouched = vote(new Map());
    expect(vote(historyOf(2))).toBe(untouched);
    expect(vote(historyOf(3))).toBeLessThan(untouched);
  });

  it("diğerleriyle uyumlu oy düzeltilmez", () => {
    const honest = makeMatch(players, bySkill);
    const history: PairHistory = new Map();
    for (let i = 0; i < 5; i++) recordPairs(history, honest);
    expect(correctBias(normalizeVotes(honest), history)).toEqual(normalizeVotes(honest));
  });
});

describe("takım farkı sınırı", () => {
  const players = ["a1", "a2", "a3", "b1", "b2", "b3"];
  const teamOf = new Map(players.map((p) => [p, (p[0] === "a" ? "A" : "B") as Team]));
  const votes = (gapOf: (voter: string) => number) =>
    players.flatMap((v) =>
      players
        .filter((t) => t !== v)
        .map((t) => ({ voterId: v, targetId: t, z: (t[0] === "a" ? 1 : -1) * (gapOf(v) / 2) })),
    );
  const gap = (list: ReturnType<typeof votes>, voter: string) => {
    const side = (team: string) => {
      const zs = list.filter((v) => v.voterId === voter && v.targetId[0] === team).map((v) => v.z);
      return zs.reduce((a, b) => a + b, 0) / zs.length;
    };
    return side("a") - side("b");
  };

  it("taraflı takım ılımlı takımın farkına çekilir", () => {
    // A takımı kendini 1,6 üstün gösteriyor, B takımı eşit görüyor
    const limited = limitTeamGap(votes((v) => (v[0] === "a" ? 1.6 : 0)), teamOf);
    expect(gap(limited, "a1")).toBeCloseTo(CONFIG.SIDE_LIMIT);
    expect(gap(limited, "b1")).toBeCloseTo(0);
  });

  it("bir takım yeterince oy vermediyse herkesin farkı sınırlanır", () => {
    const onlyA = votes(() => 1.6).filter((v) => v.voterId[0] === "a" || v.voterId === "b1");
    const limited = limitTeamGap(onlyA, teamOf);
    expect(gap(limited, "a1")).toBeCloseTo(CONFIG.SIDE_LIMIT);
    expect(gap(limited, "b1")).toBeCloseTo(CONFIG.SIDE_LIMIT);
  });
});

describe("maç puanı", () => {
  const players = ids(10);

  it("daha iyi oynayan daha yüksek puan alır", () => {
    const res = computeMatch(makeMatch(players, bySkill));
    expect(player(res.players, "p6").matchScore).toBeGreaterThan(player(res.players, "p1").matchScore);
    expect(player(res.players, "p6").weight).toBe(1);
  });

  it("herkesin en iyi dediği ve kazanan oyuncu en fazla 9,6 alır", () => {
    const res = computeMatch(makeMatch(players, (_, t) => (t === "p1" ? 10 : t === "p2" ? 4 : 5), { scoreA: 6 }));
    expect(player(res.players, "p1").matchScore).toBe(9.6);
  });

  it("az oy alan maçın ağırlığı düşük, tek oyda sıfırdır", () => {
    const full = makeMatch(players, bySkill);
    const three = computeMatch({ ...full, votes: full.votes.filter((v) => ["p1", "p2", "p3"].includes(v.voterId)) });
    // katılım 3/9 (tam ağırlığın %67'si) × örneklem 3/4
    expect(player(three.players, "p5").weight).toBeCloseTo((3 / 9 / 0.5) * (3 / 4));
    const single = computeMatch({ ...full, votes: full.votes.filter((v) => v.voterId === "p1") });
    expect(single.players.every((p) => p.weight === 0)).toBe(true);
  });

  it("önem çarpanı ağırlığı düşürür, maç puanını değiştirmez", () => {
    const full = computeMatch(makeMatch(players, bySkill)).players[0];
    const half = computeMatch(makeMatch(players, bySkill, { importance: CONFIG.CASUAL_IMPORTANCE })).players[0];
    expect(half.weight).toBeCloseTo(full.weight * CONFIG.CASUAL_IMPORTANCE);
    expect(half.matchScore).toBe(full.matchScore);
  });

  it("bağlı maçta rakibin oyu kendi takımının şişirmesini azaltır", () => {
    // A takımı p1'e 10, B takımı p1'e düşük verir
    const score = (v: string, t: string) => (t === "p1" ? (Number(v.slice(1)) <= 5 ? 10 : 3) : bySkill(v, t));
    const equal = player(computeMatch(makeMatch(players, score)).players, "p1");
    const linked = player(computeMatch(makeMatch(players, score, { linked: true })).players, "p1");
    expect(linked.performance).toBeLessThan(equal.performance);
  });

  it("MVP en çok oyu alandır, kendine oy sayılmaz", () => {
    const m = makeMatch(players, bySkill, {
      mvpVotes: [
        { voterId: "p1", targetId: "p5" },
        { voterId: "p2", targetId: "p5" },
        { voterId: "p3", targetId: "p6" },
        { voterId: "p6", targetId: "p6" },
      ],
    });
    expect(computeMatch(m).mvpId).toBe("p5");
  });
});

describe("kart", () => {
  const players = ids(10);
  const star = (_: string, t: string) => (t === "p1" ? 10 : t === "p2" ? 4 : 5);
  const win = (day: number, extra: Partial<MatchInput> = {}) =>
    makeMatch(players, star, { id: `m${day}`, playedAt: at(day), scoreA: 6, ...extra });
  const states = (state: Partial<CardState>) => new Map([["p1", { ...newCard(), ...state }]]);

  it("ilk maçta hedefe üçte bir yaklaşır", () => {
    const p1 = player(applyMatch(win(1), new Map()).players, "p1");
    // seviye 65, maç puanı 9,6 → hedef 92,6
    expect(p1.after).toBeCloseTo(65 + (92.6 - 65) / 3);
    expect(p1.skipped).toBeNull();
  });

  it("8. maçtan önce kart 79'u geçemez, 8. maçta geçebilir", () => {
    const early = applyMatch(win(1), states({ card: 78, matches: 6 }));
    expect(player(early.players, "p1").after).toBe(CONFIG.EARLY_CAP);
    const eighth = applyMatch(win(1), states({ card: 79, matches: 7 }));
    expect(player(eighth.players, "p1").after).toBeGreaterThan(79);
  });

  it("aynı gün ikinci maç karta işlemez", () => {
    const res = applyMatch(win(5), states({ playedDays: [matchDay(at(5))] }));
    const p1 = player(res.players, "p1");
    expect(p1).toMatchObject({ skipped: "day", weight: 0, after: p1.before });
  });

  it("7 günde en fazla 2 maç işler; 8. gün yeniden açılır", () => {
    const counted = states({ closedDays: [matchDay(at(1)), matchDay(at(3))] });
    expect(player(applyMatch(win(7), counted).players, "p1").skipped).toBe("week");
    expect(player(applyMatch(win(8), counted).players, "p1").skipped).toBeNull();
  });

  it("haftalık sınır kapanış gününe bakar: geriye tarih atmak sınırı aşmaz", () => {
    const counted = states({ closedDays: [matchDay(at(10)), matchDay(at(12))] });
    const backdated = win(2, { closedAt: at(13) });
    expect(player(applyMatch(backdated, counted).players, "p1").skipped).toBe("week");
    expect(player(applyMatch(win(2, { closedAt: at(17) }), counted).players, "p1").skipped).toBeNull();
  });

  it("sayılan maçın oynanma ve kapanış günü ayrı saklanır", () => {
    const state = applyMatch(win(3, { closedAt: at(4) }), new Map()).cards.get("p1")!;
    expect(state.playedDays).toEqual([matchDay(at(3))]);
    expect(state.closedDays).toEqual([matchDay(at(4))]);
  });

  it("iki taraflı maçta 8'den az kişi işlemez; tek takımlı maç muaftır", () => {
    const six = ids(6);
    const small = makeMatch(six, star);
    expect(applyMatch(small, new Map()).players.every((p) => p.skipped === "roster")).toBe(true);
    const ours = { ...small, players: six.map((p) => ({ playerId: p, team: "A" as const })) };
    expect(applyMatch(ours, new Map()).players.every((p) => p.skipped === null)).toBe(true);
  });

  it("oy almayan maç kartı değiştirmez ve maç sayısına girmez", () => {
    const res = applyMatch({ ...win(1), votes: [] }, new Map());
    expect(res.players.every((p) => p.skipped === "votes")).toBe(true);
    expect(res.cards.get("p1")).toEqual(newCard());
  });

  it("girdi durumunu değiştirmez", () => {
    const before = states({});
    applyMatch(win(1), before);
    expect(before.get("p1")).toEqual(newCard());
  });

  it("replay maçları tek tek işlemekle aynı sonucu verir", () => {
    const matches = [win(1), win(9), win(17), win(25)];
    const cards = new Map<string, CardState>();
    const history: PairHistory = new Map();
    for (const m of matches) {
      for (const [id, s] of applyMatch(m, cards, history).cards) cards.set(id, s);
      recordPairs(history, m);
    }
    expect(replay(matches).cards).toEqual(cards);
    expect(cards.get("p1")!.matches).toBe(4);
  });
});

describe("gösterim ve gün", () => {
  it("65 altı küçültülür, üstü aynen yuvarlanır", () => {
    expect(displayOverall(40)).toBe(50);
    expect(displayOverall(55)).toBe(59);
    expect(displayOverall(65)).toBe(65);
    expect(displayOverall(81.6)).toBe(82);
  });

  it("gün Türkiye saatine göre değişir", () => {
    expect(matchDay("2026-01-01T20:59:00Z")).toBe(matchDay("2026-01-01T10:00:00Z"));
    expect(matchDay("2026-01-01T21:00:00Z")).toBe(matchDay("2026-01-01T10:00:00Z") + 1);
  });
});
