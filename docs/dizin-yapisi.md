# Dizin yapısı ve sayfalar

CLAUDE.md'den taşındı. Yeni dosya/sayfa eklenince buraya tek satır ekle.

```
src/lib/search.ts          Türkçe i/ı/İ/I ayırmayan ad arama deseni (imatch / RegExp)
src/lib/rating.ts        Puanlama motoru (saf, testli; docs/puanlama-tasarimi.md) — en kritik dosya
src/lib/teams.ts         Dengeli takım kurma (saf, testli)
src/lib/attributes.ts    Kart özellikleri FRM/İST/GOL|KRT/AST/GAL/MVP (saf, testli)
src/lib/teams-data.ts    Takım rating'i (en iyi 7), rol etiketleri, takım/üyelik sorguları
src/lib/formations.ts    Sabit dizilişler (5-11 kişilik, slot koordinatları), otomatik yerleştirme (saf, testli)
src/lib/call-rules.ts    Birleşik çağrı: varsayılan seçim, yedek/başvuru sırası, karar zamanı, gün/saat metinleri (saf, testli)
src/lib/match-actions.ts Yeni maç yapısı Server Action'ları: Maç ayarla (setupMatch), Geliyorum/Gelemem (respondMatch) + bildirimler
src/lib/match-manage-actions.ts  Maç ekranı yönetimi (4b): kadro/yedek/başvuru, ilan, bağlantı kodu, rakip/teklif/karşı teklif, kesinleştir/ertele/iptal + bildirimler
src/app/not-found.tsx  Türkçe 404 / görme izni yok sayfası (notFound())
src/app/g/[groupId]/m/[matchId]/DropRival.tsx  Kesinleşmemiş bağlı maçta "Rakibi bırak"
src/app/g/[groupId]/m/[matchId]/ManageSections.tsx  Maç ekranı yönetim bölümleri (başvurular, adam ara, kesinleştir/ertele/iptal) + CounterForm
src/app/g/[groupId]/m/[matchId]/LineupStage.tsx  Diziliş sahnesi (sürükle-bırak, kulübe, karşılaşma görünümü); StageField.tsx perspektifli saha zemini
src/app/g/[groupId]/m/[matchId]/MatchSummary.tsx  Maç özeti (oylamada ve sonrasında): skor + gol/asist/kurtarış
src/app/g/[groupId]/m/[matchId]/ProvisionalView.tsx  Oylama sürerken oyunu gönderene geçici maç puanları
src/app/g/[groupId]/m/[matchId]/ResultsView.tsx  Maç sonuçları (maçın adamı, senin sonucun, performans sıralaması); ResultTabs.tsx sekmeler
src/components/NoMatchAccess.tsx  "Bu maça erişimin yok" ekranı (maç sayfası ve /davet/m)
src/components/team/TeamTable.tsx  Takım puan tablosu verisi (sonuç ekranı + takım istatistikleri); LeagueTable.tsx tablo görünümü
src/components/team/TeamStats.tsx  Takım istatistik ekranı (dönem + sekmeler); RivalsPanel.tsx rakipler, TeamRecordsPanel.tsx rekorlar, TeamMatchList.tsx maç satırları, outcome.tsx G/B/M kutusu
src/app/g/[groupId]/m/[matchId]/RosterBoard.tsx  Kadro panosu: toplanırken Kadromuz / Yedekler / Kadro dışı (sürükle-bırak); planlanmış maçta yalnızca Kadro dışı
src/app/g/[groupId]/m/[matchId]/AddPlayer.tsx  Oyuncu ekle: arkadaşlardan / uygulamada arayarak davet, misafir (GuestForm)
src/app/g/[groupId]/m/[matchId]/InviteBox.tsx  Davet bağlantısı kutusu; RivalSection.tsx açık maçta rakip durumu; RivalChooser.tsx maç ekranında rakip seçimi (components/RivalPicker.tsx: Maç ayarla ile ortak)
src/app/g/[groupId]/m/[matchId]/GatheringPanel.tsx  Toplanan/kesin maç şeridi: sayaç, benim durumum, Geliyorum/Gelemem
src/lib/listings-data.ts Maç özeti (match_overview) ve Keşfet "İlanlar" ilanları (open_listings, engellenen süzülür)
src/lib/match-rules.ts   Maç kuralları (saf, testli): varsayılan kadro, saat belli değil metni, direkt kesin mi
src/lib/join-actions.ts  Katılma isteği: gönder, geri al, karar (kabul/ret) + bildirimler
src/lib/proposal-actions.ts  Üye maç önerisi eylemleri (öner, onayla → toplanan maç, geri çek) + bildirimler
src/lib/match-notify.ts  Maç bildirimleri (service role; kullanıcı ve admin ortak): yer açıldı (yedek varsa yönetenlere), maç iptali, rakip bırakıldı, oylama açıldı
src/lib/membership-notify.ts  Üye katıldı (yetkililere) ve rol değişti (kişiye) bildirimleri
src/app/g/[groupId]/GroupExtras.tsx  Grup sayfası ekleri: geçici/dağıtılmış takım şeridi, sessize al, maç önerisi formu, öneri kararları (ProposalDecisions)
src/app/g/[groupId]/GroupPreview.tsx  Üye olmayana Keşfet'e açık topluluk önizlemesi (servis anahtarı; üyeler + son maçlar, detay bağlantısız, katılma isteği)
src/components/MembersOnly.tsx  Takım/grup dışındakine iç bölüm kilidi (kadro, istatistik, oyuncular, misafir sayfası)
src/app/g/[groupId]/maclar/page.tsx  Tüm tamamlanmış maçlar (grup sayfasında 20'den fazla maç olunca "Tüm maçlar"); satır: components/group/ClosedMatchRow.tsx
src/app/g/[groupId]/istekler/page.tsx  Bekleyen istekler (6a): katılma, ilan onayı, öneri, başvuru sekmeleri (pending_requests)
src/lib/reliability.ts   Güvenilirlik: oynadığı / (oynadığı + gelmediği) (saf, testli)
src/lib/notify-rules.ts  Bildirim kuralları: kategori/tercih, alıcı planı, sohbet birleştirme, metinler, push sonucu (saf, testli)
src/components/NotificationDismisser.tsx  Açık sayfanın bildirimlerini kutudan kaldırır (layout'ta)
src/lib/notification-groups.ts  Bildirim kutusunda takım/grup, kişi ve arkadaşlığa göre toplama (saf)
src/lib/notify.ts        notify(): kutuya yaz + web push gönder (service role; asla fırlatmaz); later(): yanıttan sonra çalıştır
src/lib/recipients.ts    Alıcı bulma: grup üyeleri/yetkilileri, maç kadrosu, bağlı maçlar
src/lib/cron-tick.ts     Zamanlanmış işler (/api/cron/tick, 15 dk): yedekten otomatik kadro, toplanan maç iptal, sonuçsuz, bugün maç var, skor/oylama hatırlatması
src/lib/reminders.ts     Oylama hatırlatması (cron): kapanmasına <6 saat (eski günlük yol 24) kalan maçlarda oy vermeyenlere, kişi başı 1
src/lib/push-client.ts   Tarayıcı tarafı abonelik yardımcıları; components/PushControls.tsx (izin kartı + profil ayarı)
cloudflare/worker.js     Cloudflare Worker: siteyi workers.dev üzerinden Vercel'e aktarır (vercel.app engelli ağlar için; panelden elle Deploy edilir)
public/sw.js             Service worker: push'u gösterir, tıklayınca aynı site içi adresi açar (önbellek yok)
src/lib/skills.ts        Yetenek itibarı: 12 kategori (saha HIZ/ŞUT/PAS/DRİ/DEF/FİZ, kaleci REF/ATL/HAV/YER/DAĞ/İLT), 1-10 puanlardan 40-99 değer (saf, testli)
src/lib/skills-data.ts   Değerlendirmelerden kişinin yeteneklerini hesaplayıp player_skills'e yazar (service role; recomputeSkills / recomputeSkillsForVoter)
src/lib/user-cards.ts    Kart verisi (genel rating + yetenekler) hesap başına TEK satır: user_ratings / user_skills (anahtar user_id). Misafirler (user_id boş) eski player_ratings/player_skills'te. Okuma: loadUserCards()
src/lib/skill-queue.ts   Değerlendirmeni bekleyen oyuncular (skill_queue RPC)
src/lib/profile-stats.ts Kişinin TÜM grup/takım maçlarından istatistik özeti: toplamlar, form, seri, rakip/iç, grup bazında, mevki (saf, testli)
src/lib/profile-data.ts  Kişi bazlı veri (service role): loadPerson, loadPersonMatches, canViewStats, loadProfileForViewer
src/lib/invite.ts        Davet kodu: linkten/yazıdan kodu çıkarma, XXXXX-XXXXX biçimi, tür eşleşmesi (saf, testli)
src/lib/fetch-in.ts      Büyük `in (...)` sorgularını parçalayıp sayfalayan yardımcı
src/components/profile/ProfileView.tsx  Sekmeli profil (Genel/İstatistik/Maçlar/Ayarlar); /profil ve /oyuncu/[id] aynı bileşeni kullanır
src/components/profile/ProfileTabs.tsx  Profil sekme çubuğu (istemci): Genel/İstatistik/Maçlar sayfa yüklemeden, Ayarlar bağlantıyla
src/lib/group-stats.ts   Grup istatistikleri: dönem, özet, 3-1-0 oyuncu sıralaması, rekorlar, katılım, ikililer (saf); group-stats-data.ts maç+kadro okuması
src/lib/team-stats.ts    Takım karnesi, form, seri, rakip geçmişi, takım rekorları, puan tablosu (saf, testli); team-stats-data.ts skoru açıklanan rakip maçları
src/components/group/RecordsPanel.tsx  Grup rekorları sekmesi; AttendanceList.tsx katılım sekmesi; PairsPanel.tsx ikililer sekmesi
src/components/group/GroupStats.tsx  Grup istatistik ekranı (dönem + sekmeler); StandingsTable.tsx sıralanabilir tablo; stats-href.ts sekmeler ve adres
src/components/group/StatsNav.tsx  Grup ve takım istatistiklerinin sekme + dönem seçici; RecordCards.tsx ortak rekor kartları
src/lib/discover-sort.ts  Keşfet grup ve "İlanlar" sıralamaları (saf, testli)
src/lib/team-sort.ts      Keşfet takım sıralama seçenekleri (saf, testli)
src/app/kesfet/           DiscoverForm (ortak arama formu), DiscoverControls (sıralama/filtre düğmesi), PlayerSearch (oyuncu filtreleri/sonuçları)
src/lib/player-search.ts  Oyuncu arama süzgeçleri/sıralama/URL ayrıştırma (saf, testli); veri: src/lib/players-data.ts (service role, sadece `discoverable` kişiler)
src/lib/featured-data.ts  Ana sayfa "öne çıkanlar" (havuzlar 5 dk `unstable_cache`, etiket `featured`; kademe kuralları src/lib/featured-rules.ts, testli); src/components/FeaturedSections.tsx (Suspense ile akar)
src/lib/challenges-data.ts  Maç teklifleri sorguları (gelen/giden, bekleyen sayısı)
src/lib/badges.ts        Profil rozetleri: maç kayıtlarından hesaplanır, saklanmaz (saf, testli)
src/lib/card-name.ts     Karttaki ad: kısaltma ve "kartta görünen ad" doğrulaması + küfür kontrolü (saf, testli)
src/lib/crest.ts         Takım logosu saf yardımcıları: arma parçaları, otomatik arma, logo değeri çözümleme
src/lib/card-photo.ts    Kart fotoğrafı saf yardımcıları: depo yolu, kırpma/boyut hesapları (testli)
src/lib/data.ts          Ortak sorgular, mevki/ayak sabitleri, tarih yardımcıları (TR saati)
src/lib/regions.ts       81 il + src/data/districts.json (973 ilçe, iki kaynakla doğrulandı)
src/lib/actions.ts       Server Action'lar (maç ayarlama: match-actions/match-manage-actions, öneri: proposal-actions) (yetkiyi RLS yapar; burada sadece çağrı + yönlendirme)
src/lib/finalize.ts      Oylama kapanışı (maç saklanan kartlara bir kez işlenir), geçici sonuç, baştan oynatma (service role)
src/components/LiveRefresh.tsx  Canlı güncelleme: Realtime dinler, router.refresh() yapar (filtre yardımcısı src/lib/live.ts)
src/components/SubmitButton.tsx  Form gönderilirken anında "…" durumu (useFormStatus)
src/components/ShowMoreList.tsx  İlk 3 satır + "Daha fazla göster" (/maclar)
src/components/ScrollList.tsx  Kaydırmalı liste: ilk 5 satır görünür, gerisi liste içinde kaydırılır (grup/takım sayfasında kadro, misafirler, dışarıdan oyuncu listesi, son maçlar; istatistik sekmelerinde son maçlar); sonraki satır kısmen görünür
src/components/PlayerCard.tsx  Oyuncu kartları (FullCard tam kart, saha/kompakt kart); bronz/gümüş/altın eşikleri
src/components/LineupPitch.tsx  Diziliş sahası parçaları (Pitch, SlotBox, PitchCard, EmptySlot)
src/components/JoinMatchCard.tsx  Maça katıl kartı (kod girişi → openMatchByCode; ana sayfada yaklaşan maç yoksa kart, varsa başlıktaki düğmeyle açılır pencere)
src/components/JoinRequest.tsx  Katılma isteği düğmesi (mesajlı gönder / bekliyor · geri al); Keşfet Gruplar ve takım sayfası
src/components/Avatar.tsx  Yuvarlak avatar: kart fotoğrafı varsa o, yoksa baş harfler
src/components/CardPhotoUploader.tsx  Kart fotoğrafı yükleme: küçült, arka plan kaldır, önizle, kaydet/sil; PhotoCropper.tsx elle kırpma
src/components/BottomNav.tsx  Alt gezinme çubuğu (sohbet ekranında gizlenir; `navHidden`); NotificationBadge.tsx okunmamış bildirim rozeti (Realtime)
src/components/FeedbackButton.tsx  Her sayfada küçük geri bildirim düğmesi (alt menü gizliyse ve maç ekranında yok; sayfa adresini forma taşır)
src/components/InstallGuide.tsx  Ana sayfada "Ana ekrana ekle" rehberi (iPhone adımları / Android yükleme penceresi; 30 gün kapatılır)
src/app/opengraph-image.tsx  Paylaşım önizleme görseli (Open Graph); giriş sayfası `next`e göre davet/maç başlığı verir (oturumsuz `link_preview` RPC, 0068)
src/components/ui.tsx  Ortak parçalar (Card, Button/LinkButton, Input, Label, SectionTitle, Header, Badge, ErrorNote) Obsidian Pitch/profil stilinde; `cx` = tailwind-merge (sonradan verilen sınıf kazanır)
src/components/Icon.tsx  Material Symbols ikonu (tasarımdaki adlarla)
src/components/home/RegionFilter.tsx  Öne çıkanların il/ilçe filtresi (başlıkta düğme + açılır pencere)
src/components/home/FeaturedPanel.tsx  Öne çıkanlar bölümü (istemci): bölge seçimi, Takımlar/Oyuncular listeleri; DragStrip.tsx çubuksuz sürüklenebilir kart şeridi
src/components/home/UpcomingMatches.tsx  Yaklaşan maç kartları (sürükle/kaydır, Tümü, boşken Maça katıl kartı)
src/components/home/  Ana sayfa parçaları: ActionItem (Yapılacaklar satırı, aciliyet rengi), HomeTabs (Takımlar/Gruplar hap sekmesi, istemci)
src/lib/home.ts  Ana sayfa yardımcıları: seviye ilerlemesi, maça kalan gün, kadro kapasitesi (saf, testli)
src/components/AutoOpenDetails.tsx  İlk yüklemede bir kez açılan açılır bölüm
src/app/hosgeldin/WelcomeWizard.tsx  İlk giriş sihirbazı (4 adım, canlı kart önizlemesi); components/RegionSelect.tsx bağlı il/ilçe seçimi
src/components/TeamFields.tsx  Takım kurma ve takım/grup bilgileri düzenleme form alanları; TeamBadge.tsx takım/grup logosu (görsel veya arma); Crest.tsx birleştirmeli arma SVG çizimi; LogoPicker.tsx logo seçimi (canlı önizleme); LogoUploader.tsx logo görseli kırpıp yükleme; ColorField.tsx renk seçici (açıklık alanı + ton şeridi + hex kodu; dönüşümler src/lib/color.ts)
src/components/RosterTabs.tsx  Kadro / Misafirler sekmesi (istemci, sayfa yüklemeden)
src/components/UrlTabs.tsx  Genel sayfa yüklemeden sekme çubuğu + paneller (Sosyal, İstekler)
src/components/useUrlTab.ts  Sayfa yüklemeden sekme: durum istemcide, adres ?sekme= ile replaceState
src/components/ShareLink.tsx  Sayfa linkini paylaş (paylaşım menüsü ya da panoya kopyala); profile/ShareButton.tsx profil için
src/components/SkillBars.tsx  Kartın 6 yeteneği çubuk olarak; SkillQueueBanner.tsx değerlendirme bekleyen varsa /yetenek kartı
src/components/profile/  FlipCard (kart çevirme), MatchesList (geçmiş maçlar + filtre), ProfileBars (başlık), RadarChart (yetenek altıgeni)
src/components/settings/  blocks (Ayarlar bölüm/satır), Interactive (bildirim anahtarları, müsaitlik, paylaşım), SubScreen (alt ekran iskeleti)
src/components/NavHistory.tsx  Gerçek tarayıcı geçmişinin aynası; BackLink history.go(-n) ile geldiği sayfaya döner, form sayfaları geri hedefi olmaz. Yeni geri oku her zaman BackLink/Header ile yap (sabit Link koyma)
src/components/NavProgress.tsx  Sayfa geçişinde üstte ince ilerleme çubuğu (iç bağlantı tıklaması/geri-ileri ile başlar, adres değişince biter); kök loading.tsx yerine
src/components/SwipeRow.tsx  Kaydırarak silme satırı: `dismiss` (bildirimler, bırakınca siler) / `reveal` (sohbet listesi, "Sil" düğmesi açar)
src/components/useStickToBottom.ts  Mesajlaşma ekranları (grup/birebir) en alttan açılır ve altta kalır
src/components/ReportDialog.tsx  Şikayet penceresi (gerekçe + açıklama, submit_report): ReportDialog (denetimli, sohbet) ve ReportButton (profil, takım/grup sayfası)
src/components/chat/  Mesajlaşma ekranlarının ortak parçaları: format.tsx (tarih/saat/link), Messages.tsx (gün ayracı, balon, eski mesajlar), Composer.tsx (yazma kutusu)
src/components/AppMenu.tsx  ☰ çekmecesi (AppMenuShell layout'ta) ve başlık düğmeleri (MenuControls: bildirim çanı + ☰); veri src/lib/menu-data.ts
src/lib/reports.ts       Şikayet sabitleri: hedef türleri, gerekçe etiketleri ve hedefe göre gerekçe listesi (pencere ve admin kuyruğu ortak)
src/lib/admin.ts         Uygulama admini: isAppAdmin, requireAdmin (değilse 404; db = service role), logAdmin (denetim kaydı), audienceCount/audienceIds (duyuru alıcıları); bkz. docs/admin-paneli.md
src/lib/admin-actions.ts Admin paneli Server Action'ları: askı, hesap silme, kart adı/foto kaldırma, rating yeniden hesaplama, takım/grup düzenleme/gizleme/üye/kaldırma, maç iptali/oylama kapatma/skor düzeltme/sonuç sıfırlama, geri bildirim durumu/notu, duyuru gönderme (requireAdmin + logAdmin)
src/lib/authErrors.ts    Supabase Auth hatalarının Türkçesi
src/lib/supabase/        server.ts (requireUser + karşılama yönlendirmesi), client.ts, admin.ts
src/middleware.ts        Oturum yenileme, girişsiz yönlendirme, x-pathname başlığı
src/app/                 Sayfalar (aşağıda)
supabase/migrations/     0001..0077 SQL (sırayla)
scripts/db-checks/       PGlite ile RLS/yetki kontrolleri (npm run db:check)
scripts/admin-ekle.mjs   Uygulama adminini e-postayla ekler/kaldırır (`--kaldir`)
scripts/setup-cron.mjs   Supabase pg_cron+pg_net ile /api/cron/tick'i 15 dakikada bir çağıran işi kurar/kaldırır (Vault'ta CRON_SECRET)
scripts/e2e/             Canlı veritabanına karşı Playwright akış testleri
scripts/demo/            Canlıya sahte veri: `npm run demo:kur -- "Mehmet Onur Duman" "Berk Beycan"` (1-2 gerçek hesap sahte takım/gruplara kaptan/üye/organizatör girer, ikincisi rolleri ters ayna; önce eskisini siler), `npm run demo:sil`. Sahte hesaplar @demo.example.com, yabancı girişi .env.demo; `tur.mjs` gerçek kullanıcı gibi gezip ekran görüntüsü alır (bkz. docs/inceleme-2026-11-30.md)
scripts/perf/ttfb.mjs   Sayfa yanıt süresi ölçümü (geçici kullanıcıyla canlı site, TTFB)
scripts/recompute-all.ts Tüm ratingleri baştan hesaplar (vite-node ile, aşağıda)
scripts/sim/              Puanlama simülasyonu (canlıda kullanılmaz; tasarım: docs/puanlama-tasarimi.md): rating-v1.ts (eski motor, karşılaştırma için), engine-v2.ts (deneme motoru), rating-sim.ts (`senaryo|katman|koruma|paket|hiz|kart|son|hafta|esdeger`), takim-ornegi.ts (7 kişilik takım örneği, `alt`), rakip-sim.ts (rakip oyları, `son`); `npx vite-node scripts/sim/<dosya> [mod]`
```

