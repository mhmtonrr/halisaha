// Canlıya sahte veri kurar:  npm run demo:kur -- "Görünen Ad" ["İkinci Ad"]
// Verilen gerçek hesap(lar) sahte takım/gruplara farklı rollerle eklenir; ikinci hesap birincinin aynası
// (birinci Kartallar kaptanı/Trakya üyesi ise ikinci Trakya kaptanı/Kartallar üyesi; gruplarda da roller ters). Önce eski sahte veriyi siler (tekrar çalıştırılabilir).
// Kartlar ve yetenekler elle yazılmaz: uygulamanın kendi hesabı (recomputeAll / recomputeSkills) çalışır.
import fs from "node:fs";
import { admin, chunks, DOMAIN, must, removeDemo } from "./lib";
import { recomputeAll } from "@/lib/finalize";
import { recomputeSkills } from "@/lib/skills-data";
import { defaultFormation } from "@/lib/formations";
import { encodeCrest, type CrestSpec } from "@/lib/crest";
import { seedChats, seedLive } from "./canli";

type Pos = "GK" | "DEF" | "MID" | "FWD";
export type Person = { id: string; name: string; pos: Pos; level: number };
export type Member = Person & { gp: string };
export type Group = { id: string; name: string; creator: string; members: Member[]; guests: Member[] };

// Her argüman bir görünen ad (tırnak içinde): en fazla iki gerçek hesap
const names = process.argv.slice(2).filter((a) => !a.endsWith(".ts")).map((a) => a.trim()).filter(Boolean);
if (!names.length || names.length > 2) throw new Error('Kullanım: npm run demo:kur -- "Görünen Ad" ["İkinci Ad"]');
const reals: Person[] = [];
for (const myName of names) {
  const found = must(await admin.from("profiles").select("id, display_name, preferred_position").eq("display_name", myName));
  if (found.length !== 1) throw new Error(`"${myName}" adlı tek bir hesap bulunamadı (bulunan: ${found.length})`);
  // Takım satırlarındaki mevki profildekiyle aynı olsun
  reals.push({ id: found[0].id, name: found[0].display_name, pos: (found[0].preferred_position as Pos | null) ?? "MID", level: 76 });
}
const [me, mate] = reals as [Person, Person | undefined];
const realIds = reals.map((r) => r.id);

await removeDemo();

