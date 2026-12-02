# Admin paneli (`/admin`)

Kararlar (kullanıcıyla, 2026-12-02):

- **Tek seviye admin**: admin her şeyi yapar. Admin listesi `app_admins`; panelden atanamaz,
  `node --env-file=.env.local scripts/admin-ekle.mjs <e-posta> [--kaldir]` ile eklenir/kaldırılır.
- Grup/takım rolü `admin` (group_players.role) ile karıştırma: bu **uygulama** admini.
- Yetki: `requireAdmin()` (`src/lib/admin.ts`) admin değilse 404 verir, sonra işlemler **service role** (`db`) ile yapılır.
  Diğer tabloların RLS'ine admin istisnası eklenmez. Her değişiklik `logAdmin()` ile `admin_audit_log`'a yazılır
  (hedefin o anki adı `target_label`'da; hedef silinse de kayıt okunur). Yeni işlem kodu → `src/app/admin/audit.tsx` `ACTION_LABEL`.
- Menüde "Admin paneli" bağlantısı yalnızca adminlere (`MenuData.isAdmin`).
- **Askıya alma = giriş engeli** (Supabase Auth ban): giriş yapamaz, açık oturum en geç ~1 saatte düşer; veri ve maç geçmişi kalır,
  uygulama "hesabın askıda" ekranı gösterir.

Parçalar (her biri ayrı commit):

1. İskelet: `app_admins`, `is_app_admin()`, `admin_audit_log`, `feedback.status/admin_note` (0077), pano, denetim kaydı, menü bağlantısı — **yapıldı**
   Yetki kontrolü: `scripts/db-checks/app-admin.mjs` (geçti).
2. Kullanıcılar: arama, detay, askıya alma, hesap silme, kart adı/foto kaldırma, rating yeniden hesaplama.
   **2a yapıldı** (0078 + `src/lib/admin-actions.ts`): `delete_user_account(p_uid)` (yalnızca service role; kurallar tek yerde,
   `delete_my_account()` onu `auth.uid()` ile çağırır), `admin_search_users(q)` (ad/kart adı/e-posta; son giriş ve
   `banned_until` auth.users'tan). Askı = `ban_duration` (24h/168h/720h/876000h, kaldırma `"none"`); askıdaki kişi
   girişte "Hesabın askıya alındı" görür (`authErrors.ts` `user_banned`, Google dönüşü `/login?error=askida`).
   Kendini askıya alma/silme engelli; askı ve silmede gerekçe zorunlu. Rating yeniden hesaplama platform geneli (`recomputeAll`).
   **2b yapıldı**: `/admin/kullanicilar` (arama; 0079 ile rating/maç sayısı, filtre `?filtre=askida|pasif` (30+ gündür girmeyen),
   sıralama `?sira=giris|rating`, aramada % ve _ düz karakter; en fazla 50 sonuç; rating yeniden hesaplama düğmesi) + `/admin/kullanicilar/[id]`
   (hesap, üyelikler, kart, askı, silme; işlemler `?ok=`/`?error=` ile döner, `admin/flash.tsx` gösterir). Kendi sayfasında
   askı/silme bölümü görünmez.
   **Parça 1-2 e2e: `scripts/e2e/admin-users.mjs`** (2026-12-02, `next start` ile 53/53 geçti, iki kez): 404/menü, pano sayıları, sekmeler, arama/filtre/sıralama, detay, kart adı/foto, askı → giriş engeli → kaldırma, silme (engel/yanlış onay), rating yeniden hesaplama, denetim kaydı.
   Testte bulunan hata: detay sayfası `profiles.birth_date` istiyordu (sütun `profile_private`ta, 0027) → her kullanıcı detayı 404 veriyordu; düzeltildi.
   E2E sırası: 1) admin-users (bitti) 2) admin-groups-matches (`scripts/e2e/admin-groups-matches.mjs`, `next start` ile 79/79 geçti, iki kez, 2026-12-02; uygulamada hata çıkmadı) 3) admin-feedback-reports (`scripts/e2e/admin-feedback-reports.mjs`, `next start` ile 70/70 geçti, 2026-12-02; uygulamada hata çıkmadı). **E2E turu bitti.**
