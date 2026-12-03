/**
 * SINERGI Spreadsheet Connector — Google Apps Script (Fase F3, Opsi 1 Copy-Paste Ready)
 *
 * Fitur utama:
 * - Menu kustom "SINERGI": Pratinjau Validasi (Dry-run), Publikasikan ke Dashboard,
 *   Panel Status, Inisialisasi Tab _SINERGI & _SINERGI_LOG, serta Cek Konfigurasi.
 * - Penandatanganan HMAC-SHA256 + Timestamp + Nonce (100% sinkron dengan Backend Go PEP-2).
 * - Polling status run (<= 120 detik) dan navigasi langsung ke sel bermasalah (focusCell).
 * - Pencatatan histori ke tab _SINERGI_LOG (kolom A:F, WIB) dengan sanitasi formula.
 * - Handler onChange dengan debounce >= 3 menit (180 detik) untuk pratinjau otomatis ringan.
 *
 * PENTING: Jangan pernah menaruh secret/URL produksi di kode ini.
 * Simpan di Project Settings -> Script Properties:
 *   - SINERGI_API_BASE_URL     (contoh: https://api-sinergi.bps.go.id)
 *   - SINERGI_WEBHOOK_SECRET   (secret HMAC-SHA256 bersama dengan backend Go)
 */

const SINERGI_SHEET_META = '_SINERGI';
const SINERGI_SHEET_LOG = '_SINERGI_LOG';
const PROP_API_BASE_URL = 'SINERGI_API_BASE_URL';
const PROP_WEBHOOK_SECRET = 'SINERGI_WEBHOOK_SECRET';
const DOC_PROP_LAST_RUN = 'SINERGI_LAST_RUN_JSON';
const DOC_PROP_LAST_ONCHANGE_MS = 'SINERGI_LAST_ONCHANGE_MS';
const DOC_PROP_LOGGED_TERMINAL = 'SINERGI_LOGGED_TERMINAL_KEY';

const DEBOUNCE_INTERVAL_MS = 3 * 60 * 1000; // 3 menit (180 detik)
const MAX_POLL_DURATION_MS = 120 * 1000; // 120 detik
const MAX_WEBHOOK_PAYLOAD_BYTES = 16 * 1024; // 16 KB (ROLES_PERMISSIONS.md §3.2)
const MAX_LOG_ROWS = 200;

const TERMINAL_SYNC_STATUSES = [
  'SUCCESS',
  'SKIPPED_NO_CHANGE',
  'FAILED_VALIDATION',
  'FAILED_SCHEMA_DRIFT',
  'FAILED_SOURCE',
  'FAILED_INTERNAL',
  'BLOCKED_DRAFT',
  'INTERRUPTED',
];

// ---------------------------------------------------------------------------
// 1. Menu & Aksi Utama UI Google Sheets
// ---------------------------------------------------------------------------

/**
 * Menambahkan menu kustom SINERGI setiap kali spreadsheet dibuka.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SINERGI')
    .addItem('Pratinjau Validasi (Dry-run)', 'sinergiTriggerDryRun')
    .addItem('Publikasikan ke Dashboard', 'sinergiTriggerPublish')
    .addItem('Buka Panel Status SINERGI', 'sinergiOpenSidebar')
    .addSeparator()
    .addItem('Siapkan Tab _SINERGI & _SINERGI_LOG', 'sinergiInitControlSheets')
    .addItem('Cek Konfigurasi Konektor', 'sinergiCheckConfig')
    .addToUi();
}

/**
 * Memicu Pratinjau Validasi (Dry-run) tanpa mengubah versi publik di dashboard.
 */
function sinergiTriggerDryRun() {
  return executeSinergiAction_('validate', 'Menu: Dry-run', false);
}

/**
 * Memicu Publikasi ke Dashboard setelah dialog konfirmasi eksplisit oleh PJ Rilis.
 */
function sinergiTriggerPublish() {
  return executeSinergiAction_('publish', 'Menu: Publikasikan', true);
}

