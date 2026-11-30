import type { Metadata } from "next";
import Link from "next/link";
import { MIN_AGE } from "@/lib/data";

export const metadata: Metadata = { title: "KVKK Aydınlatma Metni ve Gizlilik Politikası · Halısaha" };

// Ortam değişkeni verilmezse veri sorumlusunun adresi (KVKK: metinde iletişim bilgisi olmalı)
const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "mhmtonr01@gmail.com";
const CONTROLLER = "Mehmet Onur Duman";

/** 6698 sayılı KVKK m.10 aydınlatma yükümlülüğü + gizlilik politikası (tek sayfa) */
export default function PrivacyPage() {
  return (
    <main className="prose-invert py-8 text-sm leading-relaxed text-[#cfe3d7]">
      <Link href="/login" className="text-accent">
        ← Halısaha
      </Link>
      <h1 className="mt-4 text-2xl font-black text-white">KVKK Aydınlatma Metni ve Gizlilik Politikası</h1>
      <p className="text-muted">Son güncelleme: 30 Kasım 2026</p>

      <Section title="1. Veri sorumlusu">
        6698 sayılı Kişisel Verilerin Korunması Kanunu (&quot;KVKK&quot;) uyarınca kişisel verileriniz, veri
        sorumlusu sıfatıyla <b>{CONTROLLER}</b> (&quot;Halısaha&quot;) tarafından aşağıda açıklanan şekilde işlenir.
        İletişim: <ContactLine />
      </Section>

      <Section title="2. Yaş sınırı">
        Halısaha&apos;yı <b>{MIN_AGE} yaşından küçükler kullanamaz</b>; kayıt sırasında doğum tarihi istenir ve{" "}
        {MIN_AGE} yaşından küçük bir tarih kabul edilmez. 18 yaşından küçük kullanıcılar uygulamayı veli veya
        vasilerinin bilgisi dahilinde kullanmalıdır. {MIN_AGE} yaşından küçük birine ait hesap fark edersek
        hesabı ve verilerini sileriz; bildirmek için bize yazabilirsiniz.
      </Section>

      <Section title="3. İşlenen kişisel veriler">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Kimlik ve iletişim:</b> ad soyad, kartta görünen ad, e-posta adresi; Google ile girişte Google
            profil fotoğrafınızın adresi. Google hesabınızdaki başka hiçbir veriye (kişiler, e-postalar, dosyalar)
            erişilmez.
          </li>
          <li>
            <b>Doğum tarihi:</b> yalnızca yaş kontrolü için; sadece siz görürsünüz.
          </li>
          <li>
            <b>Profil:</b> il/ilçe, mevki, kullandığınız ayak, forma numarası, boy, kilo, &quot;hakkımda&quot; yazısı,
            yüklediğiniz kart fotoğrafı.
          </li>
          <li>
            <b>Uygulama kullanımı:</b> üyesi olduğunuz takım ve gruplar, maçlar, skorlar, gol/asist/kurtarış
            sayıları, verdiğiniz ve aldığınız puanlar, yetenek oyları, MVP oyları, maç katılım ve çekilme kayıtları,
            arkadaşlıklar, ilanlar ve davetler.
          </li>
          <li>
            <b>Mesajlar:</b> takım/grup sohbetine ve özel mesajlara yazdıklarınız, geri bildirim formuna yazdıklarınız.
          </li>
          <li>
            <b>Cihaz ve bildirim:</b> bildirimlere izin verirseniz tarayıcınızın bildirim aboneliği bilgisi;
            güvenlik ve hata takibi için oturum ve erişim kayıtları.
          </li>
          <li>
            <b>Misafir oyuncular:</b> takım/grup yöneticisinin eklediği, hesabı olmayan oyuncular için yalnızca
            girilen isim ve maç verileri.
          </li>
        </ul>
      </Section>

      <Section title="4. İşleme amaçları">
        <ul className="list-disc space-y-1 pl-5">
          <li>Hesabınızı oluşturmak, giriş yapmanızı ve yaş sınırını kontrol etmek,</li>
          <li>takım/grup, maç, çağrı, sohbet ve bildirim özelliklerini sunmak,</li>
          <li>maç sonuçlarından oyuncu puanını, kartı, istatistikleri ve sıralamaları hesaplamak; dengeli takım kurmak,</li>
          <li>Keşfet&apos;te bölgenizdeki takım ve oyuncuları göstermek,</li>
          <li>kötüye kullanımı (sahte oy, taciz, spam) tespit etmek ve uygulamanın güvenliğini sağlamak,</li>
          <li>geri bildirimlerinize yanıt vermek ve uygulamayı geliştirmek.</li>
        </ul>
        Verileriniz satılmaz ve reklam amacıyla kullanılmaz.
      </Section>

      <Section title="5. Toplama yöntemi ve hukuki sebep">
        Veriler, uygulamadaki formlar, Google ile giriş ve uygulamayı kullanımınız sırasında elektronik ortamda
        toplanır. Hukuki sebepler (KVKK m.5/2): hizmetin sunulması için <b>sözleşmenin kurulması ve ifası</b> (c),
        güvenlik ve kötüye kullanımın önlenmesi için <b>meşru menfaat</b> (f), gerektiğinde{" "}
        <b>bir hakkın tesisi, kullanılması veya korunması</b> (e) ve <b>hukuki yükümlülük</b> (ç). Bildirimler gibi
        isteğe bağlı özellikler yalnızca siz açtığınızda çalışır ve istediğiniz an kapatılabilir.
      </Section>

      <Section title="6. Kimler görebilir">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Profiliniz ve kartınız</b> (ad, kart adı, fotoğraf, il/ilçe, mevki, puan, istatistikler) diğer
            kullanıcılara görünür. Ayarlar &gt; Profil Görünürlüğü&apos;nden Keşfet&apos;te listelenmeyi
            kapatırsanız Keşfet&apos;te ve öne çıkan oyuncularda yer almazsınız; kartınız doğrudan bağlantıyla ve
            ortak takım/grup üyelerine görünmeye devam eder.
          </li>
          <li>
            <b>Takımlar</b> herkese açıktır (ad, logo, kadro, maç sonuçları); <b>gruplar</b> yalnızca üyelerine açıktır.
          </li>
          <li>
            <b>Oylarınız anonimdir:</b> kime kaç puan verdiğinizi kimse göremez; yalnızca puan hesaplamasında ve
            kötüye kullanım tespitinde sistem tarafından kullanılır.
          </li>
          <li><b>Doğum tarihiniz ve e-posta adresiniz</b> diğer kullanıcılara gösterilmez.</li>
          <li><b>Sohbet mesajları</b> yalnızca o sohbetin üyelerine, özel mesajlar yalnızca iki tarafa görünür.</li>
        </ul>
      </Section>

      <Section title="7. Aktarım ve yurt dışı">
        Veriler üçüncü kişilerle paylaşılmaz; yalnızca uygulamanın çalışması için hizmet aldığımız altyapı
        sağlayıcılarına, bu amaçla sınırlı olarak aktarılır: <b>Supabase</b> (veritabanı ve giriş; sunucular
        Frankfurt, Almanya), <b>Vercel</b> (uygulama barındırma), <b>Google</b> (Google ile giriş) ve bildirim
        açtıysanız tarayıcınızın bildirim servisi (Apple, Google veya Mozilla). Bu sağlayıcıların sunucuları yurt
        dışında olduğundan aktarım KVKK m.9 kapsamında yapılır. Yasal zorunluluk halinde yetkili kamu
        kurumlarıyla paylaşılabilir. Bağlantılar şifrelidir; erişim veritabanı seviyesindeki yetki kurallarıyla
        sınırlandırılır.
      </Section>

      <Section title="8. Saklama süresi">
        Verileriniz hesabınız açık olduğu sürece saklanır. Hesabınızın silinmesini istediğinizde kişisel
        verileriniz silinir veya anonim hale getirilir (ör. başkalarının maç geçmişinin bozulmaması için maç
        skorları isimsiz kalabilir). Yasal saklama yükümlülüğü olan kayıtlar bu süre boyunca saklanır.
      </Section>

      <Section title="9. Haklarınız (KVKK m.11)">
        Kişisel verilerinizin işlenip işlenmediğini öğrenme, işlenmişse bilgi isteme, işlenme amacını ve amacına
        uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı üçüncü kişileri bilme, eksik veya yanlış işlenmişse
        düzeltilmesini, silinmesini veya yok edilmesini ve bunların aktarılan kişilere bildirilmesini isteme,
        otomatik sistemlerle analiz sonucu aleyhinize bir sonuç çıkmasına itiraz etme ve kanuna aykırı işleme
        nedeniyle zarara uğradıysanız zararın giderilmesini talep etme haklarına sahipsiniz. Taleplerinizi{" "}
        <ContactLine /> yoluyla iletebilirsiniz; en geç 30 gün içinde ücretsiz yanıtlanır.
      </Section>

      <Section title="10. Değişiklikler">
        Bu metin güncellenirse yeni sürüm bu sayfada yayınlanır; önemli değişikliklerde uygulama içinde bildirilir.
      </Section>
    </main>
  );
}

function ContactLine() {
  return contact ? (
    <a className="text-accent" href={`mailto:${contact}`}>{contact}</a>
  ) : (
    <>
      uygulama içindeki{" "}
      <Link href="/geri-bildirim" className="text-accent">
        Geri Bildirim
      </Link>{" "}
      formu
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-base font-bold text-white">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
