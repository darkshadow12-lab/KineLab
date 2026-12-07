# Kinovea doğrulama çalışmalarının tekrarı

`replicate.js`, Kinovea için yayımlanmış doğrulama çalışmalarını KineLab'in kendi koduyla tekrarlar. Sonuçlar [../../VALIDATION.md](../../VALIDATION.md) dosyasında.

    node tests/kinovea/replicate.js                    # tabloları yazdır
    node tests/kinovea/replicate.js --md VALIDATION.md # raporun otomatik bölümünü güncelle

## R1 için Kinovea'nın gerçek verisi (isteğe bağlı)

Puig-Diví vd. (2019) veri seti açık lisanslıdır (CC BY 4.0) ama depoya eklenmez. İndirip CSV'ye çevirmek için:

1. https://doi.org/10.5281/zenodo.2843847 adresinden `_Validity and reliability of the Kinovea.xlsx` dosyasını indir.
2. `python3 tests/kinovea/zenodo_to_csv.py "<indirilen>.xlsx" tests/kinovea/data/puig2019.csv`

Veri yoksa R1 testleri atlanır; diğer tüm testler çalışır. Başka bir yol için `KINOVEA_PUIG_CSV` ortam değişkeni kullanılabilir.