/**
 * Membuka Sidebar.html untuk memantau status validasi & menavigasi koordinat sel.
 */
function sinergiOpenSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('SINERGI — Panel Publikasi')
    .setWidth(360);
  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Dipanggil dari Sidebar.html untuk menjalankan Dry-run atau Publish tanpa menutup panel.
 */
function sinergiRunFromSidebar(eventType) {
  const normalized = String(eventType || '').toLowerCase().trim();
  if (normalized !== 'validate' && normalized !== 'publish') {
    return { ok: false, message: 'Jenis aksi tidak valid.' };
  }
  const triggerLabel = normalized === 'publish' ? 'Sidebar: Publikasikan' : 'Sidebar: Dry-run';
  return dispatchWebhookCore_(normalized, triggerLabel);
}

/**
 * Mengambil state run terakhir & ringkasan metadata _SINERGI saat Sidebar dibuka.
 */
function sinergiGetSidebarState() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const metaResult = readSinergiMetaFromSpreadsheet_(ss);
  const config = getConnectorConfig_();
  const lastRunRaw = PropertiesService.getDocumentProperties().getProperty(DOC_PROP_LAST_RUN);
  let lastRun = null;
  if (lastRunRaw) {
    try {
      lastRun = JSON.parse(lastRunRaw);
    } catch (_err) {
      lastRun = null;
    }
  }

  return {
    configured: Boolean(config.baseUrl && config.secret),
    actorEmail: getActiveActorEmail_(),
    metaOk: metaResult.ok,
    metaError: metaResult.error || '',
    meta: metaResult.meta || null,
    lastRun: lastRun,
    maxPollDurationMs: MAX_POLL_DURATION_MS,
  };
}

/**
 * Menyiapkan tab kontrol _SINERGI dan _SINERGI_LOG jika belum ada (tidak menimpa data lama).
 */
function sinergiInitControlSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  const created = [];

  let metaSheet = ss.getSheetByName(SINERGI_SHEET_META);
  if (!metaSheet) {
    metaSheet = ss.insertSheet(SINERGI_SHEET_META);
    const defaultRows = [
      ['source_key', 'src_pdrb_sulsel_2026', 'WAJIB — Cocokkan dengan config/sources/*.yaml (kunci untuk Tim IT)'],
      ['status_publikasi', 'Draft', 'WAJIB — Ubah ke Published hanya saat siap tayang (kunci khusus PJ Rilis)'],
      ['periode_rilis', '2026-TW1', 'WAJIB — Contoh: 2025 atau 2026-TW1'],
      ['jadwal_rilis', '', 'OPSIONAL — Kosong = tayang segera; atau YYYY-MM-DD HH:MM WIB untuk embargo'],
      ['catatan_rilis', '', 'OPSIONAL — Catatan singkat rilis (maks 500 karakter)'],
      ['sheet_dipublikasikan', 'PDRB', 'WAJIB — Daftar nama tab data dipisah koma (mis. LU_ADHB, LU_ADHK)'],
    ];
    metaSheet.getRange(1, 1, defaultRows.length, 3).setValues(defaultRows);
    metaSheet.getRange('A1:A6').setFontWeight('bold').setBackground('#EBF3FA');
    metaSheet.getRange('C1:C6').setFontColor('#475569').setFontStyle('italic');
    metaSheet.setColumnWidth(1, 190);
    metaSheet.setColumnWidth(2, 240);
    metaSheet.setColumnWidth(3, 420);
    created.push(SINERGI_SHEET_META);
  }

  let logSheet = ss.getSheetByName(SINERGI_SHEET_LOG);
  if (!logSheet) {
    logSheet = ss.insertSheet(SINERGI_SHEET_LOG);
    const headers = [[
      'Waktu (WIB)',
      'Pemicu',
      'Status',
      'Sync Run ID',
      'Baris Diproses',
      'Ringkasan / Referensi Sel Bermasalah',
    ]];
    logSheet.getRange(1, 1, 1, 6).setValues(headers);
    logSheet.getRange('A1:F1').setFontWeight('bold').setBackground('#004A8F').setFontColor('#FFFFFF');
    logSheet.setFrozenRows(1);
    logSheet.setColumnWidth(1, 175);
    logSheet.setColumnWidth(2, 150);
    logSheet.setColumnWidth(3, 170);
    logSheet.setColumnWidth(4, 170);
    logSheet.setColumnWidth(5, 115);
    logSheet.setColumnWidth(6, 420);
    created.push(SINERGI_SHEET_LOG);
  }

  if (created.length === 0) {
    ui.alert('SINERGI', 'Tab _SINERGI dan _SINERGI_LOG sudah tersedia. Tidak ada data yang diubah.', ui.ButtonSet.OK);
    return;
  }

  ui.alert(
    'SINERGI — Tab Kontrol Siap',
    'Berhasil membuat tab: ' + created.join(', ') +
      '.\n\nLangkah berikutnya:\n' +
      '1. Lengkapi nilai pada kolom B tab _SINERGI.\n' +
      '2. Pasang Protected Range pada _SINERGI!B1 (Tim IT) dan _SINERGI!B2 (PJ Rilis).',
    ui.ButtonSet.OK
  );
}

