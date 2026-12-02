# Grup/takım, roller, üyelik, davet, adam ara/ödünç

(CLAUDE.md'den taşındı; ilgili konuda çalışırken oku. Konu değişirse sadece bu dosyayı güncelle.)

**Grup (`groups.kind='community'`)**: topluluk. Sadece üyelere görünür. Bölge isteğe bağlı.
**Takım (`kind='team'`)**: rekabet. Herkese açık (ad, bölge, kadro, ratingler, maç sonuçları); il zorunlu.
İkisi aynı altyapıyı paylaşır (group_players, matches, oylama, rating, çağrı, sohbet) ama **iş kuralları ayrıdır (kullanıcı kararı)**:

| | Grup (topluluk) | Takım (rekabet) |
|---|---|---|
| Maç türü | sadece **kendi aramızda** (internal, dengeli A/B) | sadece **rakibe karşı** (external; teklifle ortak maç veya uygulamada olmayan rakip) |
| Zorunluluk | `enforce_match_kind` tetikleyicisi (0013, sadece yeni kayıtlar; eski maçlar kalır) + `createMatch` türü gruptan alır | aynı |
| Rating etkisi | yarım (`CONFIG.CASUAL_IMPORTANCE = 0.5`) | rakip maçı tam; iç/antrenman maçı (eski veri) yarım |
| Görünürlük | özel | vitrin herkese açık (ad, puan, G/B/M, oyuncu adları, skorlar); maçlar, kadro, istatistik sadece takımda/maçla ilgiliye (0058, 0073) |

**Takım istatistikleri (`/g/[id]/istatistik`, kullanıcı kararları 2026-11-29)**: herkese açık; sekmeler Özet / Oyuncular / Rakipler / Rekorlar. **Karne her ekranda (takım sayfası dahil) skoru açıklanan rakip maçlarını sayar** (oylamadakiler dahil, `loadTeamMatches`);
oyuncu sayıları (puan tablosu, oyuncu rekorları) yalnız kapanmış maçlardan, ekranda "oylamada" notuyla. Dönem (Tümü / Bu yıl / Son 10) Oyuncular dışında; Özet'teki form ve güncel seri dönemden bağımsız.
Rakipler: satır açılınca o maçlar; uygulamadaki rakipte takım sayfası, kaptan/yetkiliye (organizatöre değil) "Rövanş teklif et" (kapanmış takımda yok). Katılım ve İkililer takımda **yok** (katılım takımın iç meselesi). Test: `team-stats.test.ts`, `e2e/team-stats.mjs`.

**Grup istatistikleri (`/g/[id]/istatistik`, kullanıcı kararları 2026-11-29)**: sadece üyeler; takım istatistik sayfasından ayrı ekran. Yalnızca kapanmış, kendi aramızda maçlar. Dönem: Tümü / Bu yıl / Son 10 maç.
Misafir ve ödünç oyuncular listelerde yok, maç/gol/katılımcı toplamlarında var; ayrılanlar da listelerde yok. Sıralama 3-1-0 (eşitlikte galibiyet %, gol, isim).
Yapılan: Özet, Sıralama, **Rekorlar** (bir maçta en çok gol/asist, en yüksek maç puanı, en uzun galibiyet serisi (oynamadığı maç seriyi bozmaz), en farklı skor; paylaşılan rekorda herkes),
**Katılım** (gelmeme değil katılım: gruba girişten ya da daha erken ilk maçtan sonraki maçların yüzdesi, üst üste katılım), **İkililer** (en iyi ortağın, en zorlu rakibin,
en çok kazanan ikili, en çok karşılaşanlar; ilk 5; **maç eşiği yok, sayıyla sıralanır**, satırda "5 maçta 4 galibiyet"; eşitlikte daha az maçta kazanan/yenen,
karşılaşmada en yeni).

**Ödünç oyuncu (0015; 0035'ten beri ilan yerine çağrı)**: takım maçına topluluktan veya dışarıdan gelen oyuncu takıma `group_players.is_loan = true` olarak yazılır
(`ensure_match_player`: kesinleştirmede "rakibe karşı" seçilince veya "adam ara" başvurusu kabul edilince; ayrılmış eski üye de ödünç olarak yeniden açılır) ve o maçın
kadrosuna girer; takımın asıl kadrosunda değildir: `is_group_member` onu **saymaz** (takım sohbeti, teklifler, çağrılar, yetkiler kapalı), `getMemberships`/Takımlarım/
profil kartlarında yoktur, takım sayfasında "Misafirler" sekmesinde "ödünç" etiketiyle görünür (`isSquadMember`/`isGuestLike`). Oy verir/oylanır, genel ratingi geçerlidir.
**Özel grupta ödünç (0041, kullanıcı kararı)**: grup maçına dışarıdan gelen ödünç oyuncu sadece oynadığı maçı görür (maç, kadro, sonuç, o maçtaki oyuncuların kartları; `is_match_participant`, `is_co_player`) + grubun adı (`has_group_row`); grubun diğer maçları, oyuncu listesi, sohbeti kapalı.
Davet koduyla katılırsa kalıcı üye olur (`join_group` upsert). Eski herkese açık ilan (`player_listings`, `/ilan`, Keşfet "Oyuncu arayan takımlar") kalktı; yerine
adam arama "Herkese açık" seçilebilir (0041; Keşfet "İlanlar" sekmesi). Kurallar: `docs/mac-puanlama.md` "Birleşik çağrı".
**Geçici (hızlı) takım ve dağıtma (0037, kullanıcı kararları)**: **Arayüzde artık kurulmuyor** (kullanıcı kararı 2026-11-23: grupta sadece kendi aramızda maç; mevcut geçici takımlar ve RPC duruyor, e2e RPC ile kurar). Eskiden kesinleştirmede "Rakibe karşı" + "+ Hızlı takım kur" (`finalize_poll` `p_new_team`) geçici takım
kurar (`groups.is_temporary`; il/ilçe çağrının topluluğundan, yoksa profilden; kişi başı en fazla 5 açık geçici). Geçici takım Keşfet'te, öne çıkanlarda, menüde ve
ana sayfadaki Takımlar sekmesinin listesinde görünmez; aynı sekmede kapalı "Geçici ve dağıtılmış takımlarım" bölümünde durur. **Son maçı kapanınca** ve planlı/oylamada maçı
kalmayınca kendiliğinden arşivlenir (`groups.archived_at`, tetikleyici); maçı iptal olup hiç maçı kalmayan geçici takım silinir (`deleteMatch` sonrası
`cleanup_temp_team`; tetikleyici değil, grup silinirken basamaklı silmeyle çakışmasın diye). Kesinleştirmede arşivdeki geçici takımı (kaptanıysan) seçmek onu
yeniden açar; listede geçiciler önce. Kaptan "Kalıcı yap" (`make_team_permanent`) ile normal takıma çevirir. **Takımı dağıt** (`disband_team`, kaptan, oyuncular
sayfası): planlı/oylamada maç varsa önce o bitmeli; oynanmış maç varsa arşiv (geçmiş ve puanlar kalır; açık çağrılar, bekleyen teklif ve davetler kapanır), yoksa
silme. **Arşivli takım** yeni maç, çağrı, teklif, davet ve katılım almaz (`guard_archived_group` tetikleyicileri; `can_create_match` da false); sayfasında
"Bu takım dağıtıldı" şeridi, kaptan "Yeniden aç" (`reopen_team`). `groups` sütun yetkisine `is_temporary`, `archived_at` eklendi.
**Takıma davet**: mevcut `invite_to_group` (kaptan/yetkili); yönet sayfasının "Oyuncular" başlığında ödünç oyuncuya dokununca "Takıma davet et" (kabul edince asıl kadroya geçer).
**Üye maç önerisi (0037)**: üye grup/takım sayfasında "💡 Maç öner" (`propose_match`: gün, isteğe bağlı saat/saha/not; grupta kişi başı 1 bekleyen; maç açabilen
öneremez, doğrudan çağrı açar). Öneriyi sadece öneren ve maç açabilenler görür (RLS), topluluğa/sohbete düşmez; maç açabilenlere bildirim. `decide_proposal`:
onayda öneren adına toplama çağrısı açılır (`match_polls.proposal_id`) ve öneren **rolü olmasa da** o çağrıyı yönetir (`can_manage_poll`), kurduğu maçı da
(`created_by`); gruba normal çağrı duyurusu gider. Öneren `cancel_proposal` ile geri çeker. UI: öneri formu `g/[groupId]/GroupExtras.tsx` (`Proposals`, `#oneriler`), karar `/g/[id]/istekler?sekme=oneri` (`ProposalDecisions`).
**Sessize alma (0037)**: üye grubu kendi için sessize alır (`group_players.muted`, `set_group_muted`; grup sayfası başlığındaki zil ikonu, aria-label "Sessize al"). Toplu duyurular
(`groupMemberIds(..., { broadcast: true })`: yeni çağrı, adam arama, sohbet, öneriden açılan çağrı) gitmez; kişiye özel olanlar (kadrodasın, yedek, oylama,
çekilme, öneri kararı) gider. Test: `db-checks/proposals-temp-teams.mjs`, `e2e/proposals-teams.mjs`.
**Güvenilirlik**: maç sonucu girerken kaptan "gelmedi" işaretler (`mark_no_shows`: kadrodan çıkarır, hesabı olanı `match_no_shows`'a yazar; sadece planlanmış maçta,
yani skor düzeltmesinde "gelmedi" kutusu görünmez). `poll_responders` organizatöre oynadığı (oylama/kapanışa ulaşmış) maç ve gelmediği maç sayısını verir (kimlik
doğrulamasız genel bir güvenilirlik sorgusu bilerek yok), `reliability()` yüzdeyi ve etiketi üretir (3 kayıttan azında "Yeni"). `submitResult` sırası: önce her şeyi
doğrula (yetki, skor, "gelmedi" çıkınca kalan ≥2, durum), sonra istatistikleri yaz, "gelmedi"yi en son işaretle; geri alınamayan işlem doğrulanabilir bir hatadan önce yapılmaz.
Ödünç oyuncu `getMemberships`'te yok ama oynadığı maç oylamaya geçince ana sayfada "Oyunu bekliyorlar (ödünç)" kartı görür. Tuzak: `returns table` içinde `position` sütun adı olamaz (`chosen_position`, `poll_responders`).
Tuzak: canlı yenilenen sunucu bileşeninde `<details open={koşul}>` her yenilemede kullanıcının açtığını kapatır → `AutoOpenDetails`
(sadece ilk yüklemede açar).

**Roller (`group_players.role`)**: `captain` (takımda "Kaptan", grupta "Kurucu"), `admin` ("Yetkili"), `organizer` ("Organizatör", 0034), `member`.
- Maç ve maç çağrısını sadece captain/admin/organizer açar (`can_create_match`, RLS; üye açamaz — spam önlemi, kullanıcı kararı).
- Herkes **kendi kurduğu maçı** yönetir (`can_manage_match`: kadro, misafir `add_match_guest`, sonuç, "gelmedi", çekilme kararı, kart paylaşımı);
  kendi çağrısını `can_manage_poll` ile (rolü alınınca çağrı yönetimi düşer, maç sahipliği kalır). Başkasının maçını sadece captain/admin yönetir.
- Organizatör üye yönetemez (çıkarma, mevki, rol, davet kodu yenileme, sohbet moderasyonu `is_group_admin`'de kalır); TS'de `canCreateMatch(role)`. Rolleri sadece captain değiştirir (`set_member_role` RPC;
  doğrudan UPDATE politikası bilerek yok). Kaptanlık devrinde eski kaptan admin olur.
- Oyuncu çıkarma: captain çıkarılamaz; admin'leri sadece captain çıkarır.
- `is_group_admin()` captain'ı da kapsar.

**Misafir**: `group_players.user_id IS NULL`. Oylanır, oy veremez, sohbete yazamaz. `claim_guest` ile hesaba aktarılır.
**İki yerden eklenir**: maç ekranından (`addGuestToMatch`: misafiri gruba + o maçın kadrosuna yazar; planlanmış maçta, kaptan/yetkili)
ve açık toplama çağrısından (0038, `add_poll_guest`: organizatör; kesinleştirmede kadroya girer, ayrıntı `mac-puanlama.md`).
Yönet sayfasında ekleme formu yoktur; misafirin mevkisi ve geçmiş aktarımı oradaki "Oyuncular" başlığında misafire dokununca açılır. Sonraki maçlarda
misafir kadro listesinde (yedek seçiminde) tekrar seçilebilir.
**Asıl kadro = hesabı olan üyeler** (davet linki/kodla katılanlar). Misafirler takım/grup sayfasında, kadro sayfasında ve Oyuncular
sayfasında ayrı bölümde/sekmede durur (`RosterTabs`, `?sekme=misafir`; istatistikleri orada görünür); oyuncu sayısına, takım
puanına (`teamRating`), Keşfet sıralamasına, puan tablosuna ve istatistik sayfasına girmez. Maç kadrosunda ve oylamada normal oyuncudur.

**Yönet sayfası** (`/g/[id]/players`, 2026-11-26): açılır kapanır başlıklar — Oyuncular/Üyeler (kadro + misafirler; kişiye dokununca profil, mesaj, yetki, devir, onaylı çıkarma, misafirde mevki + geçmiş aktarımı), bilgiler, ayrıl, dağıt. `?bolum=oyuncular|bilgiler|ayril|dagit` o başlığı açık getirir (işlem hataları ve bağlantılar kullanır). Takım/grup sayfasında ayrı Oyuncular kutusu yok: yetkiliye başlıkta "Yönet", üyeye "Oyuncular"/"Üyeler".

**Davet kodu gizli**: `groups.invite_code` sütununa SELECT yetkisi yok (takımlar herkese açık olduğu için).
Kod `group_invite_code()` RPC ile alınır (takımda captain/admin, grupta her üye). **`groups`'tan seçerken
sütunları açıkça yaz, `select *` ve `invite_code` kullanma** — yetki hatası verir.
**Katılma (migration 0023, kullanıcı isteği)**: link (`/join/KOD`) yanında **elle yazılan kod**: yeni kodlar 10 karakter, karışan O/0/I/1/L yok (`new_invite_code()`, sütun varsayılanı), ekranda `XXXXX-XXXXX`;
eski 12 karakterli kodlar geçerli. `join_group` büyük/küçük harf, boşluk ve tireyi yok sayar (`norm_invite`). Grup/takım sayfasında kod büyük gösterilir + "Kopyala" + link "Paylaş" + yetkiliye "Yeni kod oluştur"
(`regenerate_invite`, eski kod/link ölür). **`/katil?tur=takim|grup`**: kod yazılır (tam link de olur) → `invite_preview` RPC'siyle önizleme (ad, tür, bölge, oyuncu sayısı, zaten üye mi) → "Takıma/Gruba katıl" (`joinGroup`).
Seçilen tür kodla uyuşmazsa doğru bölüme yönlendirilir. Giriş noktaları: ana sayfada "Takımlarım ve gruplarım" bölümünün Takımlar/Gruplar sekmelerinde "Takıma/Gruba katıl", menüde ayrı Takımlarım ve Gruplarım bölümleri (her birinde katıl/kur), Keşfet.
Bilinen: kod tahmini için oran sınırı yok (31^10 ≈ 8e14 olasılık; oturum açmak gerekir).

**Gruptan/takımdan ayrılma (migration 0021)**: kayıt **silinmez**; `group_players.left_at` dolar (maç kadroları, oylar, sonuçlar ve kişinin genel rating'i `group_players`'a bağlı, silmek geçmişi götürürdü).
`my_player_id`/`is_group_member`/`is_group_admin`/`is_group_captain`/`unread_counts` `left_at is null` ister; TS tarafında `getGroupPlayers` (varsayılan) ve `getMemberships`, `recipients`, `teams-data`, `profile-data`
ayrılmışları saymaz; **geçmiş gösteren** yerler (maç ekranı, oyuncu sayfası) `getGroupSummaries(..., { includeLeft: true })` kullanır, `isSquadMember` `left_at`'i dışlar. `leave_group` RPC (kullanıcı kararları):
**kaptan/kurucu önce devreder** (yoksa hata), **oylaması süren (`voting`/`played`) maçı olan oylama bitince ayrılır**; ayrılırken `deactivate_member` gelecekteki planlanmış maç kadrolarından ve açık çağrı yanıtlarından çıkarır,
kaptan/yetkililere "üye ayrıldı" bildirimi gider (`text.memberLeft`, tür `match`). Aynı davet koduyla `join_group` satırı yeniden açar (rol `member`). **Yetkili çıkarma** artık `remove_member` RPC'si: hesaplı üye aynı şekilde
ayrılmış sayılır, misafir silinir (oylamadaki veya kapanmış maçı olan misafir silinemez, 0065; diğerlerinde kadro satırları basamaklı gider); `group_players` DELETE politikası sadece misafir kayıtları içindir. Tek başına kalan kaptan `delete_group` ile grubu/takımı siler (adını yazarak onaylar; maçlar da gider, kartlar
değişmez; oylaması süren veya skor bekleyen maç varken silinemez, 0065); doğrudan `groups` silme politikası kaldırıldı. UI: yönet sayfasında "Gruptan/Takımdan ayrıl" başlığı. Test: `db-checks/leave-group.mjs`, `e2e/leave.mjs`.

**Hesap silme (0075-0076, `/profil/ayarlar/guvenlik`)**: `delete_my_account` RPC (dönüş `{heirs, deleted}`: silinen grupların logosu depodan kalkar) (`deleteAccount` action, "SİL" yazarak onay). Oylaması süren (`voting`/`played`) maçı olan bekler. Kaptanlık otomatik geçer (admin > organizer > member, en eski; yeni kaptana `announceRole` bildirimi); başka üye yoksa grup silinir, kapanmış maçı olan takım arşivlenir (`disband_team` gibi, planlı maçları silinir). Kalan üyelikler `deactivate_member`, `group_players` satırları "Silinmiş oyuncu" adıyla anonim misafir olarak kalır (`user_id` boşalır), sonra `auth.users` silinir (kişisel veri basamaklı gider). `groups/matches/match_challenges.created_by`, `responded_by`, `match_proposals.decided_by` artık boş olabilir (set null). Test: `db-checks/delete-account.mjs`, `e2e/delete-account.mjs` (ayarlardan silme, yanlış onay, oylama engeli, giriş sayfası notu, maç ekranında anonim ad; 10/10 geçti, 2026-12-02).

**Katılma isteği ve Keşfet'te grup (0044, kullanıcı kararları 2026-11-25)**: `groups.discoverable` (Keşfet'te listelenir; kurulum formunda sorulur: grupta varsayılan kapalı, takımda açık. **0072**: takım da gizlenebilir → Keşfet sıralaması, öne çıkanlar (`findTeams`) ve rakip arama (`RivalPicker`) süzer; takım sayfası, teklif, katılma isteği bağlantıyla aynen çalışır. Doğrudan `insert` eden betikler takıma `discoverable: true` vermeli), `groups.join_requests_open` (boş = varsayılan: toplulukta açık, takımda kapalı; toplulukta ayrıca discoverable gerekir; ayar `set_group_discovery`, kaptan/yetkili). `request_join` (tek bekleyen, red sonrası 7 gün, günde 10), `cancel_join_request`, `decide_join_request` (kaptan/yetkili; kabul `join_group` ile aynı satır). Kodla/bağlantıyla doğrudan giriş aynen. Liste `discover_groups(il, ilçe, tür)` (güvenli alanlar, üye sayısı, isteğimin durumu). Yetkililer için `pending_requests(grup)` (katılma, bu gruba gelen ilan onayları, maç önerileri, grubun maçlarına başvurular; her bölüm karar verebilene) ve ana sayfa için `my_pending_counts()`. Test: `db-checks/join-requests.mjs`.

**Admin gizlemesi (0080)**: `groups.admin_hidden` (uygulama admini, `/admin/takimlar`) gizliyken `discoverable` tetikleyiciyle hep false; kaptan açamaz (`set_group_discovery` reddeder, form kutusu kilitli). Ayrıntı: `docs/admin-paneli.md`.

**Arayüz (6a)**: `/g/[id]/istekler` sekmeli sayfa (Katılma · İlan onayı · Öneri · Başvuru; boş sekme gizli, başvurular maç ekranına gider), grup sayfasında yetkiliye "Bekleyen istekler · N", ana sayfa yapılacaklarda grup başına tek satır. Karar `join-actions.ts` (`decideJoinRequest`; isteyene `invite` türü bildirim, diğer yetkililere "yeni üye"). Ayar: Grubu yönet → Grup bilgileri formunda "Keşfet'te görünsün" (grup ve takım) ve "Katılma isteği alınsın" (`updateTeam` içinde `set_group_discovery`). Gönderme (6b): Keşfet "Gruplar" sekmesi (sadece gruplar) ve üye olmayanın takım sayfası (istek açıksa; kapalıysa "davet linki iste" yazısı), `JoinRequest` bileşeni (isteğe bağlı not, bekliyorsa "Geri al"); istek → kaptan/yetkililere `invite` bildirimi (`/istekler?sekme=katilma`). Keşfet'e açık topluluğu üye olmayan açarsa `GroupPreview` (2026-12-02): üst kart, katılma isteği, üye sıralaması ve son maçlar; oyuncu/maç detayı, alt sayfalar (kadro, istatistik, maçlar) yine kapalı. RLS değişmedi, önizleme servis anahtarıyla ve sadece `discoverable`, arşivsiz, engellenmemiş toplulukta. Keşfet'e kapalı topluluk (adı ilan/rakip yüzünden görülebilir) üye olmayana "Bu grup özel" kartı gösterir. Takım herkese açık (`is_group_visible`), gizli takım da bağlantıyla açılır; ama **oynanmış takım maçının detayı** (kadro, diziliş, oylama) takım dışına kapalı (2026-12-02): maç sayfası üye, yöneten, kaydı/kadrosu olan ve eşleşmiş rakip takım üyesi dışında kilit ekranı gösterir; üye olmayana son maç satırları ve profildeki maçlar bağlantısız. **Takım gizliliği (kullanıcı kararı 2026-12-02; amaç: rakip takım oyuncuları/dizilişi gözlemesin)**: takım dışındakine vitrin = ad, logo, bölge, açıklama, takım puanı, G/B/M, oyuncu adları (alfabetik, puansız), son maç skorları (bağlantısız), teklif/mesaj/katılma. Liderler, kadro sıralaması, `/kadro`, `/istatistik`, `/players`, `/p/[misafir]` üye olmayana `MembersOnly` kilidi; başkasının profilinde takım maç geçmişi sadece o takımın üyesine (kart, form, rozetler kalır). **0073 (parça 2)**: `can_view_match`'ten "oynanmış takım maçı herkese açık" kaldırıldı, `opponent_group_id` üyesi eklendi; misafir `player_ratings`/`player_skills` sadece üyeye; vitrin skorları `team_public_results(grup)` (`loadTeamMatches` bunu kullanır). `group_players` (adlar) ve kişisel kart (`user_ratings`/`user_skills`, takım puanı bundan) açık kaldı. Takımı engelle düğmesi takım sayfasında. Test: `e2e/team-privacy.mjs`, `db-checks/match-access.mjs`. Test: `e2e/join-requests.mjs`.

## Takım/grup logosu (0054; kullanıcı kararları 2026-11-26)

- Takım ve grup için tek alan `groups.logo`: boş → otomatik arma (grup kimliğinden sabit; ortada baş harfler, ana renk takım rengi) · `crest:<şekil>.<sembol>.<desen>.<hex>` · `preset:<id>` (`public/logos/<id>.webp`, liste `PRESET_LOGOS`; görseller gelene kadar boş ve sekme gizli) · `logos` deposundaki yüklenen görsel (`<grup_id>/logo`, 512 KB, webp/png). Değer kuralı veritabanında `logo_ok`; yazma yetkisi kaptan/yetkili (`is_group_admin`).
- Gösterim hep `TeamBadge` (`id`, `name`, `color`, `logo`); grup seçen sorgular `logo` sütununu da ister; `invite_preview`, `discover_groups` (`logo`), `match_overview`, `match_by_code` (`group_logo`) döndürür. Maç sahasındaki takım renkleri değişmedi.
- Parçalar: 1) temel (yapıldı) · 2) seçim ekranı (yapıldı: `LogoPicker`, `TeamFields` içinde → takım kur + takım/grup bilgileri; Otomatik / Arma yap / Hazır logolar sekmeleri, canlı önizleme; en altta alt alta birinci renk (`color`) ve armada ikinci renk, her biri renk seçici + hex kodu (`ColorField`: uygulama içi klasik seçici; cihazın `input type=color` penceresi Android'de karışık olduğu için kullanılmaz); form alanı `logo` → `logoFromForm`; grup kurma formu da `TeamFields` kullanır) · 3) yükleme (yapıldı: `LogoUploader`, sadece kurulmuş takım/grupta; tarayıcıda kare kırpma (görselin tamamı sığacak kadar uzaklaştırılabilir), 512×512 WebP/PNG, şeffaflık korunur, `logos/<grup_id>/logo` + `saveLogo`/`deleteLogo` hemen kaydeder; arma/otomatik kaydedilince dosya silinir; grup silinince (`deleteGroup`, silinen `disbandTeam`) dosya da silinir; arka plan kaldırma yok).
