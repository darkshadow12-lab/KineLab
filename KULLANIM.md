# KineLab — Video Hareket Analizi (Mac)

Kinovea'nın özelliklerini temel alan, Apple M işlemcili Mac'lerde tarayıcıda çalışan, internet gerektirmeyen video analiz aracı.
Kurulum gerekmez; videolar bilgisayarından dışarı çıkmaz.

## Açma
- `index.html` dosyasına çift tıkla (Safari veya Chrome'da açılır), **ya da**
- `KineLab.app`'a çift tıkla. Dock'a sürükleyip kalıcı olarak ekleyebilirsin.
- Klasörü taşıyacaksan `KineLab.app`'ı aynı klasörde tut (başlatıcı yanındaki `index.html`'i açar).

En iyi sonuç için **Chrome** önerilir (video dışa aktarma ve kısayollar en sorunsuz orada).

## Özellikler
| Kinovea özelliği | KineLab'da |
|---|---|
| Kare kare oynatma, yavaş çekim (%5–200), döngü | ✔ ← → tuşları, fare tekerleği, hız kaydırıcısı |
| Çalışma alanı (başlangıç/bitiş) | ✔ zaman çizelgesindeki mavi tutamaçlar veya `[` `]` |
| Anahtar kareler (başlık + yorum + küçük resim) | ✔ `K` tuşu, **Kareler** sekmesi |
| Çizim araçları: kalem, çizgi, ok, çoklu çizgi, daire, dikdörtgen, metin, numara | ✔ |
| Nokta / koordinat, açı, yatayla açı, dikeyle açı | ✔ |
| İnsan modeli (iskelet) – dirsek, omuz, kalça, diz, ayak bileği açıları | ✔ |
| Kronometre (çoklu) | ✔ |
| Spot ışığı, büyüteç | ✔ |
| Perspektif ızgara | ✔ |
| Kalibrasyon: çizgi ile / düzlem (perspektif) ile, birimler, koordinat orijini, eksenler | ✔ **Ölçüm** sekmesi |
| Yüksek hızlı kamera (çekim kare hızı) | ✔ **Video** sekmesi |
| Zaman sıfırı, farklı zaman biçimleri | ✔ |
| Nokta takibi (otomatik izleme), açıların ve iskeletin takibi | ✔ |
| Kinematik: konum, hız, ivme, açısal hız/ivme grafikleri, Butterworth filtresi | ✔ `B` tuşu |
| Çift ekran, senkronizasyon, üst üste bindirme | ✔ Dosya ▸ İkinci videoyu yan yana aç |
| Parlaklık/kontrast/doygunluk, ayna, döndürme, yakınlaştırma | ✔ |
| Dışa aktarma: PNG, panoya kopyala, görüntü dizisi (ZIP), çizimli video, anahtar karelerde duraklayan video, slayt gösterisi, yan yana video | ✔ **Dışa aktar** menüsü |
| Veri dışa aktarma: Excel (.xlsx), CSV | ✔ |
| Proje kaydet/aç | ✔ `.klab.json` dosyası + otomatik kayıt |
| **Yüzme:** kulaç/faz işaretleme, kulaç frekansı, kulaç uzunluğu, hız, kulaç indeksi, IVV, faz yüzdeleri, vuruş/nefes | ✔ Kulaç aracı (`X`), 1–7 tuşları, Analiz ▸ Yüzme analizi |
| **Yüzme:** yan görünüm yüzücü modeli (dirsek, omuz, kalça, diz, ayak bileği açıları, gövde eğimi) | ✔ Yüzücü modeli (`I`) |

## Hızlı başlangıç (örnek ödev akışı)
1. **Video aç** (⌘O) veya videoyu pencereye sürükle.
2. **Kalibrasyon:** Çizgi aracıyla (`L`) boyu bilinen bir nesnenin üstüne çiz → Özellikler ▸ *Bu çizgiyle kalibre et* → ör. `1 m`.
3. **Takip:** Yörünge aracı (`W`) → izlenecek noktaya (top, eklem işareti) tıkla → ▶. Sapma olursa duraklat, noktayı sürükleyerek düzelt, devam et.
4. **Açı:** Açı aracı (`G`) veya İnsan modeli (`S`) → noktaları eklemlere oturt → Özellikler ▸ *Noktaları takip et* → ▶.
5. **Grafikler:** `B` veya Analiz ▸ Kinematik → hız/ivme/açı grafikleri, min/maks, tablo → Excel'e aktar.
6. **Rapor için:** Önemli anları `K` ile anahtar kare yap, başlık/yorum yaz → Dışa aktar ▸ PNG / slayt gösterisi / çizimli video.
7. **Kaydet:** ⌘S → `video_adı.klab.json` (İndirilenler klasörüne iner). Aynı video tekrar açıldığında analiz otomatik geri yüklenmeyi de önerir.