/**
 * Memeriksa kelengkapan konfigurasi Script Properties & tab _SINERGI tanpa membocorkan secret.
 */
function sinergiCheckConfig() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cfg = getConnectorConfig_();
  const metaRes = readSinergiMetaFromSpreadsheet_(ss);

  const lines = [
    'URL API SINERGI: ' + (cfg.baseUrl ? cfg.baseUrl : 'BELUM DIISI (Script Properties: ' + PROP_API_BASE_URL + ')'),
    'Webhook Secret: ' + (cfg.secret ? 'TERPASANG (tersembunyi)' : 'BELUM DIISI (Script Properties: ' + PROP_WEBHOOK_SECRET + ')'),
    'Email Aktif: ' + (getActiveActorEmail_() || '(tidak terdeteksi — pastikan login akun Google Workspace)'),
    'Tab _SINERGI: ' + (metaRes.ok ? 'VALID (source_key=' + metaRes.meta.sourceKey + ', status=' + metaRes.meta.statusPublikasi + ')' : 'PERLU PERBAIKAN — ' + metaRes.error),
  ];

  ui.alert('SINERGI — Status Konfigurasi', lines.join('\n'), ui.ButtonSet.OK);
}

// ---------------------------------------------------------------------------
// 2. Eksekusi Webhook, Polling Status, Focus Cell, & Debounce onChange
// ---------------------------------------------------------------------------

function executeSinergiAction_(eventType, triggerLabel, requireConfirm) {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const metaRes = readSinergiMetaFromSpreadsheet_(ss);

  if (!metaRes.ok) {
    ui.alert('SINERGI — Tab _SINERGI Belum Siap', metaRes.error, ui.ButtonSet.OK);
    return { ok: false, message: metaRes.error };
  }

  if (requireConfirm) {
    const meta = metaRes.meta;
    if (String(meta.statusPublikasi || '').trim().toLowerCase() !== 'published') {
      ui.alert(
        'SINERGI — Status Masih Draft',
        'Sel _SINERGI!B2 (status_publikasi) saat ini bernilai "' + (meta.statusPublikasi || 'kosong') +
          '".\n\nUbah ke "Published" oleh PJ Rilis sebelum memublikasikan ke dashboard, ' +
          'atau gunakan menu "Pratinjau Validasi (Dry-run)" untuk mengecek data terlebih dahulu.',
        ui.ButtonSet.OK
      );
      return { ok: false, message: 'status_publikasi bukan Published.' };
    }

    const scheduleText = meta.jadwalRilis ? meta.jadwalRilis : 'Segera setelah validasi lulus';
    const confirmMsg =
      'Anda akan memublikasikan data ke dashboard publik SINERGI:\n\n' +
      '• Source Key: ' + meta.sourceKey + '\n' +
      '• Periode Rilis: ' + (meta.periodeRilis || '-') + '\n' +
      '• Jadwal Tayang: ' + scheduleText + '\n' +
      '• Sheet Dipublikasikan: ' + meta.publishedSheets.join(', ') + '\n\n' +
      'Lanjutkan publikasi?';

    const answer = ui.alert('Konfirmasi Publikasi SINERGI', confirmMsg, ui.ButtonSet.YES_NO);
    if (answer !== ui.Button.YES) {
      return { ok: false, cancelled: true, message: 'Publikasi dibatalkan pengguna.' };
    }
  }

  const result = dispatchWebhookCore_(eventType, triggerLabel);
  sinergiOpenSidebar();

  if (!result.ok) {
    ui.alert('SINERGI — Gagal Mengirim Permintaan', result.message, ui.ButtonSet.OK);
  }
  return result;
}

