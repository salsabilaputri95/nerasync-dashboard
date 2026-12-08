export interface StaticGlossaryEntry {
  slug: string;
  term: string;
  shortSummary: string;
  definitionMd: string;
  relatedTerms: string[];
}

/**
 * Referensi definisi konseptual standar Neraca Wilayah BPS (tanpa angka statistik karangan).
 * Digunakan sebagai sumber statis / fallback bila tabel glossary_terms belum terisi.
 */
export const STATIC_GLOSSARY_ENTRIES: StaticGlossaryEntry[] = [
  {
    slug: 'pdrb',
    term: 'PDRB (Produk Domestik Regional Bruto)',
    shortSummary:
      'Total nilai tambah bruto yang dihasilkan seluruh unit usaha di suatu wilayah dalam periode tertentu.',
    definitionMd:
      'Jumlah nilai tambah bruto yang timbul dari seluruh sektor perekonomian di suatu wilayah (provinsi atau kabupaten/kota) dalam jangka waktu tertentu, baik dihitung menurut **Lapangan Usaha (produksi)** maupun **Pengeluaran (penggunaan akhir)**.',
    relatedTerms: ['adhb', 'adhk'],
  },
  {
    slug: 'adhb',
    term: 'ADHB (Atas Dasar Harga Berlaku)',
    shortSummary:
      'Nilai PDRB yang dihitung menggunakan harga barang dan jasa pada tahun/periode berjalan.',
    definitionMd:
      'Menggambarkan nilai tambah barang dan jasa yang dihitung menggunakan **harga pada tahun berjalan**. ADHB digunakan untuk melihat pergeseran struktur ekonomi dan besaran nominal perekonomian.',
    relatedTerms: ['adhk', 'distribusi', 'indeks-implisit'],
  },
  {
    slug: 'adhk',
    term: 'ADHK (Atas Dasar Harga Konstan)',
    shortSummary:
      'Nilai PDRB yang dihitung menggunakan harga pada satu tahun dasar tetap (tahun dasar 2010).',
    definitionMd:
      'Menggambarkan nilai tambah barang dan jasa yang dihitung menggunakan **harga pada satu tahun dasar tertentu** (saat ini tahun dasar `2010 = 100`). ADHK menghilangkan pengaruh inflasi sehingga digunakan sebagai dasar perhitungan **laju pertumbuhan ekonomi riil**.',
    relatedTerms: ['adhb', 'yoy', 'qtq', 'ctc'],
  },
  {
    slug: 'yoy',
    term: 'Pertumbuhan YoY (Year-on-Year)',
    shortSummary:
      'Perbandingan PDRB ADHK suatu periode terhadap periode yang sama pada tahun sebelumnya.',
    definitionMd:
      'Mengukur laju pertumbuhan ekonomi riil suatu triwulan/tahun dibandingkan dengan triwulan/tahun yang sama pada tahun sebelumnya:\n\n- Rumus: `((ADHK_t - ADHK_{t-1 tahun}) / ADHK_{t-1 tahun}) × 100%`\n- Keunggulan: bebas dari pola musiman antar-triwulan.',
    relatedTerms: ['adhk', 'qtq', 'ctc'],
  },
  {
    slug: 'qtq',
    term: 'Pertumbuhan QtQ (Quarter-to-Quarter)',
    shortSummary: 'Perbandingan PDRB ADHK suatu triwulan terhadap triwulan tepat sebelumnya.',
    definitionMd:
      'Mengukur dinamika jangka pendek antara satu triwulan terhadap triwulan sebelumnya (misalnya Triwulan III terhadap Triwulan II tahun yang sama, atau Triwulan I terhadap Triwulan IV tahun sebelumnya):\n\n- Rumus: `((ADHK_q - ADHK_{q-1}) / ADHK_{q-1}) × 100%`',
    relatedTerms: ['adhk', 'yoy'],
  },
  {
    slug: 'ctc',
    term: 'Pertumbuhan CtC (Cumulative-to-Cumulative)',
    shortSummary:
      'Perbandingan kumulatif PDRB ADHK sejak awal tahun hingga triwulan berjalan terhadap periode kumulatif tahun sebelumnya.',
    definitionMd:
      'Membandingkan jumlah kumulatif PDRB ADHK dari Triwulan I sampai triwulan berjalan (`TW1..TWk`) tahun ini terhadap periode kumulatif yang sama tahun lalu:\n\n- Rumus: `((Σ ADHK_{y, 1..k} - Σ ADHK_{y-1, 1..k}) / Σ ADHK_{y-1, 1..k}) × 100%`',
    relatedTerms: ['adhk', 'yoy'],
  },
  {
    slug: 'sumber-pertumbuhan',
    term: 'Sumber Pertumbuhan (Source of Growth)',
    shortSummary:
      'Andil masing-masing lapangan usaha atau komponen pengeluaran terhadap total pertumbuhan PDRB (persen poin).',
    definitionMd:
      'Menunjukkan besaran sumbangan (dalam **persen poin**) suatu kategori terhadap total pertumbuhan ekonomi wilayah. Jumlah seluruh sumber pertumbuhan kategori level 1 sama dengan total laju pertumbuhan PDRB.',
    relatedTerms: ['yoy', 'distribusi'],
  },
  {
    slug: 'distribusi',
    term: 'Distribusi Persentase (Struktur Ekonomi)',
    shortSummary: 'Peranan relatif tiap sektor/komponen terhadap total PDRB ADHB (%).',
    definitionMd:
      'Dihitung dari rasio nilai ADHB masing-masing kategori terhadap total PDRB ADHB (`(ADHB_i / ADHB_TOTAL) × 100%`). Total distribusi seluruh kategori level 1 bernilai `100%`.',
    relatedTerms: ['adhb', 'sumber-pertumbuhan'],
  },
  {
    slug: 'indeks-implisit',
    term: 'Indeks Implisit PDRB',
    shortSummary:
      'Rasio antara PDRB ADHB terhadap PDRB ADHK × 100 untuk mengukur perkembangan tingkat harga agregat.',
    definitionMd:
      'Indikator tingkat harga umum di tingkat produsen/wilayah yang diperoleh dari pembagian PDRB ADHB terhadap PDRB ADHK dikalikan `100`.',
    relatedTerms: ['adhb', 'adhk'],
  },
  {
    slug: 'status-angka',
    term: 'Status Angka Statistik (*, **, r)',
    shortSummary:
      'Penanda keterbukaan kualitas angka rilis BPS: sementara (*), sangat sementara (**), dan revisi (r).',
    definitionMd:
      'Penanda standar yang selalu ditampilkan mendampingi angka:\n\n- **Tanpa tanda**: Angka Tetap\n- **`*`**: Angka Sementara\n- **`**`**: Angka Sangat Sementara\n- **`r`**: Angka Revisi',
    relatedTerms: ['pdrb'],
  },
];

