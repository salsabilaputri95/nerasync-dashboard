# Fixture Uji Anonim Spreadsheet (`FIX-01` s.d. `FIX-05`)

Direktori ini berisi **5 berkas `.xlsx` sintetis/anonim** beserta [manifest.json](./manifest.json) untuk *golden-file testing* pipeline sinkronisasi Go (`services/api/internal/sync`, Fase `F2`) yang mencakup **100% dari `20` `rule_code`** pada spesifikasi `DATA_MODEL.md` §6.2 & `TESTING.md` §3.1B.

> **Penting:** Seluruh angka di dalam berkas `FIX-01` s.d. `FIX-05` adalah **data uji sintetis buatan (*synthetic test data*)** dan **bukan data statistik resmi BPS**. Tidak ada URL spreadsheet internal maupun kredensial pada direktori ini.

| Berkas Fixture | Status Ekspektasi | `rule_code` yang Diuji |
|---|---|---|
| `FIX-01-CLEAN.xlsx` | `SUCCESS` (run ulang → `SKIPPED_NO_CHANGE`) | `0` error — mencakup `LU_ADHB` (*merged header*, `*`, `**`), `LU_ADHK` (`r`), `PENG_ADHB` (`allow_negative` pada `PI`/`NET_EX`), dan `PDRB_KABKOTA` (*stacked multi-block*, header tahun float `2023.0`–`2025.0`, sel kosong `-`, dan alias wilayah). |
| `FIX-02-GATE-DRIFT.xlsx` | `BLOCKED_DRAFT` / `FAILED_SOURCE` / `FAILED_SCHEMA_DRIFT` | `STATUS_NOT_PUBLISHED`, `SOURCE_KEY_MISMATCH`, `SHEET_MISSING`, `HEADER_SIGNATURE_MISMATCH`, `EXTRA_UNMAPPED_COLUMN`. |
| `FIX-03-CELL-ERRORS.xlsx` | `FAILED_VALIDATION` | `CELL_ERROR` (`#REF!`, `#DIV/0!`), `FORMULA_NO_CACHED_VALUE`, `NUMERIC_REQUIRED`, `UNKNOWN_CLASSIFICATION`, `DUPLICATE_OBSERVATION_KEY`, `NEGATIVE_NOT_ALLOWED`. |
| `FIX-04-MATH-CROSSCHECK.xlsx` | `FAILED_VALIDATION` | `AGGREGATE_SUM_MISMATCH`, `SUBCATEGORY_SUM_MISMATCH`, `DISTRIBUTION_SUM_MISMATCH`, `GROWTH_YOY_CROSSCHECK_MISMATCH`, `GROWTH_QTQ_CROSSCHECK_MISMATCH`, `GROWTH_CTC_CROSSCHECK_MISMATCH`. |
| `FIX-05-ANOMALY-PERF.xlsx` | `NEEDS_REVIEW` | `PERIOD_GAP_DETECTED`, `ROW_COUNT_DELTA_ANOMALY`, `HISTORICAL_OUTLIER_SPIKE` *(file uji stres streaming `~20 MB` untuk batas `< 150 MB RSS` digenerate saat runtime tes `F2.8` agar repo Git tetap ringan)*. |
