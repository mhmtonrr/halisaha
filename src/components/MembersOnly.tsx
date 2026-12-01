import { Icon } from "@/components/Icon";
import { Card, Header } from "@/components/ui";

/** Takım/grup dışındakine kadro, istatistik, oyuncu sayfası gibi iç bölümlerde gösterilir (rakip gözlemesin, 2026-12-02) */
export function MembersOnly({ groupId, isTeam, title }: { groupId: string; isTeam: boolean; title: string }) {
  return (
    <main>
      <Header title={title} back={`/g/${groupId}`} />
      <Card className="space-y-2 text-center">
        <Icon name="lock" className="text-[32px] text-muted" />
        <p className="font-semibold">Bu bölüm {isTeam ? "takım oyuncularına" : "grup üyelerine"} açık</p>
        <p className="text-sm text-muted">
          {isTeam
            ? "Takım puanı, galibiyet/beraberlik/mağlubiyet ve maç skorları takım sayfasında herkese açık; oyuncu puanları, istatistikler ve kadro sadece takımdakilere görünür."
            : "Üyeleri ve maçları sadece grup üyeleri görür."}
        </p>
      </Card>
    </main>
  );
}