3. Takım/Grup + Maçlar: düzenleme, kaptan değiştirme, üye çıkarma, Keşfet'ten gizleme, silme; maç iptali, skor düzeltme, oylama kapatma/baştan oynatma
   Kalıp (2. parçadaki gibi): işlemler `src/lib/admin-actions.ts`'e (requireAdmin → `db` → logAdmin → `?ok=`/`?error=`), sayfalar
   `src/app/admin/<bölüm>/`, sonuç `Flash` ve filtre çipi `Chip` (`admin/flash.tsx`), sekme `AdminNav.tsx` `TABS`, işlem adı `audit.tsx` `ACTION_LABEL`.
   Kural mevcut RPC'de `auth.uid()`'ye bağlıysa (ör. `disband_team`, kaptan kontrolleri) 0078'deki gibi `p_uid`/hedef alan
   service-role sürümüne ayır, kullanıcı sürümü onu çağırsın (kurallar tek yerde). Grup logosu silinirse depodan da kaldır (`logoPath`).
   **3a yapıldı** (0080): `/admin/takimlar` (`admin_search_groups`: ad, filtre `?filtre=takim|grup|arsiv|gizli`, en fazla 50) +
   `/admin/takimlar/[id]` (ad/il/ilçe/açıklama, logo kaldırma, Keşfet'ten gizleme, üye rolü/çıkarma, maç sayımı, kaldırma).
   Çekirdekler (yalnızca service role): `apply_member_role` (kaptan yapınca eski kaptan yetkili; kaptanın rolü doğrudan
   değişmez), `drop_group_member`, `close_group` (açık maç varsa engel; maçı olan takım arşiv, gerisi silinir).
   `set_member_role`/`remove_member`/`disband_team` yetki kontrolünden sonra bunları çağırır.
   **Gizleme** = `groups.admin_hidden`: tetikleyici gizliyken `discoverable`'ı hep false tutar ve bayrağı
   `authenticated`/`anon` değiştiremez; `set_group_discovery` açmayı reddeder, yönetim formunda kutu kilitli.
   Gizleme kaldırılınca Keşfet kapalı kalır, kaptan açar. Gizleme ve kaldırmada gerekçe zorunlu; rol değişince kişiye bildirim.
   Ödünç oyuncuya hiç rol verilemez (0015 `guard_loan_role`; 0081 kaptanlık için açık mesaj), panelde rol listesi görünmez. Arşivdeki takım panelden yeniden açılır (aktif kaptanı varsa);
   maç geçmişiyle tamamen silme bilerek yok (kullanıcı kararı, 2026-12-02).
   Yetki kontrolü (3a+3b): `scripts/db-checks/admin-groups-matches.mjs` (geçti).
   **3b yapıldı** (0082): `/admin/maclar` (`admin_search_matches`: takım/grup veya rakip adı, `?durum=<match_status>`, en fazla 50) +
   `/admin/maclar/[id]` (özet, kadro, işlemler). **İptal** `cancel_match_core` (kullanıcının `cancel_match`ı da onu çağırır;
   gerekçe maç sayfasında "Yönetim: …"; bildirim `notifyMatchCancelled`, `match-notify.ts`). **Oylamayı kapat** `finalizeMatch`
   (en az oy şartı ve bağlı maç engeli yok). **Skor** `admin_set_match_score`: oylamadaki/kapanmış maçta skor (bağlı maçta
   rakibinkine ters); bağlı maç skor bekliyor/uyuşmuyorsa iki tarafı yazıp oylamayı 24 saat açar. **Sonucu sıfırla**
   `admin_reset_match`: skor, `votes`, `mvp_votes`, `match_results` silinir, maç (bağlı maçta ikisi) `planned`; yetenek oyları
   ve gelmedi kayıtları kalır, bildirim yok. `matches.results_reopened_at` ile `cron_no_result` 2 günü yeniden sayar.
   Kapanmış maçta skor/sıfırlama sonrası `recomputeAll` (olmazsa Kullanıcılar sayfasından elle). Skor ve sıfırlamada gerekçe zorunlu.
   3b: e2e yok; db-checks geçti. Admin skoru oylamayı açınca "oylama açıldı" bildirimi gider (`notifyVotingOpened`, `match-notify.ts`).
4. Geri bildirim kutusu (durum + not) + duyuru (herkese/bölgeye bildirim + push)
   **4a yapıldı** (migration yok): `/admin/geri-bildirim` (durum `?durum=acik|yeni|okundu|cozuldu|tumu`, varsayılan açık = yeni+okundu;
   tür `?tur=hata|oneri|genel`, kişi `?kisi=<id>`; en yeni 50). Kullanıcı detayında son 5 geri bildirimi ve "Tümü" (kişi filtresi). Satırda hızlı durum düğmeleri ve admin notu (`adminUpdateFeedback`, işlem `feedback.update`,
   denetimde `details.status` "eski → yeni"). Not yalnızca panelde; kullanıcıya bildirim gitmez (kullanıcı kararı). Pano kutucuğu sayfaya bağlı.
   **4b yapıldı** (0083): `/admin/duyuru`: hedef GET formu (`?il=&ilce=`, `RegionSelect`) alıcı sayısını gösterir (`audienceCount`,
   `src/lib/admin.ts`: profildeki il/ilçe, dondurulmuşlar hariç); gönderim `adminSendAnnouncement` (başlık 3-80, metin 3-300, bağlantı
   yalnızca uygulama içi `/…`; sayı formdakinden çok saptıysa durur). Kayıt `announcements` (RLS açık, politika yok), bildirim türü
   `announcement` tercihle kapatılamaz (`PREF_OF` null), kutuda "Duyurular" kartı. Gönderim `later()` içinde 200'lük parçalarla
   `notify` (in-filtresi adres uzunluğu). Kullanıcı çok artınca (binler) Vercel süre sınırı için kuyruk/cron gerekebilir.
   Hazır olan: `feedback.status` ('yeni'|'okundu'|'cozuldu') ve `admin_note` (0077; service role yazar), denetim hedef türleri
   `feedback`/`announcement` (`AuditTarget`, `audit.tsx` `TARGET_LABEL`). Bildirim `notify(ids, type, content)` (`src/lib/notify.ts`;
   push dahil); `NotificationType`'ta duyuru türü yok, eklenirse `notify-rules.ts` ve bildirim tercihleri de düşünülmeli.
   Sıradaki migration numarası 0083. Kalıp 3. parçadaki gibi (sekme `AdminNav` `TABS`, işlem `ACTION_LABEL`).
5. Şikayet sistemi: kullanıcı oyuncu/mesaj/takım şikayet eder, admin kuyruğu, mesaj silme
   Kararlar (kullanıcı, 2026-12-02): gerekçeler hakaret · taciz · spam · uygunsuz (ad/foto/içerik) · sahte hesap · sportmenlik dışı (maçta) · diğer
   (diğerde açıklama zorunlu, açıklama en fazla 500); aynı kişi aynı hedefi şikayeti açıkken tekrar şikayet edemez, kişi başı son 24 saatte en fazla 10;
   admin mesajı kaldırınca sohbette "Bu mesaj yönetim tarafından kaldırıldı" (metin kopyası şikayette kalır); bildirim **yalnızca şikayet edene**
   ("Şikayetin incelendi", çözülünce/reddedilince), şikayet edilene hiçbir şey gitmez, şikayet eden hiç gösterilmez.
   **5a yapıldı** (0084): `reports` (RLS açık, politika yok; kullanıcı okuyamaz), `submit_report(p_type, p_target, p_reason, p_details)`
   (hedef türleri `user`/`group`/`group_message`/`dm_message`; mesajı yalnızca görebilen (grup üyesi, ödünç hariç / sohbetin tarafı) şikayet eder;
   `target_key` + kısmi tekil indeks `reports_one_open` (status='yeni'); `target_label`/`message_body` o anki kopya; oyuncu şikayetinde
   `target_user_id` kişi, mesajda yazar). Durumlar `yeni`|`cozuldu`|`reddedildi` (+ `admin_note`, `resolved_at/by`). Sabitler `src/lib/reports.ts`,
   pencere `src/components/ReportDialog.tsx` (`ReportDialog` denetimli, `ReportButton`). Giriş yerleri: oyuncu profili (Engelle yanında), takım sayfası
   (takım dışı), grup önizlemesi (üye olmayan), sohbette başkasının mesajına dokununca "Şikayet et" (`TextBubble` `onReport`). Test edilmedi.
   0084 ayrıca 5b için hazırladı: `group_messages`/`dm_messages`.`removed_by_admin` ve bildirim türü `report` (kısıtta var; `NotificationType`ta yok).
   **5b-1 yapıldı** (migration yok): `/admin/sikayetler` (durum `?durum=acik|cozuldu|reddedildi|tumu`, varsayılan açık = yeni; tür `?tur=oyuncu|takim|mesaj`;
   şikayet edilen kişi `?kisi=<id>`; aynı hedef `?hedef=<target_type>:<target_key>`, kartta "bu hedefe N açık şikayet" bağlantısı; en yeni 50). Kartta hedefin admin
   sayfasına bağlantı, mesaj kopyası, gerekçe/açıklama, şikayet eden (yalnızca panelde). **Çöz/Reddet** (`adminUpdateReport`, işlem `report.update`): karar kesin,
   kapanmış şikayet yeniden açılmaz (not düzenlenebilir; ikinci bildirim ve `reports_one_open` çakışması olmasın diye). Açıktan kapanınca yalnızca şikayet edene
   `report` bildirimi (`text.reportReviewed`, tercihsiz: `PREF_OF` null; bildirim kutusunda "Şikayetlerin" kartı, `notification-groups` `kind: "report"`).
   Pano kutucuğu "Açık şikayet", kullanıcı detayında "Hakkındaki şikayetler" (son 5 + Tümü). Test edilmedi.
   **5b-2 yapıldı** (migration yok): şikayet kartında "Mesajı kaldır" (`adminRemoveMessage`, gerekçe zorunlu, işlem `message.remove`): `deleted_at` +
   `removed_by_admin`, body '—'; özel mesajda son mesajsa `dm_threads.last_body` = `REMOVED_TEXT` (`src/lib/reports.ts`). Kaldırmak şikayeti çözmez.
   Kartta mesajın şimdiki durumu (yazarı sildi / yönetim kaldırdı / artık yok). Sohbette `TextBubble` ve `/sohbet` grup önizlemesi `REMOVED_TEXT` gösterir
   (ChatRoom/DmRoom ve iki sayfa sorgusunda `removed_by_admin`; Realtime UPDATE tüm satırı taşır). Test edilmedi. **Parça 5 bitti; admin paneli tamam.** Sıradaki migration 0085.
