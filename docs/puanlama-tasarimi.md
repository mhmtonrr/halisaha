# Yeni puanlama ve oylama tasarımı

**Durum:** kararlaştırıldı (2026-11-29). 1. parçanın motoru `puanlama-v2` dalında (`src/lib/rating-v2.ts`), henüz hiçbir yer çağırmıyor. Canlıdaki davranış hâlâ `docs/mac-puanlama.md` ve `src/lib/rating.ts`'tekidir.
Deneme motoru ve ölçümler: `scripts/sim/` (`engine-v2.ts`; `rating-sim.ts`, `takim-ornegi.ts`, `rakip-sim.ts`).

## Hedefler

- Maç puanı o gecenin sonucu, kart uzun vadeli itibar.
- Gerçekten iyi oynayan biri takım maçlarıyla **2-3 ayda 80'e** ulaşabilsin, bir ayda ulaşamasın. 99 neredeyse efsane.
- Tek bir kötü niyetli oyun etkisi küçük olsun. Başlangıçta ilerleme gözle görülsün.

## Oy verme

- Puan 1-10 tam sayı; anlamı: 5 ortalama, 6-7 iyi, 8-9 çok iyi, 10 efsane.
- Oyuncu başına "Görmedim" seçeneği; en az **3 kişi** puanlanır. MVP isteğe bağlı.
- Misafirler oy veremez, puanlanabilir.
- Gönderilen oy **kilitlenir** (veritabanında da).

## Akış

| Aşama | Ne olur |
|---|---|
| Skor girildi (bağlı maçta iki takım da) | Oylama açılır |
| Oy gönderildi | Form kapanır; o kişinin oylama bildirimleri (uygulama içi ve push) silinir |
| 3 kişi oy verdi | **Geçici maç puanları**, yalnızca oy vermiş olanlara görünür |
| Herkes oy verdi veya 24 saat doldu | Sonuç kesinleşir, **kartlar güncellenir**, "sonuçlar açıklandı" |

- Elle kapatma (yalnızca bağlı olmayan maç) en az 3 oy verenle.
- Kapanan maç **donar**: sonradan öğrenilen hiçbir şey geçmiş sonucu değiştirmez.
- Oynamayanın kartı zamanla düşmez.

## 1. Maç puanı

1. **Oy veren başına dengeleme:** 3'ten az kişi puanlayanın ve **herkese aynı puanı verenin** oyu sayılmaz (oy sayısına da girmez). `z = (puan − oy verenin ortalaması) / max(sapması, 1)`, sonra **±1,0** ile sınırlanır.
2. **Eğilim düzeltmesi:** `fark = z − o maçta aynı hedefe diğerlerinin verdiği z ortancası` (hedef en az 3 oy almışsa). Aynı oy veren → hedef ikilisinde en az **3 geçmiş maç** ve ortalama farkın mutlak değeri ≥ **0,6** ise `fark_ort × n/(n+1)` oydan düşülür. Yalnızca **daha önce kapanmış** maçlardan öğrenilir. Eski karşılıklı ikili tespitinin yerini alır.
3. **Takım farkı sınırı** (iki takım da uygulamadaysa): oy verenin farkı = A takımına ortalama z − B takımına ortalama z.
   - İki takımdan da en az 2 kişi oy verdiyse: her takımın ortanca farkı alınır, mutlak değeri küçük olan "ılımlı" fark olur (±1,0 ile sınırlı); kimse bundan **±0,25**'ten fazla uzaklaşamaz.
   - Bir takımdan 2'den az kişi oy verdiyse: oy veren herkesin farkı **±0,25** ile sınırlanır.
   - Kırpılan miktar iki takımın oylarına yarı yarıya dağıtılır (takım içi sıra değişmez).
4. **Rakip payı:** `min(%60, %15 × o oyuncuya oy veren rakip sayısı)`; kalanı kendi takımı. Bir tarafta hiç oy yoksa diğeri tam sayılır.
5. **Uç oylar:** 5 ve üstü oyda en yüksek ve en düşük atılır; kalanların ağırlıklı ortalaması.
6. **Sonuç etkisi:** galibiyet +0,15, mağlubiyet −0,15 (rakibin gücüne bakılmaz).
7. **Maç puanı** = `5 + 4 × performans`, 1-10 arası (en yüksek 9,6).