/**
 * Mengirim sinyal webhook bertanda tangan HMAC-SHA256 ke POST /api/v1/webhooks/gsheets.
 */
function dispatchWebhookCore_(eventType, triggerLabel) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const cfg = getConnectorConfig_();
  if (!cfg.baseUrl || !cfg.secret) {
    return {
      ok: false,
      message: 'Konfigurasi belum lengkap. Isi SINERGI_API_BASE_URL dan SINERGI_WEBHOOK_SECRET di Project Settings -> Script Properties.',
    };
  }

  const metaRes = readSinergiMetaFromSpreadsheet_(ss);
  if (!metaRes.ok) {
    return { ok: false, message: metaRes.error };
  }

  const meta = metaRes.meta;
  const actorEmail = getActiveActorEmail_();
  const payloadObj = {
    source_key: meta.sourceKey,
    event: eventType,
    actor_email: actorEmail,
    spreadsheet_id: ss.getId(),
  };

  if (meta.jadwalRilis) {
    const isoDate = formatJadwalRilisToISO(meta.jadwalRilis);
    if (isoDate) {
      payloadObj.publish_at = isoDate;
    }
  }

  const rawBody = JSON.stringify(payloadObj);
  if (rawBody.length > MAX_WEBHOOK_PAYLOAD_BYTES) {
    return { ok: false, message: 'Ukuran payload webhook melebihi batas 16 KB.' };
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = Utilities.getUuid();
  const signature = computeWebhookSignature(cfg.secret, timestamp, nonce, rawBody);
  const endpoint = cfg.baseUrl + '/api/v1/webhooks/gsheets';

  let resp;
  try {
    resp = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      payload: rawBody,
      headers: {
        'X-Sinergi-Timestamp': timestamp,
        'X-Sinergi-Nonce': nonce,
        'X-Sinergi-Signature': signature,
      },
      muteHttpExceptions: true,
    });
  } catch (err) {
    const errMsg = 'Gagal menghubungi server SINERGI: ' + (err && err.message ? err.message : String(err));
    appendSinergiLog_(ss, triggerLabel, 'FAILED_CONNECT', '-', '-', errMsg);
    return { ok: false, message: errMsg };
  }

  const code = resp.getResponseCode();
  const bodyText = resp.getContentText() || '';
  const parsed = safeJsonParse_(bodyText);

  if (code === 202 || code === 200) {
    const runId = (parsed && parsed.sync_run_id) ? String(parsed.sync_run_id) : '-';
    const status = (parsed && parsed.status) ? String(parsed.status) : 'QUEUED';
    const runRecord = {
      runId: runId,
      sourceKey: meta.sourceKey,
      event: eventType,
      trigger: triggerLabel,
      status: status,
      startedAtMs: Date.now(),
    };
    PropertiesService.getDocumentProperties().setProperty(DOC_PROP_LAST_RUN, JSON.stringify(runRecord));
    appendSinergiLog_(ss, triggerLabel, status, runId, '-', 'Permintaan diterima server (' + eventType + ').');
    return { ok: true, runId: runId, status: status, message: 'Permintaan berhasil dikirim.' };
  }

  const detail = (parsed && parsed.detail) ? String(parsed.detail) : ('HTTP ' + code);
  let friendly = 'Server menolak permintaan (' + code + '): ' + detail;
  if (code === 401) {
    friendly = 'Autentikasi webhook ditolak (401). Periksa SINERGI_WEBHOOK_SECRET di Script Properties.';
  } else if (code === 403) {
    friendly = 'Akses publikasi ditolak (403). Email "' + (actorEmail || 'tidak diketahui') +
      '" belum terdaftar dalam release_officers. Gunakan Pratinjau Validasi atau hubungi Tim IT.';
  } else if (code === 429) {
    friendly = 'Terlalu banyak permintaan (429). Tunggu 1 menit lalu coba kembali.';
  }

  appendSinergiLog_(ss, triggerLabel, 'HTTP_' + code, '-', '-', friendly);
  return { ok: false, statusCode: code, message: friendly };
}

