#!/usr/bin/env python3
"""Puig-Diví vd. (2019) açık veri setini (Zenodo 10.5281/zenodo.2843847, CC BY 4.0) CSV'ye çevirir.
Kullanım:  python3 tests/kinovea/zenodo_to_csv.py "<indirilen>.xlsx" tests/kinovea/data/puig2019.csv
Yalnız standart kütüphane. Veri dosyası depoya eklenmez (.gitignore)."""
import csv, re, sys, zipfile, xml.etree.ElementTree as ET

M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def first_sheet(path):
    z = zipfile.ZipFile(path)
    ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).iter(M + 'si'):
            ss.append(''.join(t.text or '' for t in si.iter(M + 't')))
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheet = next(wb.iter(M + 'sheet'))
    target = rels[sheet.get(R + 'id')].lstrip('/')
    target = target if target.startswith('xl/') else 'xl/' + target
    rows = {}
    for c in ET.fromstring(z.read(target)).iter(M + 'c'):
        v = c.find(M + 'v')
        if v is None:
            continue
        val = ss[int(v.text)] if c.get('t') == 's' else v.text
        col, row = re.match(r'([A-Z]+)(\d+)', c.get('r')).groups()
        ci = 0
        for ch in col:
            ci = ci * 26 + ord(ch) - 64
        rows.setdefault(int(row), {})[ci - 1] = val
    return [[rows[r].get(i, '') for i in range(max(rows[r]) + 1)] for r in sorted(rows)]


def main(src, dst):
    rows = first_sheet(src)
    head = rows[0]
    ix = {h: i for i, h in enumerate(head)}
    need = ['Tipus', 'No', 'Observador', 'Repeticio', 'Perspectiva', 'Valor', 'Valor real']
    with open(dst, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['axis', 'point', 'observer', 'trial', 'perspective', 'measured_mm', 'real_mm'])
        for r in rows[1:]:
            if len(r) > ix['Valor real'] and r[ix['Tipus']] in ('X', 'Y'):
                w.writerow([r[ix[k]] for k in need])
    print('yazıldı:', dst, len(rows) - 1, 'satır')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