**Maçın etkisi (ağırlık, 0-1):** alınan oy < 2 → 0; aksi halde `min(1, katılım / 0,5) × min(1, oy / 4) × önem`. Katılım = alınan oy / oy verebilecek hesap sayısı. Önem: **takım maçı 1** (rakip uygulamada olmasa da), grup ve iç maç **0,5**.

## 2. Kart

- Herkes **65** ile başlar.
- `maç seviyesi` = maçta oynayan herkesin (iki takım, misafirler dahil) maç **öncesi** kart ortalaması; kartı olmayan 65.
- `hedef` = `maç seviyesi + 6 × (maç puanı − 5)`, 40-99 arası.
- `adım` = (1. ve 2. maç 1/3, 3. maç 1/4, sonrası **1/5**) × maçın ağırlığı.
- `yeni kart` = `kart + adım × (hedef − kart)`.
- Sayılan 8. maçtan önce kart en fazla **79**.
- Ağırlığı 0 olan maç kartı **hiç** değiştirmez ve maç sayısına girmez.

**Gösterim:** hesapta ham değer saklanır. Ekranda ham < 65 ise `65 − (65 − ham) × 0,6` (en düşük görünen 50). Sıralama, fark okları ve kart gösterilen değeri; maç seviyesi ve hesap ham değeri kullanır. Düşüşü hesapta yavaşlatma denendi, herkesi 90'a şişirdiği için reddedildi.

- İlk 5 maçta kart "kalibrasyonda" etiketi taşır.
- Herkese açık oyuncu sıralamalarına (öne çıkanlar, bölge/Türkiye) **5 maçtan sonra** girilir; takımın kendi puan tablosunda herkes yer alır. (Bugün eşik 3: `featured-rules.ts`.)

## 3. Maç korumaları

- İki taraflı maçta kadroda **en az 8 kişi** yoksa maç karta işlemez (rakibi uygulamada olmayan maç muaf).
- Oyuncunun **aynı gün** yalnızca ilk (ilk kapanan) maçı karta işler.
- **7 günde en fazla 2 maç** karta işler. **Geçici:** sahte maça karşı; maç doğrulaması gelince kaldırılacak (`CONFIG.MAX_PER_WEEK`).
- Maç karta işlemediyse ekranda nedeni yazar.
- **Kaldırıldı (kullanıcı kararı):** aynı çevre azalması. Sahte maça karşı asıl çözüm maç doğrulaması.

## Maç doğrulaması (sonraki aşama, **kitleye açılış şartı**)

Doğrulama yayına girince haftalık sınır kaldırılır.
Maç sonunda yalnızca uygulama içi kamerayla (dosya yükleme yok) takım oyuncularının göründüğü fotoğraf; admine bildirim; admin onaylayınca maç geçerli.
Dikkat: soyunma odası yerine yalnızca saha (gizlilik); çekim saati sunucuda kontrol; oylama onayı beklemesin, yalnızca kart beklesin; admin yükü için ileride örnekleme; yüz içeren fotoğrafta açık rıza ve onay sonrası silme (KVKK, 18 yaş altı).

## Uygulama notları

- Kart, maçtaki diğer kartlara bağlı: kapanan maç saklanan durumun üstüne **bir kez** işlenir (kapanış sırasıyla, tekrar çalışınca çift sayılmaz). Bugünkü "ilgili oyuncuların geçmişini baştan hesapla" (`finalize.ts`) kullanılamaz.
- Formül değişirse veya maç iptal edilirse tüm kapanmış maçlar kapanış sırasıyla baştan oynatılır.
- Saklanacak: ham kart (ondalıklı), sayılan maç sayısı; eğilim için kapanmış maçların oyları yeterli. Bağlı iki maç tek havuz.
- Misafir hesaba aktarılınca maçı çok olan kart kalır.
- Mevcut veri sıfırlanır (herkes 65; uygulama açılmadı).
- Yetenek (hız, şut…) ayrı sistem olarak kalır.

## Parçalar

