import { Icon } from "@/components/Icon";
import { Card, Header } from "@/components/ui";

/** Daveti iptal edilen / maçtan çıkarılan (veya görme yetkisi olmayan) kişiye maç adresinde ve davet bağlantısında gösterilir */
export function NoMatchAccess({ title, back = "/", text }: { title: string; back?: string; text?: { head: string; body: string } }) {
  return (
    <main>
      <Header title={title} back={back} />
      <Card className="space-y-2 text-center">
        <Icon name="lock" className="text-[32px] text-muted" />
        <p className="font-semibold">{text?.head ?? "Bu maça erişimin yok"}</p>
        <p className="text-sm text-muted">{text?.body ?? "Davetin iptal edilmiş, kadrodan çıkmış ya da maç silinmiş olabilir. Katılmak istiyorsan maçı ayarlayan kişiden yeni davet iste."}</p>
      </Card>
    </main>
  );
}
