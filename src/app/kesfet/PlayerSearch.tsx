import { Icon } from "@/components/Icon";
import Link from "next/link";
import { friendAction, openDm } from "@/lib/actions";
import { DiscoverForm } from "./DiscoverForm";
import { FilterSort, SortSelect } from "./DiscoverControls";
import { Button, Card, Label, cx } from "@/components/ui";
import { OvrBadge, PositionChip } from "@/components/PlayerCard";
import { FOOT_NAME, POSITIONS, POSITION_NAME } from "@/lib/data";
import { formatRegion } from "@/lib/regions";
import { reliability } from "@/lib/reliability";
import { ALL_SKILLS, skillSet } from "@/lib/skills";
import { SORT_OPTIONS, activeFilterCount, type PlayerCandidate, type PlayerFilter, type PlayerSort } from "@/lib/player-search";

const select =
  "min-h-11 w-full rounded-xl border border-line bg-pitch-950 px-3 text-sm outline-none focus:border-accent";
const chip =
  "flex min-h-9 cursor-pointer items-center justify-center rounded-full border border-line bg-pitch-950 px-3 text-xs font-medium has-checked:border-accent has-checked:bg-accent/15 has-checked:text-accent";

const RATING_STEPS = [50, 55, 60, 65, 70, 75, 80, 85, 90];
const SKILL_STEPS = [60, 65, 70, 75, 80, 85, 90];
const SORT_GROUPS = [
  { label: "Genel", options: SORT_OPTIONS },
  { label: "Saha yeteneği", options: ALL_SKILLS.slice(0, 6).map((s) => ({ value: s.key, label: s.label })) },
  { label: "Kaleci yeteneği", options: ALL_SKILLS.slice(6).map((s) => ({ value: s.key, label: s.label })) },
];

export const PAGE_SIZE = 20;

function Choice({ name, value, defaultChecked, children }: { name: string; value: string; defaultChecked: boolean; children: React.ReactNode }) {
  return (
    <label className={chip}>
      <input type="radio" name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      {children}
    </label>
  );
}

function Check({ name, defaultChecked, children }: { name: string; defaultChecked: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" name={name} value="1" defaultChecked={defaultChecked} className="h-4 w-4 accent-[var(--color-accent)]" />
      {children}
    </label>
  );
}

