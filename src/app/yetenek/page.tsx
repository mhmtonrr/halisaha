import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { getSkillQueue } from "@/lib/skill-queue";
import { SKILL_CONFIG } from "@/lib/skills";
import { Card, ErrorNote, Header } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { SkillRateForm } from "./SkillRateForm";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Yetenek değerlendirmesi: bekleyenler listesi; birine dokununca sadece onun formu açılır (`?oyuncu=` group_players id,
 * profilden gelince `?kullanici=` hesap id). Kaydedilen 30 gün listeden çıkar.
 */
export default async function SkillRatingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; oyuncu?: string; kullanici?: string; n?: string }>;
}) {
  const { error, saved, oyuncu, kullanici, n } = await searchParams;
  const { supabase } = await requireUser();
  const [queue, byUser] = await Promise.all([
    getSkillQueue(supabase, 20),
    kullanici && UUID.test(kullanici) ? getSkillQueue(supabase, 1, kullanici) : Promise.resolve([]),
  ]);
  const current = byUser[0] ?? (oyuncu ? queue.find((q) => q.playerId === oyuncu) : undefined);
  // Profil fotoğrafları (misafirde yok → baş harf)
  const userIds = [...new Set([...queue, ...byUser].map((q) => q.userId).filter((id): id is string => !!id))];
  const { data: photoRows } = userIds.length
    ? await supabase.from("profiles").select("id, photo_url").in("id", userIds)
    : { data: [] as { id: string; photo_url: string | null }[] };
  const photos = new Map((photoRows ?? []).map((r) => [r.id as string, r.photo_url as string | null]));
  const photoOf = (q: { userId: string | null }) => (q.userId ? (photos.get(q.userId) ?? null) : null);
  const next = current ? queue.find((q) => q.playerId !== current.playerId) : undefined;
  const savedNote = saved && (
    <p className="mb-4 flex items-center justify-center gap-1.5 rounded-xl bg-accent/10 p-3 text-center text-sm text-accent">
      <Icon name="check_circle" fill className="text-[18px]" />
      Değerlendirmen kaydedildi
    </p>
  );

  if (current) {
    // Kaydedilen sıradan çıkar: ilerleme = bu turda kaydedilenler + şu anki / kaydedilenler + kalanlar
    const done = Math.max(0, Math.floor(Number(n) || 0));
    const total = done + queue.length;
    const inQueue = queue.some((q) => q.playerId === current.playerId);
    return (
      <main>
        {/* Geri oku aynı yoldaki kayıtları atlar (liste de /yetenek) → formdan hep listeye dönsün diye sabit bağlantı */}
        <Header
          title="Yetenek değerlendirmesi"
          leading={
            <Link
              href="/yetenek"
              replace
              aria-label="Geri"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pitch-900 text-on-surface shadow-sm transition active:scale-95 hover:text-accent"
            >
              <Icon name="arrow_back" className="text-[22px]" />
            </Link>
          }
        />
        <ErrorNote message={error} />
        {savedNote}
        {inQueue && total > 1 && (
          <div className="mb-4">
            <div className="mb-1.5 flex justify-between text-xs text-muted">
              <span>İlerleme</span>
              <span className="tabular-nums">
                {done + 1}/{total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-accent" style={{ width: `${((done + 1) / total) * 100}%` }} />
            </div>
          </div>
        )}
        <SkillRateForm
          key={current.playerId}
          playerId={current.playerId}
          name={current.name}
          photoUrl={photoOf(current)}
          isGuest={current.isGuest}
          keeper={current.keeper}
          matches={current.matches}
          nextPlayerId={next?.playerId}
          doneCount={done}
        />
        <p className="mt-3 text-center text-xs text-muted">Bilmediğin yeteneği boş bırak. Puanların anonim.</p>
      </main>
    );
  }

  return (
    <main>
      <Header title="Yetenek değerlendirmesi" back="/" />
      <ErrorNote message={error} />
      {savedNote}

      <p className="mb-4 text-sm text-muted">
        Birlikte en az {SKILL_CONFIG.MIN_SHARED_MATCHES} maç oynadığın oyuncuları hız, şut, pas gibi yeteneklerde 1-10 puanla. İstediğin
        oyuncuyu seç; bilmediğin yeteneği boş bırak. Puanların anonim; herkese yüksek puan vermek işe yaramaz, önemli olan oyuncuları
        birbirinden ayırman.
      </p>

      {queue.length === 0 ? (
        <Card className="text-center text-sm text-muted">
          Şu an değerlendirebileceğin kimse yok. Birlikte en az {SKILL_CONFIG.MIN_SHARED_MATCHES} maç oynadığın oyuncular (rakipler dahil)
          burada görünür; değerlendirdiklerin 30 gün sonra tekrar sorulur.
          <div className="mt-3">
            <Link href="/" className="text-accent underline">
              Ana sayfaya dön
            </Link>
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-2 text-xs font-semibold text-muted">Değerlendirmeni bekleyen {queue.length} oyuncu</div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-pitch-900">
            {queue.map((q) => (
              <li key={q.playerId}>
                <Link href={`/yetenek?oyuncu=${q.playerId}`} className="flex min-h-14 items-center gap-3 px-3 py-2.5 hover:bg-white/5">
                  <Avatar name={q.name} photoUrl={photoOf(q)} className="h-10 w-10 bg-pitch-700 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{q.name}</span>
                    <span className="block text-xs text-muted">
                      {q.matches} maç birlikte{q.isGuest ? " · misafir" : ""}
                      {q.keeper ? " · kaleci" : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-accent">
                    Puanla
                    <Icon name="chevron_right" className="text-[18px]" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-xs text-muted">Kaydettiğin oyuncu listeden çıkar; 30 gün sonra tekrar sorulur.</p>
        </>
      )}
    </main>
  );
}
