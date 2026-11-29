import { describe, expect, it } from "vitest";
import { attendanceOf, inPeriod, pairsOf, recordsOf, standings, summaryOf, type GroupMatch, type GroupMatchPlayer } from "./group-stats";

const p = (playerId: string, team: "A" | "B", extra: Partial<GroupMatchPlayer> = {}): GroupMatchPlayer => ({
  playerId,
  team,
  goals: 0,
  assists: 0,
  saves: 0,
  mvp: false,
  score: null,
  ...extra,
});
const m = (id: string, playedAt: string, scoreA: number, scoreB: number, players: GroupMatchPlayer[]): GroupMatch => ({ id, playedAt, venue: null, scoreA, scoreB, players });

const people = [
  { id: "a", name: "Ayşe" },
  { id: "b", name: "Burak" },
  { id: "c", name: "Işıl" },
  { id: "d", name: "İlker" },
];

describe("inPeriod", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  it("yılı Türkiye saatine göre ayırır", () => {
    const list = [m("eski", "2025-12-31T18:00:00Z", 1, 0, []), m("yeni", "2025-12-31T22:00:00Z", 1, 0, [])];
    expect(inPeriod(list, "yil", now).map((x) => x.id)).toEqual(["yeni"]);
  });
  it("son 10 maç, yeniden eskiye", () => {
    const list = Array.from({ length: 12 }, (_, i) => m(`m${i}`, `2026-01-${String(i + 1).padStart(2, "0")}T18:00:00Z`, 1, 0, []));
    const last = inPeriod(list, "son10", now);
    expect(last).toHaveLength(10);
    expect([last[0].id, last[9].id]).toEqual(["m11", "m2"]);
  });
});

describe("summaryOf", () => {
  it("boş listede sıfır döner", () => {
    expect(summaryOf([])).toMatchObject({ matches: 0, goals: 0, goalsPerMatch: 0, avgPlayers: 0, balancedRate: 0 });
  });
  it("2 gol fark dengeli, 3 değil", () => {
    const s = summaryOf([m("1", "x", 3, 1, [p("a", "A")]), m("2", "x", 4, 1, [p("a", "A"), p("b", "B")])]);
    expect(s).toMatchObject({ matches: 2, goals: 9, goalsPerMatch: 4.5, avgPlayers: 1.5, balanced: 1, balancedRate: 50 });
  });
});

describe("standings", () => {
  const list = [
    m("1", "2026-01-01", 2, 1, [p("a", "A", { goals: 2 }), p("b", "B"), p("x", "A")]),
    m("2", "2026-01-02", 1, 1, [p("a", "A"), p("b", "B", { goals: 1, mvp: true })]),
  ];
  it("3-1-0 puan; listede olmayan ve oynamayan girmez", () => {
    const rows = standings(list, people);
    expect(rows.map((r) => [r.playerId, r.points, r.won, r.drawn, r.lost])).toEqual([
      ["a", 4, 1, 1, 0],
      ["b", 1, 0, 1, 1],
    ]);
  });
  it("sütuna göre sıralar", () => {
    expect(standings(list, people, "mvp")[0].playerId).toBe("b");
    expect(standings(list, people, "m")[0].playerId).toBe("b");
  });
  it("tam eşitlikte Türkçe isim sırası", () => {
    const rows = standings([m("1", "x", 0, 0, [p("d", "A"), p("c", "B")])], people);
    expect(rows.map((r) => r.name)).toEqual(["Işıl", "İlker"]);
  });
});

