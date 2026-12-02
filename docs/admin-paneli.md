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
   Parça 2 test edilmedi (askı → giriş mesajı → askı kaldırma akışı bir test hesabıyla denenebilir).
3. Takım/Grup + Maçlar: düzenleme, kaptan değiştirme, üye çıkarma, Keşfet'ten gizleme, silme; maç iptali, skor düzeltme, oylama kapatma/baştan oynatma
   Kalıp (2. parçadaki gibi): işlemler `src/lib/admin-actions.ts`'e (requireAdmin → `db` → logAdmin → `?ok=`/`?error=`), sayfalar
   `src/app/admin/<bölüm>/`, sonuç `Flash` (`admin/flash.tsx`), sekme `AdminNav.tsx` `TABS`, işlem adı `audit.tsx` `ACTION_LABEL`.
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
   Ödünç oyuncu kaptan yapılamaz (0081, kullanıcı ve admin için). Arşivdeki takım panelden yeniden açılır (aktif kaptanı varsa);
   maç geçmişiyle tamamen silme bilerek yok (kullanıcı kararı, 2026-12-02).
   3a test edilmedi (db-checks yazılmadı).
   **3b sıradaki**: maçlar (iptal, oylama kapatma, skor düzeltme, baştan oynatma; kapanmış maçta değişiklik → `recomputeAll`).
4. Geri bildirim kutusu (durum + not) + duyuru (herkese/bölgeye bildirim + push)
5. Şikayet sistemi: kullanıcı oyuncu/mesaj/takım şikayet eder, admin kuyruğu, mesaj silme
