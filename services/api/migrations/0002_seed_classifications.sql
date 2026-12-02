-- +goose Up
-- ============================================================================
-- SINERGI — Seed Kamus Klasifikasi Referensi (PDRB_LU, PDRB_PENG, PDRB_KABKOTA)
-- ============================================================================

-- 1. PDRB Lapangan Usaha (TOTAL + 17 Kategori BPS)
INSERT INTO classifications (scheme, code, parent_code, name, short_name, level, sort_order, aliases, allow_negative)
VALUES
    ('PDRB_LU', 'TOTAL', NULL, 'Produk Domestik Regional Bruto', 'Total PDRB', 0, 0, ARRAY['PDRB', 'TOTAL PDRB', 'JUMLAH PDRB'], false),
    ('PDRB_LU', 'A', 'TOTAL', 'Pertanian, Kehutanan, dan Perikanan', 'Pertanian', 1, 1, ARRAY['Pertanian, Kehutanan & Perikanan'], false),
    ('PDRB_LU', 'B', 'TOTAL', 'Pertambangan dan Penggalian', 'Pertambangan', 1, 2, ARRAY['Pertambangan & Penggalian'], false),
    ('PDRB_LU', 'C', 'TOTAL', 'Industri Pengolahan', 'Industri', 1, 3, ARRAY['Manufaktur'], false),
    ('PDRB_LU', 'D', 'TOTAL', 'Pengadaan Listrik dan Gas', 'Listrik & Gas', 1, 4, ARRAY['Pengadaan Listrik & Gas'], false),
    ('PDRB_LU', 'E', 'TOTAL', 'Pengadaan Air, Pengelolaan Sampah, Limbah dan Daur Ulang', 'Air & Limbah', 1, 5, ARRAY['Pengadaan Air dan Pengelolaan Sampah'], false),
    ('PDRB_LU', 'F', 'TOTAL', 'Konstruksi', 'Konstruksi', 1, 6, ARRAY[]::text[], false),
    ('PDRB_LU', 'G', 'TOTAL', 'Perdagangan Besar dan Eceran; Reparasi Mobil dan Sepeda Motor', 'Perdagangan', 1, 7, ARRAY['Perdagangan Besar dan Eceran'], false),
    ('PDRB_LU', 'H', 'TOTAL', 'Transportasi dan Pergudangan', 'Transportasi', 1, 8, ARRAY['Transportasi & Pergudangan'], false),
    ('PDRB_LU', 'I', 'TOTAL', 'Penyediaan Akomodasi dan Makan Minum', 'Akomodasi & Mamin', 1, 9, ARRAY['Akomodasi dan Makan Minum'], false),
    ('PDRB_LU', 'J', 'TOTAL', 'Informasi dan Komunikasi', 'Infokom', 1, 10, ARRAY['Informasi & Komunikasi'], false),
    ('PDRB_LU', 'K', 'TOTAL', 'Jasa Keuangan dan Asuransi', 'Jasa Keuangan', 1, 11, ARRAY['Jasa Keuangan & Asuransi'], false),
    ('PDRB_LU', 'L', 'TOTAL', 'Real Estat', 'Real Estat', 1, 12, ARRAY['Real Estate'], false),
    ('PDRB_LU', 'M,N', 'TOTAL', 'Jasa Perusahaan', 'Jasa Perusahaan', 1, 13, ARRAY['M.N', 'MN'], false),
    ('PDRB_LU', 'O', 'TOTAL', 'Administrasi Pemerintahan, Pertahanan dan Jaminan Sosial Wajib', 'Adm. Pemerintahan', 1, 14, ARRAY['Administrasi Pemerintahan'], false),
    ('PDRB_LU', 'P', 'TOTAL', 'Jasa Pendidikan', 'Pendidikan', 1, 15, ARRAY[]::text[], false),
    ('PDRB_LU', 'Q', 'TOTAL', 'Jasa Kesehatan dan Kegiatan Sosial', 'Kesehatan', 1, 16, ARRAY['Jasa Kesehatan & Kegiatan Sosial'], false),
    ('PDRB_LU', 'R,S,T,U', 'TOTAL', 'Jasa Lainnya', 'Jasa Lainnya', 1, 17, ARRAY['R.S.T.U', 'RSTU'], false)