## Yüzme (su altı) analizi
1. **Kalibrasyon:** Yüzücünün geçtiği düzlemde bilinen bir mesafe kullan (kulvar halatındaki renk değişimleri, havuz kenarındaki metre işaretleri, suya yerleştirilmiş bir ölçü çubuğu). Havuz tabanındaki çizgiler yüzücüden daha uzakta olduğu için mesafeleri biraz büyük gösterir (paralaks) — mümkünse yüzücüyle aynı derinlikteki bir referans seç.
2. **Hız:** Yörünge aracıyla (`W`) yüzücünün kalçasını takip et (mayo kenarı, bant ya da işaret). Takibe, kalçanın kolla örtülmediği bir karede başla. Kol kalçanın önünden geçerse takipçi birkaç kare tahminle devam eder ve işaret görününce yeniden yakalar.
3. **Kulaç olayları:** Kare kare ilerle (← →), olay karesinde tuşa bas:
   `1` giriş · `2` kavrama · `3` çekiş · `4` itiş · `5` çıkış · `6` bacak vuruşu · `7` nefes · `0` sağ/sol kol.
   Aynı karede aynı tuşa tekrar basmak işareti siler. Stil (serbest, sırtüstü, kelebek, kurbağalama) Özellikler panelinden seçilir.
4. **Analiz ▸ Yüzme analizi:** kulaç frekansı (döngü/dk), döngü süresi, ortalama hız, kulaç uzunluğu, kulaç indeksi, döngü içi hız değişimi (IVV), her fazın süresi ve döngüdeki yüzdesi, vuruş frekansı, nefes sayısı; döngü döngü tablo ve Excel çıktısı.
5. **Teknik:** Yüzücü modeli (`I`) ile eklemleri oturt, gerekiyorsa *Noktaları takip et* ile açıların zaman grafiğini al.
6. **Bölüm karşılaştırma (ör. 1. 50 m – 2. 50 m):** Her bölümün başladığı karede `8` (bölüm başı) tuşuna bas; o kareye başlıklı bir anahtar kare (`K`, ör. “2. 50 m”) eklersen bölüm adı olarak kullanılır. **Analiz ▸ Yüzme karşılaştırma** bölümleri (veya çift ekranda iki videoyu) yan yana tablolar: hız, frekans, kulaç uzunluğu, kulaç indeksi, IVV, faz yüzdeleri, vuruş/nefes ve (yüzücü modeli takip edildiyse) eklem açıları; değişimleri yüzde olarak verir ve “hız neden düştü?” sorusuna yönelik otomatik bir yorum yazar. Yorum ve tablo Excel'e aktarılabilir.

7. **Hareketli kamera (dron, yüzücüyle birlikte yüzen kamera):** Görüntüdeki konum hız vermez. Baş bilinen bir işareti (duvar, 5 m bayrağı / halat renk değişimi, 15 m ipi, 25 m) geçtiğinde `9` tuşuna basıp yüzülen mesafeyi gir (dönüşten sonra mesafe artmaya devam eder: 55, 65… m). Yüzme analizi bu işaretlerden **ara zaman tablosu** (bölüm süresi, hız, döngü sayısı, frekans, kulaç uzunluğu) ve döngü başına hız/kulaç uzunluğu hesaplar. Su altında görünen uzak kulvar halatı paralaks yüzünden yanıltıcı olabilir; mümkünse su üstünden görünen işaretleri kullan.
8. **Kurbağalama:** Stil “Kurbağalama” seçilince tuşların anlamı değişir: `1` süzülme başı (kollar ve bacaklar tam uzanmış), `2` kol çekişi başı, `3` en geniş nokta (isteğe bağlı), `4` kol toparlanma başı (eller göğüste), `5` bacak toparlanma başı, `6` bacak itişi (dizler en bükük). Analiz süzülme, kol çekişi, kol toparlanma, bacak toparlanma ve bacak itişi sürelerini ve yüzdelerini verir.

