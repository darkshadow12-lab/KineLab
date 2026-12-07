# KineLab — yöntemler

Bu belge KineLab'in hesapladığı her büyüklüğün tanımını, formülünü ve kaynak kodundaki yerini verir. Doğrulama sonuçları için bkz. [VALIDATION.md](VALIDATION.md).

## 1. Zaman

- Kare zamanı: `t = (f − f₀) / fps_kayıt` (`Player.realTime`). Yavaş çekim videolarda `fps_kayıt` gerçek çekim hızıdır, oynatma hızı değildir.
- Bir olayın (temas, kalkış, kol girişi) zaman belirsizliği, işaretleme hatası σ_f kare ise σ_t = σ_f / fps. İki olay arası süre için σ = √2·σ_f / fps. Kareleme (quantization) hatası 1/(fps·√12)'dir (`uncTime`).

## 2. Kalibrasyon ve koordinatlar

- **Çizgi kalibrasyonu:** bilinen uzunluktaki L bir çizginin piksel boyu ℓ ise ölçek k = ℓ/L px/birim. Dünya koordinatı (x − x₀)/k, (y₀ − y)/k (y yukarı pozitif). Ölçeğin göreli belirsizliği √2·σ_px/ℓ'dir (`uncScaleRel`). Yalnız kameraya dik düzlemde geçerlidir.
- **Perspektif (düzlem) kalibrasyonu:** dört köşe (G×Y boyutlu dikdörtgen) ile 8 bilinmeyenli doğrusal sistemden homografi H çözülür (DLT, h₃₃ = 1; `homography`, `Player.planeH`). Nokta dönüşümü w = H·p / (h₇x + h₈y + 1). Eğik kamerada zorunludur: 45°'de tek çizgi kalibrasyonu 1–8 cm hata verirken perspektif kalibrasyonu gürültüsüz durumda hatasızdır (VALIDATION R2).
- Köşe ve nokta işaretleme hatasının koordinata etkisi Monte Carlo ile hesaplanır (`uncHomographyMC`). Dörtten fazla noktadan en küçük kareler homografisi `homographyLS`'tedir (Hartley normalizasyonu).
- **Düzlem dışı hata:** cisim kalibrasyon düzleminden δ kadar kameraya yakınsa ölçek hatası yaklaşık δ/(D − δ)'dir (D: kamera–düzlem uzaklığı; `uncOutOfPlane`). Örnek: 6 m'de 20 cm sapma %3,4 hata verir.

## 3. Açılar

- Üç noktalı açı: `θ = atan2` farkı, dar (0–180°), 360° ya da işaretli (`angleBetween`). Yatay/dikey referansa göre açı `refAngle`, yüzücü gövde eğimi `swimIncl`. Açılar kalibre edilmiş dünya koordinatlarında hesaplanır.
- Belirsizlik: tepe noktası ve iki kol ucu izotropik ±σ px hatalıysa, kol uzunlukları L₁, L₂ px için

  σ_θ² = σ² · (2/L₁² + 2/L₂² − 2·cosθ/(L₁L₂))

  (`uncAngle`; Monte Carlo ile doğrulandı, `tests/stats.test.js`). İki noktalı eğim için σ = √2·σ/L (`uncIncl`).

## 4. Filtreleme ve türev

- 2. derece Butterworth alçak geçiren filtre, ileri-geri (sıfır faz) iki geçiş. Çift geçişin kesim frekansını korumak için fc/0,802 düzeltmesi uygulanır (Winter 2009). Uçlarda 20 örneklik yansıtma ile dolgu yapılır (`butterworth`).
- Kesim frekansı seçimi: **Winter artık analizi**. R(fc) = RMS(x − x_f) eğrisinin yüksek frekanstaki doğrusal kısmına doğru uydurulur. Doğrunun sıfır kesişimi (gürültü düzeyi) ile eğrinin kesiştiği fc seçilir. Tarama üst sınırı 0,3·fs'dir (`residualAnalysis`).
- Hız ve ivme: merkezi fark (uçlarda tek yönlü; `derivative`). Düz hız belirsizliği σ_v = v·√((σ_d/d)² + (σ_t/t)²) (`uncSpeed`).

## 5. Yüzme ölçümleri

- **Kulaç frekansı (SR, kulaç/dk):** döngü periyodu T için 60/T. Serbest ve sırtüstünde bir döngü iki kulaçtır (×2). Belirsizlik: n döngü T sürede ölçüldüyse σ_SR = SR·σ_T/T (`uncRate`).
- **Otomatik periyot:** görüntü farkı sinyalinin 0,5–2,8 s gecikmelerdeki öz ilintisi (autocorrelation). Parabolik tepe interpolasyonu kullanılır. Serbest ve sırtüstü için yarım döngü koruması vardır. Zayıf pencereler komşuların ortancasıyla uzlaştırılır (`autoStrokeWindows`).
- **DPS** (kulaç başı mesafe) = v / (SR/60). **SI** (kulaç indeksi) = v × DPS (Costill vd. 1985).
- **Düşüş %** = (t₂ − t₁)/t₁ × 100, burada t₁ ve t₂ ardışık 50 m süreleridir.
- **Verimlilik puanı** = temiz hız × hız koruma / 100. Temiz hız, her 50 m'nin 15. metresinden sonraki 5 m hızlarının ortalamasıdır. Hız koruma = v(son 5 m) / v(15–20 m) × 100 (`raceSummary`).
- **Hareketli kamerada 5 m ara zamanları:** kulvar ipi şamandıra deseninin kareler arası kayması çapraz ilintiyle (alt piksel) bulunur (`ropeShift`). Toplam kayma, bilinen iki çapanın (ör. 5 m ve 45 m) mesafesine ölçeklenir. Her 5 m çizgisinin geçiş anı birikimli kaymadan doğrusal interpolasyonla hesaplanır (`ropeSplits`). Varsayım: kamera ipe sabit uzaklıkta yüzücüyü izler. Hata payı: geçiş ±0,15 s, bölüm hızı ±0,05 m/s (çapaya en yakın bölümde ±0,2 m/s).