// Sabit tohumlu rastgele: her kurulumda benzer veri
let seed = 42;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
const shuffle = <T,>(xs: readonly T[]) => xs.map((x) => [rnd(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

const insert = async (table: string, rows: object[]) => {
  for (const part of chunks(rows, 500)) must(await admin.from(table).insert(part));
};

// ---------------------------------------------------------------------------
// Oyuncular
// ---------------------------------------------------------------------------
const FIRST = ["Ahmet", "Burak", "Can", "Deniz", "Emre", "Furkan", "Gökhan", "Hakan", "İlker", "Kaan", "Mert", "Oğuz", "Onur", "Serkan", "Tolga", "Umut", "Volkan", "Yasin", "Yiğit", "Batuhan", "Cihan", "Doğukan", "Eren", "Halil", "Kerem", "Murat", "Okan", "Sinan", "Taner", "Uğur", "Arda", "Berkay", "Çınar"];
const LAST = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldırım", "Öztürk", "Aydın", "Özdemir", "Arslan", "Doğan", "Kılıç", "Aslan", "Çetin", "Kara", "Koç", "Kurt", "Özkan", "Şimşek", "Polat", "Korkmaz", "Erdoğan", "Güneş", "Aktaş", "Bulut", "Turan"];

const usedNames = new Set<string>();
const people: Person[] = [];
const password = `Demo-${Math.random().toString(36).slice(2, 10)}9`;
const viewerEmail = `yabanci${DOMAIN}`;

async function mkUser(city: string, district: string, pos: Pos, email?: string): Promise<Person> {
  let name = "";
  do name = `${pick(FIRST)} ${pick(LAST)}`;
  while (usedNames.has(name));
  usedNames.add(name);
  const { data, error } = await admin.auth.admin.createUser({
    email: email ?? `oyuncu-${people.length + 1}${DOMAIN}`,
    password: email ? password : `X-${Math.random().toString(36).slice(2)}9a`,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  const id = data.user.id;
  const birth = `${int(1988, 2006)}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`;
  must(await admin.from("profiles").update({
    city,
    district,
    preferred_position: pos,
    secondary_positions: pos === "GK" ? [] : [pick((["DEF", "MID", "FWD"] as Pos[]).filter((p) => p !== pos))],
    preferred_foot: pick(["R", "R", "R", "L", "B"]),
    shirt_number: pos === "GK" ? 1 : int(2, 99),
    height_cm: int(168, 192),
    weight_kg: int(62, 92),
    available_days: shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, int(2, 4)),
    onboarded_at: new Date().toISOString(),
  }).eq("id", id));
  must(await admin.from("profile_private").upsert({ user_id: id, birth_date: birth }));
  const p = { id, name, pos, level: int(58, 86) };
  people.push(p);
  return p;
}

/** Takım kadrosu mevki dağılımı (10 kişi) */
const SQUAD: Pos[] = ["GK", "DEF", "DEF", "DEF", "MID", "MID", "MID", "FWD", "FWD", "GK"];

const TEAMS: { name: string; city: string; district: string; color: string; crest: Omit<CrestSpec, "second">; second: string; about: string }[] = [
  { name: "Lüleburgaz Kartalları", city: "Kırklareli", district: "Lüleburgaz", color: "#14532d", crest: { shape: "kalkan", emblem: "kartal", pattern: "duz" }, second: "#0b1f14", about: "Pazartesi akşamları sahadayız. Rakip arıyoruz." },
  { name: "Trakya Yıldızları", city: "Kırklareli", district: "Lüleburgaz", color: "#1d4ed8", crest: { shape: "daire", emblem: "yildiz", pattern: "cizgili" }, second: "#101828", about: "Çarşamba maçları, bol paslı oyun." },
  { name: "Babaeski Gücü", city: "Kırklareli", district: "Babaeski", color: "#b91c1c", crest: { shape: "altigen", emblem: "boga", pattern: "capraz" }, second: "#3b0a14", about: "Sert ama temiz oynarız." },
  { name: "Çorlu Fırtınası", city: "Tekirdağ", district: "Çorlu", color: "#7c3aed", crest: { shape: "flama", emblem: "simsek", pattern: "yarim" }, second: "#1e1b4b", about: "Hızlı hücum takımı." },
  { name: "Serhat Kurtları", city: "Edirne", district: "Merkez", color: "#374151", crest: { shape: "kalkan", emblem: "kurt", pattern: "cizgili" }, second: "#292524", about: "Hafta sonu deplasmana geliriz." },
  { name: "Moda Aslanları", city: "İstanbul", district: "Kadıköy", color: "#b45309", crest: { shape: "daire", emblem: "aslan", pattern: "duz" }, second: "#292524", about: "Kadıköy'den dostluk maçına açığız." },
];

console.log("Sahte oyuncular açılıyor…");
const squads: Person[][] = [];
for (const t of TEAMS) {
  const squad: Person[] = [];
  for (const pos of SQUAD) squad.push(await mkUser(t.city, t.district, pos));
  squads.push(squad);
}
// Takımsız oyuncular (Keşfet, adam arama); "yabancı" hesabı dışarıdan bakış için giriş yapılabilir
await mkUser("Kırklareli", "Lüleburgaz", "MID", viewerEmail);
const free: Person[] = [];
for (const pos of ["GK", "DEF", "MID", "FWD", "FWD"] as Pos[]) free.push(await mkUser("Kırklareli", pick(["Lüleburgaz", "Babaeski", "Merkez"]), pos));

// ---------------------------------------------------------------------------
// Takımlar ve gruplar
// ---------------------------------------------------------------------------
console.log("Takımlar ve gruplar kuruluyor…");
async function mkGroup(fields: Record<string, unknown> & { name: string }, creator: Person, members: [Person, string][], guests: string[] = []): Promise<Group> {
  const created = new Date(Date.now() - 150 * 864e5).toISOString();
  const id = must(await admin.from("groups").insert({ ...fields, created_by: creator.id, created_at: created }).select("id").single()).id as string;
  // Kurucu satırı tetikleyiciyle açıldı; rolü aşağıdaki listeden alır (kaptan önce boşaltılır)
  must(await admin.from("group_players").update({ role: "admin" }).eq("group_id", id).eq("user_id", creator.id));
  const out: Group = { id, name: fields.name, creator: creator.id, members: [], guests: [] };
  const ordered = [...members].sort(([, a], [, b]) => Number(a === "captain") - Number(b === "captain"));
  for (const [p, role] of ordered) {
    const row = { role, position: p.pos, created_at: created };
    const existing = must(await admin.from("group_players").select("id").eq("group_id", id).eq("user_id", p.id).maybeSingle().then((r) => ({ data: r.data ?? {}, error: r.error }))) as { id?: string };
    const gp = existing.id
      ? (must(await admin.from("group_players").update(row).eq("id", existing.id).select("id").single()).id as string)
      : (must(await admin.from("group_players").insert({ ...row, group_id: id, user_id: p.id, display_name: p.name }).select("id").single()).id as string);
    out.members.push({ ...p, gp });
  }
  for (const name of guests) {
    const pos = pick(["DEF", "MID", "FWD"] as Pos[]);
    const gp = must(await admin.from("group_players").insert({ group_id: id, display_name: name, position: pos }).select("id").single()).id as string;
    out.guests.push({ id: gp, gp, name, pos, level: int(55, 75) });
  }
  return out;
}

const teams: Group[] = [];
for (const [i, t] of TEAMS.entries()) {
  const squad = squads[i];
  // 0: birinci hesap kaptan, ikinci üye · 1: birinci üye, ikinci (varsa) kaptan · diğerleri: sahte kaptan
  const realCaptain = i === 0 || (i === 1 && !!mate);
  const members: [Person, string][] = squad.map((p, j) => [p, j === 4 ? (realCaptain ? "admin" : "captain") : j === 1 ? "admin" : j === 5 ? "organizer" : "member"]);
  if (i === 0) members.push([me, "captain"], ...(mate ? [[mate, "member"] as [Person, string]] : []));
  if (i === 1) members.push([me, "member"], ...(mate ? [[mate, "captain"] as [Person, string]] : []));
  teams.push(await mkGroup(
    { name: t.name, kind: "team", city: t.city, district: t.district, color: t.color, description: t.about, logo: encodeCrest({ ...t.crest, second: t.second }), discoverable: true, join_requests_open: i !== 5 },
    squad[4], members, i < 2 ? ["Misafir Kadir"] : [],
  ));
}

const local = [...squads[0], ...squads[1], ...squads[2]];
const mix = (offset: number) => local.filter((_, i) => i % 2 === offset).slice(0, 14);
const community: Group[] = [];
for (const [i, g] of [
  { name: "Salı Akşamı Tayfası", about: "Her salı 21:00, kendi aramızda.", myRole: "organizer", mateRole: "member" },
  { name: "Pazar Sabahı Halı Saha", about: "Erken kalkan oynar.", myRole: "member", mateRole: "organizer" },
].entries()) {
  const players = mix(i);
  community.push(await mkGroup(
    { name: g.name, kind: "community", city: "Kırklareli", district: "Lüleburgaz", description: g.about, discoverable: true, join_requests_open: true },
    players[0],
    [...players.map((p, j) => [p, j === 0 ? "captain" : j === 1 ? "admin" : "member"] as [Person, string]), [me, g.myRole], ...(mate ? [[mate, g.mateRole] as [Person, string]] : [])],
    ["Misafir Efe", "Misafir Selim"],
  ));
}

// ---------------------------------------------------------------------------
// Geçmiş maçlar
// ---------------------------------------------------------------------------
const VENUES = ["Lüleburgaz Yeşil Saha", "Trakya Halı Saha", "Arena Sport Tesisleri", "Gençlik Parkı Sahası"];
const RIVALS = ["Mahalle Spor", "Sanayi United", "Istasyon Gençlik", "Köprübaşı FK"];
const TEAM_SIZE = 7;

/** Bugünden `daysAgo` gün önce, Türkiye saatiyle 21:00 */
const kickoff = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * 864e5);
  d.setUTCHours(18, 0, 0, 0);
  return d;
};

/** Maç kadrosu: kaleci + dizilişe yetecek oyuncu; `mustIds` verilen (grupta olan) kişiler kadroda olur */
function lineup(g: Group, size: number, mustIds: string[] = []): Member[] {
  const keepers = shuffle(g.members.filter((m) => m.pos === "GK"));
  const gk = keepers[0] ?? shuffle(g.members)[0];
  const first = g.members.filter((m) => mustIds.includes(m.id) && m.gp !== gk.gp);
  const rest = shuffle(g.members.filter((m) => m.gp !== gk.gp && !mustIds.includes(m.id) && m.pos !== "GK"));
  return [gk, ...first, ...rest].slice(0, size);
}

type Side = { team: "A" | "B"; players: Member[]; goals: number };

/** Gol/asist/kurtarış dağıtılmış match_players satırları (diziliş yuvalarıyla) */
function rosterRows(matchId: string, side: Side, conceded: number) {
  const order: Pos[] = ["GK", "DEF", "MID", "FWD"];
  const sorted = [...side.players].sort((a, b) => order.indexOf(a.pos) - order.indexOf(b.pos));
  const weighted = sorted.flatMap((p) => Array(p.pos === "FWD" ? 5 : p.pos === "MID" ? 3 : p.pos === "DEF" ? 1 : 0).fill(p) as Member[]);
  const goals = new Map<string, number>(), assists = new Map<string, number>();
  for (let i = 0; i < side.goals; i++) {
    const scorer = pick(weighted);
    goals.set(scorer.gp, (goals.get(scorer.gp) ?? 0) + 1);
    if (rnd() < 0.65) {
      const helper = pick(sorted.filter((p) => p.gp !== scorer.gp));
      assists.set(helper.gp, (assists.get(helper.gp) ?? 0) + 1);
    }
  }
  const slots = defaultFormation(TEAM_SIZE).slots.length;
  return sorted.map((p, i) => ({
    match_id: matchId,
    player_id: p.gp,
    team: side.team,
    position: i === 0 ? "GK" : p.pos,
    is_goalkeeper: i === 0,
    slot: i < slots ? i : null,
    goals: goals.get(p.gp) ?? 0,
    assists: assists.get(p.gp) ?? 0,
    saves: i === 0 ? int(2, 4 + conceded) : 0,
  }));
}

type Played = { matchId: string; side: Side; won: number };
const accounts = new Set([...realIds, ...people.map((p) => p.id)]);

/** Oylar: hesabı olan her oyuncu (%85 katılım) havuzdaki diğerlerine gizli seviyesine göre puan verir */
function ballots(sides: Played[]) {
  const all = sides.flatMap((s) => s.side.players.map((p) => ({ p, s })));
  // Gerçek oylar çoğunlukla 5-8 arası; 3'ün altı ve 10 nadir
  const form = new Map(all.map(({ p }) => [p.gp, (rnd() - 0.5) * 1.4]));
  const merit = ({ p, s }: (typeof all)[number]) => 6.4 + (p.level - 72) / 10 + form.get(p.gp)! + s.won * 0.3;
  type Ballot = { match_id: string; voter_id: string; target_id: string };
  const votes: (Ballot & { score: number })[] = [], mvps: Ballot[] = [];
  for (const voter of all) {
    if (!accounts.has(voter.p.id) || rnd() > 0.85) continue;
    let best: { gp: string; score: number } | null = null;
    for (const target of all) {
      if (target.p.gp === voter.p.gp) continue;
      const raw = merit(target) + (rnd() - 0.5) * 1.4;
      votes.push({ match_id: voter.s.matchId, voter_id: voter.p.gp, target_id: target.p.gp, score: clamp(Math.round(raw), 3, 10) });
      if (!best || raw > best.score) best = { gp: target.p.gp, score: raw };
    }
    if (best) mvps.push({ match_id: voter.s.matchId, voter_id: voter.p.gp, target_id: best.gp });
  }
  return { votes, mvps };
}

async function mkMatch(g: Group, at: Date, fields: Record<string, unknown>) {
  return must(await admin.from("matches").insert({
    group_id: g.id, played_at: at.toISOString(), created_by: g.creator, status: "voting", team_size: TEAM_SIZE,
    voting_deadline: new Date(at.getTime() + 22 * 3600e3).toISOString(), venue: pick(VENUES), fee_per_person: pick([150, 175, 200]),
    confirmed_at: new Date(at.getTime() - 3 * 864e5).toISOString(), created_at: new Date(at.getTime() - 5 * 864e5).toISOString(), ...fields,
  }).select("id").single()).id as string;
}

async function finish(sides: Played[], at: Date) {
  const { votes, mvps } = ballots(sides);
  await insert("votes", votes);
  await insert("mvp_votes", mvps);
  must(await admin.from("matches").update({ status: "closed", closed_at: new Date(at.getTime() + 22 * 3600e3).toISOString() }).in("id", sides.map((s) => s.matchId)));
}

const formation = defaultFormation(TEAM_SIZE).id;
// 1-6 gol, ortalama ~3,5 (8-8 gibi skorlar çıkmasın)
const score = () => int(1, 3) + int(0, 3);
let count = 0;

/** Rakip adı uygulamadaki takım olan, iki kayıtlı (bağlı) maç */
async function linked(home: number, away: number, at: Date) {
  const [h, a] = [teams[home], teams[away]];
  const venue = pick(VENUES);
  const challenge = must(await admin.from("match_challenges").insert({
    from_group_id: h.id, to_group_id: a.id, created_by: h.creator, responded_by: a.creator, status: "accepted", team_size: TEAM_SIZE,
    proposed_at: at.toISOString(), venue, responded_at: new Date(at.getTime() - 4 * 864e5).toISOString(),
    created_at: new Date(at.getTime() - 6 * 864e5).toISOString(),
  }).select("id").single()).id as string;
  const [gh, ga] = [score(), score()];
  const sides: Played[] = [];
  // Gerçek hesaplar iki takımda da üye: aynı maçta yalnızca ev sahibinde
  const homeReals = new Set(h.members.filter((m) => realIds.includes(m.id)).map((m) => m.id));
  for (const [g, rival, mine, theirs] of [[h, a, gh, ga], [a, h, ga, gh]] as const) {
    const players = lineup(g.id === a.id ? { ...g, members: g.members.filter((m) => !homeReals.has(m.id)) } : g, TEAM_SIZE, realIds);
    const matchId = await mkMatch(g, at, { kind: "external", opponent_name: rival.name, opponent_group_id: rival.id, challenge_id: challenge, score_a: mine, score_b: theirs, venue, formation_a: formation });
    const side: Side = { team: "A", players, goals: mine };
    await insert("match_players", rosterRows(matchId, side, theirs));
    sides.push({ matchId, side, won: Math.sign(mine - theirs) });
  }
  await finish(sides, at);
  count += 2;
}

async function external(i: number, at: Date) {
  const g = teams[i];
  const [mine, theirs] = [score(), score()];
  const players = lineup(g, TEAM_SIZE + 1, realIds);
  const matchId = await mkMatch(g, at, { kind: "external", opponent_name: pick(RIVALS), score_a: mine, score_b: theirs, formation_a: formation });
  const side: Side = { team: "A", players, goals: mine };
  await insert("match_players", rosterRows(matchId, side, theirs));
  await finish([{ matchId, side, won: Math.sign(mine - theirs) }], at);
  count++;
}

async function internal(g: Group, at: Date) {
  const pool = shuffle([...g.members.filter((m) => !realIds.includes(m.id)), ...g.guests]);
  const mine = g.members.filter((m) => realIds.includes(m.id));
  const keepers = pool.filter((p) => p.pos === "GK").slice(0, 2);
  const others = [...mine, ...pool.filter((p) => !keepers.includes(p))].slice(0, TEAM_SIZE * 2 - keepers.length);
  // Seviyeye göre sırayla dağıt: takımlar dengeli olsun
  const ranked = [...others].sort((a, b) => b.level - a.level);
  const A: Member[] = keepers[0] ? [keepers[0]] : [], B: Member[] = keepers[1] ? [keepers[1]] : [];
  for (const p of ranked) (A.length <= B.length ? A : B).push(p);
  const [ga, gb] = [score(), score()];
  const matchId = await mkMatch(g, at, { kind: "internal", score_a: ga, score_b: gb, formation_a: formation, formation_b: formation });
  const sides: Played[] = ([["A", A, ga, gb], ["B", B, gb, ga]] as const).map(([team, players, f, a]) => ({ matchId, side: { team, players: [...players], goals: f }, won: Math.sign(f - a) }));
  for (const [i, s] of sides.entries()) await insert("match_players", rosterRows(matchId, s.side, i ? ga : gb));
  await finish(sides, at);
  count++;
}

console.log("Geçmiş maçlar, goller ve oylar yazılıyor…");
// Döner eşleşmeler (6 takım)
const ROUNDS: [number, number][][] = [
  [[0, 5], [1, 4], [2, 3]],
  [[0, 4], [5, 3], [1, 2]],
  [[0, 3], [4, 2], [5, 1]],
  [[0, 2], [3, 1], [4, 5]],
  [[0, 1], [2, 5], [3, 4]],
];
const WEEKS = 14;
for (let w = WEEKS; w >= 1; w--) {
  const base = w * 7;
  if (w % 2 === 0) {
    for (const [h, a] of ROUNDS[(w / 2 - 1) % ROUNDS.length]) {
      // 0 pazartesi, 1 çarşamba, diğer eşleşme cuma düzeni
      await linked(h, a, kickoff(base + (h === 0 || a === 0 ? 5 : h === 1 || a === 1 ? 3 : 1)));
    }
  } else {
    for (let i = 0; i < teams.length; i++) await external(i, kickoff(base + (i === 0 ? 5 : i === 1 ? 3 : 1)));
  }
  await internal(community[w % 2], kickoff(base + (w % 2 ? 4 : 6)));
}

// ---------------------------------------------------------------------------
// Yetenek değerlendirmeleri
// ---------------------------------------------------------------------------
console.log("Yetenek değerlendirmeleri yazılıyor…");
const FIELD = ["HIZ", "ŞUT", "PAS", "DRİ", "DEF", "FİZ"];
const KEEPER = ["REF", "ATL", "HAV", "YER", "DAĞ", "İLT"];
const ratings: object[] = [];
const bias = new Map<string, number>();
for (const target of [...reals, ...people]) {
  const mates = new Map<string, Person>();
  for (const g of [...teams, ...community]) {
    if (!g.members.some((m) => m.id === target.id)) continue;
    // Gerçek hesapların vereceği değerlendirmeler boş kalır: sırası uygulamada görünsün
    for (const m of g.members) if (m.id !== target.id && !realIds.includes(m.id)) mates.set(m.id, m);
  }
  const keys = target.pos === "GK" ? KEEPER : FIELD;
  for (const k of keys) {
    const strong = target.pos === "FWD" ? ["ŞUT", "HIZ"] : target.pos === "DEF" ? ["DEF", "FİZ"] : target.pos === "MID" ? ["PAS", "DRİ"] : ["REF", "YER"];
    bias.set(`${target.id}${k}`, (strong.includes(k) ? 1.2 : 0) + (rnd() - 0.5) * 2);
  }
  for (const voter of shuffle([...mates.values()]).slice(0, 6)) {
    const scores = Object.fromEntries(keys.map((k) => [k, clamp(Math.round(6.3 + (target.level - 72) / 6 + bias.get(`${target.id}${k}`)! + (rnd() - 0.5) * 2), 1, 10)]));
    ratings.push({ voter_id: voter.id, target_user: target.id, scores });
  }
}
await insert("skill_ratings", ratings);

// Maç kurulurken tetikleyicinin sohbete bıraktığı kartlar bugünün tarihiyle yığılır; temizle
must(await admin.from("group_messages").delete().in("group_id", [...teams, ...community].map((g) => g.id)));

console.log("Kartlar ve yetenekler hesaplanıyor…");
await recomputeAll();
await recomputeSkills(admin, [...teams, ...community].flatMap((g) => [...g.members, ...g.guests].map((m) => m.gp)));

console.log("Yaklaşan maçlar, teklifler, istekler ve sohbetler yazılıyor…");
const tools = { insert, pick, mkMatch, lineup, rosterRows, ballots, size: TEAM_SIZE };
export type Tools = typeof tools;
// İkinci hesap aynı senaryoyu ayna takımlarla yaşar (kaptanı olduğu Trakya, organizatörü olduğu Pazar)
const shared = await seedLive({ me, reals, teams, community, free, tools });
if (mate) {
  const [k, t, ...rest] = teams;
  await seedLive({ me: mate, reals, teams: [t, k, ...rest], community: [community[1], community[0]], free, tools, shared });
}
await seedChats(teams, community, realIds);

fs.writeFileSync(".env.demo", `# Sahte "yabancı" oyuncu girişi (hiçbir takımda değil)\nDEMO_EPOSTA=${viewerEmail}\nDEMO_SIFRE=${password}\n`);

console.log(`Hazır: ${people.length} sahte oyuncu, ${teams.length} takım, ${community.length} grup, ${count} maç. Yabancı girişi: .env.demo`);
for (const r of reals) {
  const card = must(await admin.from("user_ratings").select("overall, matches_played").eq("user_id", r.id).maybeSingle().then((x) => ({ data: x.data ?? {}, error: x.error }))) as { overall?: number; matches_played?: number };
  console.log(`${r.name} kartı: ${card.overall ?? "—"} (${card.matches_played ?? 0} sayılan maç)`);
}
