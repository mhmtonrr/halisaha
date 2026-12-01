import { Icon } from "@/components/Icon";
import { requireUser } from "@/lib/supabase/server";
import { createTeam } from "@/lib/actions";
import { Button, Card, ErrorNote, Header } from "@/components/ui";
import { TeamFields } from "@/components/TeamFields";

export default async function NewTeamPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("city, district").eq("id", user.id).single();

  return (
    <main>
      <Header title="Takım kur" back="/" />
      <Card className="mb-4 space-y-2 text-sm">
        <div className="flex items-center gap-1.5 text-base font-semibold"><Icon name="shield" fill className="text-[20px] text-primary" />Takım: rekabet için</div>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Herkese açıktır; istersen bölgendeki takım sıralamasında ve rakip aramada görünür.</li>
          <li>Başka takımlarla maç yapar, galibiyet-mağlubiyet karnesi tutulur.</li>
          <li>Kaptan sensin. Yetkilileri atar, kadroyu ve maç kadrolarını yönetirsiniz.</li>
        </ul>
      </Card>
      <ErrorNote message={error} />
      <form action={createTeam} className="space-y-4">
        <Card className="space-y-4">
          <TeamFields values={{ name: "", city: profile?.city ?? null, district: profile?.district ?? null, color: null, description: null }} />
          <label className="flex items-start gap-3 border-t border-line pt-4 text-sm">
            <input type="checkbox" name="discoverable" defaultChecked className="mt-1 accent-accent" />
            <span>
              <span className="font-semibold">Keşfet&apos;te görünsün</span>
              <span className="block text-xs text-on-surface-variant">Takım sıralamasında ve rakip aramada çıkar. Kapalıyken takım sayfası bağlantıyla yine açılır. Sonradan değiştirebilirsin.</span>
            </span>
          </label>
        </Card>
        <Button className="w-full">Takımı kur</Button>
      </form>
    </main>
  );
}
