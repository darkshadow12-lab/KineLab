// Tüm testleri çalıştır:  node tests/run.js   (Node ≥ 18, python3 gerekli)
const { spawnSync } = require('child_process'), path = require('path');
const r = spawnSync(process.execPath, ['--test', ...require('fs').readdirSync(__dirname).filter(f => f.endsWith('.test.js')).map(f => path.join(__dirname, f))], { stdio: 'inherit' });
process.exit(r.status);
