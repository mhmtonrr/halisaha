# Halısaha — proje rehberi

Türkiye geneli halısaha topluluk ve rekabet platformu. Oyuncular maç sonrası birbirini puanlar,
FIFA tarzı kartlar oluşur; gruplar (topluluk) ve takımlar (rekabet) ayrı oluşumlardır.

**Kullanıcı Türkçe konuşuyor; yanıtlar, arayüz metinleri, commit mesajları ve kod yorumları Türkçe.**
Büyük tasarım kararlarını kodlamadan önce kullanıcıyla netleştir; küçük kararlarda makul varsayılanı seç ve söyle.

## Çalışma kuralları (token tasarrufu — her oturumda geçerli, kullanıcı tekrar anlatmak zorunda değil)

1. **Model/efor önerisi sadece ayar işe uymuyorsa**: o zaman tek satır yaz (`Öneri: model <haiku|sonnet|opus>, efor <low|medium|high> — sebep`) ve kullanıcı ayarlayana kadar bekle. Ayar uygunsa öneri yazma, direkt başla.
   Ölçüt: tek dosya/metin/stil/küçük hata → haiku veya sonnet + low; birkaç dosya, UI+veri → sonnet + medium; migration/RLS, puanlama, çok dosyalı özellik → sonnet/opus + high.
   **Büyük işlerde** (migration/RLS, puanlama, çok dosyalı özellik) önce kısa plan yaz (etki listesi dahil, bkz. kural 2), onay al, sonra kodla.
2. **Etki analizi — tutarsızlık bırakma**: bir şeyi değiştirmeden önce nerelere dokunduğunu bul: değişen fonksiyon/bileşen/tip/sütun/metin/rota için `Grep` ile tüm kullanımları, ilgili sorgular, RLS/RPC, testler, `docs/` ve arayüzdeki aynı kavramın diğer yerleri (ör. bir etiketi değiştirince her sayfadaki aynı etiket).
   Hepsini aynı işte tutarlı güncelle. Kapsam dışına taşan etki varsa (başka özellik, veri göçü) yapmadan önce söyle. Bitince yanıtta tek satır: "Etkilenen: …".
3. **Parçalama**: iş 5+ dosyaya, veya migration + UI + test birlikte dokunuyorsa kullanıcıya parçaları öner (örn. 1 veri/DB, 2 UI, 3 test), her parça sonunda commit (push kural 8); hepsini tek seferde yapma.
4. **/clear uyarısı**: konu değişince, bir parça commit edilince, veya bağlam şiştiğinde (çok dosya okundu / uzun build-test çıktısı gördün) "şimdi /clear at" diye açıkça söyle. Gereksiz yere clear önerme.
   **Clear demeden önce devir kontrolü** (kullanıcı isteği, 2026-12-02): yeni oturum sadece dosyalardan bilgi alır; şunları kontrol et, eksikse önce tamamla:
   - Yapılanlar ve kararlar ilgili `docs/` dosyasında, sıradaki iş için gereken ipuçları (hazır olanlar, açık sorular, sıradaki migration no) yazılı mı.
   - Hafıza notu (ve `MEMORY.md` satırı) güncel durumu ("X bitti, sıradaki Y") gösteriyor mu.
   - `git status` temiz mi, push bekleyen commit sayısı ne.
   Sonra yanıtın sonunda: "Devir tamam: …" (tek satır, nereye ne yazıldı) + **"Yeni oturumda yaz:"** ve kullanıcının aynen yapıştıracağı tek cümle (ör. "admin panelinin 5. parçasına geçelim").
