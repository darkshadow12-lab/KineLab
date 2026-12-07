const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { load, blobBytes } = require('./helpers'); const { U } = load();

describe('CSV', () => {
  const txt = rows => blobBytes(U.csvBlob(rows)).toString('utf8').replace(/^﻿/, '');
  test('Türkçe: ; ayırıcı, virgül ondalık, BOM', () => {
    const b = blobBytes(U.csvBlob([['a', 1.5]])); assert.equal(b[0], 0xEF); assert.equal(txt([['a', 1.5]]), 'a;1,5');
  });
  test('tırnak/ayırıcı kaçışı, null, NaN', () => assert.equal(txt([['x;y', 'q"r', null, NaN]]), '"x;y";"q""r";;'));
});
describe('CRC32 / ZIP', () => {
  test('CRC32 standart vektör', () => assert.equal(U.crc32(Buffer.from('123456789')) >>> 0, 0xCBF43926));
  test('ZIP: python zipfile ile açılır, içerik aynı', () => {
    const z = blobBytes(U.zipBlob([{ name: 'a.txt', data: 'merhaba' }, { name: 'b/c.bin', data: new Uint8Array([1, 2, 3]) }]));
    const f = path.join(os.tmpdir(), 'kl_t.zip'); fs.writeFileSync(f, z);
    const out = execFileSync('python3', ['-c', `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(z.read('a.txt').decode(),list(z.read('b/c.bin')))`, f]).toString().trim();
    assert.equal(out, 'merhaba [1, 2, 3]');
  });
});
describe('XLSX', () => {
  const build = sheets => { const f = path.join(os.tmpdir(), 'kl_t.xlsx'); fs.writeFileSync(f, blobBytes(U.xlsxBlob(sheets))); return f; };
  const py = (f, code) => execFileSync('python3', ['-c', `import zipfile,sys,xml.dom.minidom as m,re\nz=zipfile.ZipFile(sys.argv[1])\n${code}`, f]).toString().trim();
  test('geçerli zip + tüm XML ayrıştırılır', () => {
    const f = build([{ name: 'S1', rows: [['Başlık', 'Değer'], ['ş & <x> "q"', 1.5], [null, NaN]] }]);
    assert.equal(py(f, "assert z.testzip() is None\n[m.parseString(z.read(n)) for n in z.namelist() if n.endswith(('.xml','.rels'))]\nprint('ok')"), 'ok');
  });
  test('metin ve sayı doğru yazılır', () => {
    const f = build([{ name: 'S1', rows: [['ş & <x>', 2.25]] }]);
    const o = py(f, "s=z.read('xl/worksheets/sheet1.xml').decode();print('ş &amp; &lt;x&gt;' in s, '<v>2.25</v>' in s)");
    assert.equal(o, 'True True');
  });
  test('çok sayfa + sayfa adı', () => {
    const f = build([{ name: 'A', rows: [[1]] }, { name: 'B', rows: [[2]] }]);
    assert.equal(py(f, "w=z.read('xl/workbook.xml').decode();print(w.count('<sheet '), 'name=\"A\"' in w, 'name=\"B\"' in w)"), '2 True True');
  });
  test('formulas:true iken "=" ile başlayan metin formül olur', () => {
    const f = build([{ name: 'S', formulas: true, rows: [['=SUM(B1:B2)']] }]);
    assert.equal(py(f, "print('<f>SUM(B1:B2)</f>' in z.read('xl/worksheets/sheet1.xml').decode())"), 'True');
  });
  test('varsayılan: "=" ile başlayan kullanıcı metni düz metin kalır (formül enjeksiyonu yok)', () => {
    const f = build([{ name: 'S', rows: [['=HYPERLINK("http://x","t")']] }]);
    assert.equal(py(f, "s=z.read('xl/worksheets/sheet1.xml').decode();print('<f>' in s, 'HYPERLINK' in s)"), 'False True');
  });
  test('sütun adı', () => { assert.equal(U.colName(0), 'A'); assert.equal(U.colName(25), 'Z'); assert.equal(U.colName(26), 'AA'); assert.equal(U.colName(701), 'ZZ'); assert.equal(U.colName(702), 'AAA'); });
  test('büyük tablo (5000 satır) geçerli', () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [i, i * 0.1, 'x' + i]);
    assert.equal(py(build([{ name: 'B', rows }]), "print(z.read('xl/worksheets/sheet1.xml').decode().count('<row '))"), '5000');
  });
});