ON CONFLICT (scheme, code) DO UPDATE
SET parent_code    = EXCLUDED.parent_code,
    name           = EXCLUDED.name,
    short_name     = EXCLUDED.short_name,
    level          = EXCLUDED.level,
    sort_order     = EXCLUDED.sort_order,
    aliases        = EXCLUDED.aliases,
    allow_negative = EXCLUDED.allow_negative;

-- 2. PDRB Pengeluaran (TOTAL + 6 Komponen Utama; PI & NET_EX mengizinkan nilai negatif)
INSERT INTO classifications (scheme, code, parent_code, name, short_name, level, sort_order, aliases, allow_negative)
VALUES
    ('PDRB_PENG', 'TOTAL', NULL, 'Produk Domestik Regional Bruto', 'Total PDRB', 0, 0, ARRAY['PDRB', 'TOTAL PDRB'], false),
    ('PDRB_PENG', 'PK-RT', 'TOTAL', 'Pengeluaran Konsumsi Rumah Tangga', 'Konsumsi RT', 1, 1, ARRAY['Konsumsi Rumah Tangga', 'PKRT'], false),
    ('PDRB_PENG', 'PK-LNPRT', 'TOTAL', 'Pengeluaran Konsumsi LNPRT', 'Konsumsi LNPRT', 1, 2, ARRAY['Konsumsi LNPRT', 'LNPRT'], false),
    ('PDRB_PENG', 'PK-P', 'TOTAL', 'Pengeluaran Konsumsi Pemerintah', 'Konsumsi Pemerintah', 1, 3, ARRAY['Konsumsi Pemerintah', 'PKP'], false),
    ('PDRB_PENG', 'PMTB', 'TOTAL', 'Pembentukan Modal Tetap Bruto', 'PMTB', 1, 4, ARRAY['Investasi Fisik'], false),
    ('PDRB_PENG', 'PI', 'TOTAL', 'Perubahan Inventori', 'Perubahan Inventori', 1, 5, ARRAY['Inventori'], true),
    ('PDRB_PENG', 'NET_EX', 'TOTAL', 'Net Ekspor Barang dan Jasa', 'Net Ekspor', 1, 6, ARRAY['Ekspor Neto', 'Net Ekspor Antar Daerah'], true)
ON CONFLICT (scheme, code) DO UPDATE
SET parent_code    = EXCLUDED.parent_code,
    name           = EXCLUDED.name,
    short_name     = EXCLUDED.short_name,
    level          = EXCLUDED.level,
    sort_order     = EXCLUDED.sort_order,
    aliases        = EXCLUDED.aliases,
    allow_negative = EXCLUDED.allow_negative;