/**
 * Polling status eksekusi sync run untuk Sidebar.html (maksimal 120 detik dari sisi klien).
 */
function sinergiPollRunStatus(runId) {
  const cleanRunId = String(runId || '').trim();
  if (!cleanRunId) {
    return { ok: false, terminal: true, message: 'Run ID kosong.' };
  }

  const cfg = getConnectorConfig_();
  if (!cfg.baseUrl || !cfg.secret) {
    return { ok: false, terminal: true, message: 'Konfigurasi Script Properties belum lengkap.' };
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = computeRunStatusSignature(cfg.secret, cleanRunId, timestamp);
  const endpoint = cfg.baseUrl + '/api/v1/webhooks/gsheets/runs/' + encodeURIComponent(cleanRunId);

  let resp;
  try {
    resp = UrlFetchApp.fetch(endpoint, {
      method: 'get',
      headers: {
        'X-Sinergi-Timestamp': timestamp,
        'X-Sinergi-Signature': signature,
      },
      muteHttpExceptions: true,
    });
  } catch (err) {
    return {
      ok: false,
      terminal: false,
      message: 'Koneksi polling terputus sementara: ' + (err && err.message ? err.message : String(err)),
    };
  }

  const code = resp.getResponseCode();
  const parsed = safeJsonParse_(resp.getContentText() || '');

  if (code !== 200 || !parsed) {
    const detail = (parsed && parsed.detail) ? String(parsed.detail) : ('HTTP ' + code);
    return {
      ok: false,
      terminal: code === 401 || code === 404,
      message: 'Gagal mengambil status run (' + code + '): ' + detail,
    };
  }

  const status = String(parsed.status || 'RUNNING');
  const terminal = isTerminalSyncStatus(status);
  const issues = Array.isArray(parsed.issues) ? parsed.issues : [];
  const issueCount = typeof parsed.issue_count === 'number' ? parsed.issue_count : issues.length;

  if (terminal) {
    recordTerminalRunLogOnce_(cleanRunId, status, issueCount, issues);
  }

  return {
    ok: true,
    terminal: terminal,
    runId: cleanRunId,
    sourceKey: String(parsed.source_key || ''),
    status: status,
    issueCount: issueCount,
    issues: issues,
    updatedAt: String(parsed.updated_at || ''),
  };
}

/**
 * Memindahkan kursor aktif Google Sheets langsung ke sel bermasalah saat pengguna mengklik
 * koordinat sel di Sidebar.html (contoh: "'LU_ADHK'!C5" atau sheetName + cellCoord).
 */
function sinergiFocusCell(cellRef, fallbackSheetName) {
  const parsed = parseCellRef(cellRef, fallbackSheetName);
  if (!parsed.ok) {
    return { ok: false, message: 'Format koordinat sel tidak valid: ' + String(cellRef || '') };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(parsed.sheetName);
  if (!sheet) {
    return { ok: false, message: 'Tab "' + parsed.sheetName + '" tidak ditemukan di spreadsheet ini.' };
  }

  try {
    sheet.activate();
    const range = sheet.getRange(parsed.cellCoord);
    range.activate();
    return { ok: true, sheetName: parsed.sheetName, cellCoord: parsed.cellCoord };
  } catch (err) {
    return {
      ok: false,
      message: 'Gagal memilih sel ' + parsed.cellCoord + ' pada tab ' + parsed.sheetName + ': ' +
        (err && err.message ? err.message : String(err)),
    };
  }
}

/**
 * Handler opsional untuk installable trigger onChange dengan debounce >= 3 menit.
 * Hanya memicu event "validate" (dry-run), tidak pernah memublikasikan otomatis tanpa PJ Rilis.
 */
function sinergiOnChange(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    return;
  }

  const activeSheet = ss.getActiveSheet();
  if (activeSheet && activeSheet.getName() === SINERGI_SHEET_LOG) {
    return; // abaikan perubahan yang berasal dari penulisan log
  }

  const docProps = PropertiesService.getDocumentProperties();
  const lastMs = Number(docProps.getProperty(DOC_PROP_LAST_ONCHANGE_MS) || '0');
  const nowMs = Date.now();
  if (shouldDebounceOnChange(lastMs, nowMs, DEBOUNCE_INTERVAL_MS)) {
    return;
  }

  const metaRes = readSinergiMetaFromSpreadsheet_(ss);
  if (!metaRes.ok) {
    return;
  }

  docProps.setProperty(DOC_PROP_LAST_ONCHANGE_MS, String(nowMs));
  const changeType = e && e.changeType ? String(e.changeType) : 'EDIT';
  dispatchWebhookCore_('validate', 'Trigger onChange (' + changeType + ')');
}

// ---------------------------------------------------------------------------
// 3. Helper Internal & Fungsi Murni (Teruji Unit di Node/Vitest)
// ---------------------------------------------------------------------------

function getConnectorConfig_() {
  const props = PropertiesService.getScriptProperties();
  const rawUrl = String(props.getProperty(PROP_API_BASE_URL) || '').trim();
  const baseUrl = rawUrl.replace(/\/+$/, '');
  const secret = String(props.getProperty(PROP_WEBHOOK_SECRET) || '').trim();
  return { baseUrl: baseUrl, secret: secret };
}

function getActiveActorEmail_() {
  try {
    return String(Session.getActiveUser().getEmail() || '').trim();
  } catch (_err) {
    return '';
  }
}

function readSinergiMetaFromSpreadsheet_(ss) {
  const sheet = ss.getSheetByName(SINERGI_SHEET_META);
  if (!sheet) {
    return {
      ok: false,
      error: 'Tab kontrol "_SINERGI" tidak ditemukan. Jalankan menu SINERGI -> Siapkan Tab _SINERGI & _SINERGI_LOG.',
    };
  }
  const lastRow = Math.min(Math.max(sheet.getLastRow(), 1), 30);
  const values = sheet.getRange(1, 1, lastRow, 2).getDisplayValues();
  return parseSinergiRows(values);
}

function recordTerminalRunLogOnce_(runId, status, issueCount, issues) {
  const docProps = PropertiesService.getDocumentProperties();
  const dedupKey = runId + ':' + status;
  if (docProps.getProperty(DOC_PROP_LOGGED_TERMINAL) === dedupKey) {
    return;
  }
  docProps.setProperty(DOC_PROP_LOGGED_TERMINAL, dedupKey);

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    return;
  }

  const sampleRefs = [];
  for (let i = 0; i < Math.min(issues.length, 5); i++) {
    const iss = issues[i];
    const ref = iss.cell_coord || iss.cell_ref || iss.sheet_name || '';
    sampleRefs.push(iss.rule_code + (ref ? ' (' + ref + ')' : ''));
  }

  let summary = 'Selesai tanpa isu.';
  if (issueCount > 0) {
    summary = issueCount + ' isu: ' + sampleRefs.join('; ');
    if (issueCount > 5) {
      summary += ' (+' + (issueCount - 5) + ' lainnya)';
    }
  }
  appendSinergiLog_(ss, 'Polling Hasil', status, runId, String(issueCount) + ' isu', summary);
}