/** Oyuncu arama formu (GET: adres çubuğundaki parametreler süzgeçtir, sayfa paylaşılabilir) */
export function PlayerFilters({
  city,
  district,
  filter,
  sort,
}: {
  city: string;
  district?: string;
  filter: PlayerFilter;
  sort: PlayerSort;
}) {
  const count = activeFilterCount(filter) - (filter.q ? 1 : 0); // ad kutusu zaten dışarıda
  return (
    // key: bağlantıyla (Temizle, sekme) gelen yeni süzgeçler form alanlarına yansısın
    <DiscoverForm key={JSON.stringify([filter, sort])} tab="oyuncu" city={city} district={district} q={filter.q} placeholder="Oyuncu adı ara">
      <FilterSort count={count} sort={<SortSelect value={sort} groups={SORT_GROUPS} />}>
          <div>
            <Label>Mevki</Label>
            <div className="flex flex-wrap gap-2">
              <Choice name="mevki" value="" defaultChecked={!filter.position}>Hepsi</Choice>
              {POSITIONS.map((p) => (
                <Choice key={p} name="mevki" value={p} defaultChecked={filter.position === p}>{POSITION_NAME[p]}</Choice>
              ))}
            </div>
            <div className="mt-1">
              <Check name="ikinci" defaultChecked={!!filter.includeSecondary}>İkinci mevkisi de olsun</Check>
            </div>
          </div>

          <div>
            <Label hint="en az maçı olanlar">Rating aralığı</Label>
            <div className="grid grid-cols-2 gap-3">
              <select name="min" defaultValue={filter.minOverall ?? ""} className={select} aria-label="En düşük rating">
                <option value="">En az: hepsi</option>
                {RATING_STEPS.map((n) => <option key={n} value={n}>En az {n}</option>)}
              </select>
              <select name="max" defaultValue={filter.maxOverall ?? ""} className={select} aria-label="En yüksek rating">
                <option value="">En çok: hepsi</option>
                {RATING_STEPS.map((n) => <option key={n} value={n}>En çok {n}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <Label>Deneyim</Label>
              <select name="mac" defaultValue={filter.minMatches ?? ""} className={select}>
                <option value="">Fark etmez</option>
                {[1, 3, 5, 10, 20].map((n) => <option key={n} value={n}>{n}+ puanlı maç</option>)}
              </select>
            </label>
            <label className="block">
              <Label>Ayak</Label>
              <select name="ayak" defaultValue={filter.foot ?? ""} className={select}>
                <option value="">Fark etmez</option>
                {(Object.keys(FOOT_NAME) as (keyof typeof FOOT_NAME)[]).map((f) => <option key={f} value={f}>{FOOT_NAME[f]}</option>)}
              </select>
            </label>
          </div>

          <div>
            <Label hint="oylamayla oluşur">Yetenek</Label>
            <div className="grid grid-cols-2 gap-3">
              <select name="yetenek" defaultValue={filter.skill ?? ""} className={select} aria-label="Yetenek">
                <option value="">Hepsi</option>
                <optgroup label="Saha oyuncusu">
                  {ALL_SKILLS.slice(0, 6).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </optgroup>
                <optgroup label="Kaleci">
                  {ALL_SKILLS.slice(6).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </optgroup>
              </select>
              <select name="ymin" defaultValue={filter.skill ? (filter.minSkill ?? 60) : ""} className={select} aria-label="En az yetenek değeri">
                {SKILL_STEPS.map((n) => <option key={n} value={n}>En az {n}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <Check name="guvenilir" defaultChecked={!!filter.reliable}>Güvenilir (maça gelir, %90+)</Check>
            <Check name="takimsiz" defaultChecked={!!filter.teamless}>Takımsız (takım arayanlar)</Check>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button className="w-full">Uygula</Button>
            <Link href={`/kesfet?sekme=oyuncu&il=&sirala=${sort}`} className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-pitch-800 text-sm hover:bg-pitch-700">
              Temizle
            </Link>
          </div>
      </FilterSort>
    </DiscoverForm>
  );
}

/** Arkadaşlık durumu (ben açısından): istek attım / bana geldi / arkadaşız */
export type FriendState = "sent" | "received" | "friends";

const iconBtn = "flex h-9 w-9 items-center justify-center rounded-lg bg-pitch-800 hover:text-accent";

/** Arama sonucu satırı: solda puan, ortada ad + 6 yetenek yan yana, sağda arkadaş ekle ve mesaj */
export function PlayerRow({ c, me, skill, delta, friend, back }: { c: PlayerCandidate; me: boolean; skill?: string; delta?: number; friend?: FriendState; back: string }) {
  const rel = reliability(c.matches, c.noShows);
  const team = c.teams.length ? `${c.teams[0].name}${c.teams.length > 1 ? ` +${c.teams.length - 1}` : ""}` : null;
  return (
    <div className="flex items-center gap-2 pr-3 transition hover:bg-pitch-800">
      <Link href={me ? "/profil" : `/oyuncu/${c.userId}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
        <OvrBadge overall={c.overall} className={c.matches === 0 ? "opacity-50" : ""} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5">
            <span className="min-w-0 break-words font-medium">{c.name}</span>
            {me && <span className="rounded-full bg-accent/15 px-1.5 text-[10px] font-semibold text-accent">Sen</span>}
            <PositionChip position={c.position} />
            {c.secondary.map((p) => <PositionChip key={p} position={p} className="opacity-60" />)}
            {delta !== undefined && <span className="rounded bg-accent/15 px-1.5 text-[11px] font-semibold text-accent">+{delta}</span>}
          </div>
          {/* İki satır: bölge; maç · güvenilirlik · takım (tek satırda kesiliyordu) */}
          <div className="truncate text-xs text-muted">{formatRegion(c.city, c.district) || "Bölge yok"}</div>
          <div className="truncate text-xs text-muted">
            {c.matches > 0 ? `${c.matches} maç` : "yeni oyuncu"}
            {rel.pct !== null && rel.tone !== "new" && <span className={cx(rel.tone === "bad" && "text-red-300")}>{` · %${rel.pct} güvenilir`}</span>}
            {" · "}
            {team ?? <span className="text-emerald-300/90">Takımsız</span>}
          </div>
          <div className="mt-1 grid grid-cols-6 gap-1 text-center">
            {skillSet(c.position === "GK").map((s) => {
              const v = c.skills[s.key];
              return (
                <div key={s.key} className={cx("rounded bg-pitch-800 py-0.5 leading-tight", skill === s.key && "bg-accent/15 text-accent")}>
                  <div className="text-[9px] text-muted">{s.key}</div>
                  <div className="text-xs font-bold tabular-nums">{typeof v === "number" ? v : "—"}</div>
                </div>
              );
            })}
          </div>
        </div>
      </Link>
      {!me && (
        <div className="flex shrink-0 flex-col gap-1.5">
          {friend ? (
            <Link
              href={`/oyuncu/${c.userId}`}
              aria-label={friend === "friends" ? "Arkadaşsınız" : friend === "sent" ? "Arkadaşlık isteği gönderildi" : "Arkadaşlık isteğini yanıtla"}
              className={cx(iconBtn, friend === "received" ? "text-accent" : "text-muted")}
            >
              <Icon name={friend === "friends" ? "how_to_reg" : friend === "sent" ? "hourglass_top" : "person_add"} className="text-[18px]" />
            </Link>
          ) : (
            <form action={friendAction}>
              <input type="hidden" name="op" value="add" />
              <input type="hidden" name="userId" value={c.userId} />
              <input type="hidden" name="back" value={back} />
              <button aria-label={`${c.name} arkadaş ekle`} className={iconBtn}>
                <Icon name="person_add" className="text-[18px]" />
              </button>
            </form>
          )}
          <form action={openDm}>
            <input type="hidden" name="userId" value={c.userId} />
            <button aria-label={`${c.name} ile mesajlaş`} className={iconBtn}>
              <Icon name="chat" className="text-[18px]" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function PlayerResults({
  items,
  total,
  userId,
  skill,
  rising,
  friends,
  back,
  moreHref,
}: {
  items: PlayerCandidate[];
  total: number;
  userId: string;
  skill?: string;
  /** Yükselenler sıralamasında satıra yazılan rating artışı */
  rising?: Map<string, number>;
  /** Arkadaşlık durumları (oyuncu id → durum) */
  friends: Map<string, FriendState>;
  /** Arkadaş ekledikten sonra dönülecek adres */
  back: string;
  moreHref: string | null;
}) {
  if (total === 0) {
    return <Card className="text-center text-sm text-muted">Bu süzgeçlere uyan oyuncu bulunamadı. Filtreleri gevşetmeyi veya bölgeyi genişletmeyi dene.</Card>;
  }
  return (
    <>
      <Card className="p-0">
        <ul className="divide-y divide-line">
          {items.map((c) => (
            <li key={c.userId}>
              <PlayerRow c={c} me={c.userId === userId} skill={skill} delta={rising?.get(c.userId)} friend={friends.get(c.userId)} back={back} />
            </li>
          ))}
        </ul>
      </Card>
      {moreHref && (
        <Link href={moreHref} className="mt-3 flex min-h-11 items-center justify-center rounded-xl border border-line bg-pitch-800 text-sm hover:bg-pitch-700">
          Daha fazla göster ({total - items.length} oyuncu daha)
        </Link>
      )}
    </>
  );
}
