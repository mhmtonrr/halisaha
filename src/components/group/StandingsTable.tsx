import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { cx } from "@/components/ui";
import { SORTS, type Period, type Sort, type Standing } from "@/lib/group-stats";
import { statsHref } from "./stats-href";

// 360 px altında sayı sütunları daralır ki ad kelime ortasından bölünmesin
const COLS =
  "grid grid-cols-[1.25rem_minmax(0,1fr)_repeat(4,1.3rem)_1.7rem_1.6rem_repeat(2,1.3rem)_1.75rem] items-center gap-0.5 px-2 max-[359px]:grid-cols-[1rem_minmax(0,1fr)_repeat(4,1.05rem)_1.5rem_1.4rem_repeat(2,1.05rem)_1.5rem] max-[359px]:px-1.5";

const HEADS: { sort: Sort; label: string; title: string }[] = [
  { sort: "mac", label: "O", title: "Oynadığı maç" },
  { sort: "g", label: "G", title: "Galibiyet" },
  { sort: "b", label: "B", title: "Beraberlik" },
  { sort: "m", label: "M", title: "Mağlubiyet" },
  { sort: "puan", label: "P", title: "Puan" },
  { sort: "gol", label: "Gol", title: "Gol" },
  { sort: "asist", label: "A", title: "Asist" },
  { sort: "kurtaris", label: "K", title: "Kurtarış" },
  { sort: "mvp", label: "MVP", title: "Maçın adamı" },
];

/** Grup oyuncu tablosu: başlığa dokununca o sütuna göre sıralanır */
export function StandingsTable({
  groupId,
  period,
  sort,
  rows,
  photos,
  myId,
}: {
  groupId: string;
  period: Period;
  sort: Sort;
  rows: Standing[];
  photos: Map<string, string | null>;
  myId: string;
}) {
  return (
    <section aria-label="Sıralama" className="-mx-4 overflow-hidden bg-[#060d14] text-white sm:mx-0 sm:rounded-3xl sm:border sm:border-white/10">
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-white/50">Bu dönemde oynayan üye yok.</p>
      ) : (
        <>
          <div className={cx(COLS, "border-b border-white/10 text-center text-[10px] font-bold uppercase text-white/45")}>
            <span>#</span>
            <span className="text-left">Oyuncu</span>
            {HEADS.map((h) => (
              <Link
                key={h.sort}
                href={statsHref(groupId, { sekme: "siralama", donem: period, sirala: h.sort })}
                replace
                scroll={false}
                title={h.title}
                aria-label={`${h.title} sütununa göre sırala`}
                aria-current={sort === h.sort ? "true" : undefined}
                className={cx("py-3", sort === h.sort && "text-accent underline underline-offset-4")}
              >
                {h.label}
              </Link>
            ))}
          </div>
          <ol className="divide-y divide-white/5">
            {rows.map((r, i) => (
              <li key={r.playerId}>
                <Link
                  href={`/g/${groupId}/p/${r.playerId}`}
                  className={cx(COLS, "py-2 text-center text-xs tabular-nums transition hover:bg-white/10", r.playerId === myId && "bg-accent/10")}
                >
                  <span className="text-sm font-black">{i + 1}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-left">
                    {/* Dar telefonda ada yer kalsın diye fotoğraf gizlenir */}
                    <Avatar name={r.name} photoUrl={photos.get(r.playerId) ?? null} className="h-7 w-7 bg-white/10 text-[10px] text-white max-[459px]:hidden" />
                    <span className="line-clamp-2 min-w-0 break-words text-[13px] font-semibold leading-tight">{r.name}</span>
                  </span>
                  {HEADS.map((h) => (
                    <span
                      key={h.sort}
                      className={cx(sort === h.sort ? "font-display text-sm font-black text-accent" : h.sort === "puan" ? "font-bold" : "text-white/60")}
                    >
                      {r[SORTS[h.sort]]}
                    </span>
                  ))}
                </Link>
              </li>
            ))}
          </ol>
          <p className="px-4 py-3 text-center text-xs text-white/45">
            Sadece üyeler. Galibiyet 3, beraberlik 1 puan; eşitlikte galibiyet yüzdesi ve gol. Başlığa dokunarak sıralamayı değiştir.
          </p>
        </>
      )}
    </section>
  );
}
