import { Icon } from "@/components/Icon";
import { Card, Header, LinkButton } from "@/components/ui";

/** Bulunamayan adres veya görme yetkisi olmayan sayfa (notFound()): Next'in İngilizce varsayılanı yerine */
export default function NotFound() {
  return (
    <main>
      <Header title="Sayfa bulunamadı" back="/" />
      <Card className="space-y-3 text-center">
        <Icon name="search_off" className="text-[32px] text-muted" />
        <p className="font-semibold">Bu sayfa yok ya da görme iznin yok</p>
        <p className="text-sm text-muted">Bağlantı eski olabilir, sayfa silinmiş olabilir ya da özel bir gruba ait olabilir. Grup özelse yöneticisinden davet bağlantısı iste.</p>
        <LinkButton href="/" className="w-full">
          Ana sayfaya dön
        </LinkButton>
      </Card>
    </main>
  );
}