export const METHODOLOGY_MARKDOWN = `
## 1. Sumber Data & Mekanisme Publikasi
Seluruh indikator yang tayang pada **SINERGI** berasal dari workbook resmi Tim Neraca Wilayah BPS yang disinkronkan melalui alur validasi otomatis (**20 aturan validasi** termasuk cek konsistensi penjumlahan agregat, subkategori, distribusi 100%, serta verifikasi lintas-rumus YoY/QtQ/CtC). Angka berstatus \`Draft\` atau sebelum jadwal rilis resmi (embargo) **tidak pernah** dapat diakses melalui jalur publik.

## 2. Konsep Harga & Tahun Dasar
- **ADHB (Atas Dasar Harga Berlaku):** digunakan untuk melihat struktur ekonomi dan besaran nilai tambah nominal pada periode berjalan.
- **ADHK (Atas Dasar Harga Konstan):** menggunakan tahun dasar \`2010 = 100\` untuk mengukur pertumbuhan volume ekonomi riil tanpa bias inflasi.
- **Indeks Implisit:** rasio \`(ADHB / ADHK) × 100\` yang mencerminkan pergerakan harga agregat.

## 3. Rumus Indikator Turunan
Seluruh indikator turunan dihitung secara konsisten di sisi server dengan pembulatan deterministik 4 desimal (\`Round4\`) sebelum penyajian 2 desimal pada tabel:
- **YoY (%):** \`((ADHK_t - ADHK_{t-1 tahun}) / ADHK_{t-1 tahun}) × 100\`
- **QtQ (%):** \`((ADHK_q - ADHK_{q-1}) / ADHK_{q-1}) × 100\`
- **CtC (%):** \`((Σ ADHK_{y, 1..k} - Σ ADHK_{y-1, 1..k}) / Σ ADHK_{y-1, 1..k}) × 100\`
- **Distribusi (%):** \`(ADHB_sektor / ADHB_total) × 100\`

## 4. Aturan Periode Kosong (*Skip Empty Periods*)
Apabila tahun atau triwulan terbaru belum terisi datanya di spreadsheet sumber, sistem **tidak pernah** memasukkan angka nol palsu. Grafik, filter periode, dan kalkulasi ringkasan secara otomatis hanya menghitung dan menampilkan periode yang sudah memiliki data valid.

## 5. Penanda Kualitas Angka
- **\`*\`** — Angka Sementara
- **\`**\`** — Angka Sangat Sementara
- **\`r\`** — Angka Revisi
`;
