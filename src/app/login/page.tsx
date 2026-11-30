import { Icon } from "@/components/Icon";
import Link from "next/link";
import { LoginForm } from "./LoginForm";

import { redirect } from "next/navigation";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { matchWhen } from "@/lib/match-rules";
import { MIN_AGE } from "@/lib/data";
import type { Metadata } from "next";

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

async function previewText(next: string): Promise<[string, string]> {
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
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  // Zaten giriş yapmışsa giriş ekranını gösterme
  const user = await getAuthUser();
  if (user) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
  return (
    <main className="flex min-h-dvh flex-col justify-center py-10">
      <div className="mb-10 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-[0_0_24px_rgba(75,226,119,0.35)]"><Icon name="sports_soccer" fill className="text-[40px]" /></div>
        <h1 className="font-display text-3xl font-black tracking-tight">Halısaha</h1>
        <p className="mt-2 text-on-surface-variant">Maçtan sonra puanla, kartını büyüt, takımları adil kur.</p>
      </div>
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
