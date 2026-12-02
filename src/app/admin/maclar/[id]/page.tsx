import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { adminCancelMatch, adminCloseVoting, adminResetMatch, adminSetScore } from "@/lib/admin-actions";
import { one } from "@/lib/data";
import { matchWhen } from "@/lib/match-rules";
import { Badge, Card, SectionTitle } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash, longDate } from "../../flash";
import { MATCH_STATUS_LABEL } from "../status";

const fieldCls =
  "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-low px-3 text-sm text-on-surface outline-none focus:border-primary";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
      <span className="shrink-0 text-on-surface-variant">{label}</span>
      <span className="min-w-0 break-words text-right">{children}</span>
    </div>
  );
}

function Reason() {
  return (
    <label className="block text-xs text-on-surface-variant">
      Gerekçe (denetim kaydına yazılır)
      <input name="reason" required minLength={3} maxLength={500} autoComplete="off" className={fieldCls} />
    </label>
  );
}

const KIND_LABEL: Record<string, string> = { internal: "Kendi arasında", external: "Rakibe karşı" };

/** Maç detayı: özet, kadro ve yönetim işlemleri (iptal, oylama kapatma, skor düzeltme, sonucu sıfırlama) */
export default async function AdminMatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const [{ id }, { ok, error }] = await Promise.all([params, searchParams]);
  const { db } = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [{ data: m }, { data: roster }, { data: votes }] = await Promise.all([
    db
      .from("matches")
      .select(
        "id, group_id, kind, status, played_at, time_tbd, venue, score_a, score_b, opponent_name, challenge_id, roster_count, capacity, voting_deadline, closed_at, cancelled_at, cancel_reason, created_at, created_by, groups!matches_group_id_fkey(name, kind), creator:profiles!matches_created_by_fkey(display_name)",
      )
      .eq("id", id)
      .maybeSingle(),
    db.from("match_players").select("player_id, team, goals, assists, group_players(display_name, user_id)").eq("match_id", id),
    db.from("votes").select("voter_id").eq("match_id", id),
  ]);
  if (!m) notFound();

  const group = one(m.groups as { name: string; kind: string } | { name: string; kind: string }[] | null);
  const creator = one(m.creator as { display_name: string } | { display_name: string }[] | null);
  const { data: other } = m.challenge_id
    ? await db
        .from("matches")
        .select("id, status, groups!matches_group_id_fkey(name)")
        .eq("challenge_id", m.challenge_id)
        .neq("id", id)
        .maybeSingle()
    : { data: null };
  const otherName = other ? one(other.groups as { name: string } | { name: string }[] | null)?.name : null;

  type P = { display_name: string; user_id: string | null };
  const players = (roster ?? [])
    .map((r) => ({ ...r, p: one(r.group_players as P | P[] | null) }))
    .sort((a, b) => (a.team ?? "").localeCompare(b.team ?? "") || (a.p?.display_name ?? "").localeCompare(b.p?.display_name ?? "", "tr"));
  const voters = new Set((votes ?? []).map((v) => v.voter_id)).size;

  const status = m.status as string;
  const linked = !!m.challenge_id;
  const started = new Date(m.played_at).getTime() <= Date.now();
  const canCancel = status === "gathering" || status === "planned";
  const canClose = status === "voting";
  // admin_set_match_score ile aynı: oylamada/kapanmış; bağlı maç skor bekliyorsa (planlı/skor girildi, saati geçmiş) de
  const canScore = status === "voting" || status === "closed" || (linked && started && (status === "planned" || status === "played"));
  const opensVoting = linked && (status === "planned" || status === "played");
  const canReset = ["played", "voting", "closed", "no_result"].includes(status);
  const sideA = linked ? (group?.name ?? "Bu takım") : "A takımı";
  const sideB = linked ? (otherName ?? m.opponent_name ?? "Rakip") : "B takımı";

  return (
    <>
      <Flash ok={ok} error={error} />

      <Card className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
          <span className="min-w-0 break-words">
            {group?.name ?? "?"}
            {(otherName ?? m.opponent_name) && <span className="font-normal text-on-surface-variant"> vs {otherName ?? m.opponent_name}</span>}
          </span>
          <Badge tone={status === "cancelled" || status === "no_result" ? "warn" : "default"}>{MATCH_STATUS_LABEL[status] ?? status}</Badge>
        </p>
        <p className="text-sm text-on-surface-variant">{matchWhen(m.played_at, m.time_tbd)}</p>
        {m.score_a != null && (
          <p className="font-display text-2xl font-bold">
            {m.score_a} - {m.score_b}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/g/${m.group_id}/m/${id}`} className="inline-flex items-center gap-1 text-primary">
            Maç sayfası <Icon name="open_in_new" className="text-[16px]" />
          </Link>
          <Link href={`/admin/takimlar/${m.group_id}`} className="text-primary">
            {group?.kind === "team" ? "Takım" : "Grup"} yönetimi
          </Link>
          {other && (
            <Link href={`/admin/maclar/${other.id}`} className="text-primary">
              Rakibin maçı ({MATCH_STATUS_LABEL[other.status as string]?.toLocaleLowerCase("tr")})
            </Link>
          )}
        </div>
      </Card>

      <SectionTitle>Özet</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Row label="Tür">{linked ? "Takımlar arası (bağlı)" : (KIND_LABEL[m.kind as string] ?? m.kind)}</Row>
        {m.venue && <Row label="Yer">{m.venue}</Row>}
        <Row label="Kadro">{m.capacity ? `${m.roster_count}/${m.capacity}` : m.roster_count}</Row>
        <Row label="Kuran">{creator?.display_name ?? "—"}</Row>
        <Row label="Kuruldu">{longDate(m.created_at)}</Row>
        {status === "voting" && m.voting_deadline && <Row label="Oylama bitişi">{longDate(m.voting_deadline)}</Row>}
        {(status === "voting" || status === "closed") && <Row label="Oy veren">{voters} kişi</Row>}
        {m.closed_at && <Row label="Kapandı">{longDate(m.closed_at)}</Row>}
        {m.cancelled_at && <Row label="İptal">{longDate(m.cancelled_at)}</Row>}
        {m.cancel_reason && <Row label="İptal gerekçesi">{m.cancel_reason}</Row>}
      </Card>

      <SectionTitle>{`Kadro (${players.length})`}</SectionTitle>
      {players.length ? (
        <Card className="divide-y divide-line p-0">
          {players.map((r) => (
            <div key={r.player_id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              {r.p?.user_id ? (
                <Link href={`/admin/kullanicilar/${r.p.user_id}`} className="min-w-0 truncate hover:text-primary">
                  {r.p.display_name}
                </Link>
              ) : (
                <span className="min-w-0 truncate">{r.p?.display_name ?? "?"} (misafir)</span>
              )}
              <span className="shrink-0 text-xs text-on-surface-variant">
                {r.team && `${r.team} · `}
                {r.goals ?? 0} gol · {r.assists ?? 0} asist
              </span>
            </div>
          ))}
        </Card>
      ) : (
        <Card className="text-center text-sm text-muted">Kadro boş.</Card>
      )}

      {canClose && (
        <>
          <SectionTitle>Oylama</SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm text-on-surface-variant">
              Şimdi kapatılır ve sonuçlar açıklanır; en az oy şartı aranmaz{linked && ", rakibin maçı da birlikte kapanır"}.
            </p>
            <form action={adminCloseVoting}>
              <input type="hidden" name="matchId" value={id} />
              <SubmitButton variant="secondary" className="w-full" pendingLabel="Kapatılıyor…">
                Oylamayı kapat
              </SubmitButton>
            </form>
          </Card>
        </>
      )}

      {canScore && (
        <>
          <SectionTitle>Skor</SectionTitle>
          <Card>
            <details>
              <summary className="cursor-pointer text-sm font-semibold">{opensVoting ? "Skoru belirle ve oylamayı aç…" : "Skoru düzelt…"}</summary>
              <form action={adminSetScore} className="mt-3 space-y-3">
                <input type="hidden" name="matchId" value={id} />
                <p className="text-xs text-on-surface-variant">
                  {status === "closed"
                    ? "Maç kapanmış: skor değişince tüm rating'ler baştan hesaplanır."
                    : opensVoting
                      ? "İki takımın skoru aynı anda yazılır ve iki maçın oylaması 24 saatliğine açılır."
                      : "Yalnızca skor değişir; oylama sürer."}
                  {linked && !opensVoting && " Rakibin maçında skor ters çevrilerek yazılır."}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs text-on-surface-variant">
                    {sideA}
                    <input name="scoreA" type="number" min={0} max={99} required defaultValue={m.score_a ?? ""} className={fieldCls} />
                  </label>
                  <label className="block text-xs text-on-surface-variant">
                    {sideB}
                    <input name="scoreB" type="number" min={0} max={99} required defaultValue={m.score_b ?? ""} className={fieldCls} />
                  </label>
                </div>
                <Reason />
                <SubmitButton variant="secondary" className="w-full" pendingLabel="Kaydediliyor…">
                  Kaydet
                </SubmitButton>
              </form>
            </details>
          </Card>
        </>
      )}

      {canCancel && (
        <>
          <SectionTitle>İptal</SectionTitle>
          <div className="rounded-2xl border border-error/30 bg-error-container/20 p-4">
            <p className="text-sm text-on-surface-variant">
              Maç silinmez, iptal görünür; kadro, yedek, davetli ve başvuranlara bildirim gider.
              {linked && (status === "gathering" ? " Rakibin maçı iptal olmaz, rakipsiz toplanmaya döner." : " Rakibin maçı da iptal olur.")}
              {" "}Gerekçe maç sayfasında &quot;Yönetim: …&quot; olarak görünür.
            </p>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-error">Maçı iptal et…</summary>
              <form action={adminCancelMatch} className="mt-3 space-y-3">
                <input type="hidden" name="matchId" value={id} />
                <Reason />
                <SubmitButton variant="danger" className="w-full" pendingLabel="İptal ediliyor…">
                  İptal et
                </SubmitButton>
              </form>
            </details>
          </div>
        </>
      )}

      {canReset && (
        <>
          <SectionTitle>Sonucu sıfırla</SectionTitle>
          <div className="rounded-2xl border border-error/30 bg-error-container/20 p-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
              <li>Skor, oylar ve puan sonuçları silinir; maç{linked && " (rakibinki de)"} planlıya döner, yetkilisi sonucu yeniden girer (2 gün içinde).</li>
              {status === "closed" && <li>Kapanmış maç: tüm rating&apos;ler baştan hesaplanır.</li>}
              <li>Yetenek oyları ve &quot;gelmedi&quot; kayıtları kalır; kimseye bildirim gitmez.</li>
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-error">Sıfırla…</summary>
              <form action={adminResetMatch} className="mt-3 space-y-3">
                <input type="hidden" name="matchId" value={id} />
                <Reason />
                <label className="block text-xs text-on-surface-variant">
                  Onaylamak için <b className="text-on-surface">SIFIRLA</b> yaz:
                  <input name="confirm" required autoComplete="off" className={fieldCls} />
                </label>
                <SubmitButton variant="danger" className="w-full" pendingLabel="Sıfırlanıyor…">
                  Sonucu sıfırla
                </SubmitButton>
              </form>
            </details>
          </div>
        </>
      )}
    </>
  );
}