## 6. Güvenilirlik ve uyum istatistikleri (`js/validation.js`, Analiz ▸ Güvenilirlik ve uyum analizi)

Veri n denek × k ölçüm matrisidir. İki yönlü ANOVA ile MSR (denekler), MSC (ölçümler), MSE (artık) ve MSW (denek içi) hesaplanır.

| Ölçüt | Formül | Kaynak |
|---|---|---|
| ICC(1,1) | (MSR − MSW) / (MSR + (k−1)MSW) | Shrout & Fleiss 1979 |
| ICC(2,1) mutlak uyum | (MSR − MSE) / (MSR + (k−1)MSE + k(MSC − MSE)/n) | Shrout & Fleiss 1979; GA: McGraw & Wong 1996 |
| ICC(3,1) tutarlılık | (MSR − MSE) / (MSR + (k−1)MSE) | Shrout & Fleiss 1979 |
| ICC(2,k), ICC(3,k) | ortalama ölçüm biçimleri | aynı |
| Yorum | < 0,5 zayıf; 0,5–0,75 orta; 0,75–0,9 iyi; > 0,9 mükemmel | Koo & Li 2016 |
| SEM | √MSE | Weir 2005 |
| MDC95 | 1,96 · √2 · SEM | Weir 2005 |
| SWC | 0,2 × denekler arası SD | Hopkins 2000 |
| Tipik hata | SD(fark)/√2; CV% = TE / ortalama × 100 | Hopkins 2000 |
| Bland-Altman | yanlılık = ort(fark); uyum sınırları yanlılık ± 1,96·SD; GA: SE_LoA = SD·√(1/n + 1,96²/(2(n−1))) | Bland & Altman 1986, 1999 |
| Orantılı yanlılık | fark ~ ortalama regresyonunun eğimi ve p değeri | Bland & Altman 1999 |
| Lin CCC | 2s_xy / (s_x² + s_y² + (x̄ − ȳ)²) | Lin 1989 |

F, t ve normal dağılım nicelikleri düzenlenmiş eksik beta fonksiyonundan (Lentz sürekli kesri) ve Acklam yaklaşımından hesaplanır. Tablo değerleriyle karşılaştırılarak doğrulanmıştır.

## 7. Önerilen ölçüm protokolü (literatürden)

- Kamerayı hareket düzlemine dik (90°) ve mümkün olduğunca uzağa yerleştir. Eğik açı kaçınılmazsa dört köşeli perspektif kalibrasyonu kullan (Puig-Diví vd. 2019).
- İşaretleri yakınlaştırarak koy. Ölçülen açıların kolları ≥ 150 px olmalı (2° altı hata, VALIDATION R6).
- Zamanlama ölçümlerinde ≥ 120 fps kullan. 30 fps'te sıçrama yüksekliği uyum sınırı ±6 cm'ye çıkar (VALIDATION R3).
- Sıçrama yüksekliğini kalkış hızından değil, tepe noktası yer değiştirmesinden hesapla (VALIDATION R4).
- Yeni bir protokol kullanmadan önce iki gözlemciyle ve iki tekrarla gözlemci içi/arası ICC, SEM ve MDC hesapla.

## Kaynaklar

- Bland JM, Altman DG. Statistical methods for assessing agreement between two methods of clinical measurement. *Lancet* 1986;1:307–310.
- Bland JM, Altman DG. Measuring agreement in method comparison studies. *Stat Methods Med Res* 1999;8:135–160.
- Costill DL, Kovaleski J, Porter D, vd. Energy expenditure during front crawl swimming: predicting success in middle-distance events. *Int J Sports Med* 1985;6:266–270.
- Hopkins WG. Measures of reliability in sports medicine and science. *Sports Med* 2000;30:1–15.
- Koo TK, Li MY. A guideline of selecting and reporting intraclass correlation coefficients for reliability research. *J Chiropr Med* 2016;15:155–163.
- Lin LI. A concordance correlation coefficient to evaluate reproducibility. *Biometrics* 1989;45:255–268.
- McGraw KO, Wong SP. Forming inferences about some intraclass correlation coefficients. *Psychol Methods* 1996;1:30–46.
- Shrout PE, Fleiss JL. Intraclass correlations: uses in assessing rater reliability. *Psychol Bull* 1979;86:420–428.
- Weir JP. Quantifying test-retest reliability using the intraclass correlation coefficient and the SEM. *J Strength Cond Res* 2005;19:231–240.
- Winter DA. *Biomechanics and Motor Control of Human Movement*, 4. baskı. Wiley, 2009.
- Kinovea doğrulama çalışmaları: bkz. [VALIDATION.md](VALIDATION.md).