describe("recordsOf", () => {
  it("rekor yoksa null", () => {
    expect(recordsOf([m("1", "2026-01-01", 0, 0, [p("a", "A")])], people)).toMatchObject({ goals: null, assists: null, rating: null, winStreak: null, margin: null });
  });
  it("oynanmayan maç seriyi bozmaz, beraberlik bozar; paylaşılan rekorda herkes", () => {
    const r = recordsOf(
      [
        m("1", "2026-01-01", 2, 0, [p("a", "A", { goals: 2, score: 8.04 }), p("b", "B")]),
        m("2", "2026-01-02", 1, 0, [p("b", "A")]),
        m("3", "2026-01-03", 3, 0, [p("a", "A", { score: 7 }), p("b", "A", { goals: 2, score: 7.96 })]),
        m("4", "2026-01-04", 1, 1, [p("a", "A")]),
      ],
      people,
    );
    // a: 1 ve 3 kazandı (2. maçta yok) → 2; b: 1 yenilgi, sonra 2 ve 3 → 2
    expect(r.winStreak?.value).toBe(2);
    expect(r.winStreak?.holders.map((h) => h.playerId).sort()).toEqual(["a", "b"]);
    expect(r.goals?.holders.map((h) => h.playerId)).toEqual(["b", "a"]);
    // Tek ondalığa yuvarlanınca 8,04 ve 7,96 eşit
    expect(r.rating?.value).toBe(8);
    expect(r.rating?.holders).toHaveLength(2);
    expect(r.margin?.value).toBe(3);
    expect(r.margin?.matches.map((x) => x.id)).toEqual(["3"]);
  });
});

describe("attendanceOf", () => {
  const all = [
    m("1", "2026-01-01T18:00:00+00:00", 1, 0, [p("a", "A"), p("b", "B")]),
    m("2", "2026-02-01T18:00:00+00:00", 1, 0, [p("a", "A")]),
    m("3", "2026-03-01T18:00:00+00:00", 1, 0, [p("a", "A"), p("b", "B")]),
  ];
  it("girişten sonraki maçlar; daha erken maçı varsa ilk maçından", () => {
    const rows = attendanceOf(all, all, [
      { id: "a", name: "Ayşe", joinedAt: "2026-06-01T00:00:00Z" },
      { id: "c", name: "Işıl", joinedAt: "2026-02-15T00:00:00Z" },
      { id: "d", name: "İlker", joinedAt: "2026-06-01T00:00:00Z" },
    ]);
    expect(rows.map((r) => [r.playerId, r.played, r.eligible, r.rate, r.streak, r.longest])).toEqual([
      ["a", 3, 3, 100, 3, 3],
      ["c", 0, 1, 0, 0, 0],
    ]);
  });
  it("dönem dışındaki ilk maç uygunluğu belirler", () => {
    const [b] = attendanceOf(all.slice(1), all, [{ id: "b", name: "Burak", joinedAt: "2026-06-01T00:00:00Z" }]);
    expect(b).toMatchObject({ played: 1, eligible: 2, rate: 50, streak: 1 });
  });
});

describe("pairsOf", () => {
  const list = [
    m("1", "2026-01-01", 2, 0, [p("a", "A"), p("b", "A"), p("c", "B"), p("x", "B")]),
    m("2", "2026-01-02", 2, 0, [p("a", "A"), p("b", "A"), p("c", "B")]),
    m("3", "2026-01-03", 0, 1, [p("a", "A"), p("c", "B"), p("d", "B")]),
    m("4", "2026-01-04", 1, 1, [p("a", "A"), p("d", "B")]),
  ];
  const r = pairsOf(list, people, "a");
  it("ortak ve rakip bana göre; listede olmayan girmez", () => {
    expect(r.partners).toEqual([{ playerId: "b", name: "Burak", played: 2, wins: 2 }]);
    expect(r.rivals.map((x) => [x.playerId, x.wins, x.played])).toEqual([
      ["d", 1, 2],
      ["c", 1, 3],
    ]);
  });
  it("ikili: galibiyet sayısı, eşitlikte daha az maç", () => {
    expect(r.duos.map((d) => [d.a.playerId + d.b.playerId, d.won, d.played])).toEqual([
      ["ab", 2, 2],
      ["cd", 1, 1],
    ]);
  });
  it("karşılaşma: sayıya göre, önde olan solda", () => {
    expect([r.rivalries[0].a.playerId, r.rivalries[0].b.playerId, r.rivalries[0].played, r.rivalries[0].aWon, r.rivalries[0].bWon]).toEqual(["a", "c", 3, 2, 1]);
    const ad = r.rivalries.find((x) => x.played === 2 && [x.a.playerId, x.b.playerId].includes("d"))!;
    expect([ad.a.playerId, ad.aWon, ad.bWon]).toEqual(["d", 1, 0]);
  });
});
