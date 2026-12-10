# Uji Beban Hari Rilis (`k6`) — SINERGI (`F6.2`)

Skrip [release-day.k6.js](./release-day.k6.js) menyimulasikan trafik puncak hari rilis BRS pukul 11.00 WIB sesuai `docs/TESTING.md` §6.2:

- **Campuran Rute:** `/` (40%), `/pdrb-lapangan-usaha` (25%), `/pdrb-pengeluaran` (15%), `/data` (15%), `/api/v1/public/search` (5%).
- **Kriteria Lulus:** `server_5xx_rate == 0`, `p95 TTFB <= 500 ms`, dan `edge_cache_hit_rate >= 95%` pada profil penuh (`1.000 VU / 200 RPS` selama 5 menit).

## Cara Menjalankan

```bash
# 1. Uji cepat 30 detik (10 VU)
k6 run -e K6_TARGET_URL=https://sinergi-web.thinkerstone.workers.dev -e K6_PROFILE=smoke tests/load/release-day.k6.js

# 2. Uji beban penuh hari rilis (200 RPS / maks 1.000 VU, 5 menit)
k6 run -e K6_TARGET_URL=https://sinergi-web.thinkerstone.workers.dev -e K6_PROFILE=release-day tests/load/release-day.k6.js
```
