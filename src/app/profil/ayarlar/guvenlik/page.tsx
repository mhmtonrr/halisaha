import { requireUser } from "@/lib/supabase/server";
import { SubScreen } from "@/components/settings/SubScreen";
import { SettingsLink, SettingsSection } from "@/components/settings/blocks";
import { Button, ErrorNote } from "@/components/ui";
import { deleteAccount } from "@/lib/actions";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { supabase } = await requireUser();
  const { data } = await supabase.auth.getUser();
  const last = data.user?.last_sign_in_at ? new Date(data.user.last_sign_in_at).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }) : null;
  return (
    <SubScreen title="Şifre & Hesap Güvenliği">
      <SettingsSection title="Giriş">
        <SettingsLink href="/sifre-yenile" icon="lock_reset" tone="primary" title="Şifreni değiştir" subtitle="Yeni şifre belirle (en az 8 karakter)" />
        <SettingsLink icon="schedule" tone="outline" title="Son giriş" subtitle={last ?? "Bilinmiyor"} chevron={false} />
      </SettingsSection>
      <p className="t-body-sm px-1 text-on-surface-variant">Google ile giriş yapıyorsan şifre belirlemen gerekmez; yine de buradan bir şifre ekleyebilirsin.</p>

      <SettingsSection title="Hesabı sil">
        <div className="rounded-2xl border border-error/30 bg-error-container/20 p-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
            <li>Profilin, kartın, mesajların, bildirimlerin, arkadaşlıkların ve puanların kalıcı olarak silinir.</li>
            <li>Oynadığın maçlar takım arkadaşlarının geçmişi bozulmasın diye kalır; orada adın &quot;Silinmiş oyuncu&quot; görünür.</li>
            <li>Kaptanı olduğun takım/grupta kaptanlık en yetkili üyeye geçer; tek başına olduğun takım/grup kaldırılır.</li>
            <li>Oylaması süren bir maçın varsa oylama bitince silebilirsin.</li>
          </ul>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-semibold text-error">Hesabımı sil…</summary>
            <form action={deleteAccount} className="mt-3 space-y-2">
              <label className="block text-xs text-on-surface-variant">
                Bu işlem geri alınamaz. Onaylamak için <b className="text-on-surface">SİL</b> yaz:
                <input
                  name="confirm"
                  autoComplete="off"
                  className="mt-1 min-h-11 w-full rounded-xl border border-line bg-pitch-950 px-3 text-sm text-white outline-none focus:border-red-400"
                />
              </label>
              <Button variant="danger" className="w-full">
                Hesabımı kalıcı olarak sil
              </Button>
            </form>
          </details>
          <ErrorNote message={error} />
        </div>
      </SettingsSection>
    </SubScreen>
  );
}