-- 3. PDRB Kabupaten/Kota Provinsi Sulawesi Selatan (7300 + 24 Kab/Kota sesuai inspeksi F1)
INSERT INTO classifications (scheme, code, parent_code, name, short_name, level, sort_order, aliases, allow_negative)
VALUES
    ('PDRB_KABKOTA', '7300', NULL, 'Provinsi Sulawesi Selatan', 'Sulawesi Selatan', 0, 0, ARRAY['Sulawesi Selatan', 'SULAWESI SELATAN', 'Sulsel'], false),
    ('PDRB_KABKOTA', '7301', '7300', 'Kepulauan Selayar', 'Kep. Selayar', 1, 1, ARRAY['Kep. Selayar', 'Selayar', 'Kab. Kepulauan Selayar'], false),
    ('PDRB_KABKOTA', '7302', '7300', 'Bulukumba', 'Bulukumba', 1, 2, ARRAY['Kab. Bulukumba'], false),
    ('PDRB_KABKOTA', '7303', '7300', 'Bantaeng', 'Bantaeng', 1, 3, ARRAY['Kab. Bantaeng'], false),
    ('PDRB_KABKOTA', '7304', '7300', 'Jeneponto', 'Jeneponto', 1, 4, ARRAY['Kab. Jeneponto'], false),
    ('PDRB_KABKOTA', '7305', '7300', 'Takalar', 'Takalar', 1, 5, ARRAY['Kab. Takalar'], false),
    ('PDRB_KABKOTA', '7306', '7300', 'Gowa', 'Gowa', 1, 6, ARRAY['Kab. Gowa'], false),
    ('PDRB_KABKOTA', '7307', '7300', 'Sinjai', 'Sinjai', 1, 7, ARRAY['Kab. Sinjai'], false),
    ('PDRB_KABKOTA', '7308', '7300', 'Maros', 'Maros', 1, 8, ARRAY['Kab. Maros'], false),
    ('PDRB_KABKOTA', '7309', '7300', 'Pangkajene dan Kepulauan', 'Pangkep', 1, 9, ARRAY['Pangkep', 'Pangkajene Kepulauan', 'Kab. Pangkep'], false),
    ('PDRB_KABKOTA', '7310', '7300', 'Barru', 'Barru', 1, 10, ARRAY['Kab. Barru'], false),
    ('PDRB_KABKOTA', '7311', '7300', 'Bone', 'Bone', 1, 11, ARRAY['Kab. Bone'], false),
    ('PDRB_KABKOTA', '7312', '7300', 'Soppeng', 'Soppeng', 1, 12, ARRAY['Kab. Soppeng'], false),
    ('PDRB_KABKOTA', '7313', '7300', 'Wajo', 'Wajo', 1, 13, ARRAY['Kab. Wajo'], false),
    ('PDRB_KABKOTA', '7314', '7300', 'Sidenreng Rappang', 'Sidrap', 1, 14, ARRAY['Sidrap', 'Kab. Sidenreng Rappang'], false),
    ('PDRB_KABKOTA', '7315', '7300', 'Pinrang', 'Pinrang', 1, 15, ARRAY['Kab. Pinrang'], false),
    ('PDRB_KABKOTA', '7316', '7300', 'Enrekang', 'Enrekang', 1, 16, ARRAY['Kab. Enrekang'], false),
    ('PDRB_KABKOTA', '7317', '7300', 'Luwu', 'Luwu', 1, 17, ARRAY['Kab. Luwu'], false),
    ('PDRB_KABKOTA', '7318', '7300', 'Tana Toraja', 'Tana Toraja', 1, 18, ARRAY['Kab. Tana Toraja'], false),
    ('PDRB_KABKOTA', '7322', '7300', 'Luwu Utara', 'Luwu Utara', 1, 19, ARRAY['Kab. Luwu Utara'], false),
    ('PDRB_KABKOTA', '7325', '7300', 'Luwu Timur', 'Luwu Timur', 1, 20, ARRAY['Kab. Luwu Timur'], false),
    ('PDRB_KABKOTA', '7326', '7300', 'Toraja Utara', 'Toraja Utara', 1, 21, ARRAY['Kab. Toraja Utara'], false),
    ('PDRB_KABKOTA', '7371', '7300', 'Kota Makassar', 'Makassar', 1, 22, ARRAY['Makassar'], false),
    ('PDRB_KABKOTA', '7372', '7300', 'Kota Parepare', 'Parepare', 1, 23, ARRAY['Pare Pare', 'Parepare'], false),
    ('PDRB_KABKOTA', '7373', '7300', 'Kota Palopo', 'Palopo', 1, 24, ARRAY['Palopo'], false)
ON CONFLICT (scheme, code) DO UPDATE
SET parent_code    = EXCLUDED.parent_code,
    name           = EXCLUDED.name,
    short_name     = EXCLUDED.short_name,
    level          = EXCLUDED.level,
    sort_order     = EXCLUDED.sort_order,
    aliases        = EXCLUDED.aliases,
    allow_negative = EXCLUDED.allow_negative;

-- +goose Down
DELETE FROM classifications WHERE scheme IN ('PDRB_LU', 'PDRB_PENG', 'PDRB_KABKOTA');
