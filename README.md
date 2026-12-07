# KineLab — Video Hareket Analizi

Tarayıcıda çalışan, kurulum gerektirmeyen spor / hareket video analiz aracı. Kinovea'nın özelliklerini temel alır; Apple M işlemcili Mac'ler dahil her bilgisayarda çalışır.

**▶ Çevrimiçi kullan:** https://darkshadow12-lab.github.io/KineLab/

Videolar bilgisayardan dışarı çıkmaz: dosya tarayıcıda açılır, hiçbir sunucuya yüklenmez.

## Neler var?
- Kare kare oynatma, yavaş çekim, çalışma alanı, anahtar kareler
- Çizim ve ölçüm araçları: çizgi, açı, yatay/dikey açı, insan modeli, kronometre, ızgara, büyüteç, spot ışığı…
- Kalibrasyon (çizgi / perspektif düzlem), yüksek hızlı kamera desteği
- Otomatik nokta takibi, kinematik grafikler (konum, hız, ivme, açısal hız), Butterworth filtresi
- Yüzme analizi: kulaç/faz işaretleme, kulaç frekansı, kulaç uzunluğu, hız, kulaç indeksi, IVV, yüzücü modeli
- Çift ekran karşılaştırma ve senkronizasyon
- Dışa aktarma: PNG, ZIP görüntü dizisi, çizimli video, Excel (.xlsx), CSV, proje dosyası
- Güvenilirlik/uyum analizi (ICC, SEM, MDC, Bland-Altman) ve ölçüm belirsizliği hesaplayıcı

Ayrıntılı kullanım: [KULLANIM.md](KULLANIM.md) · Yöntemler ve formüller: [METHODS.md](METHODS.md) · Doğrulama (Kinovea çalışmalarıyla karşılaştırma): [VALIDATION.md](VALIDATION.md)

## Testler
Node ≥ 18 ve python3 ile, kurulum gerektirmeden: `node tests/run.js`. Kinovea doğrulama tablolarını yeniden üretmek için: `node tests/kinovea/replicate.js`.

## Bilgisayarda çevrimdışı kullanım
Depoyu indir (Code ▸ Download ZIP), `index.html` dosyasını Chrome veya Safari ile aç. Mac'te `KineLab.app` da kullanılabilir.
