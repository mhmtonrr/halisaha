import { Avatar } from "@/components/Avatar";
import { PositionChip } from "@/components/PlayerCard";
import { cx } from "@/components/ui";
import type { Position } from "@/lib/data";
import { provisionalScores } from "@/lib/finalize";
import { CONFIG, ratedScore } from "@/lib/rating";

interface Player {
  id: string;
  name: string;
  photoUrl: string | null;
  position: Position | null;
  /** Takım rengi (halka) */
  color: string;
}

/** Oylama sürerken, oyunu göndermiş oyuncuya geçici maç puanları (kartlar kapanışta güncellenir) */
export async function ProvisionalView({
  matchId,
  userId,
  myId,
  players,
}: {
  matchId: string;
  /** Oturumdaki hesap; yetki `provisionalScores` içinde denetlenir */
  userId: string;
  myId: string;
  players: Player[];
}) {
  const scores = await provisionalScores(matchId, userId);
  if (!scores) {
    return (
      <p className="rounded-2xl border border-white/10 bg-[#060d14] p-4 text-center text-sm text-white/60">
        Geçici maç puanları, oyu sayılan en az {CONFIG.MIN_PROVISIONAL_VOTERS} kişi olunca burada görünür.
      </p>
    );
  }
  const byId = new Map(scores.map((s) => [s.playerId, s]));
  const rows = players
    .map((p) => {
      const s = byId.get(p.id);
      // Kapanışta da puanlı sayılmayacak kadar az oy alanın puanı gösterilmez
      return { p, score: ratedScore(s && { match_score: s.matchScore, votes_received: s.votesReceived }) };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.p.name.localeCompare(b.p.name, "tr"));

  return (
    <section aria-label="Geçici maç puanları" className="overflow-hidden rounded-2xl border border-white/10 bg-[#060d14] text-white">
      <div className="t-label-caps px-4 pb-2 pt-3 uppercase text-white/50">Geçici maç puanları</div>
      <ol className="space-y-1.5 px-3">
        {rows.map(({ p, score }, i) => (
          <li
            key={p.id}
            className={cx(
              "flex items-center gap-2.5 rounded-2xl border px-2.5 py-2",
              p.id === myId ? "border-accent/50 bg-accent/10" : "border-white/10 bg-white/5",
            )}
          >
            <span className="w-6 shrink-0 text-center text-xs font-black tabular-nums text-white/45">{i + 1}</span>
            <span className="shrink-0 rounded-full" style={{ boxShadow: `0 0 0 2px ${p.color}` }}>
              <Avatar name={p.name} photoUrl={p.photoUrl} className="h-9 w-9 bg-white/10 text-xs text-white" />
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{p.name}</span>
              <PositionChip position={p.position} />
            </span>
            <span className="shrink-0 font-display text-xl font-black tabular-nums">{score?.toFixed(1) ?? "–"}</span>
          </li>
        ))}
      </ol>
      <p className="px-4 py-3 text-center text-xs text-white/45">
        Yeni oylarla değişebilir; yalnızca oy verenler görür. Kartlar sonuçlar kesinleşince güncellenir.
      </p>
    </section>
  );
}
