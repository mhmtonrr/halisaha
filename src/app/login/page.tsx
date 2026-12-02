import { Icon } from "@/components/Icon";
import Link from "next/link";
import { LoginForm } from "./LoginForm";

import { redirect } from "next/navigation";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { matchWhen } from "@/lib/match-rules";
import { MIN_AGE } from "@/lib/data";
import type { Metadata } from "next";
import { cache } from "react";

/**
 * Davet bağlantılarını çeken önizleme botları oturumsuz olduğu için buraya yönlenir (3.5);
 * gidilmek istenen adrese göre paylaşım kartının başlığı değişir. Takım/maç adı oturumsuz `link_preview` RPC'sinden (0068).
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ next?: string }> }): Promise<Metadata> {
  const { next = "" } = await searchParams;
  const [title, description] = await previewText(next);
  return { title, description, openGraph: { title, description, images: ["/opengraph-image"] } };
}

interface LinkPreview {
  name: string;
  kind: "team" | "community";
  played_at?: string;
  time_tbd?: boolean;
  venue?: string | null;
  team_size?: number | null;
}

/** Davet/maç bağlantısının önizlemesi; başlık (metadata) ve sayfadaki davet kutusu aynı istekte paylaşır */
const loadPreview = cache(async (next: string) => {
  const join = next.match(/^\/join\/([^/?#]+)/);
  const match = next.match(/^\/davet\/m\/([^/?#]+)/);
  let p: LinkPreview | null = null;
  if (join || match) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.rpc("link_preview", { p_kind: join ? "group" : "match", p_code: decodeURIComponent((join ?? match)![1]) });
      p = data as LinkPreview | null;
    } catch {
      p = null; // önizleme alınamazsa genel başlık
    }
  }
  return { join: !!join, match: !!match, p };
});

async function previewText(next: string): Promise<[string, string]> {
  const { join, match, p } = await loadPreview(next);
  if (join) {
    const what = p?.kind === "community" ? "gruba" : "takıma";
    return [
      p ? `${p.name} seni ${what} davet ediyor · Halısaha` : "Takıma davet edildin · Halısaha",
      `Bağlantıyı aç, giriş yap ve ${what} katıl. Maçlardan sonra puanlan, kartını büyüt.`,
    ];
  }
  if (match) {
    if (!p?.played_at) return ["Maça çağrıldın · Halısaha", "Maçın saati, sahası ve kadrosu bağlantıda. Giriş yap ve başvur."];
    const parts = [matchWhen(p.played_at, !!p.time_tbd), p.venue, p.team_size ? `${p.team_size}v${p.team_size}` : null].filter(Boolean);
    return [`${p.name} maçına çağrıldın · Halısaha`, `${parts.join(" · ")}. Kadroyu gör, giriş yap ve başvur.`];
  }
  if (next.startsWith("/oyuncu/")) return ["Oyuncu kartına bak · Halısaha", "Maç sonrası puanlarla oluşan FIFA tarzı oyuncu kartı."];
  return ["Giriş · Halısaha", "Maçtan sonra puanla, kartını büyüt, takımları adil kur."];
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; silindi?: string }>;
}) {
  const { next, error, silindi } = await searchParams;
  // Zaten giriş yapmışsa giriş ekranını gösterme
  const user = await getAuthUser();
  if (user) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
  const invite = next ? await loadPreview(next) : null;
  return (
    <main className="flex min-h-dvh flex-col justify-center py-10">
      {/* Davet bağlantısından gelen ne için giriş yaptığını görsün (test turu 6.5) */}
      {invite?.p && (invite.join || invite.match) && <InviteBox join={invite.join} p={invite.p} />}
      <div className="mb-10 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-[0_0_24px_rgba(75,226,119,0.35)]"><Icon name="sports_soccer" fill className="text-[40px]" /></div>
        <h1 className="font-display text-3xl font-black tracking-tight">Halısaha</h1>
        <p className="mt-2 text-on-surface-variant">Maçtan sonra puanla, kartını büyüt, takımları adil kur.</p>
      </div>
      {silindi && (
        <p className="mb-4 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-center text-sm">Hesabın ve kişisel verilerin silindi. Görüşmek üzere!</p>
      )}
      <LoginForm next={next?.startsWith("/") ? next : "/"} initialError={error} />
      <p className="mt-6 text-center text-xs text-on-surface-variant">
        Devam ederek{" "}
        <Link href="/privacy" className="underline">
          KVKK aydınlatma metnini ve gizlilik politikasını
        </Link>{" "}
        okuduğunu ve {MIN_AGE} yaşından büyük olduğunu kabul edersin.
      </p>
    </main>
  );
}

function InviteBox({ join, p }: { join: boolean; p: LinkPreview }) {
  const what = p.kind === "community" ? "gruba" : "takıma";
  const detail = !join && p.played_at
    ? [matchWhen(p.played_at, !!p.time_tbd), p.venue, p.team_size ? `${p.team_size}v${p.team_size}` : null].filter(Boolean).join(" · ")
    : null;
  return (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
      <Icon name={join ? "group_add" : "sports_soccer"} fill className="shrink-0 text-[28px] text-primary" />
      <div className="min-w-0">
        <p className="font-semibold">
          {join ? (
            <>
              <span className="text-primary">{p.name}</span> seni {what} davet ediyor
            </>
          ) : (
            <>
              <span className="text-primary">{p.name}</span> maçına çağrıldın
            </>
          )}
        </p>
        {detail && <p className="mt-0.5 text-sm text-on-surface-variant">{detail}</p>}
        <p className="mt-1 text-xs text-on-surface-variant">
          {join ? `Giriş yap ya da kayıt ol, ardından ${what} katıl.` : "Giriş yap ya da kayıt ol, ardından maça başvur."}
        </p>
      </div>
    </div>
  );
}