1. ~~Motor (`rating-v2.ts`), testler, birleşik son doğrulama~~ (testler yazıldı, çalıştırılmadı)
2. Migration: oy kilidi, kart durumu, geçici sonuç, sıfırlama; `finalize.ts` yeni motora geçer, eski `rating.ts` silinip `rating-v2.ts` onun adını alır (simülasyonların kullandığı eski motor `scripts/sim/` altına taşınır)
3. Ekranlar (VoteForm, maç sayfası, sonuçlar, kart gösterimi, sıralamalar), bildirimler (`sw.js`)

## Açık konular

1. Doğrulama gelene kadar sahte maçla şişirme kısmen açık (aşağıdaki ölçüm).
2. Israrlı çoğunluk saldırısı kartı belirgin düşürebiliyor (18 kişilik grupta 10 kişi, 24 maç: yaklaşık −16; tek takım maçında en kötü −6, ilk iki maçta −10). İleride şikâyet düğmesi.
3. Hiç karşılaşmayan çevrelerin kartları tam kıyaslanamaz; rakip oynandıkça dengelenir.

## Birleşik son doğrulama (2026-11-29)

**Seçilen: yayılım 4, haftada en fazla 2 maç.** `rating-sim.ts esdeger`: `rating-v2.ts` ölçülen deneme motoruyla aynı kartı üretiyor.

`npx vite-node scripts/sim/rating-sim.ts son` ve `rakip-sim.ts son` (60-100 tekrar). Seviye +1 ≈ oyuncuların en iyi %16'sı; haftada 1 maç.

| | 3,5 | 4 | 4,35 |
|---|---|---|---|
| Takımda +1 oyuncunun 80'e ulaştığı maç (ortanca) | 18 | 11 | 10 |
| Takımda +1,5 | 9 | 8 | 8 |
| Gruptaki +1,5 | 16 | 12 | 10 |
| En yüksek maç puanı | ~9,0 | ~9,6 | 10 |
| Uzun sezonda 80+ / 90+ (takım) | %20 / %3 | %26 / %8 | %31 / %12 |
| Maç puanı ≤1,5 oranı (takım) | %8 | %12 | %15 |
| 4 gıcık → 1 kişi | −3,6 | −4,1 | −4,4 |
| Çoğunluk (10/18) → 1 kişi | −16 | −18 | −19 |

- Doğruluk üçünde aynı (grup 0,958; takım 0,93; canlı motor 0,950 / 0,922).
- Eğilim düzeltmesi birleşik halde de gerekli: kapatılınca 4 gıcık −4,4 → −7,6, çete +2,2 → +5,4.
- Sahte maç: 6 kişi etkisiz (kadro şartı), **8+ kişi 12 günde +16 ile +20** (canlıdaki kadar).
- Bir takım taraflı ve rakip hiç oy vermiyorsa o takım +3,6 ile +4,4.
- 80'e en erken 8. maçta ulaşılır; haftada 2 maç oynayan bir ayda ulaşabilir.

### Haftalık sınır (yayılım 4, `rating-sim.ts hafta`)

| Haftada en fazla | sınırsız | **2** | 3 |
|---|---|---|---|
| Sahte 10 kişi, 12 gün üst üste | +18,8 | **+9,8** | +13,1 |
| Sahte 10 kişi, 30 gün üst üste | +19,0 | **+17,4** | +19,7 |
| Haftada 4 maç oynayan çok iyi oyuncunun 80'e ulaştığı gün | 12 | **22** | 15 |

Üstteki ilk ölçümün sahte maç bulgusu sınırsız haldedir. Doğruluk değişmiyor; bir aydan uzun süren sahte maç dizisine sınır yetmez.

## Denenip alınmayanlar (ölçümde fayda yok veya zararlı)

İki takımı ayrı dengeleme · oy veren güvenilirlik ağırlığı · oranlı uç atma · rakip gücüne göre galibiyet bonusu · maç başına kart tavanı · asgari oy veren sayısı · eğilim düzeltmesini 3 maçtan önce başlatma · 1-5 oy ölçeği (kullanıcı reddetti) · düşüşü yavaşlatma / ortalama altı katsayı.
