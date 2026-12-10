import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

/**
 * SINERGI — Skrip Uji Beban Hari Rilis BRS (TESTING.md §6.2)
 *
 * Profil default ("release-day"): ramp-up hingga 1.000 VU / 200 RPS selama 5 menit.
 * Profil cepat ("smoke"): 10 VU selama 30 detik untuk verifikasi cepat CI/staging.
 *
 * Cara menjalankan:
 *   k6 run -e K6_TARGET_URL=https://sinergi-web.thinkerstone.workers.dev -e K6_PROFILE=smoke tests/load/release-day.k6.js
 *   k6 run -e K6_TARGET_URL=https://sinergi-web.thinkerstone.workers.dev -e K6_PROFILE=release-day tests/load/release-day.k6.js
 */

const TARGET_URL = (__ENV.K6_TARGET_URL || 'https://sinergi-web.thinkerstone.workers.dev').replace(
  /\/+$/,
  '',
);
const PROFILE = (__ENV.K6_PROFILE || 'release-day').toLowerCase();

const edgeCacheHitRate = new Rate('edge_cache_hit_rate');
const serverErrorRate = new Rate('server_5xx_rate');

export const options =
  PROFILE === 'smoke'
    ? {
        scenarios: {
          smoke_public: {
            executor: 'constant-vus',
            vus: 10,
            duration: '30s',
            exec: 'publicTraffic',
          },
        },
        thresholds: {
          server_5xx_rate: ['rate==0'],
          http_req_duration: ['p(95)<500'],
        },
      }
    : {
        scenarios: {
          release_day_peak: {
            executor: 'ramping-arrival-rate',
            startRate: 20,
            timeUnit: '1s',
            preAllocatedVUs: 200,
            maxVUs: 1000,
            stages: [
              { duration: '1m', target: 100 },
              { duration: '3m', target: 200 },
              { duration: '1m', target: 20 },
            ],
            exec: 'publicTraffic',
          },
        },
        thresholds: {
          server_5xx_rate: ['rate==0'],
          http_req_duration: ['p(95)<500'],
          edge_cache_hit_rate: ['rate>=0.95'],
        },
      };

function pickWeightedRoute() {
  const r = Math.random() * 100;
  if (r < 40) return '/';
  if (r < 65) return '/pdrb-lapangan-usaha';
  if (r < 80) return '/pdrb-pengeluaran';
  if (r < 95) return '/data';
  return '/api/v1/public/search?q=ADHK';
}

export function publicTraffic() {
  const path = pickWeightedRoute();
  const res = http.get(`${TARGET_URL}${path}`, {
    headers: { Accept: 'text/html,application/json' },
  });

  const is5xx = res.status >= 500;
  serverErrorRate.add(is5xx);

  const cfStatus = String(res.headers['Cf-Cache-Status'] || res.headers['X-Cache'] || '').toUpperCase();
  if (cfStatus) {
    edgeCacheHitRate.add(cfStatus === 'HIT' || cfStatus === 'STALE' || cfStatus === 'REVALIDATED');
  }

  check(res, {
    'status is 200': (r) => r.status === 200,
    'no 5xx error': (r) => r.status < 500,
    'has nosniff header': (r) => r.headers['X-Content-Type-Options'] === 'nosniff',
  });

  sleep(0.2);
}
