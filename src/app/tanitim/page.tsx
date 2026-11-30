import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/supabase/server";
import { Icon } from "@/components/Icon";
import { CardFace, OvrBadge } from "@/components/PlayerCard";
import { GoogleButton } from "@/components/GoogleButton";
import { LinkButton } from "@/components/ui";
import { MIN_AGE } from "@/lib/data";

export const metadata = { title: "Halısaha · Maçını kur, puanlan, kartını büyüt" };

/** Giriş yapmamışların gördüğü tanıtım sayfası (inceleme 3.1). Görseller örnek veriyle koddan çizilir. */
export default async function LandingPage() {
  if (await getAuthUser()) redirect("/");
  return (
    <main className="py-8">
      {/* Giriş */}
      <section className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-[0_0_24px_rgba(75,226,119,0.35)]">
          <Icon name="sports_soccer" fill className="text-[40px]" />
        </div>
        <h1 className="font-display text-3xl font-black tracking-tight">Halısaha</h1>
        <p className="mx-auto mt-2 max-w-xs text-on-surface-variant">
          Maçını kur, maçtan sonra birbirinizi puanlayın, oyuncu kartın her maçla büyüsün.
        </p>
        <div className="mx-auto mt-6 max-w-xs space-y-2">
          <GoogleButton label="Google ile başla" variant="primary" />
          <LinkButton href="/login" variant="secondary" className="w-full">
            E-posta ile giriş / kayıt
          </LinkButton>
        </div>
      </section>

      {/* Örnek kart */}
      <section className="mt-10 flex justify-center">
        <CardFace
          name="Örnek Oyuncu"
          cardName="ÖRNEK"
          overall={78}
          position="MID"
          city="İstanbul"
          district="Kadıköy"
          fontSize="20px"
          skills={[
            { key: "HIZ", value: 81 },
            { key: "ŞUT", value: 74 },
            { key: "PAS", value: 84 },
            { key: "DRİ", value: 77 },
            { key: "DEF", value: 62 },
            { key: "FİZ", value: 70 },
          ]}
        />
      </section>

      <div className="mt-10 space-y-4">
        <Feature icon="how_to_vote" title="Maçtan sonra puanla" text="Sahadakiler birbirine 1-10 puan verir, maçın adamı seçilir. Puanın genel ratinge işler.">
          <div className="space-y-1.5">
            {[
              ["Emre K.", 8.4, true],
              ["Burak T.", 7.6, false],
              ["Can Y.", 7.1, false],
            ].map(([n, p, mvp]) => (
              <div key={n as string} className="flex items-center justify-between rounded-lg bg-surface-low px-3 py-2 text-sm">
                <span className="flex items-center gap-1.5">
                  {n}
                  {mvp && <Icon name="star" fill className="text-[16px] text-gold-1" />}
                </span>
                <span className="font-display font-bold tabular-nums text-primary">{(p as number).toFixed(1)}</span>
              </div>
            ))}
          </div>
        </Feature>

        <Feature icon="groups" title="Takım kur, kadroyu topla" text="Üyeler “geliyorum” der, eksik için adam ararsın; takımlar oyuncu puanlarına göre dengeli kurulur.">
          <div className="flex items-center justify-between rounded-lg bg-surface-low px-3 py-2.5 text-sm">
            <span className="font-semibold">Perşembe 21:00 · Kadıköy</span>
            <span className="rounded-full bg-primary/15 px-2 py-0.5 font-display text-xs font-bold text-primary tabular-nums">12/14</span>
          </div>
        </Feature>

        <Feature icon="handshake" title="Rakip bul, meydan oku" text="Bölgendeki takım sıralamasına bak, rakibe maç teklif et. Galibiyetler takım ratingini yükseltir.">
          <div className="flex items-center justify-between rounded-lg bg-surface-low px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2 font-semibold">
              <OvrBadge overall={74} /> Yıldızspor
            </span>
            <span className="font-display text-xs font-bold text-on-surface-variant">VS</span>
            <span className="flex items-center gap-2 font-semibold">
              Kartal FK <OvrBadge overall={71} />
            </span>
          </div>
        </Feature>

        <Feature icon="diversity_3" title="Arkadaş grubunla oyna" text="Gruplar kendi aranızdaki maçlar içindir: istatistik, sohbet ve maç geçmişi tek yerde." />
      </div>

      <section className="mt-10 text-center">
        <div className="mx-auto max-w-xs">
          <GoogleButton label="Google ile başla" variant="primary" />
        </div>
        <p className="mt-4 text-xs text-on-surface-variant">
          Devam ederek{" "}
          <Link href="/privacy" className="underline">
            KVKK aydınlatma metnini ve gizlilik politikasını
          </Link>{" "}
          okuduğunu ve {MIN_AGE} yaşından büyük olduğunu kabul edersin.
        </p>
      </section>
    </main>
  );
}

function Feature({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface-container p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Icon name={icon} className="text-[22px]" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display font-bold">{title}</h2>
          <p className="mt-0.5 text-sm text-on-surface-variant">{text}</p>
        </div>
      </div>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}
