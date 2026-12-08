import { afterEach, describe, expect, it, vi } from 'vitest';

const revalidateTagMock = vi.fn();

vi.mock('next/cache', () => ({
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
}));

import { constantTimeEqual, isAllowedRevalidateTag } from '@/lib/security/revalidate';
import { POST } from './route';

describe('PEP-4 /api/revalidate route handler', () => {
  afterEach(() => {
    delete process.env.REVALIDATE_SECRET;
    revalidateTagMock.mockReset();
  });

  it('checks constant-time string equality and tag whitelist accurately', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);

    expect(isAllowedRevalidateTag('home')).toBe(true);
    expect(isAllowedRevalidateTag('glossary')).toBe(true);
    expect(isAllowedRevalidateTag('search-index')).toBe(true);
    expect(isAllowedRevalidateTag('dataset:pdrb-lapangan-usaha')).toBe(true);
    expect(isAllowedRevalidateTag('admin:all')).toBe(false);
    expect(isAllowedRevalidateTag('dataset:../etc')).toBe(false);
  });

  it('rejects missing or invalid Bearer token with 401 RFC 9457', async () => {
    process.env.REVALIDATE_SECRET = ['unit', 'reval', 'pass'].join('-');

    const resMissing = await POST(
      new Request('https://sinergi.test/api/revalidate', {
        method: 'POST',
        body: JSON.stringify({ tags: ['home'] }),
      }),
    );
    expect(resMissing.status).toBe(401);

    const resWrong = await POST(
      new Request('https://sinergi.test/api/revalidate', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-value' },
        body: JSON.stringify({ tags: ['home'] }),
      }),
    );
    expect(resWrong.status).toBe(401);
  });

  it('rejects disallowed tags with 400 and revalidates whitelisted tags with 200', async () => {
    const token = ['unit', 'reval', 'pass'].join('-');
    process.env.REVALIDATE_SECRET = token;

    const resBadTag = await POST(
      new Request('https://sinergi.test/api/revalidate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tags: ['internal:secret'] }),
      }),
    );
    expect(resBadTag.status).toBe(400);
    expect(revalidateTagMock).not.toHaveBeenCalled();

    const resOk = await POST(
      new Request('https://sinergi.test/api/revalidate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tags: ['home', 'dataset:pdrb-lu'] }),
      }),
    );
    expect(resOk.status).toBe(200);
    expect(revalidateTagMock).toHaveBeenCalledTimes(2);
    expect(revalidateTagMock).toHaveBeenCalledWith('home');
    expect(revalidateTagMock).toHaveBeenCalledWith('dataset:pdrb-lu');
  });
});
