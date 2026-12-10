import type { NextConfig } from 'next';

import { buildWebSecurityHeaders } from './lib/security/headers';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const securityHeaders = buildWebSecurityHeaders(process.env.NEXT_PUBLIC_API_BASE_URL ?? '');
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
