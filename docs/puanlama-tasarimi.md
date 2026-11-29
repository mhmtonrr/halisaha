# Yeni puanlama ve oylama tasarımı

**Durum:** kullanıcıyla kararlaştırıldı (2026-11-29), **henüz kodlanmadı**. Canlıdaki davranış hâlâ `docs/mac-puanlama.md` ve `src/lib/rating.ts`'tekidir. Kodlanınca bu not güncellenir.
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
7. **Maç puanı** = `5 + 3,5 × performans`, 1-10 arası (bkz. açık konu 1).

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
- Oyuncunun **aynı gün** yalnızca ilk maçı karta işler.
- Maç karta işlemediyse ekranda nedeni yazar.
- **Kaldırıldı (kullanıcı kararı):** aynı çevre azalması ve haftalık sınır; sahte maça karşı çözüm maç doğrulaması.

## Maç doğrulaması (sonraki aşama, **kitleye açılış şartı**)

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

1. Motor (`rating.ts`, `finalize.ts`), testler, **birleşik son doğrulama** simülasyonu
2. Migration: oy kilidi, kart durumu, geçici sonuç, sıfırlama
3. Ekranlar (VoteForm, maç sayfası, sonuçlar, kart gösterimi, sıralamalar), bildirimler (`sw.js`)

## Açık konular

1. **Maç puanı 10'a ulaşamıyor:** ±1,0 tavan ve 3,5 yayılımla en yüksek yaklaşık 9,0. Yayılım 4 → 9,6; 4,35 → 10. Kartın hızını da değiştirir; son doğrulamada ölçülüp seçilecek.
2. **Birleşik hali ölçülmedi:** çevre azalması ve haftalık sınır olmadan, rakip kurallarıyla, geçmişten öğrenen eğilim düzeltmesiyle birlikte.
3. Doğrulama gelene kadar sahte maçla şişirme açık (12 maçta +11 ve üzeri).
4. Israrlı çoğunluk saldırısı kartı belirgin düşürebiliyor (18 kişilik grupta 10 kişi, 24 maç: yaklaşık −16; tek takım maçında en kötü −6, ilk iki maçta −10). İleride şikâyet düğmesi.
5. Hiç karşılaşmayan çevrelerin kartları tam kıyaslanamaz; rakip oynandıkça dengelenir.

## Denenip alınmayanlar (ölçümde fayda yok veya zararlı)

İki takımı ayrı dengeleme · oy veren güvenilirlik ağırlığı · oranlı uç atma · rakip gücüne göre galibiyet bonusu · maç başına kart tavanı · asgari oy veren sayısı · eğilim düzeltmesini 3 maçtan önce başlatma · 1-5 oy ölçeği (kullanıcı reddetti) · düşüşü yavaşlatma / ortalama altı katsayı.
