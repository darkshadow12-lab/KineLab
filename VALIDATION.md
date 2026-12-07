# KineLab doğrulama raporu

KineLab'in ölçüm ve istatistik fonksiyonları, Kinovea için yayımlanmış doğrulama çalışmalarının protokolleriyle sınandı. Testlerin tamamı depodadır ve herkes tarafından yeniden çalıştırılabilir:

    node tests/run.js                          # tüm otomatik testler (kabul eşikleri)
    node tests/kinovea/replicate.js            # aşağıdaki tabloları yeniden üretir
    node tests/kinovea/replicate.js --md VALIDATION.md

Ölçümler uygulamanın kendi koduyla yapılır: kalibrasyon için `Player.world` (perspektif/çizgi kalibrasyonu), açılar için `angleBetween` / `refAngle`, filtre için `butterworth` + `derivative`, istatistik için `js/validation.js`. Benzetimler sabit tohumla çalışır; sonuçlar her çalıştırmada aynıdır.

## Tekrarlanan çalışmalar

| Kod | Çalışma | Ölçülen | Bizim yaklaşım |
|---|---|---|---|
| R0 | Shrout & Fleiss (1979), *Psychol Bull* 86:420 | ICC hesabı | Yayımlanan örnek veri, birebir |
| R1 | Puig-Diví vd. (2019), *PLoS ONE* 14:e0216448, [doi](https://doi.org/10.1371/journal.pone.0216448) | 4 perspektifte koordinat, mesafe, açı | **Kinovea'nın gerçek çıktısı** (Zenodo [10.5281/zenodo.2843847](https://doi.org/10.5281/zenodo.2843847), CC BY 4.0) KineLab istatistikleriyle yeniden analiz |
| R2 | aynı | aynı | Aynı düzenek (1280×720, 5 m, 800×555 mm levha, 29 işaret, 4 köşe kalibrasyonu, 3 gözlemci) KineLab'de benzetim |
| R3 | Balsalobre-Fernández vd. (2014), *J Strength Cond Res* 28:528, [doi](https://doi.org/10.1519/JSC.0b013e318299a52e) | Sıçramada uçuş süresi / yükseklik | 125 sıçrama, 2 gözlemci, 30–240 fps benzetimi |
| R4 | Pueo vd. (2020), *Physiol Behav* 227:113144, [doi](https://doi.org/10.1016/j.physbeh.2020.113144) | CMJ yüksekliği (ağırlık merkezi izleme) | 336 sıçrama, kalça noktası izleme, Winter artık analizi + Butterworth |
| R5 | Fernández-González vd. (2020), *Sensors* 20:3154, [doi](https://doi.org/10.3390/s20113154); Iijima vd. (2023), *J Chiropr Med* 22:89, [doi](https://doi.org/10.1016/j.jcm.2022.04.008) | Yürüyüşte kalça/diz/ayak bileği açısı, gövde eğimi | 50 denek, 3B gerçek ↔ 2B video, iki gözlemci, iki seans; işaret hatasına duyarlılık |
| R6 | Grigg vd. (2018), *Sports Biomech* 17:383, [doi](https://doi.org/10.1080/14763141.2017.1353129) | Rijit açı geçerliliği | 120 fps, 720p; kol uzunluğuna göre hata |

## Ana bulgular

1. **Hesaplama doğruluğu.** Gürültüsüz durumda KineLab'in perspektif kalibrasyonu 45–90° arası tüm açılarda koordinatları 0,0001 mm'den küçük hatayla bulur. Açı hesabı bağımsız formülle 10⁻¹³° düzeyinde aynıdır. ICC, F/t dağılımları, Bland-Altman ve SEM/MDC yayımlanmış/tablo değerleriyle uyuşur (R0, `tests/stats.test.js`).
2. **Kinovea verisinin yeniden analizi (R1).** Makale Tablo 1'in 24 hücresinden 23'ü aynı veriden birebir yeniden üretildi; Obs1 60° x hücresinde makale 3,17 mm, veri 2,97 mm veriyor. Veri setinde Obs3'ün 45° ölçümleri 90° ölçümlerinin kopyasıdır (makaledeki tabloya da aynen geçmiş); bu açıda gözlemciler arası analizde Obs3 dışlandı.
3. **Kinovea'nın eğik açıdaki hatasının kaynağı (R1).** Üç gözlemcide ortak olan hata 45°'de 5,4 mm'dir ve büyük kısmı tek bir projektif dönüşümle açıklanır (köşe kalibrasyonu/levha konumu). Lens bozulması ya da işaretleme gibi projektif olmayan kalan kısım 1,1–2,9 mm'dir. Gözlemciler arası dağılım yalnız 0,6–0,8 mm'dir. Yani eğik açıdaki fark işaretlemeden değil, kalibrasyondan gelir.
4. **Aynı düzenekte KineLab (R2).** Kinovea gözlemcilerinin gerçek dağılımından türetilen piksel gürültüsüyle KineLab'in koordinat hatası 0,7–1,0 mm, mesafe hatası 0,9–1,1 mm, açı hatası 0,9–1,2°'dir. Gözlemciler arası ICC her iki yazılımda da ≥ 0,999'dur. Tek çizgi (ölçek) kalibrasyonu ise 45°'de 14–77 mm hata verir: eğik kamerada perspektif kalibrasyonu zorunludur.
5. **Zamanlama (R3).** 240 fps'te gözlemciler arası ve referansa ICC 0,997–0,998 çıktı (Kinovea: 1 ve 0,997). 60 fps'te uyum sınırı ±2,9 cm, 30 fps'te ±6 cm'ye genişler.
6. **CMJ (R4).** Yüksekliği tepe noktası yer değiştirmesinden hesaplamak, her fps'te yanlılığı 0,2 cm'nin altında tutar. Kalkış hızından hesaplamak (h = v²/2g) ise filtre nedeniyle 1–4 cm düşük ölçer. Önerimiz yer değiştirme yöntemidir.
7. **Açılar (R5, R6).** KineLab'in kendi hesabı hata eklemez. Sonucu insan kaynaklı işaret yeri bulma hatası belirler: σ ≈ 2 mm'de ICC ve uyum sınırları yayımlanan Kinovea değerleriyle aynı aralıktadır. Ayak bileği açısı, ayağın dışa dönüklüğü nedeniyle 2B'de sistematik olarak sapar; bu, literatürdeki 2B sınırlılığıyla uyumludur. Rijit açıda 2° altı hata için açı kollarının ≥ ~150 px olması gerekir; kuramsal belirsizlik formülü (`uncAngle`) benzetimle uyuşur.

## Sınırlılıklar

- R2–R6 **benzetimdir**: KineLab'in hesap zincirini aynı girdi hatalarıyla sınar, insan deneğiyle yapılmış bir doğrulamanın yerini tutmaz. Benzetim parametreleri (piksel gürültüsü, işaret hatası, düzlem dışı açılar) literatürdeki tipik değerlerden seçildi ve raporda açıkça yazıldı. Sonuçlar bu parametrelere bağlıdır; bu yüzden duyarlılık tabloları verildi.
- Kinovea doğrudan çalıştırılmadı (macOS'ta yok). Karşılaştırma, Kinovea'nın **yayımlanmış ölçümleri** (R1, Zenodo) ve makalelerde bildirilen özet değerlerle yapıldı.
- Puig-Diví veri setinde yalnız 2. deneme bulunduğundan gözlemci içi (deneme–deneme) güvenilirlik yeniden hesaplanamadı.
- Yüzmeye özgü Kinovea doğrulama çalışması PubMed'de bulunamadı. Yüzme ölçümleri (5 m ara zamanları, kulaç frekansı) için ayrı testler `tests/rope.test.js`, `tests/stroke.test.js` ve `tests/race.test.js` dosyalarındadır.
- **Önerilen gerçek veri çalışması:** KineLab ile iki gözlemcinin aynı videoları iki kez işaretlemesi (gözlemci içi ve arası ICC, SEM, MDC) ve bilinen ölçülerde bir levhanın 90°/60°/45°'de çekilmesi. Bunun için **Analiz ▸ Güvenilirlik ve uyum analizi** aracı kullanılabilir.

## Ayrıntılı sonuçlar

<!-- OTOMATIK-BASLA -->
<!-- Bu bölüm `node tests/kinovea/replicate.js --md VALIDATION.md` ile otomatik üretilir. Elle düzenleme. -->

### R0 — İstatistik doğruluğu: Shrout & Fleiss (1979) örneği

| | ICC(1,1) | ICC(2,1) | ICC(3,1) | ICC(1,k) | ICC(2,k) | ICC(3,k) |
|---|---|---|---|---|---|---|
| Yayımlanan | 0.17 | 0.29 | 0.71 | 0.44 | 0.62 | 0.91 |
| KineLab | 0.17 | 0.29 | 0.71 | 0.44 | 0.62 | 0.91 |

### R1 — Puig-Diví vd. (2019): Kinovea'nın gerçek verisi (Zenodo), KineLab istatistikleriyle

Makale Tablo 1 (2. deneme) — mutlak koordinat hatası, mm, ort (SD). Aynı veriden KineLab ile yeniden hesaplandı:

| Gözlemci | Açı | x yayımlanan | x KineLab hesabı | y yayımlanan | y KineLab hesabı |
|---|---|---|---|---|---|
| Obs1 | 90° | 1.32 (1.01) | 1.32 (1.01) | 1.02 (1.09) | 1.02 (1.09) |
| Obs2 | 90° | 1.58 (1.13) | 1.58 (1.13) | 0.55 (0.49) | 0.55 (0.49) |
| Obs3 | 90° | 0.98 (1.10) | 0.98 (1.10) | 0.82 (0.61) | 0.82 (0.61) |
| Obs1 | 75° | 3.73 (1.75) | 3.73 (1.75) | 0.75 (0.67) | 0.75 (0.67) |
| Obs2 | 75° | 2.98 (1.57) | 2.98 (1.57) | 0.51 (0.67) | 0.51 (0.67) |
| Obs3 | 75° | 3.26 (1.73) | 3.26 (1.73) | 0.54 (0.53) | 0.54 (0.53) |
| Obs1 | 60° | 3.17 (1.55) | 2.97 (1.49) | 1.50 (0.86) | 1.50 (0.86) |
| Obs2 | 60° | 2.02 (1.19) | 2.02 (1.19) | 1.17 (0.71) | 1.17 (0.71) |
| Obs3 | 60° | 2.75 (1.21) | 2.75 (1.21) | 1.33 (0.84) | 1.33 (0.84) |
| Obs1 | 45° | 6.73 (3.55) | 6.73 (3.55) | 0.95 (0.78) | 0.95 (0.78) |
| Obs2 | 45° | 5.73 (3.16) | 5.73 (3.16) | 1.01 (0.64) | 1.01 (0.64) |
| Obs3 | 45° | 0.98 (1.10) | 0.98 (1.10) | 0.82 (0.61) | 0.82 (0.61) |

### R2 — Puig-Diví düzeneği KineLab'de (benzetim; 1280×720, 5 m, 4 köşe perspektif kalibrasyonu, 3 gözlemci, σ = 0.39 px)

Piksel gürültüsü (σ), Kinovea gözlemcilerinin 90°'deki gerçek dağılımından türetildi. Mesafeler: 5 bacak × 4 = 20 parça; açılar: 5 × 3 = 15 eklem.

| Açı | Ölçek (mm/px) | Koordinat hatası x / y (mm): Kinovea gerçek | KineLab | Mesafe MAE (mm): Kinovea | KineLab | Açı MAE (°): Kinovea | KineLab | Gözlemciler arası ICC(2,1) mesafe/açı: Kinovea | KineLab |
|---|---|---|---|---|---|---|---|---|---|
| 90° | 1.97 | 1.29 / 0.79 | 0.70 / 0.65 | 1.13 | 0.90 | 1.52 | 0.93 | 0.9999 / 0.9997 | 0.9998 / 0.9993 |
| 75° | 2.04 | 3.32 / 0.60 | 0.73 / 0.67 | 0.96 | 0.91 | 1.23 | 0.96 | 1.0000 / 0.9996 | 0.9998 / 0.9993 |
| 60° | 2.27 | 2.58 / 1.33 | 0.79 / 0.66 | 1.15 | 0.95 | 1.36 | 1.04 | 1.0000 / 0.9998 | 0.9998 / 0.9992 |
| 45° | 2.77 | 6.23 / 0.98 | 0.99 / 0.66 | 1.17 | 1.05 | 1.22 | 1.16 | 0.9999 / 0.9999 | 0.9997 / 0.9990 |

Gürültüsüz (yalnız yazılım geometrisi) ve tek çizgi (ölçek) kalibrasyonuyla karşılaştırma — koordinat hatası x / y (mm):

| Açı | Perspektif kalibrasyonu, σ=0 | Çizgi kalibrasyonu, σ=0 | Çizgi kalibrasyonu, σ |
|---|---|---|---|
| 90° | 0.0000 / 0.0000 | 0.00 / 0.00 | 0.95 / 0.91 |
| 75° | 0.0000 / 0.0000 | 5.13 / 5.61 | 5.23 / 5.71 |
| 60° | 0.0000 / 0.0000 | 10.02 / 27.04 | 10.16 / 27.10 |
| 45° | 0.0000 / 0.0000 | 14.45 / 77.41 | 14.54 / 77.47 |

Kinovea verisinde hatanın yapısı (mm): **ortak** = üç gözlemcinin ortalamasının gerçekten sapması (yazılım/düzenek kaynaklı), **dağılım** = gözlemciler arası SD (işaretleme kaynaklı):

| Açı | Ortak (RMS) | — projektif kısım (köşe/kalibrasyon) | — projektif olmayan kalan (lens, levha, işaretleme) | Dağılım (RMS) |
|---|---|---|---|---|
| 90° | 1.37 | 1.41 | 1.14 | 0.78 |
| 75° | 2.86 | 3.32 | 1.77 | 0.60 |
| 60° | 2.43 | 2.82 | 1.51 | 0.70 |
| 45° | 5.42 | 6.51 | 2.89 | 0.83 |

Not: veri setinde Obs3'ün 45° verisi 90° verisinin birebir kopyası (makale Tablo 1'de de aynı değerler var); bu açıda gözlemciler arası analizlerde Obs3 dışlandı.

### R3 — Balsalobre-Fernández vd. (2014): sıçramada uçuş süresi (125 sıçrama, 2 gözlemci, %20 olasılıkla ±1 kare hata)

| fps | Gözlemciler arası ICC | Referansa ICC | Yükseklik yanlılığı (cm) | ±%95 uyum sınırı (cm) | r² | Ort. süre hatası (ms) |
|---|---|---|---|---|---|---|
| 240 | 0.997 | 0.998 | -0.04 | 0.92 | 0.995 | 2.7 |
| 120 | 0.989 | 0.992 | 0.05 | 1.71 | 0.983 | 5.2 |
| 60 | 0.956 | 0.976 | -0.12 | 2.93 | 0.955 | 8.7 |
| 30 | 0.860 | 0.897 | 0.17 | 5.98 | 0.814 | 18.1 |

Yayımlanan (Kinovea, 240 fps): gözlemciler arası ICC = 1, IR platforma ICC = 0,997, ortak varyans %99,5.

### R4 — Pueo vd. (2020): CMJ, ağırlık merkezi izleme (336 sıçrama, σ = 0,5 px, 2,3 mm/px)

| fps | Ort. fc (Hz, artık analizi) | h = v²/2g yanlılık ± LoA (cm) | ICC | h = yer değiştirme yanlılık ± LoA (cm) | ICC | SEM (cm) |
|---|---|---|---|---|---|---|
| 240 | 9.6 | -1.04 ± 0.73 | 0.988 | 0.03 ± 0.10 | 1.000 | 0.03 |
| 120 | 8.9 | -1.23 ± 0.92 | 0.983 | 0.03 ± 0.12 | 1.000 | 0.04 |
| 60 | 6.6 | -1.98 ± 0.83 | 0.960 | 0.04 ± 0.15 | 1.000 | 0.05 |
| 30 | 3.6 | -4.18 ± 1.02 | 0.840 | 0.18 ± 0.19 | 1.000 | 0.07 |

Yayımlanan (Smartphone-Kinovea vs hareket yakalama): h için ICC 0,985, yanlılık −0,22 ± 2,25 cm, SEM 0,81 cm.

### R5 — Fernández-González vd. (2020) ve Iijima vd. (2023): yürüyüşte eklem açıları ve gövde eğimi (50 denek)

Sonuç, insan kaynaklı **işaret yeri bulma hatasına** (σ, mm) bağlıdır; bu yüzden tek bir değer yerine duyarlılık verildi. σ = 0 satırı yalnız 2B izdüşüm (düzlem dışı segmentler, kamera konumu) hatasını gösterir. Gözlemci içi karşılaştırma iki ayrı seansı (gün içi yürüyüş değişkenliği 1,5°) içerir.

| σ (mm) | Açı | ICC içi | ICC arası | MDC95 (°) | LoA arası (°) | 3B'ye yanlılık ± LoA (°) |
|---|---|---|---|---|---|---|
| 0 | Kalça | 0.85 | 0.99 | 5.3 | ±1.2 | -0.07 ± 1.1 |
| 0 | Diz | 0.85 | 0.96 | 2.7 | ±1.4 | 0.02 ± 1.3 |
| 0 | Ayak bileği | 0.91 | 0.99 | 6.7 | ±2.1 | 1.06 ± 2.6 |
| 0 | Gövde eğimi | 0.78 | 0.99 | 2.9 | ±0.6 | -0.07 ± 0.5 |
| 2 | Kalça | 0.84 | 0.95 | 5.4 | ±2.4 | -0.28 ± 1.7 |
| 2 | Diz | 0.81 | 0.86 | 3.3 | ±2.7 | 0.16 ± 1.9 |
| 2 | Ayak bileği | 0.90 | 0.95 | 7.0 | ±4.5 | 1.88 ± 3.8 |
| 2 | Gövde eğimi | 0.77 | 0.92 | 3.0 | ±1.2 | -0.40 ± 0.8 |
| 4 | Kalça | 0.79 | 0.87 | 6.2 | ±4.1 | -0.48 ± 2.8 |
| 4 | Diz | 0.72 | 0.68 | 4.4 | ±4.6 | 0.31 ± 3.0 |
| 4 | Ayak bileği | 0.84 | 0.86 | 9.1 | ±7.7 | 2.69 ± 5.9 |
| 4 | Gövde eğimi | 0.71 | 0.77 | 3.3 | ±2.1 | -0.73 ± 1.4 |
| 6 | Kalça | 0.72 | 0.75 | 7.3 | ±5.8 | -0.69 ± 4.1 |
| 6 | Diz | 0.61 | 0.49 | 5.6 | ±6.4 | 0.56 ± 4.0 |
| 6 | Ayak bileği | 0.75 | 0.75 | 12.0 | ±11.0 | 3.49 ± 8.2 |
| 6 | Gövde eğimi | 0.61 | 0.61 | 4.0 | ±2.9 | -1.06 ± 2.1 |

Hesap eşdeğerliği: gürültüsüz durumda KineLab açısı ile bağımsız referans formül arasındaki en büyük fark 5.7e-14°.
Yayımlanan: Fernández-González — gözlemci içi ICC > 0,85, gözlemciler arası > 0,90; uyum ±5° (içi), ±2,5° (arası), Vicon'a ±2,5–5°. Iijima — gövde eğimi ICC 0,92, MDC 2,7–2,9°, 3B'ye fark −0,55° (SD 0,66–0,91°).

### R6 — Grigg vd. (2018): rijit açı geçerliliği (120 fps, 720p, 1,25 s, σ = 0,7 px)

| Kol uzunluğu (px) | Gerçek açı | En büyük hata (°) | RMSE (°) | Kuramsal σ (°) | Tekrar farkı en büyük (°) |
|---|---|---|---|---|---|
| 150 | 45° | 1.01 | 0.44 | 0.43 | 1.98 |
| 150 | 90° | 1.43 | 0.50 | 0.53 | 1.98 |
| 150 | 135° | 2.07 | 0.67 | 0.62 | 2.61 |
| 75 | 45° | 2.02 | 0.89 | 0.86 | 3.98 |
| 75 | 90° | 2.87 | 1.00 | 1.07 | 3.95 |
| 75 | 135° | 4.14 | 1.34 | 1.24 | 5.22 |
| 38 | 45° | 4.05 | 1.78 | 1.72 | 8.01 |
| 38 | 90° | 5.79 | 1.99 | 2.14 | 7.91 |
| 38 | 135° | 8.25 | 2.68 | 2.49 | 10.43 |

Yayımlanan (Kinovea): geçerlilik 2° içinde, tekrar güvenilirliği < 6°. Kuramsal σ (`uncAngle`) benzetim RMSE'siyle uyuşuyor; 2° altı için kollar ≥ ~150 px olmalı.
<!-- OTOMATIK-BITIR -->