function appendSinergiLog_(ss, trigger, status, runId, rowsProcessed, summary) {
  let logSheet = ss.getSheetByName(SINERGI_SHEET_LOG);
  if (!logSheet) {
    return;
  }

  const timeStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss') + ' WIB';
  const row = [
    sanitizeLogCell(timeStr),
    sanitizeLogCell(trigger),
    sanitizeLogCell(status),
    sanitizeLogCell(runId),
    sanitizeLogCell(rowsProcessed),
    sanitizeLogCell(summary),
  ];

  logSheet.appendRow(row);

  // Jaga jumlah baris log agar tidak membengkak (> MAX_LOG_ROWS)
  const totalRows = logSheet.getLastRow();
  if (totalRows > MAX_LOG_ROWS + 1) {
    logSheet.deleteRows(2, totalRows - (MAX_LOG_ROWS + 1));
  }
}

function safeJsonParse_(text) {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (_err) {
    return null;
  }
}

/**
 * Mengonversi array byte bertanda (signed byte Apps Script) ke string hex huruf kecil.
 */
function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/**
 * Menghitung header X-Sinergi-Signature untuk POST /api/v1/webhooks/gsheets.
 * Format kanonik (sinkron dengan Go SignWebhookPayload): "{timestamp}.{nonce}.{rawBody}"
 */