9. **Otomatik kulaç frekansı (hareketli kamera için önerilir):** Analiz ▸ *Otomatik kulaç frekansı* veya kulaç işaretleyicinin panelindeki ⚡ düğmesi. Video 2 kat hızda bir kez taranır (147 s'lik 4K video ≈ 80 s), her 6 saniyelik pencerede döngü süresi bulunur, hatalı pencereler elenir; `8` ile işaretlenen bölümlerin ortalaması verilir. Bir bölümde 3'ten az döngü el ile işaretliyse **Yüzme karşılaştırma** bu frekansı kullanır ve kulaç uzunluğunu mesafe işaretlerinden (9) gelen hızla hesaplar. Döngü *başlarının* zamanlaması bu yöntemle güvenilir bulunamadığı için fazlar el ile işaretlenir.
10. **Hızlı el ile işaretleme:** Bir süzülme başını/girişi işaretle (`1`), `D` ile tahmini bir sonraki döngüye atla (otomatik frekanstan), ← → ile birkaç kare düzelt, tekrar `1`. `⇧D` bir döngü geri.

**Hareketli kamerayla önerilen iş akışı:** (1) videoyu aç → (2) kulaç işaretleyiciyi ekle (`X`), stili seç → (3) duvar/5 m gibi işaretlerde `9` ile mesafe, her 50 m başında `8` → (4) ⚡ otomatik frekans taraması → (5) her turdan 3–5 döngünün fazlarını `1–6` ve `D` ile işaretle → (6) Analiz ▸ Yüzme karşılaştırma → Excel'e aktar / yorumu kopyala.

İpuçları: Bir döngü = aynı kolun bir girişinden sonrakine (kurbağalama/kelebek: bir süzülme başından sonrakine). Dönüş veya start içeren uzun döngüler ortalamalara otomatik olarak katılmaz. Frekans için aynı kolda en az iki giriş gerekir. IVV kare hızına çok duyarlıdır; mümkünse 60 fps veya üzeri çek.

## Desteklenen videolar
MP4, MOV, M4V (H.264 / HEVC) ve WEBM. iPhone, GoPro ve çoğu kamera videosu doğrudan açılır.
AVI, WMV, MPG gibi eski biçimleri önce **QuickTime Player ▸ Dosya ▸ Dışa Aktar** veya **HandBrake** ile MP4'e çevir.

## Bilmen gerekenler
- Kare hızı MP4/MOV dosyasının içinden okunur. Yavaşlatılmış (slow‑motion) videolarda gerçek çekim hızını (ör. 240) **Video ▸ Çekim kare hızı**'na gir; tüm süre/hız değerleri gerçek zamana göre hesaplanır.
- Video dışa aktarma gerçek zamanlı kayıttır: kayıt bitene kadar pencereyi ön planda tut. Çıktı Chrome/Safari'de MP4 olur.
- Kinovea'nın canlı kamera ile kayıt (Capture) ekranı ve lens bozulması düzeltmesi bu sürümde yok.

## Hareketli kamerada 5 m ara zamanları (ip kayması)
Kamera yüzücüyü izliyorsa: Kulaç işaretleyicide (X) başın bilinen iki noktayı (ör. kırmızı ip bölgesinin sınırı = 5 m ve 45 m) geçtiği karelere mesafe işareti (9) koy. Analiz ▸ Hareketli kamerada 5 m ara zamanları… ▸ kulvar ipinin göründüğü bandı seç ▸ Ölç. Sonuç: 5 m bölüm süreleri, hız grafiği, ölçek ve kalite. "5 m işaretlerini ekle" ile işaretler Yarış özeti tablosuna aktarılır. Hata payı: geçiş ≈ ±0,15 s, bölüm hızı ≈ ±0,1–0,15 m/s; ipe uzaklık sabit olmalı. Üçüncü bir bilinen nokta işaretlersen ölçek doğrulanır.

## Kulaç taramasında bölge seçimi
Otomatik kulaç taraması (Analiz ▸ Otomatik kulaç frekansı) artık başlamadan önce bir bölge seçtirir (önizleme + sol/sağ/üst/alt yüzde). Çok kameralı, yan panelli veya yazı bindirmeli videolarda yalnız yüzücünün göründüğü bölgeyi seç; tüm kadraj için 0/0/100/100. Seçilen bölge projeyle saklanır.

## Güvenilirlik ve uyum analizi (ICC, Bland-Altman)
Analiz ▸ Güvenilirlik ve uyum analizi… Excel'den iki veya daha fazla sütunu yapıştır. Her satır bir denek ya da deneme, her sütun bir ölçüm olmalı: ölçüm 1 / ölçüm 2, gözlemci A / gözlemci B ya da KineLab / referans. Ondalık virgül ve başlık satırı kabul edilir. Sonuçlar:
- ICC(1,1), ICC(2,1), ICC(3,1), ICC(2,k), %95 güven aralığı ve yorum (zayıf/orta/iyi/mükemmel)
- SEM, MDC95, SWC, sistematik fark testi
- İki sütunda ayrıca: Bland-Altman grafiği (yanlılık, uyum sınırları ve güven aralıkları), orantılı yanlılık, Pearson r, Lin CCC, tipik hata, RMSE

"CSV olarak kaydet" tablo ile veriyi birlikte kaydeder. Formüller ve kaynaklar METHODS.md'de.

## Ölçüm belirsizliği hesaplayıcı
Analiz ▸ Ölçüm belirsizliği hesaplayıcı… fps, işaretleme hatası (kare ve piksel), ölçek ve kamera uzaklığından şunların ±1 SD ve ±%95 belirsizliğini verir: süre, mesafe, hız, kulaç frekansı, açı, eğim, ölçek ve düzlem dışı hata. Açık videonun fps'i ve çizgi kalibrasyonu otomatik dolar. Raporlarda "± hata payı" yazmak için kullan.

## Doğrulama
KineLab'in ölçümleri, Kinovea için yayımlanmış altı doğrulama çalışmasının protokolleriyle sınandı. Bunlardan biri Kinovea'nın gerçek açık verisiyle yapıldı. Sonuçlar ve sınırlılıklar VALIDATION.md'de, yöntemler METHODS.md'de. Testleri çalıştırmak için `node tests/run.js` kullan.
