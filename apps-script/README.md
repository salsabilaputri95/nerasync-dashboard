# Panduan 1 Halaman — Konektor Google Sheets SINERGI (Opsi 1: Copy-Paste)

Konektor ini menghubungkan **Google Sheets Tim Neraca** ke backend **SINERGI** secara aman (*Zero-Login*, tanda tangan `HMAC-SHA256`, tanpa akses ke file Drive lain).

> **Prasyarat Format File:** Google Apps Script hanya berjalan pada **Google Sheets native**. Jika file sumber di Google Drive masih berformat `.xlsx`, buka file tersebut lalu klik **File → Save as Google Sheets** satu kali.

---

## 1. Pemasangan Sekali Jadi (5 Menit, Tanpa CLI)

1. Buka Google Sheets sumber data → klik **Extensions (Ekstensi) → Apps Script**.
2. **Aktifkan file manifest:** klik ikon **Project Settings (⚙️)** di bilah kiri → centang **"Show `appsscript.json` manifest file in editor"**.
3. Kembali ke tab **Editor (`<>`)**, lalu salin 3 file dari folder `apps-script/` ini:
   - **`appsscript.json`**: timpa seluruh isinya dengan [`appsscript.json`](./appsscript.json).
   - **`Code.gs`**: timpa seluruh isinya dengan [`Code.gs`](./Code.gs).
   - **`Sidebar.html`**: klik tombol **`+` → HTML**, beri nama persis **`Sidebar`**, lalu tempel isi [`Sidebar.html`](./Sidebar.html).
4. Klik ikon **Save (💾)**.
5. **Isi Konfigurasi Rahasia (Script Properties):**
   - Buka **Project Settings (⚙️) → Script Properties → Edit script properties**.
   - Tambahkan 2 properti berikut (nilai diberikan oleh Tim IT — **jangan tulis langsung di kode**):

   | Property | Contoh Nilai | Keterangan |
   |---|---|---|
   | `SINERGI_API_BASE_URL` | `https://api-sinergi.bps.go.id` | URL dasar API SINERGI tanpa `/` di akhir |
   | `SINERGI_WEBHOOK_SECRET` | *(secret 64-hex dari Tim IT)* | Kunci rahasia HMAC-SHA256 |

6. Muat ulang (*refresh*) tab Google Sheets Anda → menu **SINERGI** akan muncul di bilah atas.
7. Saat pertama kali klik menu **SINERGI**, Google akan meminta izin 4 cakupan minimal (*hanya spreadsheet aktif, panggilan API SINERGI, panel sidebar, & alamat email akun aktif*). Klik **Allow**.

---

## 2. Menyiapkan Tab `_SINERGI` & *Protected Range*

1. Klik menu **SINERGI → Siapkan Tab `_SINERGI` & `_SINERGI_LOG`**.
2. Lengkapi kolom `B` pada tab **`_SINERGI`**:
   - `B1` (`source_key`): isi sesuai kunci sumber di `config/sources/*.yaml`.
   - `B2` (`status_publikasi`): biarkan `Draft` saat penyusunan; ubah ke `Published` **hanya saat siap tayang**.
   - `B3` (`periode_rilis`): contoh `2025` atau `2026-TW1`.
   - `B4` (`jadwal_rilis`): kosongkan agar tayang segera, atau isi `YYYY-MM-DD HH:MM WIB` untuk jadwal embargo.
   - `B5` (`catatan_rilis`): opsional (maks 500 karakter).
   - `B6` (`sheet_dipublikasikan`): nama tab data dipisah koma (contoh: `PDRB` atau `LU_ADHB, LU_ADHK`).
3. **Kunci Sel Sensitif (*Protected Range*):**
   - Klik kanan sel **`_SINERGI!B1`** → *Protect range* → izinkan edit **hanya Tim IT**.
   - Klik kanan sel **`_SINERGI!B2`** → *Protect range* → izinkan edit **hanya PJ Rilis (`P-03B`)**.
   - Klik tab **`_SINERGI_LOG`** → *Protect sheet* → aktifkan *"Show a warning when editing this range"* agar histori log tidak terhapus manual.

---

## 3. Alur Kerja Harian Tim Neraca

1. **Edit angka** di tab data seperti biasa (tahun/periode yang belum tersedia boleh dibiarkan kosong atau `-`; dashboard otomatis hanya menampilkan tahun yang terisi).
2. Klik **SINERGI → Pratinjau Validasi (Dry-run)** untuk mengecek kesalahan rumus/jumlah sebelum tayang.
   - Jika ada isu, panel **Sidebar** menampilkan daftar error beserta tombol koordinat sel (mis. `'LU_ADHK'!C5`). **Klik tombol koordinat** untuk langsung melompat ke sel tersebut dan perbaiki.
3. Setelah bersih (`0` error), **PJ Rilis** mengubah `_SINERGI!B2` menjadi **`Published`** lalu klik **SINERGI → Publikasikan ke Dashboard → Yes**.
4. Pantau status di Sidebar (maksimal 120 detik) atau cek riwayat lengkap di tab **`_SINERGI_LOG`**.

---

## 4. Opsional: Trigger Otomatis `onChange` (Debounce 3 Menit)

Jika ingin validasi ringan berjalan otomatis setelah pengeditan besar (tanpa pernah memublikasikan otomatis):
- Di editor Apps Script → klik **Triggers (⏰)** → **Add Trigger**:
  - Function: `sinergiOnChange` · Event source: `From spreadsheet` · Event type: `On change`.
- Konektor membatasi pengiriman otomatis maksimal **1 kali per 3 menit** (*debounce* 180 detik) dan mengabaikan perubahan pada tab `_SINERGI_LOG`.