function computeWebhookSignature(secret, timestamp, nonce, rawBody, hmacProvider) {
  const canonical = String(timestamp) + '.' + String(nonce) + '.' + String(rawBody);
  if (typeof hmacProvider === 'function') {
    return 'sha256=' + hmacProvider(secret, canonical);
  }
  const digest = Utilities.computeHmacSha256Signature(canonical, secret, Utilities.Charset.UTF_8);
  return 'sha256=' + bytesToHex(digest);
}

/**
 * Menghitung header X-Sinergi-Signature untuk GET /api/v1/webhooks/gsheets/runs/{id}.
 * Format kanonik (sinkron dengan Go SignRunStatusRequest): "{runId}:{timestamp}"
 */
function computeRunStatusSignature(secret, runId, timestamp, hmacProvider) {
  const canonical = String(runId) + ':' + String(timestamp);
  if (typeof hmacProvider === 'function') {
    return 'sha256=' + hmacProvider(secret, canonical);
  }
  const digest = Utilities.computeHmacSha256Signature(canonical, secret, Utilities.Charset.UTF_8);
  return 'sha256=' + bytesToHex(digest);
}

/**
 * Mem-parse baris kunci-nilai (Kolom A:B) dari tab _SINERGI.
 */
function parseSinergiRows(rows) {
  const kv = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) {
      continue;
    }
    const key = String(row[0] || '').trim().toLowerCase();
    const val = row.length > 1 ? String(row[1] || '').trim() : '';
    if (key) {
      kv[key] = val;
    }
  }

  const sourceKey = kv['source_key'] || '';
  const statusPublikasi = kv['status_publikasi'] || '';
  const periodeRilis = kv['periode_rilis'] || '';
  const jadwalRilis = kv['jadwal_rilis'] || '';
  const catatanRilis = kv['catatan_rilis'] || '';
  const rawSheets = kv['sheet_dipublikasikan'] || '';
  const publishedSheets = rawSheets
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; });

  if (!sourceKey) {
    return { ok: false, error: 'Sel _SINERGI!B1 (source_key) wajib diisi.' };
  }
  if (publishedSheets.length === 0) {
    return { ok: false, error: 'Sel _SINERGI!B6 (sheet_dipublikasikan) wajib berisi minimal 1 nama sheet.' };
  }

  return {
    ok: true,
    meta: {
      sourceKey: sourceKey,
      statusPublikasi: statusPublikasi,
      periodeRilis: periodeRilis,
      jadwalRilis: jadwalRilis,
      catatanRilis: catatanRilis,
      publishedSheets: publishedSheets,
    },
  };
}

