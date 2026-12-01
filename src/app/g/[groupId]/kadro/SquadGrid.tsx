"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PlayerCard } from "@/components/PlayerCard";
import { Icon } from "@/components/Icon";
import { cx } from "@/components/ui";
import { POSITION_LABEL, POSITION_NAME, POSITIONS, type Position } from "@/lib/data";

interface SquadPlayer {
  id: string;
  name: string;
  cardName?: string | null;
  photoUrl?: string | null;
  overall: number;
  position: Position | null;
  secondary: Position[];
  shirt: number | null;
  calibrating: boolean;
  hasMatches: boolean;
  guest: boolean;
  city: string | null;
  district: string | null;
  /** Ödünç oyuncu (misafirler sekmesinde "ödünç" olarak görünür) */
  loan?: boolean;
  /** Son 5 maçın puan ortalaması */
  form: number | null;
  goals: number;
  assists: number;
  mvps: number;
  played: number;
  skills: { key: string; value: number | null }[];
}

type SortKey = "overall" | "form" | "goals" | "assists" | "mvps" | "played" | "name";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "overall", label: "Rating" },
  { key: "form", label: "Form (son 5 maç)" },
  { key: "goals", label: "Gol" },
  { key: "assists", label: "Asist" },
  { key: "mvps", label: "Maçın oyuncusu" },
  { key: "played", label: "Maç sayısı" },
  { key: "name", label: "İsim" },
];

/** Kart altındaki üç değer; sıralamada asist/MVP seçilince orta değer ona döner */
function statsOf(p: SquadPlayer, sort: SortKey) {
  const mid =
    sort === "assists" ? { key: "assists", label: "asist", value: String(p.assists) }
    : sort === "mvps" ? { key: "mvps", label: "mvp", value: String(p.mvps) }
    : { key: "goals", label: "gol", value: String(p.goals) };
  return [
    { key: "played", label: "maç", value: String(p.played) },
    mid,
    { key: "form", label: "form", value: p.form == null ? "–" : p.form.toFixed(1) },
  ];
}

export function SquadGrid({ groupId, players }: { groupId: string; players: SquadPlayer[] }) {
  const [filter, setFilter] = useState<Position | "ALL">("ALL");
  const [sort, setSort] = useState<SortKey>("overall");

  const shown = useMemo(() => {
    const list = players.filter(
      (p) => filter === "ALL" || p.position === filter || p.secondary.includes(filter),
    );
    const cmp: Record<SortKey, (a: SquadPlayer, b: SquadPlayer) => number> = {
      overall: (a, b) => Number(b.hasMatches) - Number(a.hasMatches) || b.overall - a.overall,
      form: (a, b) => (b.form ?? -1) - (a.form ?? -1),
      goals: (a, b) => b.goals - a.goals,
      assists: (a, b) => b.assists - a.assists,
      mvps: (a, b) => b.mvps - a.mvps,
      played: (a, b) => b.played - a.played,
      name: (a, b) => a.name.localeCompare(b.name, "tr"),
    };
    return list.sort((a, b) => cmp[sort](a, b) || a.name.localeCompare(b.name, "tr"));
  }, [players, filter, sort]);

  const counts = Object.fromEntries(
    POSITIONS.map((pos) => [pos, players.filter((p) => p.position === pos || p.secondary.includes(pos)).length]),
  ) as Record<Position, number>;

  const tabs: { key: Position | "ALL"; label: string; count: number }[] = [
    { key: "ALL", label: "Tümü", count: players.length },
    ...POSITIONS.map((pos) => ({ key: pos, label: POSITION_LABEL[pos], count: counts[pos] })),
  ];

  return (
    <>
      {/* Mevki süzgeci: kısa etiketlerle tek satır */}
      <div className="grid grid-cols-5 gap-1 rounded-xl border border-line bg-pitch-900/80 p-1" role="tablist" aria-label="Mevki">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={filter === t.key}
            title={t.key === "ALL" ? "Tüm oyuncular" : POSITION_NAME[t.key]}
            onClick={() => setFilter(t.key)}
            className={cx(
              "flex flex-col items-center rounded-lg py-1.5 leading-tight transition",
              filter === t.key ? "bg-accent text-pitch-950" : "text-muted hover:bg-pitch-800",
            )}
          >
            <span className="text-sm font-bold">{t.label}</span>
            <span className={cx("text-[11px] tabular-nums", filter === t.key ? "text-pitch-950/70" : "text-muted/70")}>{t.count}</span>
          </button>
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="min-w-0 text-xs text-muted">
          {filter === "ALL"
            ? `${shown.length} oyuncu`
            : `${POSITION_NAME[filter]} oynayabilen ${shown.length} oyuncu`}
        </p>
        <label className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-pitch-900/80 pl-2.5 focus-within:border-accent">
          <Icon name="swap_vert" className="text-[18px] text-muted" />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label="Sırala"
            className="min-h-8 rounded-xl bg-transparent pr-2 text-sm font-semibold outline-none [&_option]:bg-pitch-950"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="mt-10 text-center text-muted">Bu mevkide oyuncu yok.</p>
      ) : (
        <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-5">
          {shown.map((p) => {
            const tag = p.loan ? "ödünç" : p.guest ? "misafir" : p.calibrating ? "kalibrasyonda" : null;
            return (
              <Link key={p.id} href={`/g/${groupId}/p/${p.id}`} className="min-w-0 transition hover:scale-[1.03]">
                <PlayerCard
                  size="sm"
                  name={p.name}
                  cardName={p.cardName}
                  photoUrl={p.photoUrl}
                  overall={p.overall}
                  position={p.position}
                  skills={p.skills}
                  city={p.city}
                  district={p.district}
                  unrated={!p.hasMatches}
                />
                <div className="mt-1 grid grid-cols-3 rounded-lg bg-pitch-900/80 py-0.5 text-center leading-tight">
                  {statsOf(p, sort).map((s) => (
                    <div key={s.key} className="min-w-0">
                      <div className={cx("text-xs font-bold tabular-nums", sort === s.key ? "text-accent" : "text-white")}>{s.value}</div>
                      <div className="text-[9px] text-muted">{s.label}</div>
                    </div>
                  ))}
                </div>
                {tag && (
                  <div className={cx("mt-0.5 truncate text-center text-[10px]", tag === "kalibrasyonda" ? "text-amber-300" : "text-muted")}>
                    {tag}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-center text-xs text-muted">
        Kart altı: maç · gol · form (son 5 maçın puan ortalaması). Yetenekler: HIZ hız · ŞUT şut · PAS pas · DRİ top sürme · DEF savunma · FİZ fizik (kalecide REF refleks · ATL atılma · HAV havadan top · YER yer tutma · DAĞ dağıtım · İLT iletişim); “–” henüz yeterli puan yok demek.
      </p>
    </>
  );
}