Sayfalar: `/tanitim` (girişsiz `/` buraya yönlenir: örnek kart, özellikler, "Google ile başla"; components/GoogleButton.tsx) · `/login` (e-posta+şifre, Google, şifremi unuttum) · `/hosgeldin` (ilk giriş sihirbazı: ad/kart adı/doğum tarihi → il/ilçe → mevki ve fizik → kart fotoğrafı; sonda tek seferde kaydeder)
· `/` ana sayfa · `/kesfet` oyuncu arama (`?sekme=takim` takım sıralaması, `?sekme=mac` ilanlar (oyuncu arayan maçlar)) · `/profil` · `/takim-kur` · `/grup-kur` · `/sifre-yenile`
· `/profil/ayarlar/{kisisel,futbolcu,iletisim,guvenlik,engellenenler}` · `/sohbet` (genel sohbet: takım/grup/kişi; `/sohbet/[threadId]` birebir) · `/sosyal` (arkadaşlar ve istekler, takımlarım, gruplarım) · `/bildirimler` (bildirim kutusu, son 50) · `/admin` (yalnızca uygulama adminleri: pano, `/admin/kullanicilar` arama ve `/admin/kullanicilar/[id]` kullanıcı detayı/işlemleri, `/admin/takimlar` takım/grup arama ve `/admin/takimlar/[id]` detay/işlemler, `/admin/maclar` maç arama ve `/admin/maclar/[id]` detay/işlemler, `/admin/sikayetler` şikayet kuyruğu, `/admin/geri-bildirim` geri bildirim kutusu, `/admin/duyuru` duyuru (herkese/il/ilçe), `/admin/kayit` denetim kaydı; bkz. docs/admin-paneli.md) · `/privacy` (gizlilik) · `/yardim` · `/geri-bildirim` · `/yetenek` (yetenek değerlendirmesi) · `/oyuncu/[userId]` (başkasının profili) · `/katil` (davet koduyla takıma/gruba katıl; `?tur=takim|grup`) · `/join/[code]` · `/mac-ayarla` (Maç ayarla sihirbazı: `MatchSetupForm` + `components/RivalPicker`; `?grup=&rakip=&adim=`) · `/davet/m/[code]` (maç davet bağlantısı: özet, kadro, Başvur) · `/g/[id]` grup/takım · `/g/[id]/{players,kadro,maclar,sohbet,cagri/[pollId],m/[matchId],p/[playerId]}` (`matches/new` ve `cagri/yeni` → `/mac-ayarla`)
· takımlara özel: `/g/[id]/teklif` (bu takıma maç teklif et: takım seçip `/mac-ayarla?grup=&rakip=`'e yönlenir) · `/g/[id]/teklifler` (gelen/giden/kabul edilen) · `/g/[id]/istatistik` (herkese açık; grupta aynı adres sadece üyelere, `?sekme=siralama|rekorlar|katilim|ikililer&donem=yil|son10&sirala=`)