/**
 * Mem-parse koordinat sel eksak berformat "'Sheet'!C5", "Sheet!C5", atau ("C5", fallbackSheetName).
 */
function parseCellRef(cellRef, fallbackSheetName) {
  const raw = String(cellRef || '').trim();
  if (!raw) {
    return { ok: false };
  }

  const bangIdx = raw.lastIndexOf('!');
  let sheetName = String(fallbackSheetName || '').trim();
  let coord = raw;

  if (bangIdx !== -1) {
    sheetName = raw.slice(0, bangIdx).trim();
    if (sheetName.startsWith("'") && sheetName.endsWith("'") && sheetName.length >= 2) {
      sheetName = sheetName.slice(1, -1).replace(/''/g, "'");
    }
    coord = raw.slice(bangIdx + 1).trim();
  }

  if (!sheetName || !/^[A-Za-z]{1,3}[1-9][0-9]*(?::[A-Za-z]{1,3}[1-9][0-9]*)?$/.test(coord)) {
    return { ok: false };
  }

  return { ok: true, sheetName: sheetName, cellCoord: coord.toUpperCase() };
}

/**
 * Mengembalikan true jika event onChange masih dalam masa tunggu debounce (>= 3 menit).
 */
function shouldDebounceOnChange(lastTimestampMs, nowMs, intervalMs) {
  const windowMs = typeof intervalMs === 'number' && intervalMs > 0 ? intervalMs : DEBOUNCE_INTERVAL_MS;
  if (!lastTimestampMs || lastTimestampMs <= 0) {
    return false;
  }
  return (nowMs - lastTimestampMs) < windowMs;
}

/**
 * Menentukan apakah status sync run sudah mencapai status akhir (berhenti polling).
 */
function isTerminalSyncStatus(status) {
  return TERMINAL_SYNC_STATUSES.indexOf(String(status || '').trim().toUpperCase()) !== -1;
}

/**
 * Mencegah formula injection saat menulis teks ke tab _SINERGI_LOG.
 */
function sanitizeLogCell(value) {
  const s = String(value === null || value === undefined ? '' : value);
  if (s.length === 0) {
    return '';
  }
  const first = s.charAt(0);
  if (first === '=' || first === '+' || first === '@' || first === '\t' || first === '\r') {
    return "'" + s;
  }
  if (first === '-' && !/^-[0-9]+(\.[0-9]+)?$/.test(s)) {
    return "'" + s;
  }
  return s;
}

/**
 * Mengonversi format jadwal rilis "YYYY-MM-DD HH:MM WIB" (atau WITA/WIT/ISO) ke RFC3339.
 */
function formatJadwalRilisToISO(raw) {
  const text = String(raw || '').trim();
  if (!text) {
    return '';
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(text)) {
    return text;
  }
  const m = text.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?::(\d{2}))?\s*(WIB|WITA|WIT)?$/i);
  if (!m) {
    return '';
  }
  const tz = (m[4] || 'WIB').toUpperCase();
  const offset = tz === 'WITA' ? '+08:00' : (tz === 'WIT' ? '+09:00' : '+07:00');
  const sec = m[3] || '00';
  return m[1] + 'T' + m[2] + ':' + sec + offset;
}

// Guard aman untuk pengujian unit lokal (diabaikan di runtime Google Apps Script V8).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEBOUNCE_INTERVAL_MS: DEBOUNCE_INTERVAL_MS,
    MAX_POLL_DURATION_MS: MAX_POLL_DURATION_MS,
    bytesToHex: bytesToHex,
    computeWebhookSignature: computeWebhookSignature,
    computeRunStatusSignature: computeRunStatusSignature,
    parseSinergiRows: parseSinergiRows,
    parseCellRef: parseCellRef,
    shouldDebounceOnChange: shouldDebounceOnChange,
    isTerminalSyncStatus: isTerminalSyncStatus,
    sanitizeLogCell: sanitizeLogCell,
    formatJadwalRilisToISO: formatJadwalRilisToISO,
  };
}
