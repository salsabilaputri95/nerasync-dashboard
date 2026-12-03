import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadAppsScriptModule() {
  const codePath = path.join(__dirname, 'Code.gs');
  const source = fs.readFileSync(codePath, 'utf8');
  const sandbox = {
    module: { exports: {} },
    exports: {},
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    RegExp,
    encodeURIComponent,
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      computeHmacSha256Signature(canonical, secret) {
        const buf = crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest();
        // Simulasikan signed byte array (-128..127) persis seperti Google Apps Script Utilities
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'Code.gs' });
  return sandbox.module.exports;
}

const gas = loadAppsScriptModule();

test('HMAC-SHA256 webhook & polling signature matches Go backend canonical format', () => {
  const secret = 'test-hmac-key-sinergi';
  const ts = '1777629600';
  const nonce = '550e8400-e29b-41d4-a716-446655440000';
  const body = '{"source_key":"src_pdrb_sulsel","event":"publish","actor_email":"pj@bps.go.id"}';

  const expectedWebhook =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(`${ts}.${nonce}.${body}`, 'utf8').digest('hex');
  assert.equal(gas.computeWebhookSignature(secret, ts, nonce, body), expectedWebhook);

  const runId = 'run-2026-001';
  const expectedPoll =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(`${runId}:${ts}`, 'utf8').digest('hex');
  assert.equal(gas.computeRunStatusSignature(secret, runId, ts), expectedPoll);
});

test('parseCellRef parses quoted, unquoted, range, and fallback sheet coordinates safely', () => {
  assert.deepEqual(structuredClone(gas.parseCellRef("'LU_ADHK'!c5")), {
    ok: true,
    sheetName: 'LU_ADHK',
    cellCoord: 'C5',
  });
  assert.deepEqual(structuredClone(gas.parseCellRef('PDRB_KABKOTA!B11')), {
    ok: true,
    sheetName: 'PDRB_KABKOTA',
    cellCoord: 'B11',
  });
  assert.deepEqual(structuredClone(gas.parseCellRef("'Tab Dengan Spasi'!AA24")), {
    ok: true,
    sheetName: 'Tab Dengan Spasi',
    cellCoord: 'AA24',
  });
  assert.deepEqual(structuredClone(gas.parseCellRef('D7', 'LU_ADHB')), {
    ok: true,
    sheetName: 'LU_ADHB',
    cellCoord: 'D7',
  });
  assert.equal(gas.parseCellRef('INVALID_REF').ok, false);
  assert.equal(gas.parseCellRef("'LU_ADHK'!DROP TABLE").ok, false);
});

test('parseSinergiRows extracts _SINERGI metadata and enforces required fields', () => {
  const valid = structuredClone(
    gas.parseSinergiRows([
      ['source_key', 'src_pdrb_sulsel_2026'],
      ['status_publikasi', 'Published'],
      ['periode_rilis', '2026-TW1'],
      ['jadwal_rilis', '2026-05-05 11:00 WIB'],
      ['catatan_rilis', 'Rilis perdana'],
      ['sheet_dipublikasikan', 'PDRB, LU_ADHB, LU_ADHK'],
    ])
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.meta.sourceKey, 'src_pdrb_sulsel_2026');
  assert.equal(valid.meta.statusPublikasi, 'Published');
  assert.deepEqual(valid.meta.publishedSheets, ['PDRB', 'LU_ADHB', 'LU_ADHK']);

  const missingKey = gas.parseSinergiRows([['status_publikasi', 'Published']]);
  assert.equal(missingKey.ok, false);

  const missingSheets = gas.parseSinergiRows([['source_key', 'src_ok']]);
  assert.equal(missingSheets.ok, false);
});

test('shouldDebounceOnChange enforces >= 3 minute (180s) cooldown window', () => {
  assert.equal(gas.DEBOUNCE_INTERVAL_MS, 180000);
  assert.equal(gas.MAX_POLL_DURATION_MS, 120000);

  const t0 = 1_700_000_000_000;
  assert.equal(gas.shouldDebounceOnChange(0, t0), false);
  assert.equal(gas.shouldDebounceOnChange(t0, t0 + 179_999), true);
  assert.equal(gas.shouldDebounceOnChange(t0, t0 + 180_000), false);
});

test('isTerminalSyncStatus distinguishes running states vs terminal states', () => {
  assert.equal(gas.isTerminalSyncStatus('QUEUED'), false);
  assert.equal(gas.isTerminalSyncStatus('RUNNING'), false);
  for (const st of [
    'SUCCESS',
    'SKIPPED_NO_CHANGE',
    'FAILED_VALIDATION',
    'FAILED_SCHEMA_DRIFT',
    'FAILED_SOURCE',
    'FAILED_INTERNAL',
    'BLOCKED_DRAFT',
    'INTERRUPTED',
  ]) {
    assert.equal(gas.isTerminalSyncStatus(st), true);
  }
});

test('sanitizeLogCell prevents formula injection while preserving plain numbers', () => {
  assert.equal(gas.sanitizeLogCell('=CMD()'), "'=CMD()");
  assert.equal(gas.sanitizeLogCell('+1+2'), "'+1+2");
  assert.equal(gas.sanitizeLogCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(gas.sanitizeLogCell('-alert'), "'-alert");
  assert.equal(gas.sanitizeLogCell('-1.25'), '-1.25');
  assert.equal(gas.sanitizeLogCell('SUCCESS'), 'SUCCESS');
});

test('formatJadwalRilisToISO converts WIB/WITA/WIT timestamps to RFC3339', () => {
  assert.equal(gas.formatJadwalRilisToISO('2026-05-05 11:00 WIB'), '2026-05-05T11:00:00+07:00');
  assert.equal(gas.formatJadwalRilisToISO('2026-05-05 11:00 WITA'), '2026-05-05T11:00:00+08:00');
  assert.equal(gas.formatJadwalRilisToISO('2026-05-05T11:00:00+08:00'), '2026-05-05T11:00:00+08:00');
  assert.equal(gas.formatJadwalRilisToISO(''), '');
});

test('appsscript.json enforces least-privilege OAuth scopes', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'appsscript.json'), 'utf8'));
  assert.equal(manifest.runtimeVersion, 'V8');
  assert.equal(manifest.timeZone, 'Asia/Jakarta');
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/spreadsheets.currentonly',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.container.ui',
    'https://www.googleapis.com/auth/userinfo.email',
  ]);
});