5. **Kapsam**: sadece istenen değişikliği yap (etkilediği yerler dahil, bkz. kural 2); istenmemiş refactor/özellik/doküman ekleme. Ek iş gerekiyorsa önce söyle.
6. **Keşif**: ilgili dosyaları hedefli oku (`Grep`/`Glob` ile bul, büyük dosyada sadece ilgili satır aralığı); doğru yazmak için gereken tip/fonksiyon/çağıran dosyaya bakmaktan kaçınma. Tüm dizini gezme, `Agent` başlatma, ilgisiz `docs/` dosyası okuma.
7. **Test sadece istenince** (kullanıcı kararı, 2026-11-26: testler çok zaman alıyor): kullanıcı "test et" demeden e2e, Vitest, `npm run db:check`, `npm run build`, dev sunucu ve ekran görüntüsü **çalıştırma**. Varsayılan doğrulama yalnızca `npx tsc --noEmit && npm run lint` (saniyeler sürer; Vercel build'i lint hatasında durur, 2026-11-30). İstenince sadece ilgili senaryoyu çalıştır, çıktıyı kısalt (`| tail -15`, `grep`).
8. **Commit/push** (kullanıcı kararı, 2026-12-02: her push canlı build alıyor, küçük işler biriktirilir): iş bitince **yerelde commit** at, **push etme**; yanıtta tek satır "commit edildi, push bekliyor (N commit)". Push yalnızca kullanıcı "yayınla/push et" deyince veya telefonda hemen görmesi gerektiğini söyleyince, biriken commit'lerle tek seferde. İstisna: canlıya migration uygulandıysa ilgili kod hemen push edilir (şema/kod uyumu). Düzeltme için ek commit yerine mümkünse bitirmeden düzelt.
9. **Yanıtlar kısa**: ne yapıldı + tek paragraf; kod/dosya listesini tekrar etme. Seçenek yığma, öneri ver.
10. Bu kurallar değişecekse (kullanıcı isterse) burayı güncelle; yeni oturumda tekrar sorma.
11. **Yayında şeffaflık** (kural 7 ile): `main`e push = canlı yayın (push zamanı kural 8'e göre); test istenmediyse push yine yapılır ama yanıtta tek satırla "test edilmedi" de. Riskli işte (migration/RLS, yetki, akış) "istersen test edeyim" diye öner, kendiliğinden çalıştırma. Yeni migration için `scripts/db-checks/` kontrolü de istenince yazılır.
12. **Öneriler** (kullanıcı isteği, 2026-11-23): görev bitince (veya görevi alıp plan yazarken) yanıtın sonuna kısa bir **"Öneriler"** bölümü ekle:
    - **Sıradaki**: yol haritasına/bekleyen işlere göre mantıklı sonraki 1-2 adım.
    - **Önerilen düzeltmeler**: iş sırasında fark ettiğin hata, tutarsızlık, eksik test/doküman, güvenlik/hız riski (dosya:satır ile).
    En fazla ~5 madde, önem sırasıyla, her biri tek satır. Bunları kendiliğinden yapma (kural 5); kullanıcı seçer. Söylenecek bir şey yoksa bölümü yazma.

## Canlı ortam

| | |
|---|---|
| Uygulama | https://halisaha-tawny.vercel.app (Vercel, `main`'e her push otomatik yayınlanır) |
| Repo | https://github.com/mhmtonrr/halisaha (public; gizli anahtar asla commit edilmez) |
| Supabase | proje ref `hbdhbquczlvjnsmrgqxj`, bölge eu-central-1 (Frankfurt) |
| Veri | Uygulama henüz kullanıma açılmadı (geliştirme aşaması, 2026-11-25): takım/grup/maç/çağrı verisi gerektiğinde silinebilir, veri göçü/geriye uyum gerekmez. Kullanıcı hesaplarına (Auth) sorulmadan dokunma. Açılınca bu satır değişir. |

Vercel ortam değişkenleri: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` (+ isteğe bağlı `NEXT_PUBLIC_CONTACT_EMAIL`). Kullanıcı Vercel panelinden girdi.

## Yerel geliştirme ortamı (Windows, terminalde Claude Code)

- Klasör: `C:\Users\PC1\Desktop\halisaha`. Windows + Git Bash/PowerShell, Node 24. **Python yok**; betikleri Node ile yaz.
- `.env.local` kullanıcının bilgisayarında hazır (gitignore'da). Değerleri **asla ekrana basma**; yalnızca dolu/boş kontrolü yap.
  Eksikse kullanıcı Supabase panelinden (Project Settings > API) kendisi doldurur; chat'e yapıştırtma.
- `npm run dev` → http://localhost:3000. Yerel uygulama **canlı veritabanına** bağlıdır (geliştirme aşaması: veri silinebilir, ama e2e yine kendi verisini temizler).
- Google girişi yerelde çalışsın diye Supabase Auth > URL Configuration > Redirect URLs'te `http://localhost:3000/**` olmalı.
- Bulut ortamındaki `NODE_USE_ENV_PROXY=1` yerelde gerekmez (betik yorumlarında geçiyorsa yok say).

## Teknoloji

Next.js 15 (App Router, Server Actions) · React 19 · Supabase (Postgres, Auth, RLS, Realtime) ·
Tailwind v4 · Vitest · Playwright (devDependency; yerelde bir kez `npx playwright install chromium`) · PGlite (gömülü Postgres, RLS kontrolleri için).
Supabase tipleri üretilmedi; sorgular elle tiplenir. 1-1 ilişkiler bazen dizi döner → `one()` (src/lib/data.ts).

## Dizin yapısı ve sayfalar

Dosya başına tek satırlık açıklamalar ve tüm sayfa rotaları: `docs/dizin-yapisi.md` (bir dosyayı/sayfayı bulmak için önce oraya bak; yeni dosya/sayfa ekleyince oraya tek satır ekle).
En kritik: `src/lib/rating.ts` (puanlama), `src/lib/actions.ts` (Server Action'lar), `src/lib/finalize.ts` (oylama kapanışı), `src/lib/user-cards.ts` (kart verisi).

## Alan modeli ve kurallar (ayrıntı docs/ altında — sadece ilgili konuda oku)

| Konu | Dosya |
|---|---|
| Maç türleri, puanlama, genel rating, çapraz oylama, diziliş, teklif, çağrı, çekilme | `docs/mac-puanlama.md` |
| Grup/takım farkı, roller, misafir, asıl kadro, davet kodu, ayrılma, ödünç oyuncu | `docs/takim-grup-uyelik.md` |
| Bildirim/push, canlı güncelleme (Realtime), sohbet | `docs/bildirim-canli-sohbet.md` |
| Oyuncu kartı/yetenek, profil/istatistik, Keşfet/öne çıkanlar, menü, hız, karşılama, bölge | `docs/profil-kart-kesfet-menu.md` |
| Gerçek hosting'e geçince / sonra yapılacaklar (e-posta onayı, SMTP, hatırlatıcı, SMS, dil, tema, maç süresi…) | `docs/yayin-sonrasi.md` |
| Admin paneli (`/admin`, uygulama admini, denetim kaydı, parçalar) | `docs/admin-paneli.md` |
| Dosya/sayfa haritası | `docs/dizin-yapisi.md` |
| Kullanıcı gözüyle inceleme bulguları ve öneriler (2026-11-30, durum sütunlu; ekran görüntüleri yolları içinde) | `docs/inceleme-2026-11-30.md` |
| E2E çalıştırma, senaryolar, bozuk testler | `docs/test.md` |

Kısa özet: **Grup** (`kind='community'`) özel topluluk, sadece kendi aramızda maç, rating etkisi yarım. **Takım** (`kind='team'`) herkese açık, sadece rakibe karşı maç, tam etki.
Roller: captain/admin/organizer/member (maçı ilk üçü açar). Misafir = `user_id IS NULL`. Davet kodu sütunu okunamaz (RPC). Rating ve yetenekler hesap bazında genel: `user_ratings`/`user_skills` (tek satır, `user_id`); satır başına kopya YOK (misafir hariç).
Yetki hep RLS/RPC'de; `groups` seçerken sütunları açıkça yaz (`invite_code` yok). Yeni konu/tuzak çıkarsa ilgili docs dosyasına ekle, buraya sadece tek satırlık işaret koy.

## Veritabanı değişikliği iş akışı

1. Yeni dosya: `supabase/migrations/00NN_aciklama.sql` (sadece ekleme tercih et; mevcut veriyi koru).
2. Kullanıcı test isterse (kural 7): `scripts/db-checks/` altına yetki kontrolü ekle (`setupDb()` Supabase'e benzer ortam kurar), `npm run db:check`.
3. **Yayındaki eski kodla uyumu düşün.** Eski sürümü bozan değişiklik (ör. sütun yetkisi kaldırma, rol değişimi)
   canlıya kodla birlikte, push'tan hemen önce uygulanır.
4. Canlıya uygula (tek istek tek transaction; `.env.local`'da `SUPABASE_ACCESS_TOKEN` gerekir):
```bash
node --env-file=.env.local scripts/apply-migration.mjs supabase/migrations/00NN_x.sql
```
   Yeni tabloyu API hemen görmezse ("schema cache" hatası): aynı betikle `notify pgrst, 'reload schema';` çalıştır.
5. Supabase Auth ayarı gibi **güvenliği gevşeten** değişiklikleri kendin yapma; kullanıcıya panelden nasıl
   yapacağını anlat.

## Test

```bash
npm test               # Vitest: puanlama, takım dengeleme, özellikler, bölgeler, hata metinleri
npm run db:check       # PGlite'ta tüm migration'lar + RLS/RPC kontrolleri
npx tsc --noEmit && npm run lint && npm run build
```

Uçtan uca (e2e) çalıştırma, senaryo listesi ve bilinen bozuk senaryolar: `docs/test.md`. E2E canlı veritabanına karşı çalışır, test verisini sonunda siler.

## Bilinen tuzaklar

- Sayfa dosyaları (`page.tsx`) Next'in tanıdığı alanlar dışında bir şey export edemez.
- Vitest `@/` alias'ı `vitest.config.ts`'de. Türkçe sıralama `localeCompare(x, "tr")` (ı<i, s<ş).
- `datetime-local` değerleri Türkiye saati: `parseLocalDateTime` (+03:00, yaz saati yok).
- Tailwind v4: seçili radio/checkbox stili için `has-checked:` kullan. Çakışan sınıflarda sıra CSS'e göre belirlenir; `cx` (ui.tsx) tailwind-merge ile sonradan vereni kazandırır, sınıf birleştirirken hep `cx` kullan.
- Güvenlik tanımlayıcı (security definer) fonksiyonlarda `search_path = public`; pgcrypto orada görünmez
  (rastgele kod için `md5(random()...)`).
- Aynı sayfa çiziminde veri değiştirip (ör. `finalizeExpired`) aynı sorguyu yeniden okumak eski yanıtı verir (Next istek önbelleği); yeniden okumada `createFreshClient()` kullan.
- Service role anahtarı sadece `src/lib/supabase/admin.ts` (server-only) içinde.

## Kullanıcıda bekleyen işler

Ertelenenlerin ve sıradaki işlerin tam listesi: `docs/yayin-sonrasi.md`.

- **E-posta onayı kapatıldı** (kullanıcı yaptı): şifreyle kayıt artık mail limitine takılmaz. Risk: başkasının
  e-postasıyla kayıt olunabilir; Resend/SMTP kurulunca "Confirm email" tekrar açılmalı.
- **Resend/SMTP**: alan adı gerekiyor (vercel.app doğrulanamaz). Kullanıcı şimdilik erteledi.
- **Web push**: Vercel ortam değişkenleri **eklendi** (kullanıcı yaptı); iPhone'da bildirim çalışıyor. **Android'de ekran kapalıyken gelmiyordu**: gönderim `urgency: "high"` yapıldı (6f009ba), kullanıcının telefonda yeniden denemesi bekleniyor;
  gelmezse cihaz tarafı (pil "Sınırsız", bildirim önemi "Yüksek") ve telefon modeli sorulmalı.
- **Hız**: kullanıcı konuyu "sonra döneriz" dedi. Ölçüm: ana sayfa 1512→539 ms, diğerleri 0,35-0,56 sn (kalanın çoğu ölçüm bağlantısı). Ana sayfa süresi dolan oylamaları tek sorguda kontrol ediyor, maç sayfası 3 sorgu turunda (2026-11-30).
  Son ölçüm (2026-11-30 akşam, ttfb.mjs "Yüklenme"; TTFB akışlı yanıt yüzünden hep ~46 ms): Ana sayfa 0,73 sn, Keşfet 0,58, diğerleri 0,24-0,52 sn (Grup/Takım/Kadro/Oyuncular eskiden 1,4-1,9 idi). Tuzak: RLS altında `x!inner` + bağlı tablo filtresi (`.eq("matches.group_id")`) tüm tabloyu tarar, ~1 sn; ana tablodan başla, alt tabloyu göm (getGroupHistory, group-stats-data böyle). Kalan RLS'li `!inner` sorguları (ana sayfa) ana tablo sütunuyla süzüldüğü için hızlı (~65 ms, ölçüldü); profil/Keşfet servis anahtarıyla. Hissedilen gecikme için `NavProgress` (üst ilerleme çubuğu) eklendi. **`loading.tsx` ekleme** (kök de segment de sekme/yenileme gezintisini bozdu, e2e ile kanıtlı; bkz. docs/profil-kart-kesfet-menu.md). Ölçüm: `scripts/perf/ttfb.mjs`.
- Google OAuth uygulaması yayınlandı (Publish app yapıldı); artık sadece test kullanıcıları değil herkes girebilir.

## Yol haritası (kullanıcıyla konuşulan)

1. ~~Puanlama, takım dengeleme, oylama~~ · ~~profil/mevki/rakip maç~~ · ~~takımlar, roller, çağrı~~ · ~~sohbet~~
2. ~~Takımlar arası maç teklifi + ortak maç ekranı + takım istatistikleri~~ (yapıldı; karşı teklif/tarih değişikliği 0044, Keşfet takım sıralamasında G/B/M ve takım istatistik sekmeleri de yapıldı)
3. ~~Bildirimler~~ (yapıldı: kutu + web push; kullanıcı Vercel'e VAPID anahtarlarını eklemeli, bkz. yukarı)
4. Halısaha tesis rehberi, işletme hesapları, rezervasyon/turnuva (gelir modeli)
5. **Sıradaki (sırayla): ~~a) kart adı alanı~~ (yapıldı: 0025), ~~b) kart fotoğrafı yükleme + arka plan kaldırma~~ (yapıldı: 0026, kartlara bağlandı; gerçek model telefonda denenmeli)**; ~~takım rozeti tasarımı~~ (takım/grup logo sistemiyle karşılandı: 0054). ~~Başarı rozetleri~~ (yapıldı: profil İstatistik sekmesi, `src/lib/badges.ts`), ~~yetenek oylaması (hız/şut/pas…)~~ (yapıldı: 0019), sohbette fotoğraf
6. **Arayüz yenilemesi (2026-11-24, sırayla):** ~~1) ortak tasarım dili (`ui.tsx` profil stiline)~~ (yapıldı; emoji→`Icon` 2-3. parçada sayfa sayfa) · ~~2a) ana sayfa: seviye şeridi, yapılacaklar kutusu (çağrıya ana sayfadan yanıt), yaklaşan maç kartları, takımlarım/gruplarım sekmeli, maç ayarla şeridi~~ (yapıldı) · ~~2b) öne çıkan takım/oyuncu sıralaması + "Meydan Oku" + bölge seçici İlçe·İl·Türkiye~~ (yapıldı; Keşfet sıralamasında takım G/B/M de var) · 3) diğer sayfalar: ~~3a grup/takım sayfası~~ (yapıldı), ~~3b maç sayfası~~ (yapıldı), ~~3c çağrı/bildirimler/kalan küçük sayfalar~~ (yapıldı; arayüzde emoji kalmadı, bildirim/push metinlerindeki emojiler bilerek duruyor) · ~~4) "Maça Çağır" + herkese açık adam arama~~ (yapıldı: 0041; Keşfet "Adam arayan" sekmesi)
7. Türkiye geneli açılış öncesi: ~~KVKK aydınlatma metni, yaş kuralı~~ (yapıldı: `/privacy`, 13 yaş alt sınırı, doğum tarihi zorunlu), e-posta onayı tekrar açık, demo verisi silinsin (`npm run demo:sil`)

## Git

`main`'e doğrudan commit; push biriktirilip kullanıcı isteyince tek seferde (kural 8). **Uygulama açılınca** akış değişir: `dev` dalında çalış, Vercel önizleme adresinde dene, sonra `main`'e al (migration'lar o geçişte uygulanır). Riskli işlerde (migration, akış/yetki değişikliği) ayrı dala push edip Vercel önizleme adresinde denemeyi öner, sonra `main`'e al. Commit mesajları Türkçe, ne ve neden.
