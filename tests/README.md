# KineLab testleri

Çalıştırma (Node ≥ 18 ve python3 gerekir, kurulum yok):

    node tests/run.js

| Dosya | Kapsam |
|---|---|
| `math.test.js` | homografi/kalibrasyon, doğrusal çözücü, türev, Butterworth (frekans cevabı, sıfır faz, gürültü), geometri |
| `util.test.js` | zaman biçimleri, fps yuvarlama, Track enterpolasyonu |
| `race.test.js` | yarış özeti: süre, 50 m, düşüş %, 5 m hız, verimlilik puanı, frekans/DPS/SI, fps duyarlılığı |
| `stroke.test.js` | otomatik kulaç periyodu: sinüs, gürültü, kayma, serbest stil yarım döngü, yalnız gürültü |
| `export.test.js` | CSV, CRC32, ZIP ve XLSX'in python ile bağımsız doğrulaması |
| `rope.test.js` | ip kayması ve 5 m ara zamanları |
| `stats.test.js` | F/t/normal dağılım, ICC (Shrout & Fleiss 1979), Bland-Altman, SEM/MDC, belirsizlik formülleri (Monte Carlo), homografi, Winter artık analizi, tablo okuma |
| `kinovea.test.js` | Kinovea doğrulama çalışmalarının tekrarı (R0–R6), bkz. `kinovea/README.md` ve `../VALIDATION.md` |

Kinovea doğrudan çalıştırılamadığı için referans, bağımsız analitik/matematiksel sonuçlardır. Doğrulama: 4 kasıtlı bozma (Butterworth düzeltmesi, puan formülü, serbest stil çarpanı, homografi) testlerce yakalandı.
